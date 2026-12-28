// Maintainer command. It never runs when a person searches or opens a project.
// node --import tsx scripts/google-fonts.ts [local-metadata.json local-tree.json]
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { z } from 'zod'

const metaUrl = 'https://fonts.google.com/metadata/fonts'
const treeUrl = 'https://api.github.com/repos/google/fonts/git/trees/main?recursive=1'
async function source(file: string | undefined, url: string) {
  if (file) return JSON.parse(readFileSync(file, 'utf8'))
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(120000) })
  if (!response.ok) throw Error('Google Fonts index fetch failed at ' + url)
  return response.json()
}
const oid = z.string().regex(/^[a-f0-9]{40}$/)
const tree = z.object({
  truncated: z.literal(false),
  sha: oid,
  tree: z.array(
    z.object({
      path: z.string(),
      mode: z.string(),
      type: z.string(),
      size: z.number().int().optional(),
      sha: oid,
    }),
  ),
})
const metadata = z.object({
  familyMetadataList: z.array(
    z.object({
      family: z.string().regex(/^[a-zA-Z0-9 -]{1,100}$/),
      category: z.string().max(40),
      popularity: z.number().int(),
      isOpenSource: z.boolean(),
      subsets: z.array(z.string().max(40)),
      fonts: z.record(z.string().regex(/^\d+i?$/), z.unknown()),
      axes: z.array(z.object({ tag: z.string(), min: z.number(), max: z.number() })),
    }),
  ),
})
const [families, repo] = await Promise.all([
  source(process.argv[2], metaUrl).then((data) => metadata.parse(data).familyMetadataList),
  source(process.argv[3], treeUrl).then((data) => tree.parse(data)),
])
type Row = (typeof repo.tree)[number]
type Pin = [name: string, sha: string, length: number]
type Face = [style: 'normal' | 'italic', weight: string, ...Pin]
type PinSet = [directory: string, documents: Pin[], faces: Face[]]
const byFolder = new Map<string, Row[]>()
for (const row of repo.tree) {
  if (!['100644', '100755'].includes(row.mode) || row.type !== 'blob' || !row.size) continue
  const hit = /^(ofl|ufl|apache)\/([a-z0-9]+)\/[a-zA-Z0-9_.,[\]-]+\.(ttf|txt)$/.exec(row.path)
  if (!hit) continue
  const entries = byFolder.get(hit[2]) ?? []
  entries.push(row)
  byFolder.set(hit[2], entries)
}
const pin = (row: Row): Pin => [row.path.split('/')[2], row.sha, row.size!]
const weights: Record<string, number> = {
  Thin: 100,
  ExtraLight: 200,
  UltraLight: 200,
  Light: 300,
  Regular: 400,
  Book: 400,
  Medium: 500,
  SemiBold: 600,
  DemiBold: 600,
  Bold: 700,
  ExtraBold: 800,
  Black: 900,
  Heavy: 900,
}
const pins: Record<string, PinSet> = Object.create(null)
const menu: unknown[][] = []
function matches(f: (typeof families)[number]) {
  const rows = byFolder.get(f.family.toLowerCase().replace(/[ -]/g, '')) ?? []
  const files = rows.filter((r) => r.path.endsWith('.ttf'))
  const docs = rows.filter((r) =>
    /\/(?:OFL|LICEN[CS]E|UFL|COPYRIGHT|AUTHORS|TRADEMARKS|NOTICE)\.txt$/.test(r.path),
  )
  if (!f.isOpenSource || !files.length || !docs.some((r) => /\/(?:OFL|LICEN[CS]E|UFL)\.txt$/.test(r.path)))
    return
  const directory = files[0].path.split('/').slice(0, 2).join('/')
  if ([...files, ...docs].some((r) => !r.path.startsWith(directory + '/'))) throw Error('Ambiguous directory')
  const declared = Object.keys(f.fonts)
  const axis = f.axes.find((a) => a.tag === 'wght')
  const variable = files.some((r) => r.path.includes('wght'))
  const assets: Face[] = []
  for (const file of files) {
    if (variable !== file.path.includes('wght')) continue
    const name = pin(file)[0]
      .split('[')[0]
      .replace(/\.ttf$/, '')
    const style = /(Italic|Oblique|it28P)$/.test(name) || f.family === 'Molle' ? 'italic' : 'normal'
    const styles = declared.filter((n) => n.endsWith('i') === (style === 'italic')).map((n) => parseInt(n))
    if (!styles.length) continue
    const text = name
      .replace(/(Italic|Oblique)$/, '')
      .replace(/^GFSNeohellenicBold$/, 'Bold')
      .split('-')
      .at(-1)!
    const weight = weights[text] ?? 400
    if (!variable && !styles.includes(weight)) continue
    const [min, max] = variable
      ? [axis?.min ?? Math.min(...styles), axis?.max ?? Math.max(...styles)]
      : [weight, weight]
    if (file.size! > 24 * 1024 * 1024) return
    assets.push([style, min === max ? String(min) : min + ' ' + max, ...pin(file)])
  }
  for (const k of declared) {
    if (
      !assets.some(
        ([style, weight]) =>
          k.endsWith('i') === (style === 'italic') &&
          (weight === String(parseInt(k)) || weight.includes(' ')),
      )
    )
      throw Error('Unmatched ' + f.family + ' ' + k)
  }
  const license = directory.startsWith('ofl/')
    ? 'OFL-1.1'
    : directory.startsWith('ufl/')
      ? 'UFL-1.0'
      : 'Apache-2.0'
  const local = { 'Noto Kufi Arabic': 'kufi', 'Noto Sans Arabic': 'sans' }[f.family]
  if (local) {
    for (const [file, sha] of [
      [local + '.ttf', assets[0][3]],
      [local + '-OFL.txt', docs.find((r) => r.path.endsWith('OFL.txt'))!.sha],
    ]) {
      const data = readFileSync(new URL('../fonts/' + file, import.meta.url))
      const actual = createHash('sha1')
        .update('blob ' + data.length + '\0')
        .update(data)
        .digest('hex')
      if (actual !== sha) throw Error('Review bundled font update for ' + file)
    }
  }
  const familyWeights = [...new Set(declared.map((k) => parseInt(k)))].sort((a, b) => a - b)
  menu.push([
    f.family,
    f.category,
    f.subsets.filter((s) => s !== 'menu'),
    familyWeights,
    !!axis,
    assets.some((a) => a[0] === 'italic'),
    !!local,
    license,
    f.popularity,
    assets.some((a) => a[4] > 8 * 1024 * 1024),
  ])
  pins[f.family] = [directory, docs.map(pin), assets]
  return true
}
for (const family of families) if (!matches(family)) console.log('Skipped ' + family.family)
if (menu.length < 1800 || Object.keys(pins).length !== menu.length) throw Error('Incomplete catalogue')
const members = menu.map((row) => JSON.stringify(row)).join(',\n')
const data = Object.entries(pins)
  .map(([key, value]) => JSON.stringify(key) + ':' + JSON.stringify(value))
  .join(',\n')
writeFileSync(
  new URL('../fonts/google-index.json', import.meta.url),
  '{"revision":"' + repo.sha + '","families":{\n' + data + '\n}}\n',
)
writeFileSync(
  new URL('../src/google-font-catalog.ts', import.meta.url),
  `// Generated by scripts/google-fonts.ts from Google Fonts metadata and google/fonts.
// Only the small searchable index ships in the WebView. Remote file pins stay in Node.
export type GoogleFamily = {
 family:string
 category:string
 subsets:string[]
 weights:number[]
 variable:boolean
 italic:boolean
 bundled:boolean
 license:string
 popularity:number
 large:boolean
}
type FamilyRow=[string,string,string[],number[],boolean,boolean,boolean,string,number,boolean]
const entries:FamilyRow[]=[
${members}
]
export const googleFonts:GoogleFamily[]=entries.map(([family,category,subsets,weights,variable,italic,bundled,license,popularity,large])=>({family,category,subsets,weights,variable,italic,bundled,license,popularity,large}))
`,
)
console.log('Indexed ' + menu.length + ' families at google/fonts ' + repo.sha)
