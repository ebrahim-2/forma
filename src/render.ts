import { createHash, randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { posix } from 'node:path'
import type { Source, Target } from './types.ts'
import type { Config } from './qa-runtime.ts'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'

export type Compiled = { entry: string; js: string; css: string; deps: string[] }
export type Bundle = Map<string, Compiled>
// Transpile only our own fixed client. Avoid capturing tsx's module-local helpers.
const runtime = transformSync(readFileSync(new URL('./qa-runtime.ts', import.meta.url)), {
  format: 'iife',
  globalName: 'FormaRuntime',
  loader: 'ts',
  target: 'es2022',
  minify: true,
}).code
const bundles = new Map<string, Promise<Bundle>>()
const root = fileURLToPath(new URL('..', import.meta.url))
const compiler = fileURLToPath(new URL('./qa-compiler.ts', import.meta.url))
const limit = 64 * 1024 * 1024
const digest = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')

function invoke(files: Source['files'], entries: string[]): Promise<Bundle> {
  const data = JSON.stringify({
    entries,
    files: Object.fromEntries(Object.entries(files).map(([file, bytes]) => [file, bytes.toString('base64')])),
  })
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--max-old-space-size=256', compiler], {
      cwd: root,
      env: { PATH: '/usr/bin:/bin', GOMEMLIMIT: '256MiB', GOMAXPROCS: '2' },
      timeout: 30000,
      killSignal: 'SIGKILL',
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const bytes: Buffer[] = []
    let length = 0,
      errors = ''
    child.once('error', reject)
    child.stdout.on('data', (chunk: Buffer) => {
      length += chunk.length
      if (length > limit) child.kill('SIGKILL')
      else bytes.push(chunk)
    })
    child.stderr.on('data', (chunk) => {
      if (errors.length < 4000) errors += String(chunk)
    })
    child.stdin.once('error', (e) => {
      if ((e as NodeJS.ErrnoException).code !== 'EPIPE') reject(e)
    })
    child.once('close', (code) => {
      if (code !== 0)
        return reject(new Error(errors.trim() || 'Preview compiler exceeded its resource limits'))
      try {
        const output: Compiled[] = JSON.parse(Buffer.concat(bytes).toString('utf8'))
        resolve(new Map(output.map((item) => [item.entry, item])))
      } catch (e) {
        reject(e)
      }
    })
    child.stdin.end(data)
  })
}

export async function compile(source: Source): Promise<Bundle> {
  const { files, project } = source
  const entries = [...new Set(project.screens.map((s) => s.entry ?? 'App.tsx'))].sort()
  let size = 0
  const paths = Object.keys(files).sort()
  for (const path of paths) {
    if (
      !path ||
      path === '..' ||
      posix.normalize(path) !== path ||
      path.startsWith('../') ||
      /[:\\\0]|^\//.test(path)
    )
      throw new Error('Invalid project path: ' + path)
    size += files[path].length
  }
  if (!entries.length || entries.length > 150 || size > limit || paths.length > 4000)
    throw new Error('Invalid or oversized preview project')
  for (const entry of entries)
    if (!Object.hasOwn(files, entry)) throw new Error('Missing preview component: ' + entry)
  const key = digest(JSON.stringify([project.id, entries, paths.map((name) => [name, digest(files[name])])]))
  const existing = bundles.get(key)
  if (existing) return existing
  const result = invoke(files, entries)
  bundles.set(key, result)
  while (bundles.size > 4) bundles.delete(bundles.keys().next().value!)
  try {
    return await result
  } catch (e) {
    bundles.delete(key)
    throw e
  }
}

