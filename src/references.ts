import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs'
import { basename } from 'node:path'
import type { PNG } from 'pngjs'
import { z } from 'zod'
import type { Store } from './store.ts'
import type { Source, Target } from './types.ts'
import { revision, slug, targetSchema } from './validate.ts'
import { contribution } from './work-journal.ts'

const supplied = z.strictObject({
  product: z.string().trim().min(1).max(160),
  image: z
    .string()
    .min(1)
    .max(2048)
    .regex(/\.png$/i),
  url: z
    .string()
    .max(700)
    .url()
    .refine((s) => {
      if (!URL.canParse(s)) return false
      const url = new URL(s)
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
    }, 'Expected an HTTP(S) attribution URL without credentials')
    .optional(),
  notes: z.string().trim().min(1).max(1000),
  tradeoff: z.string().trim().min(1).max(800).optional(),
})
const input = { id: slug, revision, ...targetSchema.shape, sources: z.array(supplied).min(1).max(12) }
export const referenceOps = {
  references: [
    'Compare a design preview with local reference PNGs and draft a research contribution. URLs are attribution only.',
    input,
  ],
} as const

const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const ratio = (n: number) => Math.round(n * 10000) / 10000
const pct = (n: number) => Math.round(n * 1000) / 10 + '%'
function localPng(file: string) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.nlink !== 1 || stat.size < 33 || stat.size > 16 * 1024 * 1024)
      throw Error('Expected a local regular PNG under 16 MiB')
    const bytes = Buffer.alloc(stat.size + 1)
    let read = 0
    while (read < bytes.length) {
      const n = readSync(fd, bytes, read, bytes.length - read, null)
      if (!n) break
      read += n
    }
    if (read !== stat.size) throw Error('Reference changed while reading')
    return bytes.subarray(0, read)
  } finally {
    closeSync(fd)
  }
}

const size = 96
const regions = [
  'top left',
  'top center',
  'top right',
  'middle left',
  'center',
  'middle right',
  'bottom left',
  'bottom center',
  'bottom right',
]
type Color = { count: number; r: number; g: number; b: number }
function hex(c: Color) {
  return (
    '#' +
    [c.r, c.g, c.b]
      .map((v) =>
        Math.round(v / c.count)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

// Average all pixels in normalized cells. The edge grid and the source
// palette are measured separately so recoloring and rearranging can be examined independently.
export function measure(png: PNG, sha256: string) {
  const { width, height, data } = png
  const palette = new Map<number, Color>()
  const grid = new Float64Array(size * size * 3)
  const counts = new Uint32Array(size * size)
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * size) / height) * size
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const alpha = data[i + 3] / 255
      const r = 255 - (255 - data[i]) * alpha,
        g = 255 - (255 - data[i + 1]) * alpha,
        b = 255 - (255 - data[i + 2]) * alpha
      const cell = row + Math.floor((x * size) / width)
      counts[cell]++
      grid[cell * 3] += r
      grid[cell * 3 + 1] += g
      grid[cell * 3 + 2] += b
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
      let bucket = palette.get(key)
      if (!bucket) {
        bucket = { count: 0, r: 0, g: 0, b: 0 }
        palette.set(key, bucket)
      }
      bucket.count++
      bucket.r += r
      bucket.g += g
      bucket.b += b
    }
  }
  for (let i = 0; i < grid.length; i++) grid[i] /= counts[Math.floor(i / 3)]
  const change = (a: number, b: number) =>
    Math.max(...[0, 1, 2].map((k) => Math.abs(grid[a * 3 + k] - grid[b * 3 + k])))
  const density = new Array<number>(144).fill(0)
  const areas = regions.map((name) => ({ name, edges: 0, r: 0, g: 0, b: 0, count: 0 }))
  let edges = 0
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const region = areas[Math.floor(y / 32) * 3 + Math.floor(x / 32)]
      region.count++
      region.r += grid[i * 3]
      region.g += grid[i * 3 + 1]
      region.b += grid[i * 3 + 2]
      if ((x + 1 < size && change(i, i + 1) >= 24) || (y + 1 < size && change(i, i + size) >= 24)) {
        edges++
        region.edges++
        density[Math.floor(y / 8) * 12 + Math.floor(x / 8)]++
      }
    }
  const mass = (accent: boolean) => {
    const colors = new Map<number, number>()
    let total = 0
    for (const [k, c] of palette) {
      if (accent && Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 32 * c.count) continue
      colors.set(k, c.count)
      total += c.count
    }
    if (total < width * height * 0.01) return null
    for (const [k, n] of colors) colors.set(k, n / total)
    return colors
  }
  const highlights = areas
    .filter((a) => a.edges > 0)
    .sort((a, b) => b.edges - a.edges)
    .slice(0, 3)
    .map((a) => ({ name: a.name, meanColor: hex(a), edgeShare: ratio(a.edges / edges) }))
  return {
    view: {
      width,
      height,
      sha256,
      palette: [...palette.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, 6)
        .map((c) => ({ color: hex(c), share: ratio(c.count / (width * height)) })),
      edgeDensity: ratio(edges / (size * size)),
      dominantRegions: highlights,
    },
    pixels: digest(data),
    colors: mass(false)!,
    accents: mass(true),
    grid,
    layout: edges >= 12 ? new Map(density.map((n, i) => [i, n / edges])) : null,
  }
}

