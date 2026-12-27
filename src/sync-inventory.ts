/** Static hints about app structure only. No project configuration, scripts or code run here. */
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  opendirSync,
  readSync,
  realpathSync,
} from 'node:fs'
import { basename, dirname, extname, join, posix } from 'node:path'
import { z } from 'zod'
import { assert, checkPath, digest, regular } from './store-history.ts'
import { stateKey } from './validate.ts'
import type { Project } from './types.ts'

export const platforms = z.enum(['web', 'ios', 'android', 'macos', 'flutter'])
export type Platform = z.infer<typeof platforms>
const MiB = 1024 * 1024
export function relativeFile(name: string) {
  checkPath(name)
  assert(!/[?#]/.test(name), 'Invalid artifact path')
  return name
}
// Traverse explicitly to reject symlink parents on references embedded in untrusted reports.
export function child(root: string, name: string) {
  regular(root, true)
  let path = root
  const parts = relativeFile(name).split('/')
  for (const part of parts.slice(0, -1)) {
    path = join(path, part)
    regular(path, true)
  }
  return join(path, parts.at(-1)!)
}
export function readBounded(path: string, limit = 4 * MiB) {
  regular(path)
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const stat = fstatSync(fd)
    assert(stat.isFile() && stat.nlink === 1 && stat.size <= limit, 'Expected a bounded regular input file')
    const buffer = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < buffer.length) {
      const n = readSync(fd, buffer, offset, buffer.length - offset, null)
      assert(n > 0, 'Input changed during read')
      offset += n
    }
    return buffer
  } finally {
    closeSync(fd)
  }
}

const pathField = z.string().max(1024).transform(relativeFile)
export const bindingSchema = z.strictObject({
  key: stateKey,
  file: pathField,
  symbol: z
    .string()
    .regex(/^[A-Za-z_$][\w$]{0,159}$/)
    .optional(),
  tests: z.array(z.string().trim().min(1).max(500)).max(100).default([]),
  dependsOn: z.array(pathField).max(100).default([]),
})
export type Binding = z.infer<typeof bindingSchema>
export const mappingSchema = z.strictObject({
  version: z.literal(1),
  bindings: z.array(bindingSchema).max(5000),
})
type Token = { name: string; value: string }
export type Unit = {
  file: string
  hash: string
  screens: string[]
  components: string[]
  routes: string[]
  navigatesTo: string[]
  states: string[]
  tokens: Token[]
  dependencies: string[]
}
export type Mapped = {
  key: string
  confidence: 'explicit' | 'annotated' | 'likely' | 'possible' | 'unmapped'
  file?: string
  symbol?: string
  candidates: string[]
  missing: string[]
  signature?: string
  tests: string[]
}
const ignore = new Set(
  'node_modules vendor Pods Carthage dist build target coverage DerivedData DerivedSources __tests__ tests test fixtures snapshots integration_test androidTest generated gradle out'
    .toLowerCase()
    .split(' '),
)
const allow = {
  web: ['.tsx', '.ts', '.jsx', '.js', '.css', '.scss', '.vue', '.svelte', '.html'],
  ios: ['.swift', '.m', '.h', '.storyboard', '.xib'],
  macos: ['.swift', '.m', '.h', '.storyboard', '.xib'],
  android: ['.kt', '.java', '.xml'],
  flutter: ['.dart'],
}
const forbidden =
  /(?:^|[-_.])(credentials?|local|secrets?|passwords?|keystore|google-services|GoogleService-Info|private|spec|test|stories)(?:[._-]|$)|(?:Tests?|TestCase|Spec)\.(?:kt|java|swift)$|\.min\.(?:js|css)$/i
