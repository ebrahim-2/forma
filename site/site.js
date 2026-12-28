// Local examples only. No account, model session or remote API is involved.
const find = (selector) => document.querySelector(selector)
const motion = matchMedia('(prefers-reduced-motion: no-preference)')
const toggle = find('#toggle')
const menu = find('#menu')
toggle.hidden = false
function setOpen(open) {
  toggle.setAttribute('aria-expanded', String(open))
  menu.classList.toggle('open', open)
}
toggle.addEventListener('click', () => setOpen(!menu.classList.contains('open')))
document.addEventListener('click', (event) => {
  if (!toggle.contains(event.target)) setOpen(false)
})
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !menu.classList.contains('open')) return
  setOpen(false)
  toggle.focus()
})

const root = document.documentElement
const theme = find('#theme')
const darkMode = matchMedia('(prefers-color-scheme: dark)')
function setTheme(dark) {
  root.dataset.theme = dark ? 'dark' : 'light'
  theme.querySelector('use').setAttribute('href', dark ? '#sun' : '#moon')
  theme.title = dark ? 'Switch to light mode' : 'Switch to dark mode'
  theme.setAttribute('aria-label', theme.title)
}
function followSystem() {
  setTheme(darkMode.matches)
}
followSystem()
darkMode.addEventListener('change', followSystem)
let themeTransition
theme.hidden = false
theme.addEventListener('click', () => {
  darkMode.removeEventListener('change', followSystem)
  const dark = root.dataset.theme !== 'dark'
  if (!motion.matches || !document.startViewTransition) return setTheme(dark)
  const { x, y, width, height } = theme.getBoundingClientRect()
  root.style.setProperty('--origin', x + width / 2 + 'px ' + (y + height / 2) + 'px')
  themeTransition = document.startViewTransition(() => setTheme(dark))
})

// A small amount of depth follows the visitor. No continuous render loop.
const opening = find('.opening')
const scene = find('.scenery')
const you = find('.owner')
let frame
function move(x, y) {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    scene.style.setProperty('--land-x', -5 * x + 'px')
    scene.style.setProperty('--land-y', -3 * y + 'px')
    you.style.setProperty('--you-x', 38 * x + 'px')
    you.style.setProperty('--you-y', 18 * y + 'px')
  })
}
opening.addEventListener('pointermove', (event) => {
  if (!motion.matches || event.pointerType !== 'mouse') return
  move((2 * event.clientX) / innerWidth - 1, (2 * event.clientY) / innerHeight - 1)
})
opening.addEventListener('pointerleave', () => move(0, 0))
// CSS responds to the system preference directly. Stop in-flight Web Animations too.
const reveals = new Map()
motion.addEventListener('change', () => {
  move(0, 0)
  if (motion.matches) return
  themeTransition?.skipTransition()
  for (const animation of reveals.values()) animation.cancel()
  reveals.clear()
})

