import { join } from 'node:path'
import { artSpec, renderArt } from './illustration.ts'
import { digest, publishDirectory, writeFiles } from './store-history.ts'
import { json, type Item } from './assets-library.ts'
import type { Files } from './types.ts'

export { artSpec }

function proof(items: Item[]) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<title>Illustration proof · Forma</title><style>
body {margin:auto;max-width:980px;padding:64px 24px;font:16px/1.5 system-ui;background:#edeff3;color:#161a25}
main {display:grid;grid-template-columns:1fr 1fr;gap:20px}
a{color:inherit}figure{margin:0;border-radius:18px;padding:28px;background:white}
figure:nth-child(2){color:white;background:#151921}img{width:100%}figcaption{text-transform:capitalize}
</style><h1>Illustration proof</h1>
<main>${items.map((item) => `<figure><img src="illustrations/${item.path}" alt=""><figcaption><a href="illustrations/${item.path}">${item.theme} SVG</a></figcaption></figure>`).join('')}</main>
<p><a href="recipe.json">Editable recipe</a> · <a href="illustrations/forma-assets.json">Asset manifest</a></p></html>`
}

export function exportArt(value: unknown, out: string) {
  const spec = artSpec.parse(value)
  const files: Files = {}
  const items: Item[] = (['light', 'dark'] as const).map((theme) => {
    const path = spec.subject + '-' + theme + '.svg'
    const data = Buffer.from(renderArt(spec, theme))
    files[path] = data
    return {
      kind: 'illustration',
      theme,
      path,
      sha256: digest(data),
      width: 360,
      height: 244,
      subject: spec.description ?? spec.subject,
      source: spec.source ?? 'Forma original illustration · ' + spec.subject,
      license: spec.license ?? (spec.layers.length ? null : 'Apache-2.0'),
    }
  })
  files['forma-assets.json'] = json({ version: 1, items })
  publishDirectory(out, (stage) => {
    writeFiles(join(stage, 'illustrations'), files)
    writeFiles(stage, { 'recipe.json': json(spec), 'preview.html': Buffer.from(proof(items)) })
  })
  return {
    path: out,
    directory: join(out, 'illustrations'),
    previewPath: join(out, 'preview.html'),
    manifest: join(out, 'illustrations', 'forma-assets.json'),
    total: items.length,
    items,
  }
}
