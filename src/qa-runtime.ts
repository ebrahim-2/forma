// Browser-only client. This function is serialized into the isolated preview.
import type { Anchor, Direction, Target, PreviewProps } from './types.ts'
export type Component = { draw: (props: PreviewProps) => void; unmount: () => void }
export type Config = {
  refinements?: Record<string, import('./refinement.ts').Refinement[]>
  initial: Target
  direction: Pick<Direction, 'id' | 'tokens'>
  routes: Record<string, { entry: number; states: string[] }>
}

export function mountPreview(config: Config, modules: Array<() => Component>, styles: string[]) {
  const host = window.parent
  const doc = document.documentElement
  const root = document.getElementById('forma-root')!
  const stylesheet = document.getElementById('forma-style')!
  const send = (event: Record<string, unknown>) => {
    if (host !== window) host.postMessage(event, '*')
  }
  let active = -1,
    app: Component | undefined,
    picking = false
  let key = config.initial.key
  const timeline: string[] = []
  const fail = (value: unknown) => {
    const message = String(value instanceof Error ? value.message : value).slice(0, 1000)
    doc.dataset.formaError = message || 'Render failed'
    send({ type: 'forma:error', message })
  }
  window.addEventListener(
    'error',
    (e: Event) => {
      if (e instanceof ErrorEvent) fail(e.message)
      else if (e.target instanceof HTMLImageElement) fail('An image failed to load')
    },
    true,
  )
  window.addEventListener('unhandledrejection', (e) => fail(e.reason))

  const focusRing = document.createElement('div')
  Object.assign(focusRing.style, {
    position: 'fixed',
    pointerEvents: 'none',
    zIndex: '2147483647',
    display: 'none',
    boxShadow: 'inset 0 0 0 2px #635bff',
    background: 'rgba(90,83,236,.10)',
    borderRadius: '4px',
  })
  document.body.append(focusRing)
  focusRing.setAttribute('aria-hidden', 'true')
  const tabStops = new Map<HTMLElement, string | null>()
  const exposeTargets = () => {
    for (const el of root.querySelectorAll<HTMLElement>('[data-id]')) {
      if (
        !(el instanceof HTMLElement) ||
        el.tabIndex >= 0 ||
        el.closest('[aria-hidden="true"],[inert],:disabled')
      )
        continue
      tabStops.set(el, el.getAttribute('tabindex'))
      el.tabIndex = 0
    }
  }
  const addedTargets = new MutationObserver(exposeTargets)
  let highlighted: Element | undefined
  function highlight(el?: Element) {
    highlighted = el
    if (!picking || !el?.isConnected) {
      focusRing.style.display = 'none'
      return
    }
    const r = el.getBoundingClientRect()
    Object.assign(focusRing.style, {
      display: 'block',
      top: r.top + 'px',
      left: r.left + 'px',
      width: r.width + 'px',
      height: r.height + 'px',
    })
  }
  function picked(el: EventTarget | null) {
    const target = el instanceof Element ? el : root
    return target.closest('[data-id]') ?? target
  }
  function setPicking(active: boolean) {
    if (active === picking) return
    picking = active
    doc.toggleAttribute('data-forma-picking', picking)
    if (picking) {
      exposeTargets()
      addedTargets.observe(root, { childList: true, subtree: true })
      if (root.contains(document.activeElement)) highlight(picked(document.activeElement))
    } else {
      addedTargets.disconnect()
      for (const [el, previous] of tabStops) {
        if (el.getAttribute('tabindex') !== '0') continue
        if (previous === null) el.removeAttribute('tabindex')
        else el.setAttribute('tabindex', previous)
      }
      tabStops.clear()
      highlight()
    }
  }
  window.addEventListener('message', (e) => {
    if (
      host === window ||
      e.source !== host ||
      e.data?.type !== 'forma:pick' ||
      typeof e.data.active !== 'boolean'
    )
      return
    setPicking(e.data.active)
  })
  window.addEventListener('message', async (e) => {
    const msg = e.data
    if (
      e.source !== host ||
      host === window ||
      msg?.type !== 'forma:locate' ||
      msg.key !== key ||
      typeof msg.element !== 'string'
    )
      return
    await document.fonts.ready
    const matches = Array.from(root.querySelectorAll('[data-id]')).filter(
      (el) => el.getAttribute('data-id') === msg.element && el.getClientRects().length,
    )
    const result = { type: 'forma:located', key, element: msg.element }
    if (matches.length !== 1) {
      send({ ...result, matched: false })
      return
    }
    const element = matches[0]
    element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    const r = element.getBoundingClientRect()
    send({
      ...result,
      matched: true,
      x: (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2 / innerWidth,
      y: (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2 / innerHeight,
    })
  })
  function submitAnchor(element: Element, x?: number, y?: number) {
    const r = element.getBoundingClientRect()
    // A keyboard selection targets the center of the visible part of the element.
    const centerX = (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2
    const centerY = (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2
    const anchor: Anchor = {
      ...config.initial,
      key,
      width: innerWidth,
      height: innerHeight,
      x: Math.min(1, Math.max(0, (x ?? centerX) / innerWidth)),
      y: Math.min(1, Math.max(0, (y ?? centerY) / innerHeight)),
      element: element.getAttribute('data-id') || undefined,
      excerpt: (element.getAttribute('aria-label') || element.textContent || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 120),
    }
    send({ type: 'forma:anchor', anchor })
  }
  window.addEventListener(
    'mousemove',
    (e) => {
      if (picking) highlight(picked(e.target))
    },
    true,
  )
  window.addEventListener(
    'focusin',
    (e) => {
      if (!picking) return
      e.stopImmediatePropagation()
      highlight(picked(e.target))
    },
    true,
  )
  window.addEventListener(
    'focusout',
    () => {
      if (picking) highlight()
    },
    true,
  )
  for (const type of ['resize', 'scroll'])
    window.addEventListener(
      type,
      () => {
        if (picking) highlight(highlighted)
      },
      true,
    )
  window.addEventListener(
    'keydown',
    (ev) => {
      if (!picking) return
      ev.stopImmediatePropagation()
      // Keep native focus movement and browser shortcuts. The prototype's own Tab
      // handlers must not trap the reviewer in a menu or trigger navigation.
      if (ev.key === 'Tab' || ev.metaKey || ev.ctrlKey || ev.altKey) return
      ev.preventDefault()
      if (ev.repeat || ev.isComposing) return
      if (ev.key === 'Escape') {
        setPicking(false)
        send({ type: 'forma:cancel', key })
      } else if ((ev.key === 'Enter' || ev.key === ' ') && root.contains(document.activeElement)) {
        submitAnchor(picked(document.activeElement))
      }
    },
    true,
  )
  for (const type of [
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'touchstart',
    'touchend',
    'keyup',
    'click',
    'submit',
    'contextmenu',
  ]) {
    window.addEventListener(
      type,
      (ev) => {
        if (!picking) {
          // Prototype links and forms use go(), never a real transaction.
          if (
            type === 'submit' ||
            (type === 'click' && ev.target instanceof Element && ev.target.closest('a[href]'))
          )
            ev.preventDefault()
          return
        }
        ev.stopImmediatePropagation()
        if (type === 'touchstart' || type === 'touchend') return
        ev.preventDefault()
        if (type === 'click' && ev instanceof MouseEvent) {
          if (ev.detail === 0) submitAnchor(picked(ev.target))
          else submitAnchor(picked(ev.target), ev.clientX, ev.clientY)
        }
      },
      { capture: true, passive: false },
    )
  }

  // Simulate text enlargement without widening the viewport or magnifying images.
  // Measure every target before applying any styles to avoid multiplying em sizes.
  const scale = config.initial.fontScale ?? 1
  if (scale !== 1) {
    const applied = new Map<
      HTMLElement,
      { size: string; line: string; sizeAfter: string; lineAfter: string }
    >()
    const enlarge = () => {
      for (const [el, prev] of applied) {
        if (el.style.fontSize === prev.sizeAfter) el.style.fontSize = prev.size
        if (el.style.lineHeight === prev.lineAfter) el.style.lineHeight = prev.line
      }
      applied.clear()
      for (const el of root.querySelectorAll<HTMLElement>('*')) {
        if (!(el instanceof HTMLElement)) continue
        if (
          !el.matches('input,textarea,select,button') &&
          !Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim())
        )
          continue
        const css = getComputedStyle(el)
        const line = Number.parseFloat(css.lineHeight)
        applied.set(el, {
          size: el.style.fontSize,
          line: el.style.lineHeight,
          sizeAfter: Number.parseFloat(css.fontSize) * scale + 'px',
          lineAfter: Number.isFinite(line) ? line * scale + 'px' : el.style.lineHeight,
        })
      }
      for (const [el, change] of applied) {
        el.style.fontSize = change.sizeAfter
        el.style.lineHeight = change.lineAfter
        change.sizeAfter = el.style.fontSize
        change.lineAfter = el.style.lineHeight
      }
    }
    new MutationObserver(enlarge).observe(root, { subtree: true, childList: true, characterData: true })
  }

  // Apply only to a unique, declared anchor in the matching route and environment.
  // Restore authored values before React reconciles a reused node on navigation.
  const restore: (() => void)[] = []
  function refine() {
    for (const change of config.refinements?.[key] ?? []) {
      if (change.locale !== config.initial.locale || change.theme !== config.initial.theme) continue
      const nodes = root.querySelectorAll<HTMLElement>('[data-id="' + CSS.escape(change.element) + '"]')
      if (nodes.length !== 1) throw Error('Expected a unique element for ' + change.element)
      const node = nodes[0]
      if (change.text) {
        const child = node.firstChild
        if (
          node.childNodes.length !== 1 ||
          !(child instanceof Text) ||
          node.matches('textarea,select,[contenteditable]')
        )
          throw Error('This element needs a source edit to preserve its contents.')
        const old = child.data
        child.data = change.text
        restore.push(() => {
          if (child.data === change.text) child.data = old
        })
      }
      for (const [name, value] of Object.entries(change.style ?? {})) {
        const property = name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
        const previous = node.style.getPropertyValue(property)
        const priority = node.style.getPropertyPriority(property)
        node.style.setProperty(
          property,
          String(value) + (typeof value === 'number' && name !== 'fontWeight' ? 'px' : ''),
          'important',
        )
        restore.push(() => node.style.setProperty(property, previous, priority))
      }
    }
  }

  let sequence = 0,
    announced = false,
    burst = 0,
    lastChange = 0
  const go: PreviewProps['go'] = (id, value) => queueMicrotask(() => show(id, value))
  function show(screen: string, state?: string) {
    try {
      if (!Object.hasOwn(config.routes, screen))
        throw new Error('Unknown screen in this direction: ' + screen)
      const route = config.routes[screen]
      const next = state ?? route.states[0]
      if (!next || !route.states.includes(next)) throw new Error('Unknown state: ' + screen + '/' + next)
      key = screen + '/' + next
      timeline.push(key)
      const now = performance.now()
      burst = now - lastChange < 80 ? burst + 1 : 1
      lastChange = now
      if (burst > 32) throw new Error('Excessive navigation, check for a loop')
      if (timeline.length > 128) timeline.shift()
      doc.dataset.formaHistory = JSON.stringify(timeline)
      doc.dataset.formaKey = key
      const turn = ++sequence
      while (restore.length) restore.pop()!()
      if (route.entry !== active) {
        app?.unmount()
        active = route.entry
        stylesheet.textContent = styles[active]
        app = modules[active]()
      }
      app!.draw({
        screen,
        state: next,
        direction: config.direction.id,
        tokens: config.direction.tokens,
        locale: config.initial.locale || 'en',
        theme: config.initial.theme || 'light',
        go,
      })
      refine()
      if (turn > 1) send({ type: 'forma:navigate', key })
      requestAnimationFrame(() => {
        if (sequence === turn && !doc.dataset.formaError) {
          doc.dataset.formaReady = key
          if (!announced) {
            announced = true
            send({ type: 'forma:ready', key })
          }
        }
      })
    } catch (error) {
      fail(error)
    }
  }
  const [screen, state] = key.split('/')
  show(screen, state)
}
