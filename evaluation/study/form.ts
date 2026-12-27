import { validateResult, type Sheet, type Session, type Trial } from './contract.ts'

const get = (id: string) => document.getElementById(id)!
const root = document.querySelector('article')!
const blank: Sheet = JSON.parse(get('packet').textContent!)
let sheet: Sheet = JSON.parse(get('packet').textContent!)
let dirty = false
const warn = (message = '') => {
  get('message').textContent = message
}
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const letters = (s: Session) => s.trials.map((t) => t.label)
window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault()
    e.returnValue = true
  }
})
function show(html: string) {
  root.innerHTML = html
  const heading = document.querySelector('h1')!
  heading.tabIndex = -1
  heading.focus({ preventScroll: true })
  window.scrollTo(0, 0)
  warn()
}
function download(complete: boolean) {
  try {
    validateResult(sheet, blank, complete)
    const blob = new Blob([JSON.stringify(sheet, null, 2) + '\n'], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = sheet.participant + (complete ? '' : '.progress') + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    dirty = false
    warn('Check Downloads for ' + link.download + ' before closing.')
  } catch {
    warn('Check that you finished every section.')
  }
}

function journal() {
  const index = sheet.sessions.findIndex((s) => s.reason === null)
  const tools = get('controls')
  tools.replaceChildren()
  get('progress').innerHTML = sheet.sessions
    .map((_, i) => `<i class="${index < 0 || i < index ? 'done' : i === index ? 'current' : ''}"></i>`)
    .join('')
  if (index < 0) {
    show(
      `<small>${sheet.sessions.length} of ${sheet.sessions.length} tasks</small><h1>All done.</h1><p>Download your results and return just that file to the facilitator. Keep this page open until you see the file in Downloads.</p><button id="save">Download results</button>`,
    )
    get('save').onclick = () => download(true)
    return
  }
  const session = sheet.sessions[index]
  const trialIndex = session.trials.findIndex((t) => t.completedUnaided === null)
  const intro = `<small>Task ${index + 1} of ${sheet.sessions.length}</small><h1 dir="auto">${esc(session.title)}</h1>`
  if (trialIndex < 0) {
    preference(intro, session)
    return
  }
  const t = session.trials[trialIndex]
  const instructions =
    intro +
    `<p dir="auto">${esc(session.task)}</p>
 <div class="example"><b>${t.label}</b><div><small>Design ${t.label} · Attempt ${trialIndex + 1} of 3</small><p dir="auto">${esc(t.variant)}</p></div></div>`
  const fresh = index === 0 && trialIndex === 0
  show(
    instructions +
      `<p class="hint">Ask for design ${t.label}. Start when it’s ready, then return here and stop the timer as soon as you finish or get stuck.</p><button id="start">Start timer</button>`,
  )
  if (fresh) {
    tools.innerHTML =
      '<button class="link" id="resume">Resume from file</button><input hidden type="file" id="file" accept=".json">'
    const file = get('file') as HTMLInputElement
    get('resume').onclick = () => file.click()
    file.onchange = async () => {
      const selected = file.files?.[0]
      if (!selected) return
      try {
        if (selected.size > 2_000_000) throw Error()
        const data = JSON.parse(await selected.text())
        if (!get('resume')) return
        sheet = validateResult(data, blank, false)
        journal()
      } catch {
        warn('Select a progress file for this participant and assignment.')
      }
      file.value = ''
    }
  } else {
    tools.innerHTML = '<button class="link" id="save">Download progress</button>'
    get('save').onclick = () => download(false)
  }
  get('start').onclick = () => {
    tools.replaceChildren()
    dirty = true
    show(
      instructions +
        '<div class="actions"><button id="stop">Stop timer</button><strong id="clock" role="timer">00:00</strong></div>',
    )
    const start = performance.now()
    const timer = window.setInterval(() => {
      const n = Math.floor((performance.now() - start) / 1000)
      get('clock').textContent = [Math.floor(n / 60), n % 60].map((v) => String(v).padStart(2, '0')).join(':')
    }, 250)
    get('stop').onclick = () => {
      const seconds = Math.max(0.01, Math.round((performance.now() - start) / 10) / 100)
      clearInterval(timer)
      observe(t, seconds)
    }
  }
}

function observe(t: Trial, elapsed: number) {
  const choice = (key: string, title: string) =>
    `<fieldset><legend>${title}</legend>${['Yes', 'No'].map((a) => `<label><input required type="radio" name="${key}" value="${a}"> ${a}</label>`).join('')}</fieldset>`
  show(`<small>Design ${t.label} · Timer stopped at ${elapsed.toFixed(2)} s</small>
 <h1>How did it go?</h1><form>
 ${choice('recovered', 'Did you recover from the setback?')}
 ${choice('success', 'Did you complete the whole task without help?')}
 <label>How many inputs did you lose?
 <input type="number" min="0" step="1" max="9999" name="lost" required placeholder="Enter 0 if none"></label>
 <label>What stopped you from finishing?
 <textarea name="blockers" maxlength="4000" rows="2" placeholder="One blocker per line. Leave blank if none."></textarea></label>
 <button>Save attempt</button></form>`)
  document.querySelector('form')!.onsubmit = (e) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget as HTMLFormElement)
    const recovered = data.get('recovered') === 'Yes',
      success = data.get('success') === 'Yes'
    if (success && !recovered) {
      warn('Completing the whole task includes recovering from the setback. Check both answers.')
      return
    }
    t.recovered = recovered
    t.completedUnaided = success
    t.lostInputs = Number(data.get('lost'))
    t.successfulSeconds = success ? elapsed : null
    t.blockers = String(data.get('blockers'))
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
    journal()
  }
}

function preference(intro: string, session: Session) {
  show(
    intro +
      `<h2>Which design looked best?</h2>
 <p>Rank the designs by appearance, even if a task was hard to complete. Choose 1 for your favorite and 3 for your least favorite. Equal ranks are fine.</p>
 <form><div class="ranks">${letters(session)
   .map(
     (l) =>
       `<label>Design ${l}<select name="${l}" required><option value="">Rank</option><option>1</option><option>2</option><option>3</option></select></label>`,
   )
   .join('')}</div>
 <label>What influenced your choice?<textarea required name="reason" rows="3" maxlength="4000"></textarea></label>
 <button>Save ranking</button></form>`,
  )
  document.querySelector('form')!.onsubmit = (e) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget as HTMLFormElement)
    const reason = String(data.get('reason')).trim()
    if (!reason) {
      warn('Please tell us what influenced your choice.')
      return
    }
    session.reason = reason
    for (const t of session.trials) t.rank = Number(data.get(t.label))
    dirty = true
    journal()
  }
}
journal()