export function resolveTarget(source: Source, target: Target) {
  const [id, stateId, ...extra] = target.key.split('/')
  const screen = source.project.screens.find((s) => s.id === id)
  const direction = source.project.directions.find((d) => d.id === screen?.direction)
  const state = screen?.states.find((s) => s.id === stateId)
  if (!screen || !direction || !state || extra.length) throw new Error('Unknown screen/state: ' + target.key)
  const width = target.width ?? direction.width,
    height = target.height ?? direction.height
  if (
    ![width, height].every((v) => Number.isInteger(v) && v >= 100 && v <= 4096) ||
    width * height > 9_000_000
  )
    throw new Error('Invalid preview viewport')
  const locale = target.locale ?? 'en',
    theme = target.theme ?? 'light'
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(locale) || !/^[a-zA-Z0-9_-]{1,64}$/.test(theme))
    throw new Error('Invalid locale or theme')
  const fontScale = target.fontScale ?? 1
  if (!Number.isFinite(fontScale) || fontScale < 1 || fontScale > 2)
    throw new Error('Font scale must be between 1 and 2')
  return { screen, state, direction, target: { key: target.key, width, height, locale, theme, fontScale } }
}

const safe = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

// This bootstrap is serialized only into the precompiled, sandboxed desktop frame.
// It accepts presentation settings. Project code and routes come from the signed revision.
function desktopSettings(config: Config) {
  const q = new URLSearchParams(location.search)
  const initial = config.initial
  const key = q.get('key') || initial.key
  const [screen, state] = key.split('/')
  if (config.routes[screen]?.states.includes(state)) initial.key = key
  const locale = q.get('locale') || 'en'
  initial.locale = /^[a-zA-Z-]{2,32}$/.test(locale) ? locale : 'en'
  initial.theme = q.get('theme') === 'dark' ? 'dark' : 'light'
  initial.width = innerWidth
  initial.height = innerHeight
  initial.fontScale = Math.min(2, Math.max(1, Number(q.get('fontScale')) || 1))
  const doc = document.documentElement
  doc.lang = initial.locale
  doc.dir = /^(ar|fa|he|ur|ps)(-|_|$)/i.test(initial.locale) ? 'rtl' : 'ltr'
  doc.dataset.theme = initial.theme
  return config
}

export function documentFor(source: Source, input: Target, bundle: Bundle, portable = false): string {
  const { direction, target } = resolveTarget(source, input)
  const screens = source.project.screens.filter((s) => s.direction === direction.id)
  const entries = [...new Set(screens.map((s) => s.entry ?? 'App.tsx'))]
  const config: Config = {
    refinements: Object.fromEntries(
      screens.flatMap((s) =>
        s.states.flatMap((st) => (st.refinements?.length ? [[s.id + '/' + st.id, st.refinements]] : [])),
      ),
    ),
    initial: target,
    direction: { id: direction.id, tokens: direction.tokens },
    routes: Object.fromEntries(
      screens.map((s) => [
        s.id,
        { entry: entries.indexOf(s.entry ?? 'App.tsx'), states: s.states.map((st) => st.id) },
      ]),
    ),
  }
  const settings = portable ? '(' + desktopSettings.toString() + ')(' + safe(config) + ')' : safe(config)
  const modules = entries.map((entry) => bundle.get(entry)!)
  const factories = modules
    .map((asset) => 'function(){' + asset.js.replace(/<\/script/gi, '<\\/script') + ';return __FormaDesign}')
    .join(',')
  const nonce = randomBytes(18).toString('base64')
  const rtl = /^(ar|fa|he|ur|ps)(-|_|$)/i.test(target.locale)
  const csp = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; object-src 'none'; connect-src 'none'`
  return `<!doctype html><html lang="${target.locale}" dir="${rtl ? 'rtl' : 'ltr'}" data-theme="${
    target.theme
  }"><head>
<meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Interactive preview</title><style>body{margin:0}html[data-forma-picking] *{cursor:crosshair!important}</style>
<style id="forma-style"></style></head><body><div id="forma-root"></div>
<script nonce="${nonce}">${runtime};FormaRuntime.mountPreview(${settings},[${factories}],${safe(
    modules.map((m) => m.css),
  )});</script></body></html>`
}

export async function render(source: Source, target: Target): Promise<string> {
  return documentFor(source, target, await compile(source))
}
