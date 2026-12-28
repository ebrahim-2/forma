// Build the tour directly from the Pages sources. No server or npm install required.
import { readFileSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'

const site = join(import.meta.dirname, '..', 'site')
const output = resolve(process.argv[2] || '')
if (extname(output) !== '.html') throw Error('Usage: node scripts/site-offline.mjs ../Forma-tour.html')

const read = (name) => readFileSync(join(site, name), 'utf8')
const types = { '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
const licenses = new Set()
function embed(name) {
  const type = types[extname(name)]
  if (!type || !/^[\w.-]+$/.test(name)) throw Error('Unsupported site asset: ' + name)
  if (type === 'font/woff2') licenses.add(name.replace(/\.woff2$/, '-OFL.txt'))
  return 'data:' + type + ';base64,' + readFileSync(join(site, name)).toString('base64')
}

// Browsers block navigation to top-level data URLs. Object URLs let the same
// links open full-size screenshots. Without JS, the links download each PNG.
function enableScreenshots() {
  const urls = new Map()
  for (const link of document.querySelectorAll('a[download][href^="data:image/png;"]')) {
    const name = link.download
    if (!urls.has(name)) {
      const bytes = Uint8Array.from(atob(link.href.split(',')[1]), (c) => c.charCodeAt(0))
      urls.set(name, URL.createObjectURL(new Blob([bytes], { type: 'image/png' })))
    }
    link.href = urls.get(name)
    link.removeAttribute('download')
  }
}

const css = read('site.css').replace(/url\(["']?([\w.-]+)["']?\)/g, (_, name) => 'url(' + embed(name) + ')')
const js = read('site.js')
if (/<\/style/i.test(css) || /<\/script/i.test(js)) throw Error('Unexpected closing tag in inline assets')
const notices = [...licenses].map(read).join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const html = read('index.html')
  .replace(/<link rel="preload"[^>]*>/g, '')
  .replace('<link rel="stylesheet" href="site.css">', () => '<style>' + css + '</style>')
  .replace('<script src="site.js" defer></script>', '')
  .replaceAll('href="./"', 'href="#top"')
  .replace(/(src|href)="([\w.-]+\.(?:svg|png))"/g, (_, attr, name) => {
    const download = attr === 'href' && name.endsWith('.png') ? ' download="' + name + '"' : ''
    return attr + '="' + embed(name) + '"' + download
  })
  .replace('</main>', () => `<details class="wrap"><summary>Font licenses</summary>
    <p style="white-space:pre-wrap;overflow-wrap:anywhere">${notices}</p>
  </details></main>`)
  .replace('</body>', () => `<script>;(${enableScreenshots})()\n${js}\n</script></body>`)

if (/\b(?:src|href)="(?!data:|#|https:\/\/)/i.test(html)) throw Error('Unresolved relative URL in tour')
writeFileSync(output, html, { flag: 'wx' })
console.log('Wrote', output, Buffer.byteLength(html), 'bytes')
