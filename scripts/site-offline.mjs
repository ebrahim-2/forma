// Build the tour directly from the Pages sources. No server or npm install required.
import { readFileSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'

const site = join(import.meta.dirname, '..', 'site')
const output = resolve(process.argv[2] || '')
if (extname(output) !== '.html') throw Error('Usage: node scripts/site-offline.mjs ../Forma-tour.html')

const read = (name) => readFileSync(join(site, name), 'utf8')
const types = { '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const licenses = new Set()
function embed(name) {
  const type = types[extname(name)]
  if (!type || !/^[\w.-]+$/.test(name)) throw Error('Unsupported site asset: ' + name)
  if (type === 'font/woff2') licenses.add(name.replace(/\.woff2$/, '-OFL.txt'))
  return 'data:' + type + ';base64,' + readFileSync(join(site, name)).toString('base64')
}

// The first gallery image is already embedded in <img>. Both links reuse it.
// The remaining pictures live only in their download links. Browsers block
// navigating directly to data URLs, so enable full-size previews via blobs.
function enableScreenshots() {
  const urls = new Map()
  for (const link of document.querySelectorAll(
    'a[href="#offline-board"], a[download][href^="data:image/"]',
  )) {
    const name = link.download || 'board'
    if (!urls.has(name)) {
      const src = link.download ? link.href : document.querySelector('#offline-board').src
      const [header, base64] = src.split(',')
      const type = header.slice(5, header.indexOf(';'))
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      urls.set(name, URL.createObjectURL(new Blob([bytes], { type })))
    }
    link.href = urls.get(name)
    link.removeAttribute('download')
  }
}

const css = read('site.css').replace(
  /url\(\s*["']?([\w.-]+)["']?\s*\)/g,
  (_, name) => 'url(' + embed(name) + ')',
)
const js = read('studies.js') + '\n' + read('site.js')
if (/<\/style/i.test(css) || /<\/script/i.test(js)) throw Error('Unexpected closing tag in inline assets')
const notices = [...licenses].map(read).join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const source = read('index.html')
const board = source.match(/<img\b[^>]*\bsrc="([\w.-]+\.(?:png|webp))"/)?.[1]
if (!board) throw Error('Missing gallery screenshot')
const html = source
  .replace(/<link rel="preload"[^>]*>/g, '')
  .replace('<link rel="stylesheet" href="site.css">', () => '<style>' + css + '</style>')
  .replace('<script src="studies.js" defer></script>', '')
  .replace('<script src="site.js" defer></script>', '')
  .replaceAll('href="./"', 'href="#top"')
  .replace(/(src|href)="([\w.-]+\.(?:svg|png|webp))"/g, (_, attr, name) => {
    if (name === board)
      return attr === 'href' ? 'href="#offline-board"' : 'id="offline-board" src="' + embed(name) + '"'
    const download = attr === 'href' && /\.(png|webp)$/.test(name) ? ' download="' + name + '"' : ''
    return attr + '="' + embed(name) + '"' + download
  })
  .replace(
    '</head>',
    `<noscript><style>
    #offline-board:target { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none;
      object-fit: contain; z-index: 1000; background: #191923; }
    #offline-close { display: none; }
    body:has(#offline-board:target) #offline-close { display: block; position: fixed; top: 1rem; right: 1rem;
      z-index: 1001; background: white; color: #191923; padding: .6rem 1rem; border-radius: .5rem; }
  </style></noscript></head>`,
  )
  .replace('</body>', '<noscript><a href="#tour" id="offline-close">Back to tour</a></noscript></body>')
  .replace(
    '</main>',
    () => `<details class="wrap"><summary>Font licenses</summary>
    <p style="white-space:pre-wrap;overflow-wrap:anywhere">${notices}</p>
  </details></main>`,
  )
  .replace('</body>', () => `<script>;(${enableScreenshots})();\n${js}\n</script></body>`)

if (/\b(?:src|href)="(?!data:|#|https:\/\/)/i.test(html)) throw Error('Unresolved relative URL in tour')
writeFileSync(output, html, { flag: 'wx' })
console.log('Wrote', output, Buffer.byteLength(html), 'bytes')
