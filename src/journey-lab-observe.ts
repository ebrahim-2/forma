import type { Page } from 'playwright'

type Kind = 'input' | 'search' | 'select' | 'toggle' | 'choice' | 'link' | 'button' | 'navigation'
export type Probe = {
  css: string
  kind: Kind
  snapshot: string
  aria?: 'checked' | 'pressed' | 'selected'
  isBack: boolean
  isRecovery: boolean
  isOpen: boolean
  isEntry: boolean
  isPrimary: boolean
  sample?: string
  index?: number
  geometry: string
}
export type Frame = {
  key: string
  controls: Probe[]
  readouts: { css: string; value: string }[]
  limited: boolean
  regions: string[]
}

// Runs in the isolated preview. Keep field contents in memory for comparisons,
// never in the exported report. Selectors are generated here, not accepted as code.
function inventory(): Frame {
  const root = document.getElementById('forma-root')!
  const modal = root.querySelector('dialog:modal') ?? root
  const key = document.documentElement.dataset.formaReady!
  if (!key || document.documentElement.dataset.formaError) throw Error('Invalid preview')
  const visible = (el: HTMLElement) =>
    !!el.getClientRects().length &&
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    !el.closest('[hidden],[inert],[aria-hidden=true],:disabled,[aria-disabled=true]')
  function selector(el: HTMLElement) {
    const pieces: string[] = []
    for (let n: HTMLElement | null = el; n && n !== root; n = n.parentElement) {
      const name = n.dataset.id || n.id
      if (name && /^[A-Za-z][A-Za-z0-9_.-]{0,65}$/.test(name) && !/\d{7}/.test(name)) {
        const anchor = '[' + (n.dataset.id ? 'data-id' : 'id') + '="' + name + '"]'
        if (root.querySelectorAll(anchor).length === 1) {
          pieces.unshift(anchor)
          break
        }
      }
      pieces.unshift(
        n.localName + ':nth-child(' + (Array.prototype.indexOf.call(n.parentElement!.children, n) + 1) + ')',
      )
    }
    const path = pieces.join(' > ')
    return path.length <= 290 && root.querySelectorAll(path).length === 1 ? path : ''
  }
  const controls: Probe[] = []
  const elements = modal.querySelectorAll<HTMLElement>(
    'input,textarea,select,button,summary,[role=button],[role=option],[role=tab],[role=switch],[role=radio],[role=checkbox],a[href^="#"]',
  )
  const rtl = getComputedStyle(root.querySelector('main') ?? root).direction === 'rtl'
  let limited = elements.length > 180
  for (const el of Array.from(elements).slice(0, 180)) {
    if (!visible(el) || el.closest('a[target],a[download],form[action],button[formaction]')) continue
    const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
    const select = el instanceof HTMLSelectElement
    const id = (el.dataset.id ?? el.id ?? '') + ' ' + (el.dataset.component ?? '')
    const label = (el.getAttribute('aria-label') || el.innerText || '').trim().slice(0, 80)
    const identity = (
      id +
      ' ' +
      label +
      ' ' +
      (el.getAttribute('name') ?? '') +
      ' ' +
      (el.getAttribute('placeholder') ?? '')
    ).toLowerCase()
    const kindHint = (el.getAttribute('autocomplete') ?? '') + ' ' + identity
    if (
      /password|passcode|one-time-code|cc-|credit.?card|cvc|secret|رقم البطاقة|كلمة المرور|\botp\b/i.test(
        kindHint,
      )
    )
      continue
    if (
      field &&
      (el.readOnly ||
        !['text', 'search', 'checkbox', 'radio', 'number', 'tel', 'email', 'textarea', 'date'].includes(
          el.type,
        ))
    )
      continue
    const css = selector(el)
    if (!css) {
      limited = true
      continue
    }
    const aria = (['pressed', 'checked', 'selected'] as const).find((attr) =>
      /^(true|false)$/.test(el.getAttribute('aria-' + attr) ?? ''),
    )
    const nativeCheck = el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')
    const current = !!el.closest('nav,[role=navigation]') || el.hasAttribute('aria-current')
    let kind: Kind = current ? 'navigation' : el.tagName === 'A' ? 'link' : 'button'
    let sample: string | undefined,
      index: number | undefined,
      snapshot = ''
    if (nativeCheck || aria) {
      snapshot = nativeCheck ? String(el.checked) : el.getAttribute('aria-' + aria)!
      kind =
        el.matches('input[type=radio],[role=radio],[role=option],[role=tab]') ||
        aria === 'selected' ||
        (aria === 'pressed' && (el.parentElement?.querySelectorAll('[aria-pressed]').length ?? 0) > 1)
          ? 'choice'
          : 'toggle'
    } else if (select) {
      if (el.multiple) continue
      kind = 'select'
      index = Array.from(el.options).findIndex(
        (o, i) => i !== el.selectedIndex && !o.matches(':disabled') && !!o.value,
      )
      if (index < 0 || index > 9999) index = undefined
      snapshot = el.value
    } else if (field) {
      const searching =
        el.type === 'search' ||
        el.matches('[role=searchbox]') ||
        !!el.closest('[role=search]') ||
        /search|lookup|query|find|filter|بحث|ابحث|recherch|suchen|buscar|検索|搜索/i.test(identity)
      kind = searching ? 'search' : 'input'
      snapshot = el.value
      if (searching) sample = rtl ? 'ا' : 'a'
      else if (el.type === 'date') sample = el.value === '2027-06-15' ? '2027-06-16' : '2027-06-15'
      else if (el.type === 'email') sample = 'sample@example.invalid'
      else if (el.type === 'tel' || /phone|mobile|جوال|هاتف/.test(identity))
        sample = rtl ? '٧٧١٢٣٤٥٦٧' : '771234567'
      else if (el.type === 'number' || el.inputMode === 'numeric') sample = el.value === '2' ? '3' : '2'
      else sample = rtl ? 'فريق تجريبي' : 'Sample draft'
      if (el.maxLength > 0) sample = sample.slice(0, el.maxLength)
      if (sample === el.value) sample = undefined
    }
    const rect = el.getBoundingClientRect()
    const geometry = [
      rect.left / innerWidth,
      rect.top / innerHeight,
      rect.width / innerWidth,
      rect.height / innerHeight,
    ]
      .map((n) => Math.round(n * 12))
      .join(',')
    const isBack =
      /\b(back|return|close|dismiss|cancel|previous|retour|zurück|volver|atrás|fermer|indietro|kembali)\b|رجوع|العودة|إغلاق|عودة|返回|戻る|뒤로|назад/i.test(
        identity,
      )
    const isRecovery =
      /\b(retry|alternative|recover|resume|try again)\b|بديل|أعد المحاولة|إعادة المحاولة/i.test(identity)
    const isOpen =
      /\b(open|item|entry|detail|inspect|review|view|preview|result|row|edit|show)\b|معاينة|تفاصيل|عرض|تعديل/i.test(
        identity,
      )
    const isEntry =
      /\b(new|add|create|reserve|book|compose|start)\b|إضافة|جديد|حجز|احجز/i.test(identity) ||
      (el.childElementCount > 0 && /(^|-)open$/.test(Array.from(el.classList).join('-')))
    const isPrimary =
      /\b(next|confirm|apply|continue|submit|save|review)\b|تأكيد|التالي|متابعة|حفظ/i.test(identity) ||
      el.matches('[type=submit]')
    controls.push({
      css,
      kind,
      snapshot,
      aria,
      index,
      sample,
      isBack,
      isRecovery,
      isOpen,
      isEntry,
      isPrimary,
      geometry,
    })
    if (controls.length >= 100) {
      limited = true
      break
    }
  }
  // Only named readouts or semantic outputs. Don't capture arbitrary body text or telephone numbers.
  const readouts: Frame['readouts'] = []
  for (const el of Array.from(
    modal.querySelectorAll<HTMLElement>('output,[data-id],strong[id],bdi[id]'),
  ).slice(0, 150)) {
    if (!visible(el) || el.closest('button,a,input,textarea,select,[role=button]') || el.childElementCount)
      continue
    const value = el.innerText.trim().replace(/\s+/g, ' ')
    if (
      !value ||
      value.length > 30 ||
      !/[\p{Nd}]/u.test(value) ||
      value.replace(/[^\p{Nd}]/gu, '').length > 6
    )
      continue
    if (!/^[\p{Nd}.,\-+٪% ٫٬\p{Sc}]+$/u.test(value)) continue
    const css = selector(el)
    if (css) readouts.push({ css, value })
    if (readouts.length >= 6) break
  }
  const regions = Array.from(
    modal.querySelectorAll<HTMLElement>(
      'header,h1,h2,nav,aside,footer,form,table,dialog,[role=listbox],[role=tablist],[role=alert],[role=dialog],[role=grid]',
    ),
  )
    .slice(0, 40)
    .filter(visible)
    .map((el) => {
      const role = el.getAttribute('role')
      return role && ['listbox', 'tablist', 'alert', 'dialog', 'grid'].includes(role) ? role : el.localName
    })
  return { key, controls, readouts, limited, regions }
}

export async function inspectJourney(page: Page, keys: Set<string>, errors: string[]) {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  const info = await page.evaluate(inventory)
  if (errors.length || !keys.has(info.key)) throw Error('Unverified screen')
  return info
}
