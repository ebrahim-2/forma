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
      line: css.lineHeight,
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
    for (let i = 0; i < 1800 && elements.length < 240 && tree.nextNode(); i++) {
      const item = sample(tree.currentNode)
      if (item) elements.push(item)
    }
    window.parent.postMessage({ type: 'forma:system', key, elements }, '*')
  })
})()