function reveal(el) {
  if (!motion.matches) return
  reveals.get(el)?.cancel()
  const animation = el.animate(
    [
      { opacity: 0.35, transform: 'translateY(5px)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 280, easing: 'ease-out' },
  )
  reveals.set(el, animation)
  animation.onfinish = () => {
    if (reveals.get(el) === animation) reveals.delete(el)
  }
}

const screenshot = find('.screenshot')
const image = screenshot.querySelector('img')
const views = [...document.querySelectorAll('.views a')]
function switchView(link) {
  for (const view of views) view.removeAttribute('aria-current')
  link.setAttribute('aria-current', 'true')
  const title = link.querySelector('strong').textContent
  image.src = link.href
  image.alt = title + ' in Forma. ' + link.dataset.description
  screenshot.href = link.href
  screenshot.setAttribute('aria-label', 'Open the ' + title + ' screenshot at full size')
  find('#tour-status').textContent = link.dataset.description
  find('.cursors').classList.toggle('away', link !== views[0])
  reveal(image)
}
// A visitor starts the tour. Manual navigation always takes precedence.
const play = find('#play-tour')
const interval = 5000
let timer
let active = 0
play.hidden = false
play.title = 'Play tour'
find('#tour').style.setProperty('--interval', interval + 'ms')
function setPlaying(playing) {
  clearTimeout(timer)
  play.setAttribute('aria-pressed', String(playing))
  play.title = playing ? 'Pause tour' : 'Play tour'
  play.setAttribute('aria-label', play.title)
  play.querySelector('use').setAttribute('href', playing ? '#pause' : '#play')
  if (!playing) return
  timer = setTimeout(() => {
    if (active === views.length - 1) return setPlaying(false)
    switchView(views[++active])
    setPlaying(true)
  }, interval)
}
play.addEventListener('click', () => {
  const start = play.getAttribute('aria-pressed') === 'false'
  if (start && active === views.length - 1) {
    active = 0
    switchView(views[active])
  }
  setPlaying(start)
})
find('.actions a[href="#tour"]').addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  if (active) {
    active = 0
    switchView(views[active])
  }
  setPlaying(motion.matches)
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPlaying(false)
})
motion.addEventListener('change', () => setPlaying(false))
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) setPlaying(false)
  }).observe(screenshot)
}
views.forEach((link, index) => {
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    setPlaying(false)
    active = index
    switchView(link)
  })
  link.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    const next = views[(index + (event.key === 'ArrowRight' ? 1 : -1) + views.length) % views.length]
    setPlaying(false)
    active = views.indexOf(next)
    next.focus({ preventScroll: true })
    switchView(next)
  })
})

const demo = find('#demo')
const revision = find('#revision')
const keep = find('#keep')
const feedback = find('#demo-status')
if ('IntersectionObserver' in window && motion.matches) {
  const entrance = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return
      demo.classList.add('enter')
      entrance.disconnect()
    },
    { threshold: 0.15 },
  )
  entrance.observe(demo)
}

let reviewState = 'original'
revision.hidden = false
function review(state) {
  reviewState = state
  const revised = state !== 'original'
  const kept = state === 'kept'
  demo.classList.toggle('revised', revised)
  demo.classList.toggle('kept', kept)
  revision.querySelector('use').setAttribute('href', revised ? '#redo' : '#play')
  revision.querySelector('span').textContent = kept
    ? 'Undo change'
    : revised
      ? 'Show original'
      : 'Preview change'
  keep.hidden = !revised || kept
  demo.querySelector('.sample').textContent = kept
    ? 'Kept in this demo'
    : revised
      ? 'Proposed change'
      : 'Interactive example'
  feedback.textContent = kept
    ? 'Change kept in this demo. Your dates stayed selected.'
    : revised
      ? 'Walking times added to both trails. Your dates stay selected.'
      : 'Original screens restored. Try choosing a different date.'
  if (kept) revision.focus({ preventScroll: true })
  reveal(demo.querySelector('.sample'))
}
revision.addEventListener('click', () => review(reviewState === 'original' ? 'draft' : 'original'))
keep.addEventListener('click', () => review('kept'))

for (const dates of demo.querySelectorAll('fieldset')) {
  dates.disabled = false
  const availability = () => {
    const full = dates.querySelector(':checked').value === '17'
    const status = dates.querySelector('output')
    status.textContent = full ? 'Full' : 'Open'
    status.classList.toggle('unavailable', full)
  }
  dates.addEventListener('change', availability)
  availability()
}

