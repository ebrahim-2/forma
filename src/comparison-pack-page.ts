import { createHash } from 'node:crypto'

const escapeText = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// All user text is escaped into a text node. The CSP authorizes just this
// static script, which sends nothing and saves one local JSON file.
const script = String.raw`
const $ = q => document.querySelector(q)
const cards = [...document.querySelectorAll('fieldset')]
const steps = [...document.querySelectorAll('.steps button')]
const images = [...document.querySelectorAll('.screen')]
const next = $('#next')
let active = 0
function show(i){
  active=i
  cards.forEach((el,j)=>el.hidden=j!==i)
  steps.forEach((b,j)=>b.setAttribute('aria-current',i===j?'step':'false'))
  images.forEach((img,j)=>img.hidden=j!==i && i!==images.length)
  $('#pictures').classList.toggle('grid',i===images.length)
  $('#previous').disabled=i===0
  next.textContent=i===images.length?'Save response':'Continue →'
  $('#status').textContent=''
  if(i===images.length){
    const missing=cards.slice(0,-1).findIndex(el=>!complete(el))
    if(missing>=0)$('#status').textContent='Finish option '+steps[missing].textContent+' before saving.'
  }
  $('#progress').textContent=i===images.length?'Your preference':'Option '+steps[i].textContent+' of '+images.length
}
function complete(card,report=false){
  for(const item of card.elements){
    if(item.type==='textarea')item.setCustomValidity(item.value.trim()?'':'Enter a short answer.')
    if(!item.checkValidity()){
      if(report)item.reportValidity()
      return false
    }
  }
  return true
}
for(const [i,button] of steps.entries())button.onclick=()=>show(i)
$('#previous').onclick=()=>show(active-1)
next.onclick=()=>{
  if(!complete(cards[active],true))return
  if(active<images.length)return show(active+1)
  const missing=cards.findIndex(el=>!complete(el))
  if(missing>=0){show(missing);complete(cards[missing],true);return}
  const {ticket,fingerprint}=document.body.dataset
  const answers=cards.slice(0,-1).map((el,i)=>({
    label:steps[i].textContent,
    clarity:Number(el.querySelector(':checked').value),
    firstAction:el.querySelector('textarea').value.trim()
  }))
  const data={version:1,ticket,fingerprint,answers,preference:$('#choice :checked').value,reason:$('#why').value.trim()}
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'})
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download='response-'+ticket+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
  $('#status').textContent='Return the downloaded JSON file to the person running this review.'
}
show(0)
`

const style = `
:root{font:16px/1.5 system-ui,sans-serif;color:#20332f;background:#eff2ef;accent-color:#165648}
*{box-sizing:border-box}
body{margin:0;min-width:900px}
main{display:grid;grid-template-columns:1fr 408px;min-height:100vh}
aside{padding:34px 32px;background:#fff;border-left:1px solid #d5ded8;box-shadow:-8px 0 36px #1b3c3006}
h1{font-size:22px;line-height:1.35;letter-spacing:-.4px;margin:10px 0 24px;overflow-wrap:anywhere;white-space:pre-wrap}
p{margin:8px 0}
small,#status{font-size:14px;color:#4d625c}
#progress,figcaption{font:600 14px system-ui,sans-serif;color:#24584b}
.steps,.choices,footer{display:flex;gap:6px;margin:10px 0}
.steps{border-bottom:1px solid #d5ded8;padding-bottom:24px}
button,.choices span{cursor:pointer;display:inline-grid;place-items:center;font:600 15px system-ui,sans-serif;border:1px solid #c3d1c9;border-radius:8px;color:#29443c;background:white;min-height:42px;flex:1}
button:hover,.choices span:hover{background:#e9f1ed}
button:disabled{color:#7d827f;background:#f2f5f3;border-color:transparent;cursor:default}
button[aria-current=step],#next,.choices input:checked+span{background:#185845;color:white;border-color:#185845}
#next:hover{background:#103e31}
#next{flex:2}
fieldset{margin:22px 0 0;padding:0;border:none;min-width:0}
textarea{display:block;width:100%;resize:vertical;min-height:84px;padding:10px;border:1px solid #b8c9c1;border-radius:8px;margin:10px 0 20px;font:inherit}
label,legend,strong{font-size:16px;font-weight:600}
legend{margin-bottom:12px}
.choices label{flex:1;position:relative}
.choices input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer}
.choices span{display:grid}
:focus-visible,.choices input:focus-visible+span{outline:3px solid #2579cb;outline-offset:3px}
.scale{display:flex;justify-content:space-between;margin-bottom:24px}
#choice{flex-wrap:wrap;margin:0 0 20px}
#choice label:last-child{flex-basis:100%}
#pictures{display:grid;place-items:center;padding:24px;min-width:0;gap:20px}
#pictures.grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))}
figure{margin:0;text-align:center;min-width:0}
img{display:block;max-height:calc(100vh - 92px);max-width:100%;width:auto;height:auto;box-shadow:0 9px 28px #20332f1a}
figcaption{padding-top:14px}
footer{margin:20px 0 10px}
`
function choices(name: string, values: string[]) {
  return values
    .map(
      (value) =>
        '<label><input type="radio" required name="' +
        name +
        '" value="' +
        value +
        '"><span>' +
        (value === 'tie' ? 'No preference' : value) +
        '</span></label>',
    )
    .join('')
}

export function participantPage(task: string, ticket: string, fingerprint: string, images: string[]) {
  const labels = images.map((_, i) => 'ABCDEF'[i])
  const sha = createHash('sha256').update(script).digest('base64')
  const security =
    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'sha256-" +
    sha +
    "'; form-action 'none'; base-uri 'none'"
  const screens = images
    .map(
      (image, i) =>
        '<figure class="screen" hidden><img alt="Option ' +
        labels[i] +
        '" src="data:image/png;base64,' +
        image +
        '"><figcaption>Option ' +
        labels[i] +
        '</figcaption></figure>',
    )
    .join('')
  const questions = labels
    .map(
      (label) => `<fieldset hidden>
   <legend>What would you do first?</legend>
   <textarea dir="auto" aria-label="First action for option ${label}" maxlength="360" required></textarea>
   <strong id="q${label}">How clear is the next step?</strong>
   <div class="choices" role="radiogroup" aria-labelledby="q${label}">${choices('rating' + label, ['1', '2', '3', '4', '5'])}</div>
   <div class="scale"><small>Unclear</small><small>Very clear</small></div>
 </fieldset>`,
    )
    .join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="${security}">
 <title>Screen review</title><style>${style}</style></head>
 <body data-ticket="${ticket}" data-fingerprint="${fingerprint}">
 <main><section id="pictures" aria-label="Screens">${screens}</section>
 <aside><div id="progress" aria-live="polite">Review</div>
 <h1 dir="auto">${escapeText(task)}</h1>
 <nav class="steps" aria-label="Review steps">${[...labels, 'Finish'].map((v) => '<button>' + v + '</button>').join('')}</nav>
 ${questions}
 <fieldset hidden><legend>Which would you prefer for this task?</legend>
 <div id="choice" class="choices">${choices('preference', [...labels, 'tie'])}</div>
 <label for="why">What led to your choice?</label>
 <textarea id="why" dir="auto" maxlength="720" required></textarea>
 </fieldset>
 <small>These are still images. Leave out names and personal details. Your answers stay on this device until you share the file.</small>
 <footer><button id="previous">Back</button><button id="next">Continue</button></footer>
 <p role="status" id="status"></p><noscript>Enable JavaScript in your local browser to complete the review.</noscript>
 </aside></main><script>${script}</script></body></html>`
}
