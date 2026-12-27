import type { KitTokens } from './assets-kit.ts'
import type { Item } from './assets-library.ts'

const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
function sheet(theme: 'light' | 'dark', items: Item[], kit: KitTokens) {
  const { tokens, ratios } = kit[theme]
  const swatches = Object.entries(tokens)
    .map(([role, hex]) => `<div><i style="background:${hex}"></i>${role}<br>${hex}</div>`)
    .join('')
  function gallery(kind: Item['kind']) {
    const entries = items.filter((i) => i.theme === theme && i.kind === kind)
    if (!entries.length) return ''
    return `<div class="${kind}">${entries.map((i) => `<figure><img alt="" src="kit/${i.path}"><figcaption>${esc(i.subject!)}</figcaption></figure>`).join('')}</div>`
  }
  return `<section data-theme="${theme}">
 <header><img width="66" height="66" src="kit/${theme}/mark.svg" alt="Brand mark"><div><h2>${theme}</h2><p>Text ${ratios.textOnCanvas} · Muted ${ratios.mutedOnCanvas} · Accent ${ratios.accentOnCanvas}</p></div></header>
 <div class="swatches">${swatches}</div>
 ${gallery('illustration')}
 ${gallery('icon')}
 </section>`
}

export function proof(name: string, direction: string, items: Item[], kit: KitTokens) {
  const sample = /^[ -~]+$/.test(name) ? name : 'Aa 0123'
  const title = esc(name)
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'self' file: 'unsafe-inline'; font-src 'self' file:">
<title>${title} · Forma</title>
<link rel="stylesheet" href="kit/brand.css">
<style>
*{box-sizing:border-box} body,figure,h1,h2,p{margin:0}
body{font-family:system-ui,sans-serif;color:var(--forma-text);background:var(--forma-canvas);overflow-wrap:anywhere}
main{max-width:1330px;margin:auto}
.mast,header{display:flex;align-items:center;gap:16px}
.mast{justify-content:space-between;flex-wrap:wrap;padding:36px 4%}
h1{font:clamp(54px,7vw,90px)/1.1 var(--forma-font);color:var(--forma-accent)}
p,.swatches,figcaption{font:12px/1.55 ui-monospace,monospace;color:var(--forma-muted)}
h2{text-transform:capitalize;font-size:24px;font-weight:560;letter-spacing:-.04em}
.specimen{font:clamp(16px,2.5vw,30px)/1.25 var(--forma-font)}
article{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
section{background:var(--forma-canvas);color:var(--forma-text);padding:28px 6% 42px;border-top:1px solid var(--forma-muted)}
.swatches,.icon,.illustration{display:grid;gap:18px 8px;margin-top:30px}
.swatches,.icon{grid-template-columns:repeat(6,minmax(0,1fr))}
.swatches{font-size:11px}
i{display:block;height:44px;margin-bottom:6px;border:1px solid #8884}
.illustration{grid-template-columns:repeat(3,minmax(0,1fr))}
.illustration img{width:100%}
figure{text-align:center}
figcaption{font-size:11px}
footer{padding:24px 4%}
@media(max-width:1020px){article{display:block}.mast{padding-bottom:28px}section{padding:20px 4% 32px}}
@media(max-width:530px){.swatches,.icon{grid-template-columns:repeat(3,minmax(0,1fr))}.illustration{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style></head>
<body><main>
<div class="mast">
<div><p>${title} / ${esc(direction)} / ${kit.font.family}</p><h1>${esc(sample)}</h1></div>
<div class="specimen">ABCDEFGHIJKLMNOPQRSTUVWXYZ<br>abcdefghijklmnopqrstuvwxyz<br>0123456789 &amp; * ? ! # $ %<p>Display · Basic Latin · Tabular figures</p></div>
</div>
<article>${sheet('light', items, kit)}${sheet('dark', items, kit)}</article>
<footer><p>${items.length} files · ${items.filter((i) => !i.license).length} without a license declaration. Check source and license records in kit/forma-assets.json before distribution.</p></footer>
</main></body></html>`
}
