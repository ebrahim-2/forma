import { randomBytes } from 'node:crypto'
import { compile, documentFor } from './render.ts'
import type { Source, Target } from './types.ts'
import type { StudyRequest } from './studies.ts'

const cap = 32 * 1024 * 1024
type Frame = { label: string; views: string[] }
const safe = (data: unknown) => JSON.stringify(data).replaceAll('<', '\\u003c')

// Compile while each study is still in the renderer's small bundle cache.
// A failed or oversized optional export must leave the static evidence usable.
export function playBoard(spec: StudyRequest['spec'], target: Required<Target>) {
  const frames: Frame[] = []
  const nonces: string[] = []
  let bytes = 0
  let warning: string | undefined
  return {
    async add(source: Source, targets: Target[], index: number) {
      if (warning) return
      try {
        const bundle = await compile(source)
        const views = targets.map((view) => {
          const html = documentFor(source, view, bundle)
          const script = html.match(/<script nonce="([A-Za-z0-9+/=]+)">/)
          if (!script) throw Error('Missing frame nonce')
          nonces.push(script[1])
          // Run the renderer in its standalone mode. Its selection and navigation
          // bridge stays dormant, and the board never listens to child messages.
          return html.replace(script[0], script[0] + 'Object.defineProperty(window,"parent",{value:window});')
        })
        bytes += Buffer.byteLength(safe(views))
        if (bytes > cap) warning = 'Play board exceeds 32 MiB. Split the batch or reduce embedded assets.'
        else frames.push({ label: String.fromCharCode(65 + index), views })
      } catch {
        warning = 'Could not prepare the isolated interactive previews. Inspect the static comparison.'
      }
    },
    finish() {
      if (warning || !frames.length)
        return { warning: warning ?? 'No study passed both checks. Repair the reported issues first.' }
      const nonce = randomBytes(18).toString('base64')
      const scripts = [nonce, ...nonces].map((n) => "'nonce-" + n + "'").join(' ')
      const csp = `default-src 'none'; script-src ${scripts}; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`
      const { width, height } = target
      const data = safe({ width, height, prompts: [spec.task, spec.recovery], frames })
      const html = Buffer.from(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer">
<title>Forma · Play studies</title><style>${style}</style></head>
<body><header>
<nav><strong>Forma <span>/</span> Play studies</strong>
<div class="switch" aria-label="Starting state" role="group"><button aria-pressed="true" id="task">Task</button><button aria-pressed="false" id="recovery">Recovery</button></div>
<button id="reset">↺ &nbsp; Reset all</button>
<div class="right"><small>${width} × ${height} &nbsp; · &nbsp; ${target.locale} &nbsp; · &nbsp; ${target.theme}</small>
<button id="zoom"></button><button id="prev" aria-label="Previous study">←</button>
<span id="range"></span><button id="next" aria-label="Next study">→</button></div></nav>
<p id="prompt" dir="auto" aria-live="polite"></p></header>
<main aria-label="Interactive studies"></main>
<noscript>Enable scripts for trusted studies or use the static board.</noscript>
<script nonce="${nonce}">const data=${data};${controller}</script></body></html>`)
      if (html.length > cap) return { warning: 'Play board exceeds 32 MiB. Reduce embedded assets.' }
      return { html }
    },
  }
}

const style = `
*{box-sizing:border-box}
body{margin:0;background:#eeeae2;color:#252721;font:15px/1.45 system-ui,sans-serif}
header{background:#faf9f5;border-bottom:1px solid #d5d2c9;padding:17px 24px}
nav,.right,.switch,main,figcaption{display:flex;align-items:center}
nav,.right{gap:10px}strong{font-size:17px;letter-spacing:-.03em;margin-right:18px}
strong span{color:#afa998;padding:0 5px}.right{margin-left:auto}
small,#range{font:12px ui-monospace,monospace;color:#5d5e57}
button{background:#fffefa;border:1px solid #d6d4ca;border-radius:7px;color:inherit;font:550 13px system-ui;padding:8px 12px;cursor:pointer}
button:hover:enabled{background:#e5e4db}button:disabled{opacity:.38;cursor:default}
button:focus-visible{outline:3px solid #19765c;outline-offset:2px}
.switch{background:#e8e6df;border-radius:9px;padding:3px}
.switch button{background:transparent;border:0}
.switch button[aria-pressed=true]{background:#23483d;color:#fff}
#prompt{margin:16px auto 0;text-align:center;font-size:17px;max-width:86ch;overflow-wrap:anywhere}
main{justify-content:safe center;align-items:flex-start;gap:18px;padding:16px 24px 24px;overflow:auto}
figure{margin:0;flex:none}
figcaption{justify-content:space-between;margin-bottom:10px;font-weight:600}
figcaption button{font-size:12px;background:transparent;border:none;color:#56584c;padding:6px 4px}
.device{overflow:hidden;outline:1px solid #28291a1a;box-shadow:0 6px 18px #2a2c1512;background:white}
iframe{display:block;border:0;transform-origin:top left;transform:var(--scale)}
`

// The only child input is a complete sandbox document. Replacing an iframe
// makes reset deterministic without cooperation from the candidate.
const controller = `
const byId = id => document.getElementById(id)
const stage = document.querySelector('main')
let mode = 0, offset = 0, fit = data.width > document.documentElement.clientWidth - 48
function mount(device, frame) {
  const player = document.createElement('iframe')
  player.title = 'Study ' + frame.label
  player.width = data.width
  player.height = data.height
  player.setAttribute('sandbox', 'allow-scripts')
  player.referrerPolicy = 'no-referrer'
  player.srcdoc = frame.views[mode]
  device.replaceChildren(player)
}
function draw(reset = false) {
  const count = data.frames.length
  byId('prompt').textContent = data.prompts[mode]
  byId('task').setAttribute('aria-pressed', String(mode === 0))
  byId('recovery').setAttribute('aria-pressed', String(mode === 1))
  const available = document.documentElement.clientWidth - 48
  const height = innerHeight - document.querySelector('header').offsetHeight - 88
  const scale = fit ? Math.min(1, available / data.width, Math.max(0.45, height / data.height)) : 1
  const columns = Math.max(1, Math.min(3, count, Math.floor((available + 18) / (data.width * scale + 18))))
  offset = Math.min(Math.max(0, offset), count - columns)
  byId('prev').disabled = offset === 0
  byId('next').disabled = offset + columns === count
  byId('range').textContent = (offset + 1) + (columns > 1 ? '–' + (offset + columns) : '') + ' / ' + count
  byId('zoom').textContent = fit ? 'Fit · ' + Math.round(scale * 100) + '%' : 'Actual · 100%'
  byId('zoom').title = fit ? 'Show actual size' : 'Fit to window'
  if (reset) stage.replaceChildren()
  const visible = data.frames.slice(offset, offset + columns)
  for (const child of Array.from(stage.children)) {
    if (!visible.some(frame => frame.label === child.dataset.label)) child.remove()
  }
  visible.forEach((frame,i) => {
    let figure = stage.children[i]
    if (!figure || figure.dataset.label !== frame.label) {
      figure = document.createElement('figure')
      figure.dataset.label = frame.label
      const caption = document.createElement('figcaption')
      caption.textContent = 'Study ' + frame.label
      const device = document.createElement('div')
      device.className = 'device'
      const restart = document.createElement('button')
      restart.textContent = '↺  Reset'
      restart.setAttribute('aria-label','Reset study ' + frame.label)
      restart.onclick = () => mount(device,frame)
      caption.append(restart)
      figure.append(caption, device)
      stage.insertBefore(figure, stage.children[i] || null)
      mount(device,frame)
    }
    const device = figure.lastChild
    device.style.width = data.width * scale + 'px'
    device.style.height = data.height * scale + 'px'
    device.style.setProperty('--scale', 'scale(' + scale + ')')
  })
}
byId('task').onclick = () => { mode = 0; draw(true) }
byId('recovery').onclick = () => { mode = 1; draw(true) }
byId('prev').onclick = () => { offset--; draw() }
byId('next').onclick = () => { offset++; draw() }
byId('reset').onclick = () => draw(true)
byId('zoom').onclick = () => { fit = !fit; draw() }
window.addEventListener('resize', () => draw())
draw()
`