const shared = /\.(?:tsx?|jsx?|dart)$/
const designJson = /(^|[./_-])(tokens?|theme|palette|colors?|typography)([./_-]|$)/i
function accepts(name: string, platform: Platform) {
  const ext = extname(name).toLowerCase()
  if (forbidden.test(name)) return false
  if (ext === '.json') return designJson.test(name)
  return allow[platform].includes(ext) || (platform !== 'web' && shared.test(name))
}
const normal = (s: string) =>
  s
    .replace(/(?:Screen|Page|Activity|Fragment|ViewController|View|Route)$/, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toLowerCase()
const clean = (a: string[]) => [...new Set(a)].sort()
function routeFromFile(name: string) {
  let s = name.replace(/\.[^.]+$/, '')
  if (/^(?:src\/)?app\/(?:.+\/)?page$/.test(s)) s = s.slice(0, -5)
  else if (!/^(?:src\/)?pages\/(?!api\/|_)/.test(s)) return
  return (
    '/' +
    s
      .replace(/^(?:src\/)?(?:app|pages)\/?/, '')
      .replace(/(?:^|\/)index$/, '')
      .replace(/\([^()]+\)\//g, '')
  )
}
const color =
  /^(?:#[\da-f]{3,8}|0x[\da-f]{6,8}|-?\d{1,5}(?:\.\d{1,4})?(?:f|px|rem|em|pt|sp|dp|\.dp|\.sp|%)?|(?:rgba?|hsla?)\([\d.%,\s/]+\)|var\(--[\w-]+\)|\{[\w.-]+\})$/i
function extract(file: string, bytes: Buffer) {
  const code = bytes.toString('utf8')
  const u: Unit = {
    file,
    hash: digest(bytes),
    screens: [],
    components: [],
    routes: [],
    navigatesTo: [],
    tokens: [],
    states: [],
    dependencies: [],
  }
  const references = new Set<string>(),
    imports = new Set<string>()
  const html = /\.html$/i.test(file)
  if (html) {
    const path = file.replace(/^(?:public|static)\//, '')
    u.screens.push(basename(path, extname(path)))
    u.routes.push('/' + path.replace(/\.html$/i, '').replace(/(?:^|\/)index$/, ''))
  }
  const route = routeFromFile(file)
  if (route && !html) u.routes.push(route)
  const token = (name: string, value: string) => {
    if (name.length <= 128 && value.length <= 100 && color.test(value)) u.tokens.push({ name, value })
  }
  if (file.endsWith('.json')) {
    function walk(v: unknown, path: string[], depth = 0) {
      if (depth > 24 || v == null) return
      if (typeof v === 'string' || typeof v === 'number') token(path.join('.'), String(v))
      else if (typeof v === 'object' && !Array.isArray(v))
        for (const [k, x] of Object.entries(v)) {
          if (k !== '$type' && k !== '$description')
            walk(x, k === '$value' || k === 'value' ? path : path.concat(k), depth + 1)
        }
    }
    let json
    try {
      json = JSON.parse(code)
    } catch {
      throw Error('Invalid design token JSON: ' + file)
    }
    walk(json, [])
  } else {
    for (const line of code.split('\n')) {
      // Bound work on generated and minified code. Such files remain part of the digest.
      if (line.length > 12000) continue
      for (const m of line.matchAll(/\bforma(?:-state)?\s*:\s*([a-z0-9-]{1,80}\/[a-z0-9-]{1,80})\b/g))
        u.states.push(m[1])
      if (/^\s*(?:\/\/|\*|\/\*|<!--)/.test(line)) continue
      if (html) {
        for (const m of line.matchAll(
          /<(?:form|dialog|nav|main|header|footer|aside|section|button|input|select|textarea)\b/gi,
        ))
          u.components.push(m[0].slice(1).toLowerCase())
        for (const m of line.matchAll(
          /<(?:script|link)\b[^>]{0,300}\b(?:src|href)=["']([\w./-]{1,180}\.(?:js|css))["']/gi,
        ))
          imports.add(m[1])
      }
      for (const m of line.matchAll(
        /\b(?:class|struct|func|fun|function|const|object|enum|interface)\s+([A-Z][\w$]{0,159})\b/g,
      )) {
        const name = m[1]
        const isScreen =
          /(?:Screen|Page|Activity|Fragment|Controller|Route)$/.test(name) ||
          /\b(?:View|UIViewController|Activity|Fragment|StatelessWidget|StatefulWidget)\b/.test(line)
        ;(isScreen ? u.screens : u.components).push(name)
      }
      for (const m of line.matchAll(
        /(?:\b(?:path|route|initialRoute)\s*[:=]|\b(?:composable|GoRoute|Route)\s*\(\s*(?:route\s*=)?|\b(?:NavigationStack|NavigationLink)\s*\(value:|<Stack\.Screen\s+name=|\bdata-route=)\s*["'`]([\w/.:{}\[\]-]{1,180})["'`]/g,
      ))
        u.routes.push(m[1])
      for (const m of line.matchAll(/["'](\/[\w/.:{}\[\]-]{0,179})["']\s*:\s*\([^)]{0,60}\)\s*=>/g))
        u.routes.push(m[1])
      for (const m of line.matchAll(
        /(?:\b(?:navigate|push|replace|go|pushNamed|navigateTo)\s*\(\s*(?:context\s*,\s*)?|\b(?:href|to)\s*=\s*)["'`]([\w/.:{}\[\]-]{1,180})["'`]/g,
      ))
        u.navigatesTo.push(m[1])
      for (const m of line.matchAll(
        /\b(?:NavigationLink|destination|pushViewController)\s*[(\{:]\s*(?:destination:\s*)?([A-Z]\w{0,159})\(/g,
      ))
        u.navigatesTo.push(m[1])
      for (const m of line.matchAll(/(?:from\s*|\b(?:import|require)\s*\(?\s*)['"]([.][^'"\s]{1,240})['"]/g))
        imports.add(m[1])
      for (const m of line.matchAll(/\b[A-Z][\w$]{1,100}\b/g)) references.add(m[0])
      for (const m of line.matchAll(/(--[\w-]{1,120})\s*:\s*([^;}]{1,100})/g)) token(m[1], m[2].trim())
      for (const m of line.matchAll(/<(?:color|dimen)\s+name="([\w.-]{1,120})">\s*([^<]{1,100})</g))
        token(m[1], m[2].trim())
      for (const m of line.matchAll(
        /\b(?:let|var|val|const)\s+([a-zA-Z_]\w{0,79})\s*=\s*(?:UI|NS)?Color\(red:\s*([.\d]{1,8}),\s*green:\s*([.\d]{1,8}),\s*blue:\s*([.\d]{1,8})(?:,\s*(?:alpha|opacity):\s*([.\d]{1,8}))?\)/g,
      )) {
        const channels = [m[2], m[3], m[4], m[5] ?? '1'].map(Number)
        if (channels.every((x) => x >= 0 && x <= 1))
          token(
            m[1],
            '#' +
              channels
                .map((x) =>
                  Math.round(x * 255)
                    .toString(16)
                    .padStart(2, '0'),
                )
                .join(''),
          )
      }
      if (file.endsWith('.xml')) {
        for (const m of line.matchAll(/\b(?:app:route|android:name)="([\w./:{}-]{1,180})"/g)) {
          if (/<(?:activity|fragment|composable)\b|app:route=/.test(line)) u.routes.push(m[1])
        }
        for (const m of line.matchAll(/\bapp:destination="@id\/([\w-]{1,150})"/g)) u.navigatesTo.push(m[1])
      }
      if (!/\.(?:css|scss|html)$/.test(file))
        for (const m of line.matchAll(
          /(?:\b(?:val|let|var|const|static)\s+(?:(?:Color|CGFloat|Double|double)\s+)?|\b)([a-zA-Z_][\w]{0,78})\s*(?::\s*\w+\s*)?[:=]\s*(?:Color\(\s*(?:hex:\s*)?)?['"]?(#[0-9a-fA-F]{3,8}|0[xX][0-9a-fA-F]{6,8}|\d+(?:\.\d+)?(?:\.dp|\.sp|px|rem|em|pt|sp|dp))\b/g,
        ))
          token(m[1], m[2])
      assert(references.size + imports.size < 30000, 'Source has too many symbols: ' + file)
    }
  }
  if (html)
    u.navigatesTo = u.navigatesTo
      .filter((href) => !/^(?:[a-z]+:|\/\/)|\.(?:css|js|ico|png|jpg|webp|svg)$/i.test(href))
      .map(
        (href) =>
          posix
            .resolve(dirname(u.routes[0]), href)
            .replace(/\.html$/i, '')
            .replace(/\/index$/, '') || '/',
      )
  if (/\.(?:vue|svelte)$/.test(file)) u.components.push(basename(file, extname(file)))
  if (/\/(?:layout|navigation)\//.test(file) && file.endsWith('.xml')) u.screens.push(basename(file, '.xml'))
  for (const k of ['screens', 'components', 'routes', 'navigatesTo', 'states'] as const) u[k] = clean(u[k])
  return { u, references, imports }
}

export function scanRepository(root: string, platform: Platform) {
  regular(root, true)
  const folder = realpathSync(root)
  const entries: ReturnType<typeof extract>[] = []
  const byFile = new Map<string, Unit>()
  const symbols = new Map<string, string[]>()
  let visited = 0,
    size = 0,
    metrics = 0,
    refs = 0,
    skippedLinks = 0
  function walk(base: string, depth = 0) {
    assert(depth <= 32, 'Repository too deep')
    const dir = opendirSync(join(folder, base))
    try {
      for (let item = dir.readSync(); item; item = dir.readSync()) {
        assert(++visited <= 50000, 'Too many entries. Select a narrower app directory.')
        if (item.name.startsWith('.') || ignore.has(item.name.toLowerCase())) continue
        if (item.isSymbolicLink()) {
          skippedLinks++
          continue
        }
        const file = base ? base + '/' + item.name : item.name
        if (item.isDirectory()) {
          regular(join(folder, file), true)
          walk(file, depth + 1)
          continue
        }
        if (!item.isFile() || !accepts(item.name, platform)) continue
        relativeFile(file)
        const path = join(folder, file)
        if (lstatSync(path).nlink !== 1) {
          skippedLinks++
          continue
        }
        const bytes = readBounded(path, 2 * MiB)
        size += bytes.length
        assert(size <= 48 * MiB && entries.length < 6000, 'Select a smaller source directory')
        const entry = extract(file, bytes)
        const { u } = entry
        metrics +=
          u.components.length +
          u.screens.length +
          u.tokens.length +
          u.routes.length +
          u.navigatesTo.length +
          u.states.length
        refs += entry.references.size
        assert(metrics <= 40000 && refs <= 500000, 'Too many UI declarations')
        for (const name of [...u.screens, ...u.components]) {
          const list = symbols.get(name) ?? []
          list.push(file)
          symbols.set(name, list)
        }
        entries.push(entry)
        byFile.set(file, u)
      }
    } finally {
      dir.closeSync()
    }
  }
  walk('')
  assert(entries.length, 'No supported source files. Check the app folder and platform.')
  let edges = 0
  for (const { u, references, imports } of entries) {
    const candidates: string[] = []
    for (const path of imports) {
      const base = path.startsWith('/') ? path.slice(1) : posix.join(dirname(u.file), path)
      for (const suffix of [
        '',
        '.tsx',
        '.ts',
        '.js',
        '.jsx',
        '.vue',
        '.svelte',
        '.dart',
        '/index.tsx',
        '/index.ts',
        '/index.jsx',
        '/index.js',
      ]) {
        if (byFile.has(base + suffix)) {
          candidates.push(base + suffix)
          break
        }
      }
    }
    for (const ref of references) {
      const owners = symbols.get(ref)
      if (owners?.length === 1) candidates.push(owners[0])
    }
    u.dependencies = clean(candidates).filter((name) => name !== u.file)
    edges += u.dependencies.length
    assert(edges <= 60000, 'Too many source dependencies')
  }
  const files = entries.map((e) => e.u).sort((a, b) => a.file.localeCompare(b.file, 'en'))
  return {
    files,
    skippedLinks,
    bytes: size,
    digest: digest(JSON.stringify(files.map((u) => [u.file, u.hash]))),
  }
}

export function mapInventory(
  files: Unit[],
  project: Project,
  platform: Platform,
  bindings: Binding[],
): Mapped[] {
  const byFile = new Map(files.map((f) => [f.file, f]))
  const byName = new Map<string, Set<string>>()
  const tagged = new Map<string, string[]>()
  for (const unit of files) {
    for (const name of [
      basename(unit.file, extname(unit.file)),
      ...unit.screens,
      ...unit.components,
      ...unit.routes.map((r) => basename(r)),
    ]) {
      const k = normal(name)
      if (!k) continue
      if (!byName.has(k)) byName.set(k, new Set())
      byName.get(k)!.add(unit.file)
    }
    for (const state of unit.states) tagged.set(state, [...(tagged.get(state) ?? []), unit.file])
  }
  const keys = project.screens
    .filter((s) => (s.platforms ?? project.platforms).includes(platform))
    .flatMap((s) => s.states.map((st) => ({ screen: s, key: s.id + '/' + st.id })))
  const manual = new Map(bindings.map((item) => [item.key, item]))
  assert(manual.size === bindings.length, 'Duplicate state binding')
  const eligible = new Set(keys.map((s) => s.key))
  for (const b of bindings) assert(eligible.has(b.key), 'Unknown state or platform for binding: ' + b.key)
  const globals = files.filter((u) => u.tokens.length || /\b(?:theme|global|styles)\b/i.test(u.file))
  const sharedDigest = digest(JSON.stringify(globals.map((u) => [u.file, u.hash])))
  const cache = new Map<string, string>()
  let traversed = 0
  function closure(root: string) {
    let hash = cache.get(root)
    if (hash) return hash
    const seen = new Set<string>(),
      queue = [root]
    while (queue.length) {
      const file = queue.pop()!
      if (seen.has(file)) continue
      seen.add(file)
      const u = byFile.get(file)!
      traversed += u.dependencies.length + 1
      assert(traversed <= 2000000, 'Dependency graph too broad. Select a narrower source root.')
      queue.push(...u.dependencies)
    }
    hash = digest(JSON.stringify([...seen].sort().map((f) => [f, byFile.get(f)!.hash])))
    cache.set(root, hash)
    return hash
  }
  return keys.map(({ screen, key }): Mapped => {
    const binding = manual.get(key),
      annotations = tagged.get(key) ?? []
    const names = clean([screen.id, screen.name, screen.id.replace(screen.direction + '-', '')].map(normal))
    const candidates = annotations.length
      ? annotations
      : clean(names.flatMap((n) => [...(byName.get(n) ?? [])]))
    const file = binding?.file ?? (annotations.length === 1 ? annotations[0] : undefined)
    const row: Mapped = {
      key,
      tests: binding?.tests ?? [],
      candidates: candidates.slice(0, 8),
      missing: [],
      confidence: binding
        ? 'explicit'
        : file
          ? 'annotated'
          : annotations.length > 1
            ? 'possible'
            : candidates.length === 1
              ? 'likely'
              : candidates.length
                ? 'possible'
                : 'unmapped',
    }
    if (file) {
      const names = clean([file, ...(binding?.dependsOn ?? [])])
      row.file = file
      if (binding?.symbol) row.symbol = binding.symbol
      row.missing = names.filter((n) => !byFile.has(n))
      const entry = byFile.get(file)
      if (entry && binding?.symbol && ![...entry.components, ...entry.screens].includes(binding.symbol))
        row.missing.push(binding.symbol)
      if (!row.missing.length)
        row.signature = digest(JSON.stringify([sharedDigest, names.map(closure), row.symbol, row.tests]))
    }
    return row
  })
}
