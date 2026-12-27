// Injected only into the desktop acceptance build, whose library is disposable.
// Use the native transport and the actual WebKit hit target after scrolling.
if (window === window.top) {
  window.__FORMA_CANVAS_PROBE__ = async ({ api, el, all, click, find, set, wait, tick, canvasReady }) => {
    const check = (condition, message) => {
      if (!condition) throw Error('Canvas: ' + message)
    }
    const current = (name) => find('Page ' + name)?.getAttribute('aria-current') === 'page'
    const refresh = () => window.dispatchEvent(new Event('focus'))
    await click('Canvas')
    await wait(canvasReady, 'Scale Lab canvas')
    await click('Fit page')
    await wait(() => all('.flowLandmark').length === 10, 'large-board flow groups')
    const overview = {
      groups: all('.flowLandmark').length,
      buttons: all('.canvasStage button').length,
      navigatorRows: all('.treeEntry').length,
    }
    check(overview.buttons < 30 && overview.navigatorRows < 40, 'unbounded controls at Fit')
    await wait(
      () => all('.flowSamples img').filter((image) => image.naturalWidth > 0).length === 30,
      'flow sample images',
    )
    all('.flowLandmark button').at(-1).click()
    await wait(() => el('[data-frame="team-100/unavailable"]'), 'last group artboards')
    await click('Find across pages')
    await wait(() => el('[aria-label="Search project"]'), 'project search')
    const field = el('[aria-label="Search project"]')
    set(field, 'team-100/unavailable')
    await wait(() => all('.canvasResults button').length === 1, 'last state result')
    el('.canvasResults button').click()
    await wait(() => el('.framePanel code')?.textContent === 'team-100/unavailable', 'jump to state')
    await click('Close details')

    const id = 'scale-lab'
    const read = async () => (await api({ action: 'project', id })).data
    const { revision, layout } = await read()
    const write = (pages, base) =>
      api({
        action: 'layout',
        id,
        revision,
        payload: { base, pages, positions: [] },
      })
    const rows = Array.from({ length: 100 }, (_, n) => ({
      id: 'review:' + crypto.randomUUID(),
      name: 'Native board ' + (n + 1),
      keys: ['team-001/ready'],
    }))
    await write(rows, layout?.id ?? null)
    refresh()
    await wait(() => find('Page Native board 100'), 'native layout refresh')
    const name = () => el('.pageForm input[placeholder="e.g. Booking review"]')
    for (const n of [20, 100]) {
      const title = 'Native board ' + n
      await click('Page ' + title)
      await wait(() => current(title), 'select scrolled page')
      await tick()
      const row = find('Page ' + title)
      const rect = row.getBoundingClientRect()
      const trigger = document
        .elementFromPoint(rect.right - 15, rect.top + rect.height / 2)
        ?.closest('button')
      check(trigger === find('Page options for ' + title), 'wrong visible page options on row ' + n)
      trigger.click()
      await wait(() => el('.pageMenu'), 'open scrolled page menu')
      const popup = el('.pageMenu').getBoundingClientRect()
      check(popup.bottom <= innerHeight && popup.right <= innerWidth, 'clipped menu')
      await click('Duplicate page')
      await wait(name, 'name of page copy')
      check(name().value === title + ' copy', 'wrong page to duplicate')
      if (el('.pageForm')) el('.pageFormActions button').click()
      await wait(() => !el('.pageForm'), 'close duplicate')
    }

    await click('Edit page')
    await wait(name, 'page name')
    set(name(), 'Native title')
    await tick()
    await click('Save changes')
    await wait(() => current('Native title') && !find('Undo layout')?.disabled, 'local rename')
    await click('Undo layout')
    await wait(() => current('Native board 100') && !find('Redo layout')?.disabled, 'layout undo')
    await click('Redo layout')
    await wait(() => current('Native title') && !find('Undo layout')?.disabled, 'layout redo')
    await click('Edit page')
    await wait(name, 'edit before concurrent update')
    set(name(), 'Stale title')
    const previous = (await read()).layout
    previous.pages.at(-1).keys.push('team-001/empty')
    const updated = await write(previous.pages, previous.id)
    refresh()
    await wait(() => el('.pageForm [role="alert"]') && find('Save changes')?.disabled, 'stale edit conflict')
    el('.pageFormActions button').click()
    await wait(() => !el('.pageForm'), 'dismiss stale edit')
    check(
      (await read()).layout.id === updated.data.id && find('Undo layout').disabled,
      'overwrote other writer',
    )

    await click('Project Scale Lab')
    await click('Sera')
    await wait(() => find('Project Sera') && canvasReady(), 'Sera for playback')
    localStorage.setItem(
      'forma.camera.v1.service:direction:room',
      JSON.stringify({ x: 1000000, y: 1000000, zoom: 1 }),
    )
    await click('Page Floor plan')
    await wait(() => current('Floor plan') && canvasReady(), 'recover stale camera')
    await click('Locate Party details')
    await wait(() => el('.framePanel .frameActions'), 'selected frame')
    el('.framePanel .frameActions button').click()
    await wait(() => el('.playingBoard [data-ready]'), 'native live frame')
    const frame = el('.playingBoard iframe')
    let reloads = 0
    frame.addEventListener('load', () => reloads++)
    await click('Explore current screen')
    await wait(() => el('.framePanel'), 'in-place explore')
    await click('Ask Codex')
    await wait(() => el('.agentSheet textarea'), 'Codex selection form')
    el('dialog[open] [aria-label="Close"]').click()
    await wait(() => !el('dialog[open]'), 'dismiss selection')
    await click('Continue preview')
    await wait(() => !el('.framePanel'), 'return to playback')
    await tick()
    check(el('.playingBoard iframe') === frame && reloads === 0, 'live preview restarted')
    await click('Stop preview')
    return {
      overview,
      lastState: 'team-100/unavailable',
      verifiedRows: [20, 100],
      layoutHistory: true,
      rejectedConcurrentRename: true,
      cameraRecovery: true,
      liveReloads: reloads,
    }
  }
}