// A compact view of actual Forma CLI results for the bundled Meridian project.
const results = {
  why: {
    question: find('#query-question').textContent,
    command: 'why meridian --key guide-trail/full',
    rows: [...find('#query-output').querySelectorAll('dt')].map((el) => [
      el.textContent,
      el.nextElementSibling.textContent,
    ]),
  },
  pages: {
    question: 'Where is the sold-out screen on the canvas?',
    command: 'pages meridian --page all --key guide-trail/full',
    rows: [
      ['Artboard', 'Saturday full, one of 12 artboards on All screens.'],
      ['Position', 'x 466, y 0. The artboard measures 390 × 806.'],
      ['Goal', 'Find the closest open day without losing the trail or the party size.'],
    ],
  },
  context: {
    question: 'What must stay the same when the hikers switch dates?',
    command: 'context meridian --requirement recover --direction guide',
    rows: [
      ['Requirement', 'Keep both hikers on the same trail if a date fills up.'],
      ['Field guide states', 'Saturday full and Trail pass.'],
      ['Acceptance check', 'Move to Sunday and confirm that the same trail, time and two hikers appear on the pass.'],
    ],
  },
  impact: {
    question: 'What could change if we update the action color?',
    command: 'impact meridian --token action --direction guide',
    rows: [
      ['Potential impact', 'Four states use a direction that defines the action token.'],
      ['States', 'Choose a walk, Saturday full, Sunday available and Trail pass.'],
      ['Next check', 'Compare a new render against the baseline to see which pixels changed.'],
    ],
  },
}
const queryTabs = find('.query-tabs')
queryTabs.hidden = false
for (const button of queryTabs.querySelectorAll('button')) {
  button.addEventListener('click', () => {
    for (const tab of queryTabs.children) tab.setAttribute('aria-pressed', String(tab === button))
    const result = results[button.textContent]
    find('#query-question').textContent = result.question
    find('#query-input').textContent = 'forma ' + result.command
    const dl = document.createElement('dl')
    for (const [label, text] of result.rows) {
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = label
      dd.textContent = text
      dl.append(dt, dd)
    }
    find('#query-output').replaceChildren(dl)
    reveal(dl)
  })
}

const copy = document.querySelector('.terminal button')
const commands = document.querySelector('pre code')
const result = document.querySelector('.clipboard')
copy.hidden = false
copy.addEventListener('click', () => copyText(commands, result, 'Setup commands copied.'))

async function copyText(node, status, label, prefix = '') {
  try {
    await navigator.clipboard.writeText(prefix + node.textContent)
    status.textContent = label
  } catch {
    const range = document.createRange()
    range.selectNodeContents(node)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    status.textContent = 'Clipboard access unavailable. Copy the selected text from the Edit menu.'
  }
}

// Walk through genuine Meridian renders. Keep later steps inert inside
// the template until a visitor wants to compare the next screen.
function compareWalks() {
  const stage = find('.directions')
  const images = [...stage.querySelectorAll('img')]
  const screens = [...images, ...find('#walk-steps').content.querySelectorAll('img')]
  const button = find('#next-step')
  const label = button.querySelector('span')
  const status = find('.walk-controls p')
  const steps = [
    [label.textContent, status.textContent],
    ['Switch to Sunday', 'Saturday is full. Four spots are open on Sunday.'],
    ['Reserve sample walk', 'Sunday at 8:30 AM is available for two.'],
    ['Explore again', 'The Sunday pass keeps both hikers on Valley Falls.'],
  ]
  let current = 0
  find('.walk-controls').hidden = false
  button.addEventListener('click', async () => {
    if (button.hasAttribute('aria-busy')) return
    button.setAttribute('aria-busy', 'true')
    const next = (current + 1) % steps.length
    const pending = images.map((_, i) => screens[next * images.length + i])
    try {
      const frames = pending.map((img) => {
        const copy = document.importNode(img, true)
        copy.width = 390
        copy.height = 806
        return copy
      })
      await Promise.all(frames.map((img) => img.decode()))
      stage.querySelectorAll('img').forEach((img, i) => img.replaceWith(frames[i]))
      current = next
      label.textContent = steps[current][0]
      status.textContent = steps[current][1]
      reveal(stage)
    } catch {
      status.textContent = 'The screens could not load. Try again.'
    } finally {
      button.removeAttribute('aria-busy')
    }
  })
}
compareWalks()

