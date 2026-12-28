// Compiled only in the acceptance build. Its store must be an isolated fixture.
;(async () => {
  if (window !== window.top) return
  let paintFrames = 0,
    loads = 0
  const sampleFrames = () => {
    if (++paintFrames < 10) requestAnimationFrame(sampleFrames)
  }
  requestAnimationFrame(sampleFrames)
  document.addEventListener(
    'load',
    (event) => {
      if (event.target instanceof HTMLIFrameElement) loads++
    },
    true,
  )
  const errors = [],
    messages = [],
    timings = {}
  const all = (selector) => Array.from(document.querySelectorAll(selector))
  const el = (selector) => document.querySelector(selector)
  const find = (name) =>
    all('button').find((b) => b.getAttribute('aria-label') === name || b.innerText.trim() === name)
  const elapsed = () => Math.round(performance.now())
  const finish = (result) => window.__TAURI_INTERNALS__.invoke('audit_result', { result })
  addEventListener('error', (e) => errors.push(String(e.message || 'resource failed')))
  addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)))
  addEventListener('securitypolicyviolation', (e) =>
    errors.push('CSP ' + e.violatedDirective + ' ' + String(e.blockedURI).slice(0, 35)),
  )
  addEventListener('message', (e) => {
    if (e.data?.type?.startsWith('forma:')) messages.push([e.data.type, e.origin, e.data.key])
  })
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
  const tick = () => new Promise((done) => requestAnimationFrame(done))
  const wait = async (test, desc) => {
    const deadline = performance.now() + 9500
    while (!test()) {
      if (performance.now() > deadline) throw Error('Timeout ' + desc)
      await sleep(12)
    }
  }
  const click = async (name) => {
    await wait(() => find(name), 'button ' + name)
    find(name).click()
    await tick()
  }
  const more = async (name) => {
    await click('More')
    await click(name)
  }
  const ready = (n) => wait(() => all('[data-ready]').length === n, n + ' live designs')
  const set = (input, value) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value)
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  }
  const canvasFrames = () => all('.designCanvas [data-frame]')
  const canvasImage = (frame) => {
    const image = frame.querySelector('.canvasImage img[data-canvas-ready]')
    return !!image && image.complete && image.naturalWidth > 0 && image.naturalHeight > 0
  }
  const canvasReady = () =>
    find('Canvas')?.getAttribute('aria-current') === 'page' && canvasFrames().some(canvasImage)
  const directions = async (n) => {
    await wait(canvasReady, 'canvas artboard image')
    await click(n === 1 ? 'Preview' : 'Compare')
    await ready(n)
  }
  const boardReady = (n) =>
    el('[data-count]')?.dataset.count === String(n) &&
    all('.tile img').length > 0 &&
    all('.tile img').length === all('.tile').length &&
    all('.tile img').every((i) => i.complete && i.naturalWidth)
  try {
    await wait(() => find('New project') && find('Saved briefs'), 'home actions')
    timings.shell = elapsed()
    await wait(
      () => el('button[data-project="wayfare"]') && el('button[data-project="scale-lab"]'),
      'home projects',
    )
    timings.home = elapsed()
    const cards = all('button[data-project]')
    if (cards.length !== 8 || cards[0].dataset.project !== 'scale-lab')
      throw Error('Expected the current project ahead of all seven samples')
    await wait(
      () => all('[data-project="scale-lab"] img').some((img) => img.complete && img.naturalWidth),
      'saved project thumbnail on Home',
    )
    timings.firstCover = elapsed()
    if (el('.designCanvas') || el('iframe')) throw Error('Home started a project without an explicit choice')
    const home = { projects: cards.length, first: cards[0].dataset.project, opened: 'wayfare' }
    await click('Open Wayfare')
    await wait(() => find('Project Wayfare') && canvasReady(), 'first canvas artboard image')
    timings.firstCanvas = elapsed()
    const navigation = all('.top nav button').map((button) => button.innerText.trim())
    if (navigation.join(',') !== 'Canvas,Compare,System') throw Error('Unexpected navigation: ' + navigation)
    await directions(3)
    timings.interactive = elapsed()
    const session = window.__FORMA_SESSION__
    const api = (request, key = session) =>
      window.__TAURI_INTERNALS__.invoke('review_request', { session: key, request })
    if (
      await api({ action: 'projects' }, 'bad').then(
        () => true,
        () => false,
      )
    )
      throw Error('Unauthenticated request accepted')
    if (
      !all('iframe').every(
        (frame) => frame.getAttribute('sandbox') === 'allow-scripts' && !frame.contentDocument,
      )
    )
      throw Error('Preview isolation failed')
    await more('Screen connections')
    await wait(() => boardReady(19), 'thumbnails')
    timings.firstBoard = elapsed()
    await more('Project brief')
    await click('System')
    await wait(() => el('.specSource[data-measured="true"]'), 'system sampler')
    const sampled = el('.specSource').textContent
    await click('Typography')
    await wait(() => el('.specTable tbody tr'), 'measured type scale')
    const typeStyles = all('.specTable tbody tr').length
    await wait(
      () => el('.specTable [data-font-status="Project font"] .specGlyph'),
      'embedded type in a live specimen',
    )
    if (el('.specTable img')) throw Error('A screenshot was used for a type specimen')
    await click('Google Fonts')
    await click('Noto Kufi Arabic')
    await wait(
      () =>
        el('.gfPaper textarea') &&
        find('Use font') &&
        !find('Use font').disabled &&
        el('.gfPreview h3').textContent === 'Noto Kufi Arabic',
      'offline Google font',
    )
    await click('Use font')
    await wait(
      () => all('.specTable [data-font-status="Google Fonts"]').length === typeStyles,
      'Google type trial',
    )
    await click('Export font')
    await wait(() => find('Show in Finder'), 'licensed font export')
    await click('Clear choice')
    await click('Icons & controls')
    await wait(() => el('.specIcons svg[data-system-vector]'), 'actual project SVGs')
    const vectorCount = all('.specIcons svg[data-system-vector]').length
    if (el('.specIcons img, .specControl img')) throw Error('Raster image in Icons & controls')
    await click('Original colors')
    await click('Design lab')
    await click('Review screens')
    await wait(() => el('.labInventory'), 'local project review worker')
    for (const [studio, action] of [
      ['Brand', 'Export brand kit'],
      ['Illustration', 'Export illustrations'],
      ['Type', 'Export type'],
      ['Motion', 'Export Rive'],
    ]) {
      await click(studio + ' studio')
      await wait(() => find(action) && !find(action).disabled, action + ' ready')
      await click(action)
      await wait(() => find('Show in Finder') || el('.studioExport [role="alert"]'), action + ' receipt')
      if (!find('Show in Finder')) throw Error(action + ' ' + el('.studioExport [role="alert"]').innerText)
    }
    await click('Icon studio')
    for (const [label, first] of [
      ['Hugeicons', 'home-01'],
      ['Lucide', 'house'],
      ['Tabler', 'home'],
    ]) {
      await click(label)
      await wait(
        () => {
          const icon = el('.isGrid button[aria-label="' + first + '"] img')
          return icon && icon.naturalWidth > 0
        },
        'offline ' + label + ' pack',
      )
    }
    await click('Custom')
    await wait(() => el('.isBoard'), 'custom icon grid')
    await click('Components')
    await click('All directions')
    await wait(() => el('[data-component="primary-action"]'), 'component library')
    el('[data-component="primary-action"]').click()
    await wait(() => all('[data-component-usage]').length === 9, 'component usage')
    const designSystem = {
      sampled,
      typeStyles,
      vectorCount,
      googleFonts: true,
      primaryActionScreens: all('[data-component-usage]').length,
    }
    await more('Implementation status')
    await more('Checks')
    await click('Client review')
    el('.clientChoices input').click()
    await click('Preview selection (1)')
    await click('Save HTML')
    await wait(() => find('Show in Finder'), 'client export')
    await click('Done')
    await click('Canvas')
    await click('Compare')
    await ready(3)
    const { data: p } = await api({ action: 'project', id: 'wayfare' })
    const event = (action, payload, revision = p.revision) =>
      api({ action, payload, id: 'wayfare', revision })
    const pin = await event('comment', {
      body: 'Acceptance pin',
      anchor: {
        key: 'map-search/ready',
        element: 'open-stay',
        x: 0.4,
        y: 0.8,
        locale: 'en',
        theme: 'light',
        width: 390,
        height: 780,
      },
    })
    if (!pin.data.anchor.reference) throw Error('Missing matching reference')
    await event('reply', { id: pin.data.id, body: 'Check this item' })
    if (
      await event('approve', { scope: 'handoff' }).then(
        () => true,
        () => false,
      )
    )
      throw Error('Approved without a choice')
    if (
      await event('approve', { scope: 'direction:map' }, '0'.repeat(40)).then(
        () => true,
        () => false,
      )
    )
      throw Error('Approved stale revision')
    await event('approve', { scope: 'direction:map' })
    await event('approve', { scope: 'handoff' })
    await click('Project Wayfare')
    await click('New app brief')
    const form = el('.briefForm')
    for (const [name, value] of Object.entries({
      name: 'Studio test',
      role: 'Volunteers',
      task: 'Join a shift',
    }))
      set(form.elements[name], value)
    await click('Save brief')
    await wait(() => el('[aria-label="Codex request"]'), 'saved intake')
    await click('Close')
    await click('Project Wayfare')
    await wait(() => el('.briefActions summary'), 'reopen inbox')
    el('.briefActions summary').click()
    await wait(() => el('.briefList button'), 'saved item')
    el('.briefList button').click()
    await wait(() => el('[aria-label="Codex request"]')?.value.includes('$forma'), 'recover saved prompt')
    await click('Close')
    await click('Project Wayfare')
    await click('Sera')
    await wait(() => find('Project Sera'), 'Sera')
    await wait(canvasReady, 'Sera artboards')
    await click('New page')
    await wait(() => el('dialog[open] input[placeholder="e.g. Booking review"]'), 'new review page')
    set(el('dialog[open] input[placeholder="e.g. Booking review"]'), 'Booking review')
    await click('Select all')
    await wait(() => find('Clear selection') && !find('Create page')?.disabled, 'all artboards selected')
    await click('Create page')
    await wait(
      () => find('Page Booking review')?.getAttribute('aria-current') === 'page',
      'saved review page',
    )
    await directions(3)
    await more('Codex activity')
    await wait(() => all('.workEntry').length === 5, 'Codex work log')
    el('.workEntry summary').click()
    await wait(() => el('.workEntry[open] section'), 'work log details')
    await click('Canvas')
    await click('Compare')
    await ready(3)
    const { data: sera } = await api({ action: 'project', id: 'service' })
    const vote = (scope) =>
      api({ action: 'approve', id: 'service', revision: sera.revision, payload: { scope } })
    await vote('direction:room')
    if (
      await vote('handoff').then(
        () => true,
        () => false,
      )
    )
      throw Error('Premature handoff accepted')
    await click('Project Sera')
    await click('Tidelog')
    await wait(() => find('Project Tidelog'), 'FDL example')
    await directions(1)
    await click('Project Tidelog')
    await click('Paper Post')
    await wait(() => find('Project Paper Post'), 'motion example')
    await directions(1)
    await click('Project Paper Post')
    await click('Sera')
    await wait(() => find('Project Sera'), 'return to Sera')
    await directions(3)
    await click('Project Sera')
    await click('Roster')
    await wait(() => find('Project Roster'), 'Roster')
    await directions(1)
    const projects = await api({ action: 'projects' })
    if (projects.data.some((p) => p.id === 'scale-lab')) {
      await click('Project Roster')
      await click('Scale Lab')
      await wait(() => find('Project Scale Lab'), 'scale project')
      await directions(1)
      await more('Screen connections')
      await wait(() => boardReady(300), 'scale overview')
      const trials = { canvas: [], overview: [], filter: [], search: [] }
      const timed = async (metric, count, trigger) => {
        const t = performance.now()
        trigger()
        await tick()
        if (metric === 'canvas') {
          await wait(() => {
            const frames = canvasFrames()
            return (
              el('.pageSelect[aria-current="page"] small')?.textContent === String(count) &&
              frames.length > 0 &&
              frames.every(canvasImage)
            )
          }, 'decoded 300-state canvas viewport')
          if (canvasFrames().length > 30) throw Error('Unbounded canvas artboards')
        } else await wait(() => boardReady(count), metric)
        await tick()
        trials[metric].push(Math.round((performance.now() - t) * 10) / 10)
      }
      for (let i = 0; i < 30; i++) {
        await click('System')
        await timed('canvas', 300, () => find('Canvas').click())
        await click('System')
        const dept = 1 + (i % 10)
        await click('Canvas')
        await click('More')
        await timed('overview', 300, () => find('Screen connections').click())
        await timed('filter', 30, () => set(el('[aria-label="All flows"]'), 'Department ' + dept))
        await timed('search', 3, () =>
          set(el('[type="search"]'), 'team-' + String((dept - 1) * 10 + 1).padStart(3, '0')),
        )
      }
      for (const [name, samples] of Object.entries(trials)) {
        samples.sort((a, b) => a - b)
        timings[name] = { trials: samples.length, median: samples[14], p95: samples[28], max: samples[29] }
      }
      if (
        timings.canvas.max > 2000 ||
        timings.overview.max > 2000 ||
        timings.search.p95 > 200 ||
        timings.filter.p95 > 200
      )
        throw Error('Exceeded board performance budget')
    }
    const canvasChecks = await window.__FORMA_CANVAS_PROBE__({
      api,
      el,
      all,
      click,
      find,
      set,
      wait,
      tick,
      canvasReady,
    })
    const author = (action, payload, revision = sera.revision) =>
      api({ action, id: 'service', revision, payload }).then((r) => r.data)
    const example = await author('fork', {
      id: 'studio-example',
      name: 'Practice project',
      example: 'service',
    })
    const project = (action, payload, revision = example.revision) =>
      api({ action, id: example.id, revision, payload }).then((r) => r.data)
    const key = 'room-find/ready'
    const selection = {
      anchor: { key, element: 'review', locale: 'en', theme: 'light' },
      window: crypto.randomUUID(),
      layout: null,
      page: 'all',
      keys: [key],
      intent: 'Clarify the next action',
      preserve: 'Retain the booking.',
      image: false,
    }
    const request = await project('share', { ...selection, image: true })
    const handle = { selection: request.selection }
    const outbound = await project('request-preview', handle)
    if (!outbound.image.startsWith('iVBOR') || !outbound.prompt.includes(selection.intent))
      throw Error('Missing direct request preview')
    await project('cancel', handle)
    const closed = await project('proposals', {})
    if (!closed.requests.some((r) => r.token === request.selection && r.status === 'cancelled'))
      throw Error('Cancellation not recorded')
    const draft = await project('quick-edit', {
      selection,
      changes: [{ key, change: { element: 'review', locale: 'en', theme: 'light', text: 'Review booking' } }],
    })
    if (!draft.ok || !draft.cases[0].pixels)
      throw Error('Native scoped preview failed: ' + JSON.stringify(draft.findings))
    const details = await project('draft', { proposal: draft.proposal })
    if (!details.preview.startsWith('forma-preview://')) throw Error('Missing sandbox preview')
    window.dispatchEvent(new Event('focus'))
    await click('Project Sera')
    await click('Practice project')
    await wait(() => find('Project Practice project') && canvasReady(), 'practice canvas')
    await click('Codex')
    await wait(() => el('dialog .listLink'), 'private draft list')
    el('dialog .listLink').click()
    await wait(
      () => el('.draftPanel[data-proposal]') && all('.draftStage [data-ready]').length === 2,
      'both native draft previews',
    )
    await click('Locate change')
    await wait(() => all('.draftStage .pinmark').length === 2, 'native change anchors')
    await click('Keep change')
    await wait(() => find('Undo change'), 'kept draft')
    await click('Undo change')
    await wait(() => !el('dialog[open]'), 'undo complete')
    const restored = (await api({ action: 'project', id: example.id })).data
    if (
      !restored.report.ok ||
      restored.history.length !== 3 ||
      restored.project.screens[0].states[0].refinements
    )
      throw Error('Undo did not restore the intended design')
    const codexBridge = {
      reviewedOutbound: true,
      cancelled: true,
      affected: draft.affected,
      changedPixels: draft.cases[0].pixels,
      kept: true,
      undo: true,
    }
    // Exercise the packaged codec under the real WebView origin and CSP.
    await click('Home')
    await click('New project')
    await click('Motion video')
    await click('Phase Shift')
    await click('Create video')
    await wait(() => el('.mediaArt canvas')?.width > 100, 'native media canvas')
    await click('Export')
    await click('Save PNG')
    await wait(() => find('Show in Finder'), 'native still export')
    await click('Export movie')
    const limit = performance.now() + 45000
    while (!find('Show in Finder')) {
      const error = el('.mediaDialog [role="alert"]')
      if (error || performance.now() > limit) throw Error(error?.innerText || 'Native video export timed out')
      await sleep(80)
    }
    const media = (await api({ action: 'media', payload: { op: 'list' } })).data
    if (media.length !== 1 || media[0].title !== 'Phase Shift') throw Error('Missing local movie')
    if (media[0].duration !== 6 || media[0].width !== 1920) throw Error('Missing movie metadata')
    await click('Close')
    await click('Home')
    await click('Motion')
    await wait(() => el('.homeProject[data-type="motion"] [data-status="ready"]'), 'movie on Home')
    await click('Open Phase Shift')
    await wait(() => el('.mediaTimeline'), 'reopened timeline')
    await finish({
      media: { still: true, movie: true, reopened: true, version: media[0].version },
      home,
      canvasChecks,
      codexBridge,
      ok: errors.length === 0,
      engine: navigator.userAgent,
      designSystem,
      timings,
      errors,
      readyMessages: messages.filter((m) => m[0] === 'forma:ready').length,
    })
  } catch (e) {
    await finish({
      ok: false,
      message: String(e),
      errors,
      messages: messages.slice(-5),
      session: !!window.__FORMA_SESSION__,
      url: location.origin,
      timings,
      visibility: document.visibilityState,
      focus: document.hasFocus(),
      frameCount: all('iframe').length,
      loads,
      paintFrames,
      visible: document.body?.innerText.slice(0, 440),
    })
  }
})()