type Measurement = ReturnType<typeof measure>
function overlap(a: Map<number, number> | null, b: Map<number, number> | null) {
  if (!a || !b) return null
  let result = 0
  for (const [k, v] of a) result += Math.min(v, b.get(k) ?? 0)
  return ratio(result)
}

export function compare(design: Measurement, other: Measurement) {
  const a = design.view,
    b = other.view
  const samePixels = a.width === b.width && a.height === b.height && design.pixels === other.pixels
  const similarAspect = Math.abs(Math.log(a.width / a.height / (b.width / b.height))) < Math.log(1.15)
  const paletteOverlap = overlap(design.colors, other.colors)!
  const accentOverlap = overlap(design.accents, other.accents)
  const compositionOverlap = overlap(design.layout, other.layout)
  const meanChannelDelta = ratio(
    design.grid.reduce((sum, v, i) => sum + Math.abs(v - other.grid[i]), 0) / design.grid.length,
  )
  const dominantA = a.dominantRegions[0]?.name,
    dominantB = b.dominantRegions[0]?.name
  const evidence = [
    samePixels
      ? 'All decoded pixels and dimensions match.'
      : 'Shared color-bin mass is ' + pct(paletteOverlap) + '.',
    'Edge density is ' +
      pct(a.edgeDensity) +
      ' in the design and ' +
      pct(b.edgeDensity) +
      ' in the supplied image.',
    compositionOverlap === null
      ? 'Too few edges for a composition comparison.'
      : 'Edge-location overlap is ' +
        pct(compositionOverlap) +
        '. The densest regions are ' +
        dominantA +
        ' and ' +
        dominantB +
        ' respectively.',
    ...(!similarAspect
      ? ['Aspect ratios differ substantially. Compare matched crops before interpreting placement.']
      : []),
  ]
  const next = samePixels
    ? 'Confirm this is the intended reference. If it is external, develop an independent layout from the task constraints.'
    : !similarAspect
      ? 'Match viewport and crop, then test whether information priority still differs.'
      : compositionOverlap === null
        ? 'Use a populated state with visible hierarchy and interactions.'
        : compositionOverlap >= 0.78 && meanChannelDelta < 12
          ? 'Inspect repeated landmarks, imagery and spacing side by side. Try a different information order and recovery path.'
          : compositionOverlap >= 0.78
            ? 'Test a different interaction model before relying on styling differences to distinguish the design.'
            : 'Compare the first decision and recovery path directly. Different edge locations alone cannot establish originality.'
  return {
    samePixels,
    similarAspect,
    paletteOverlap,
    accentOverlap,
    compositionOverlap,
    meanChannelDelta,
    evidence,
    next,
  }
}

