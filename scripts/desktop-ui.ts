import { googleFonts } from '../src/google-font-catalog.ts'
import { families } from '../src/icon-catalog.ts'
import { iconPackDocument } from '../src/icon-packs.ts'
import { build } from 'esbuild'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const base = fileURLToPath(new URL('..', import.meta.url))
const dist = join(base, 'dist')
mkdirSync(dist, { recursive: true })
await build({
  entryPoints: [join(base, 'ui/main.tsx'), join(base, 'src/media-video.ts')],
  entryNames: '[name]',
  format: 'esm',
  bundle: true,
  outdir: dist,
  target: 'safari16',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
  loader: { '.woff2': 'dataurl' },
  legalComments: 'eof',
})
writeFileSync(join(dist, 'google-fonts.json'), JSON.stringify(googleFonts))
for (const face of ['sans', 'kufi'])
  copyFileSync(join(base, 'fonts', face + '.ttf'), join(dist, 'type-' + face + '.ttf'))
for (const family of families)
  writeFileSync(join(dist, 'icons-' + family + '.json'), iconPackDocument(family))
copyFileSync(join(base, 'ui/mark.svg'), join(dist, 'mark.svg'))
writeFileSync(
  join(dist, 'index.html'),
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Forma</title><link rel="stylesheet" href="/main.css"><script defer src="/main.js"></script>
</head><body><div id="root"></div></body></html>`,
)
