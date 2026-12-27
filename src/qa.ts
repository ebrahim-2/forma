import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { release } from 'node:os'
import axe from 'axe-core'
import { compile, documentFor, resolveTarget, type Bundle } from './render.ts'
import { changes, graphFindings, hash, signatures } from './qa-graph.ts'
import { compare, atomic } from './qa-images.ts'
import { launch, createPage, inspectLayout, testFocus, testSteps, runtimeErrors } from './qa-browser.ts'
import type { Source, Target } from './types.ts'

export type Finding = { code: string; message: string; selector?: string; key?: string }
export type QAResult = {
  key: string
  target: Target
  status: 'passed' | 'failed'
  screenshot?: string
  cached: boolean
  findings: Finding[]
  diff?: string
  pixels?: number
  group?: string
}
type Options = { baseline?: Source; force?: boolean; selective?: boolean; [k: string]: unknown }
type Worker = Awaited<ReturnType<typeof createPage>>
type Scene = { source: Source; bundle: Bundle; signatures: Map<string, string> }
const toolVersion = hash(
  ['render.ts', 'qa-runtime.ts', 'qa-browser.ts', 'qa-graph.ts', 'qa.ts']
    .map((f) => hash(readFileSync(new URL(f, import.meta.url))))
    .join(''),
)

async function scene(source: Source): Promise<Scene> {
  const bundle = await compile(source)
  return { source, bundle, signatures: signatures(source, bundle,true) }
}

function cachedResult(path: string, target: Target): QAResult | undefined {
  try {
    const meta = JSON.parse(readFileSync(path + '.json', 'utf8'))
    const screenshot = path + '.png'
    if (meta.checksum === hash(readFileSync(screenshot)) && Array.isArray(meta.findings)) {
      return {
        target,
        key: target.key,
        screenshot,
        cached: true,
        findings: meta.findings,
        status: meta.findings.length ? 'failed' : 'passed',
      }
    }
  } catch {
    /* No cache or incomplete write. Rebuild the snapshot. */
  }
}

async function capture(worker: Worker, scene: Scene, target: Required<Target>, path: string) {
  const { state } = resolveTarget(scene.source, target)
  const page = await worker.load(
    documentFor(scene.source, target, scene.bundle),
    target.width,
    target.height,
    target.theme,
  )
  const png = await page.screenshot({ type: 'png', animations: 'disabled', caret: 'hide', timeout: 5000 })
  atomic(path + '.png', png)
  const findings = [
    ...(await inspectLayout(page)),
    ...(await testFocus(page)),
    ...(await testSteps(page, state)),
    ...(await runtimeErrors(page, worker.errors)),
  ]
  atomic(path + '.json', JSON.stringify({ checksum: hash(png), findings }))
  return {
    target,
    key: target.key,
    status: findings.length ? 'failed' : 'passed',
    cached: false,
    findings,
    screenshot: path + '.png',
  } as QAResult
}

export async function check(source: Source, targets: Target[], directory: string, options: Options = {}) {
  const dir = resolve(directory)
  mkdirSync(dir, { recursive: true })
  if (options.baseline && source.project.id !== options.baseline.project.id)
    throw Error('Use a baseline from the same project.')
  const [current, base] = await Promise.all([
    scene(source),
    options.baseline ? scene(options.baseline) : undefined,
  ])
  const { affected, removed } = changes(base?.signatures ?? new Map(), current.signatures)
  const changed = new Set(affected)
  const requested = (targets.length ? targets : [...current.signatures.keys()].map((key) => ({ key }))).map(
    (t) => resolveTarget(source, t).target,
  )
  const findings = graphFindings(source.project)
  const browser = await launch()
  const renderer = [
    'chromium',
    browser.version(),
    process.platform,
    process.arch,
    release(),
    axe.version,
    toolVersion.slice(0, 12),
  ].join('/')
  const cases: QAResult[] = new Array(requested.length)
  const selective = !!base && options.selective !== false
  let cursor = 0
  async function run() {
    let worker: Worker | undefined
    async function get(s: Scene, target: Required<Target>, force: boolean): Promise<QAResult> {
      const path = join(dir, hash(JSON.stringify([renderer, s.signatures.get(target.key), target])))
      if (!force) {
        const cached = cachedResult(path, target)
        if (cached) return cached
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        worker ??= await createPage(browser)
        return await Promise.race([
          capture(worker, s, target, path),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(Error('Preview check timed out.')), 18000)
          }),
        ])
      } catch (error) {
        if (worker) await worker.close().catch(() => {})
        worker = undefined
        return {
          target,
          key: target.key,
          status: 'failed',
          findings: [{ code: 'render-error', message: String(error).slice(0, 1000) }],
          cached: false,
        }
      } finally {
        clearTimeout(timer)
      }
    }
    try {
      while (cursor < requested.length) {
        const i = cursor++,
          target = requested[i]
        const affected = !selective || changed.has(target.key)
        // Even on selective runs, missing cache entries must be checked and
        // existing failures kept. Never turn an unrendered state into a pass.
        const result = await get(current, target, !!options.force && affected)
        if (base?.signatures.has(target.key) && affected) {
          const old = await get(base, target, false)
          if (!old.screenshot)
            result.findings.push({
              code: 'baseline-error',
              message: 'Previous revision failed to render. ' + (old.findings[0]?.message ?? ''),
            })
          else if (result.screenshot) {
            try {
              Object.assign(result, compare(old.screenshot, result.screenshot, dir))
            } catch (e) {
              result.findings.push({ code: 'comparison-error', message: String(e) })
            }
          }
        }
        if (result.findings.length) result.status = 'failed'
        cases[i] = result
      }
    } finally {
      if (worker) await worker.close().catch(() => {})
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(3, requested.length) }, () => run()))
  } finally {
    await browser.close()
  }
  const byGroup = new Map<string, string[]>()
  for (const row of cases) {
    findings.push(...row.findings.map((f) => ({ ...f, key: row.key })))
    if (row.group) {
      const items = byGroup.get(row.group) ?? []
      items.push(row.key)
      byGroup.set(row.group, items)
    }
  }
  return {
    ok: cases.length > 0 && findings.length === 0,
    renderer,
    cases,
    findings,
    affected,
    removed,
    groups: [...byGroup].map(([id, keys]) => ({ id, keys })),
    rendered: cases.filter((c) => !c.cached).length,
    cached: cases.filter((c) => c.cached).length,
  }
}
