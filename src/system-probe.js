// Appended only to a requested preview's existing sandboxed script. Keep this
// file self-contained so a synced artboard can be sampled without rebuilding.
;(() => {
  const root = document.getElementById('forma-root')
  const status = document.documentElement.dataset
  const controls =
    'button,a[href],input,textarea,select,summary,[role="tab"],[role="link"],[role="menuitem"],[role="button"],[role="checkbox"],[role="switch"],[role="radio"],[role="slider"],[role="textbox"],[role="combobox"],[contenteditable=true]'
  const fields =
    'input,textarea,select,[role="textbox"],[role="combobox"],[contenteditable]:not([contenteditable=false])'
  const short = (value) => value?.slice(0, 240).replace(/\s+/g, ' ').trim().slice(0, 80) || ''
  const round = (n) => Math.round(n * 100) / 100
  const px = (value) => (value.endsWith('px') ? round(parseFloat(value)) : 0)
  const visible = (node) => node.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false

  // Read individual text runs, never a container's innerText or a control's
  // value. A button can wrap its caption in a span alongside an icon.
  function caption(node, deep) {
    if (node.matches(fields)) return ''
    if (!deep) {
      for (let i = 0; i < Math.min(24, node.childNodes.length); i++) {
        const child = node.childNodes[i]
        if (child.nodeType === 3 && short(child.data)) return short(child.data)
      }
      return ''
    }
    const tree = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
    for (let i = 0; i < 24 && tree.nextNode(); i++) {
      const parent = tree.currentNode.parentElement
      if (!parent || parent.closest(fields + ',style,script,svg') || !visible(parent)) continue
      const text = short(tree.currentNode.data)
      if (text) return text
    }
    return ''
  }

  // Keep a sentence together when emphasis changes only its colour.
  function specimenText(node, css) {
    const direct = caption(node, false)
    if (!direct || !node.childElementCount) return direct
    let run = ''
    for (const child of Array.from(node.childNodes).slice(0, 24)) {
      if (child.nodeType === 3) run += child.data.slice(0, 240)
      else if (child.nodeType === 1) {
        if (
          !child.matches('span,strong,b,em,bdi,i,mark') ||
          child.matches(fields + ',' + controls) ||
          child.childElementCount ||
          !visible(child) ||
          child.getAttribute('aria-hidden') === 'true'
        )
          return direct
        const style = getComputedStyle(child)
        if (
          style.display !== 'inline' ||
          style.visibility !== 'visible' ||
          style.opacity === '0' ||
          style.fontFamily !== css.fontFamily ||
          style.fontSize !== css.fontSize ||
          style.fontWeight !== css.fontWeight ||
          style.fontStyle !== css.fontStyle
        )
          return direct
        run += child.textContent.slice(0, 240)
      }
    }
    return short(run) || direct
  }

  function fontData(elements) {
    const wanted = new Set(elements.filter((e) => e.specimen).map((e) => e.font))
    const result = []
    let total = 0
    function read(rules, depth = 0) {
      if (depth > 4) return
      for (const rule of rules) {
        if (result.length >= 32 || total > 22 * 1024 * 1024) return
        if (rule.cssRules) read(rule.cssRules, depth + 1)
        if (rule.type !== CSSRule.FONT_FACE_RULE) continue
        const style = rule.style
        const family = style.getPropertyValue('font-family').replace(/["']/g, '').trim()
        if (!wanted.has(family)) continue
        const src = style.getPropertyValue('src')
        const hit = /data:[^;,]{0,100};base64,([a-zA-Z0-9+/=]+)/.exec(src)
        if (!hit || hit[1].length > 8000000) continue
        total += hit[1].length
        const raw = atob(hit[1])
        const bytes = new Uint8Array(raw.length)
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
        result.push({
          family,
          weight: style.getPropertyValue('font-weight') || 'normal',
          style: style.getPropertyValue('font-style') || 'normal',
          range: style.getPropertyValue('unicode-range'),
          bytes: bytes.buffer,
        })
      }
    }
    for (const sheet of document.styleSheets) {
      try {
        read(sheet.cssRules)
      } catch {
        /* Only inline font data is eligible. */
      }
    }
    return result
  }

  // Transfer only static drawing primitives. Keep project CSS, events, links,
  // references and arbitrary markup in the sandbox. The viewer validates the
  // resulting records again before constructing an SVG.
  const geometry = {
    path: ['d'],
    line: ['x1', 'x2', 'y1', 'y2'],
    rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
    circle: ['cx', 'cy', 'r'],
    ellipse: ['cx', 'cy', 'rx', 'ry'],
    polygon: ['points'],
    polyline: ['points'],
  }
  const ink = document.createElement('canvas').getContext('2d')
  function colorValue(value, color) {
    if (value === 'none') return 'none'
    if (value === 'currentColor') value = color
    if (/^rgba?\(/.test(value)) return value
    if (!ink || !CSS.supports('color', value) || /[;(]/.test(value)) return ''
    ink.fillStyle = value
    return ink.fillStyle
  }
  // A project's bundled SVG import may be an img data URL. Decode a small,
  // standalone vector only. Never load external URLs or attach a parsed node.
  function bundledVector(img) {
    const src = img.currentSrc || img.src
    if (!src || src.length > 100000 || !/^data:image\/svg\+xml[;,]/i.test(src)) return
    const i = src.indexOf(',')
    if (i < 0) return
    const content = src.slice(i + 1)
    const xml = /;base64$/i.test(src.slice(0, i))
      ? new TextDecoder().decode(Uint8Array.from(atob(content), (c) => c.charCodeAt(0)))
      : decodeURIComponent(content)
    if (/<!|<\?(?!xml\s)|<style|<script|<image|<foreignObject|href\s*=\s*(?!["']#)|url\s*\(/i.test(xml))
      return
    const root = new DOMParser().parseFromString(xml, 'image/svg+xml').documentElement
    if (root?.localName === 'svg' && root.namespaceURI === 'http://www.w3.org/2000/svg') return root
  }
  const ratio = (value) => (value.endsWith('%') ? parseFloat(value) / 100 : parseFloat(value))
  function vectorFor(node, rect) {
    const inline = node.localName === 'svg'
    const svg = inline ? node : bundledVector(node)
    if (!svg) return
    const vb = svg.viewBox.baseVal
    const box =
      vb.width > 0 && vb.height > 0
        ? [vb.x, vb.y, vb.width, vb.height]
        : [0, 0, svg.width.baseVal.value || rect.width, svg.height.baseVal.value || rect.height]
    const shapes = []
    const screen = inline ? svg.getScreenCTM() : null
    let inverse = screen?.inverse()
    if (screen && (screen.a < 0 || screen.d < 0 || screen.b || screen.c)) {
      // A root transform, including an RTL mirror, belongs to the specimen.
      // Undo only the viewport fit in this case so its orientation survives.
      const scale = Math.min(rect.width / box[2], rect.height / box[3])
      inverse = new DOMMatrix()
        .translate(box[0] + box[2] / 2, box[1] + box[3] / 2)
        .scale(1 / scale)
        .translate(-rect.x - rect.width / 2, -rect.y - rect.height / 2)
    }
    let count = 0,
      bytes = 0
    function draw(n, parent, opacity, matrix, depth, attached = inline) {
      if (depth > 12 || ++count > 150) return false
      const tag = n.localName
      if (['defs', 'title', 'desc', 'metadata'].includes(tag)) return true
      if (
        n.namespaceURI !== 'http://www.w3.org/2000/svg' ||
        (n !== svg && tag !== 'g' && tag !== 'use' && !Object.hasOwn(geometry, tag))
      )
        return false
      const style = attached ? getComputedStyle(n) : n.style
      const attr = (key, fallback) => style.getPropertyValue(key) || n.getAttribute(key) || fallback
      const read = (key, fallback) => attr(key, parent ? parent(key, fallback) : fallback)
      if (attr('display', '') === 'none' || attr('visibility', '') === 'hidden') return true
      if (['clip-path', 'mask', 'mask-image', 'filter'].some((k) => attr(k, 'none') !== 'none')) return false
      opacity *= ratio(attr('opacity', '1'))
      if (opacity <= 0) return true
      if (!attached && n.transform) {
        const list = n.transform.baseVal
        if (list.numberOfItems > 24) return false
        for (let i = 0; i < list.numberOfItems; i++) matrix = matrix.multiply(list.getItem(i).matrix)
      }
      // Some icon sets define a primitive once and reuse it. Resolve only a
      // fragment within this same SVG. Do not transfer a reference or an ID.
      if (tag === 'use') {
        const ref = n.getAttribute('href') || n.getAttribute('xlink:href') || ''
        if (!/^#[A-Za-z_][A-Za-z0-9_-]{0,119}$/.test(ref)) return false
        const target = svg.querySelector('defs ' + ref)
        if (!target || !Object.hasOwn(geometry, target.localName)) return false
        if (attached) matrix = inverse.multiply(n.getScreenCTM())
        return draw(
          target,
          read,
          opacity,
          matrix.translate(n.x.baseVal.value, n.y.baseVal.value),
          depth + 1,
          false,
        )
      }
      if (n === svg || tag === 'g') {
        for (const child of n.children)
          if (!draw(child, read, opacity, matrix, depth + 1, attached)) return false
        return true
      }
      if (shapes.length >= 96) return false
      const props = {}
      for (const key of geometry[tag]) {
        const value = n.getAttribute(key)
        if (!value) continue
        bytes += value.length
        if (bytes > 60000) return false
        props[key] = value
      }
      const color = read('color', 'black')
      const shape = {
        tag,
        geometry: props,
        opacity,
        fill: colorValue(read('fill', 'black'), color),
        stroke: colorValue(read('stroke', 'none'), color),
        fillOpacity: ratio(read('fill-opacity', '1')),
        strokeOpacity: ratio(read('stroke-opacity', '1')),
        strokeWidth: parseFloat(read('stroke-width', '1')),
        lineCap: read('stroke-linecap', 'butt'),
        lineJoin: read('stroke-linejoin', 'miter'),
        miter: parseFloat(read('stroke-miterlimit', '4')),
        fillRule: read('fill-rule', 'nonzero'),
        vectorEffect: read('vector-effect', 'none'),
      }
      const dashes = read('stroke-dasharray', 'none')
      if (dashes !== 'none') {
        if (dashes.length > 640) return false
        shape.dashes = dashes.split(/[,\s]+/).map(parseFloat)
        shape.offset = parseFloat(read('stroke-dashoffset', '0'))
      }
      if (attached && inverse) matrix = inverse.multiply(n.getScreenCTM())
      if (matrix) {
        const values = [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f].map(
          (n) => Math.round(n * 1e6) / 1e6,
        )
        if (values.some((v, i) => v !== [1, 0, 0, 1, 0, 0][i])) shape.matrix = values
      }
      shapes.push(shape)
      return true
    }
    if (!draw(svg, null, 1, inline ? null : new DOMMatrix(), 0) || !shapes.length) return
    return { box, width: round(rect.width), height: round(rect.height), shapes }
  }

  function iconName(node) {
    const named =
      short(node.dataset.icon) || short(node.getAttribute('aria-label')) || short(node.getAttribute('alt'))
    if (named) return named
    // Lucide emits the authored alias after its canonical class.
    const names = short(node.getAttribute('class')).split(' ').reverse()
    const match = names
      .map((c) => /^(?:lucide|icon-tabler|tabler-icon|hugeicons?)-([A-Za-z0-9-]+)$/.exec(c))
      .find(Boolean)
    return match
      ? short(match[1].replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase()))
      : short(node.querySelector('title')?.textContent) || short(node.dataset.id)
  }

  function sample(node) {
    const tag = node.localName
    if (node.matches('style,script,option,svg *') || node.parentElement.closest(fields)) return
    const r = node.getBoundingClientRect()
    if (
      r.width < 1 ||
      r.height < 1 ||
      r.right <= 0 ||
      r.bottom <= 0 ||
      r.x >= innerWidth ||
      r.y >= innerHeight ||
      !visible(node)
    )
      return
    const css = getComputedStyle(node)
    if (css.visibility !== 'visible' || css.opacity === '0') return
    const interactive = node.matches(controls) || node.tabIndex >= 0
    const heading = node.matches('h1,h2,h3,h4,h5,h6,[role=heading]')
    const specimen = node.matches('img,svg,canvas,video')
      ? ''
      : node.matches(fields)
        ? short(node.getAttribute('placeholder'))
        : specimenText(node, css)
    const label =
      short(node.getAttribute('aria-label')) ||
      short(node.getAttribute('placeholder')) ||
      caption(node, interactive || heading)
    const id = short(node.dataset.id)
    const component = short(node.dataset.component)
    const role =
      short(node.getAttribute('role')) ||
      (tag === 'a' ? 'link' : interactive ? tag : heading ? 'heading' : label ? 'text' : '')
    const padding = [css.paddingTop, css.paddingRight, css.paddingBottom, css.paddingLeft].map(px)
    const radius = px(css.borderTopLeftRadius)
    const gap = px(css.rowGap) || px(css.columnGap)
    if (
      !role &&
      !id &&
      !component &&
      !node.dataset.variant &&
      !node.matches('svg,img,canvas,video') &&
      !gap &&
      !radius &&
      !padding.some(Boolean) &&
      css.boxShadow === 'none' &&
      css.backgroundColor === 'rgba(0, 0, 0, 0)' &&
      css.backgroundImage === 'none' &&
      !px(css.borderTopWidth)
    )
      return
    return {
      tag,
      role,
      label,
      controlText: interactive ? caption(node, true) : '',
      specimen,
      style: css.fontStyle,
      spacing: css.letterSpacing,
      id,
      component,
      variant: short(node.dataset.variant) || 'default',
      x: round(r.x),
      y: round(r.y),
      width: round(r.width),
      height: round(r.height),
      color: css.color,
      background: css.backgroundColor,
      font: short(css.fontFamily.split(',')[0].replace(/["']/g, '')),
      size: px(css.fontSize),
      weight: css.fontWeight,
      line: css.lineHeight.endsWith('px') ? px(css.lineHeight) + 'px' : css.lineHeight,
      radius,
      gap,
      padding,
      shadow: css.boxShadow.length <= 320 ? css.boxShadow : 'none',
      interactive,
      disabled: node.matches(':disabled,[aria-disabled=true]'),
    }
  }

  // The runtime announces its first render on the prior animation callback.
  // Wait for fonts and layout before recording viewport-space crop geometry.
  requestAnimationFrame(async () => {
    const key = status.formaReady
    if (!root || !key || status.formaError) return
    await document.fonts.ready
    await new Promise(requestAnimationFrame)
    if (status.formaKey !== key || status.formaError) return
    const tree = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
    const elements = []
    const controlsByNode = new Map()
    let remaining = 1024 * 1024
    for (let i = 0; i < 1800 && elements.length < 240 && tree.nextNode(); i++) {
      const node = tree.currentNode
      const item = sample(node)
      if (!item) continue
      elements.push(item)
      if (item.interactive) controlsByNode.set(node, item)
      if (remaining <= 0 || !node.matches('svg,img')) continue
      try {
        const vector = vectorFor(node, item)
        if (!vector) continue
        remaining -= JSON.stringify(vector).length
        if (remaining < 0) continue
        item.vector = vector
        item.iconName = iconName(node)
        const owner = controlsByNode.get(node.parentElement.closest(controls))
        if (owner && !owner.vector) {
          owner.vector = vector
          owner.iconName = item.iconName
        }
      } catch {
        // Unsupported SVGs still retain their source location and dimensions.
      }
    }
    const faces = fontData(elements)
    window.parent.postMessage(
      { type: 'forma:system', key, elements, faces },
      '*',
      faces.map((f) => f.bytes),
    )
  })
})()
