import { join } from 'node:path'
import {
  families,
  iconSvg,
  searchIcons,
  type IconFamily,
  type IconPack,
  type IconPick,
  type IconRecipe,
} from './icon-catalog.ts'
import { iconCredit, readIconPack } from './icon-packs.ts'
import { json, type Item } from './assets-library.ts'
import { digest, publishDirectory, writeFiles } from './store-history.ts'
import type { Files } from './types.ts'

type Search = { family?: IconFamily; query?: string; offset?: number; limit?: number }

export function findIcons({ family, query = '', offset = 0, limit = 24 }: Search) {
  const results = (family ? [family] : families).map((id) => {
    const { source, license } = iconCredit(id)
    return { id, source, license, names: searchIcons(readIconPack(id), query) }
  })
  // Interleave ranked matches so one large family cannot fill the first page.
  const icons: { family: IconFamily; name: string; icon: string }[] = []
  const total = results.reduce((count, row) => count + row.names.length, 0)
  let position = 0
  for (let rank = 0; position < total && icons.length < limit; rank++) {
    for (const { id, names } of results) {
      const name = names[rank]
      if (name === undefined) continue
      position++
      if (position <= offset) continue
      icons.push({ family: id, name, icon: id + ':' + name })
      if (icons.length === limit) break
    }
  }
  return {
    query,
    families: results.map(({ names, ...info }) => ({ ...info, total: names.length })),
    total,
    offset,
    limit,
    icons,
    nextOffset: offset + limit < total ? offset + limit : null,
  }
}

type FamilyAssets = { pack: IconPack; credit: ReturnType<typeof iconCredit> }
function lookup(pick: IconPick, packs: Map<IconFamily, FamilyAssets>) {
  if (!('icon' in pick)) {
    return { subject: pick.id, source: pick.source, license: pick.license ?? null, pack: undefined }
  }
  const [prefix] = pick.icon.split(':')
  const family = families.find((f) => f === prefix)
  if (!family) throw Error('Unknown icon family ' + prefix)
  let assets = packs.get(family)
  if (!assets) {
    assets = { pack: readIconPack(family), credit: iconCredit(family) }
    packs.set(family, assets)
  }
  const {
    pack,
    credit: { source, license },
  } = assets
  return { subject: pick.icon, source, license, pack }
}

export function renderIcons(recipe: IconRecipe, out?: string) {
  const packs = new Map<IconFamily, FamilyAssets>()
  const { icons: picks, ...settings } = recipe
  const size = settings.size ?? 24
  const ids = new Set<string>()
  const rendered = picks.map((pick) => {
    if (ids.has(pick.id)) throw Error('Duplicate icon ID ' + pick.id)
    ids.add(pick.id)
    const { pack, ...origin } = lookup(pick, packs)
    const svg = iconSvg(pick, pack, settings)
    const item: Item = {
      ...origin,
      path: pick.id + '.svg',
      kind: 'icon',
      width: size,
      height: size,
      sha256: digest(svg),
    }
    return { id: pick.id, svg, item }
  })
  const summary = {
    total: rendered.length,
    missingLicense: rendered.filter(({ item }) => !item.license).length,
  }
  const notices = Array.from(packs, ([family, { credit }]) => ({
    path: 'NOTICE-' + family + '.txt',
    text: credit.notice,
  }))
  if (!out) {
    return {
      ...summary,
      icons: rendered.map(({ id, svg, item }) => ({ id, svg, ...item })),
      notices,
    }
  }
  const items = rendered.map((r) => r.item)
  const files: Files = {
    'recipe.json': json(recipe),
    'forma-assets.json': json({ version: 1, items }),
  }
  for (const { svg, item } of rendered) files[item.path] = Buffer.from(svg)
  for (const { path, text } of notices) files[path] = Buffer.from(text)
  publishDirectory(out, (stage) => {
    writeFiles(join(stage, 'icons'), files)
    writeFiles(stage, { 'preview.html': Buffer.from(preview(items, size)) })
  })
  return {
    ...summary,
    path: out,
    directory: join(out, 'icons'),
    manifest: join(out, 'icons', 'forma-assets.json'),
    previewPath: join(out, 'preview.html'),
    icons: rendered.map(({ id, item }) => ({ id, ...item })),
    notices: notices.map((n) => n.path),
  }
}

// Only validated filenames and qualified icon names appear in the page.
// User-supplied attribution is preserved verbatim in the JSON manifest.
function preview(items: Item[], size: number) {
  const tiles = items.map(({ path, subject }) => {
    const icon = `<img width="${size}" height="${size}" src="icons/${path}" alt="">`
    return `<figure><div><span>${icon}</span><span>${icon}</span></div>
<figcaption>${path}<small>${subject}</small></figcaption></figure>`
  })
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>Icon set · Forma</title>
<style>
*{box-sizing:border-box}body{margin:auto;padding:36px 5%;max-width:1280px;
background:#f6f6f3;color:#17191b;font:15px/1.5 system-ui,sans-serif}
header{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
h1,figure{margin:0}h1{font-size:26px;letter-spacing:-.025em}
main{margin:24px 0;display:grid;gap:18px;grid-template-columns:repeat(auto-fill,minmax(min(235px,100%),1fr))}
div{display:grid;grid-template-columns:1fr 1fr;border:1px solid #deded9;border-radius:10px;overflow:hidden}
span{display:grid;place-items:center;background:#fff;min-height:${Math.max(108, size + 24)}px}
span+span{background:#17191b}figcaption{padding:10px 2px;overflow-wrap:anywhere;font-weight:550}
small{display:block;font:13px/1.6 ui-monospace,monospace}p,small,footer{color:#535963}
footer{border-top:1px solid #deded9;padding-block:18px;font-size:14px}
</style></head><body>
<header><h1>Forma icons</h1><p>${items.length} ${
    items.length === 1 ? 'icon' : 'icons'
  } · ${size} px · Light and dark backgrounds</p></header>
<main>${tiles.join('\n')}</main>
<footer>Copy the icons folder into your project with its notices. See <a href="icons/forma-assets.json">sources</a> and <a href="icons/recipe.json">recipe</a>.</footer>
</body></html>\n`
}