// The project switcher renders original desktop documents with Forma's own
// frame sampler. Nothing from the visitor's library or account is accessed.
function projectSamples({ drawFrame, afterglow, phase }) {
  const projects = find('#projects')
  const buttons = [...projects.querySelectorAll('.kinds button')]
  const studies = buttons.map((button) => document.getElementById(button.getAttribute('aria-controls')))
  const poster = find('.poster')
  const artwork = poster.querySelector('canvas').getContext('2d')
  const movie = find('.movie canvas').getContext('2d')
  if (!artwork || !movie) return
  const images = new Map()
  const slider = find('.movie-controls input')
  const play = find('.movie-controls button')
  const timer = find('.movie-controls span')
  const duration = phase.doc.duration
  const palettes = {
    amber: {},
    dusk: {
      '#ffdfa0': '#beb8ec',
      '#ff5624': '#ffe4c7',
      '#eba55d': '#fc9e9e',
      '#b65a42': '#b06197',
      '#7c4845': '#6c4d92',
      '#39414a': '#3d3876',
      '#ff8753': '#957bd8',
      '#132e39': '#211d48',
    },
    lagoon: {
      '#ffdfa0': '#c3f2db',
      '#ff5624': '#ff8247',
      '#eba55d': '#8bcab5',
      '#b65a42': '#4c998d',
      '#7c4845': '#2c7976',
      '#39414a': '#0f5c65',
      '#ff8753': '#36b2ac',
      '#132e39': '#0c3644',
    },
  }
  let cover = afterglow
  const renderCover = () => drawFrame(artwork, cover.doc, 0, images)
  for (const button of poster.querySelectorAll('.tones button')) {
    button.addEventListener('click', () => {
      const tone = button.dataset.tone
      for (const other of button.parentElement.children)
        other.setAttribute('aria-pressed', String(button === other))
      poster.dataset.tone = tone
      const palette = palettes[tone]
      const { doc } = afterglow
      cover = {
        ...afterglow,
        doc: {
          ...doc,
          id: doc.id + '-' + tone,
          background: palette[doc.background] ?? doc.background,
          layers: doc.layers.map((layer) => ({ ...layer, fill: palette[layer.fill] ?? layer.fill })),
        },
      }
      renderCover()
    })
  }

  let frame
  let posterFrame = true
  function seek(seconds) {
    slider.value = seconds.toFixed(2)
    slider.setAttribute('aria-valuetext', slider.value + ' seconds of ' + duration)
    timer.textContent = seconds.toFixed(2) + ' / ' + duration.toFixed(2) + ' s'
    drawFrame(movie, phase.doc, seconds, images)
  }
  function playing(active) {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    play.querySelector('use').setAttribute('href', active ? '#pause' : '#play')
    play.setAttribute('aria-label', (active ? 'Pause' : 'Play') + ' Phase Shift')
    if (!active) return
    const start = performance.now() - (posterFrame ? 0 : (slider.valueAsNumber % duration) * 1000)
    posterFrame = false
    function advance(now) {
      const seconds = Math.min(duration, Math.max(0, now - start) / 1000)
      seek(seconds)
      if (seconds < duration) frame = requestAnimationFrame(advance)
      else playing(false)
    }
    frame = requestAnimationFrame(advance)
  }
  play.addEventListener('click', () => playing(frame === undefined))
  slider.addEventListener('input', () => {
    posterFrame = false
    playing(false)
    seek(slider.valueAsNumber)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) playing(false)
  })
  motion.addEventListener('change', () => playing(false))
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) playing(false)
    }).observe(find('.movie'))
  }
  for (const button of projects.querySelectorAll('.get-copy')) {
    button.addEventListener('click', () => {
      const sample = button.closest('article').id === 'graphic' ? cover : phase
      const file = new Blob([JSON.stringify(sample)], { type: 'application/json' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = sample.doc.id + '.forma.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    })
  }

  for (const [index, button] of buttons.entries()) {
    button.addEventListener('click', () => {
      playing(false)
      for (const [i, study] of studies.entries()) {
        buttons[i].setAttribute('aria-pressed', String(i === index))
        study.hidden = i !== index
      }
      studies[index].querySelector('.study-actions p').textContent = ''
      reveal(studies[index])
    })
    const brief = studies[index].querySelector('blockquote')
    const row = document.createElement('div')
    row.className = 'study-actions'
    row.innerHTML =
      '<button><svg aria-hidden="true"><use href="#copy"/></svg>Copy Codex prompt</button><p role="status"></p>'
    row.querySelector('button').addEventListener('click', () => {
      copyText(brief, row.querySelector('p'), 'Prompt copied.', '$forma ')
    })
    brief.after(row)
  }
  renderCover()
  seek(1.2)
  document.fonts.ready.then(() => {
    renderCover()
    if (frame === undefined) seek(slider.valueAsNumber)
  })
  find('.kinds').hidden = false
}

if (window.formaSamples) projectSamples(window.formaSamples)