async function preview(source: Source, input: Target) {
  const { render, resolveTarget } = await import('./render.ts')
  const { launch, createPage, runtimeErrors } = await import('./qa-browser.ts')
  const { target } = resolveTarget(source, input)
  const html = await render(source, target)
  const browser = await launch()
  let timer: ReturnType<typeof setTimeout> | undefined
  async function run() {
    const worker = await createPage(browser)
    const page = await worker.load(html, target.width, target.height, target.theme)
    const bytes = await page.screenshot({ type: 'png', animations: 'disabled', caret: 'hide', timeout: 5000 })
    const errors = await runtimeErrors(page, worker.errors)
    const observed = await page.evaluate(() => document.documentElement.dataset.formaReady)
    if (observed !== target.key || errors.length)
      throw Error(errors[0]?.message || 'Preview changed state during capture')
    return { target, bytes }
  }
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error('Reference preview timed out')), 18000)
      }),
    ])
  } finally {
    clearTimeout(timer)
    await browser.close()
  }
}

export async function measureReferences(
  sources: z.infer<typeof supplied>[],
  access: (s: string) => string,
) {
  const { PNG } = await import('pngjs')
  let total = 0
  return sources.map(({ image, ...metadata }) => {
    const path = access(image)
    const bytes = localPng(path)
    if (
      bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      bytes.toString('ascii', 12, 16) !== 'IHDR' ||
      bytes[28] !== 0
    )
      throw Error('Expected a non-interlaced PNG')
    const width = bytes.readUInt32BE(16),
      height = bytes.readUInt32BE(20)
    if (
      Math.min(width, height) < size ||
      Math.max(width, height) > 10000 ||
      width * height > 12_000_000 ||
      (total += width * height) > 48_000_000
    )
      throw Error(
        'PNG must be at least 96px on each side, at most 12 megapixels each and 48 megapixels in total',
      )
    return {
      metadata: { ...metadata, file: basename(path) },
      measurement: measure(PNG.sync.read(bytes), digest(bytes)),
    }
  })
}

export async function referenceOperation(
  store: Store,
  op: string,
  a: unknown,
  access: (s: string) => string,
) {
  if (op !== 'references') throw Error('Unknown reference operation')
  const { id, revision, sources, ...view } = z.strictObject(input).parse(a)
  const source = store.source(id, revision)
  const { PNG } = await import('pngjs')
  const references = await measureReferences(sources, access)
  const { target, bytes } = await preview(source, view)
  const design = measure(PNG.sync.read(bytes), digest(bytes))
  const comparisons = references.map(({ metadata, measurement }) => ({
    supplied: metadata,
    reference: measurement.view,
    ...compare(design, measurement),
  }))
  const suggestedContribution = contribution.parse({
    kind: 'research',
    summary:
      'Local visual comparison of ' +
      id +
      ' ' +
      target.key +
      ' at ' +
      revision +
      ' (' +
      [target.width + '×' + target.height, target.locale, target.theme, target.fontScale + '× text'].join(
        ', ',
      ) +
      ') with ' +
      references.length +
      (references.length === 1 ? ' supplied image.' : ' supplied images.') +
      ' Product labels and URLs are unverified. Preview SHA-256 ' +
      design.view.sha256,
    sources: comparisons.map(({ supplied: s, reference, evidence, next }) => ({
      product: s.product,
      kind: 'observation',
      source:
        'Local PNG ' +
        s.file +
        ' SHA-256 ' +
        reference.sha256 +
        (s.url ? ' · Supplied URL, unverified · ' + s.url : ''),
      finding: evidence.join(' '),
      tradeoff: s.tradeoff ? 'Supplied hypothesis to test · ' + s.tradeoff : next,
    })),
    opportunities: [...new Set(comparisons.map((c) => c.next))],
  })
  return {
    version: 1,
    id,
    revision,
    target,
    design: design.view,
    comparisons,
    suggestedContribution,
    limitations: [
      'Only the supplied PNG pixels and the local preview were measured. Product labels, notes, tradeoffs and URLs came from the caller. No URL was opened.',
      'Similar colors and edges may reflect conventions, common content or framing. A single screen cannot establish copying, originality, ease of use or interaction quality.',
      'Review provenance, compare the same task and failure state, and edit the draft before explicitly submitting it.',
    ],
  }
}
