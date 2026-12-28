import type { Page } from 'playwright'

export type Profile = 'web' | 'ios' | 'android' | 'rtl'
export type Problem = { code: string; severity: 'warning' | 'error'; message: string }

// These are Forma's browser heuristics. CSS pixels cannot establish native hit
// areas, safe area compatibility, keyboard handling or platform compliance.
export async function inspectProfile(page: Page, profile: Profile, locale: string) {
  const metrics = await page.evaluate((profile) => {
    const root = document.getElementById('forma-root')!
    const main = root.querySelector('main,[role=main]') ?? root.firstElementChild ?? root
    const visible = (el: HTMLElement) =>
      el.getClientRects().length > 0 &&
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    const targets = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button,a[href],input,select,textarea,[role=button],[role=checkbox],[role=switch],[role=tab],[role=link]',
      ),
    ).filter((el) => visible(el) && !el.matches(':disabled,[aria-disabled=true]'))
    const min = profile === 'ios' ? 44 : 48
    let small = 0,
      keyboard = 0,
      tiny = 0,
      numeric = 0
    for (const el of targets) {
      const boxes = [el]
      if (el instanceof HTMLInputElement && el.labels) boxes.push(...el.labels)
      if (
        boxes.every((box) => {
          const b = box.getBoundingClientRect()
          return b.width < min || b.height < min
        })
      )
        small++
      if (el.tabIndex < 0 && !el.closest('[role=tablist],[role=menu],[role=radiogroup]')) keyboard++
      if (el.matches('input,select,textarea') && parseFloat(getComputedStyle(el).fontSize) < 16) tiny++
      if (el.matches('input[type=tel],input[inputmode=numeric]') && getComputedStyle(el).direction === 'rtl')
        numeric++
    }
    const focused = document.activeElement
    const rect = focused?.getBoundingClientRect()
    return {
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      rtl: getComputedStyle(main).direction === 'rtl',
      arabic: /[\u0621-\u064A]/.test((root.innerText || '').slice(0, 10000)),
      hiddenFocus: Boolean(
        focused &&
        focused.matches('input,textarea') &&
        rect &&
        (rect.bottom > innerHeight + 1 || rect.top < -1),
      ),
      small,
      min,
      keyboard,
      tiny,
      numeric,
    }
  }, profile)
  const problems: Problem[] = []
  const warn = (code: string, message: string) => problems.push({ code, message, severity: 'warning' })
  const fail = (code: string, message: string) => problems.push({ code, message, severity: 'error' })
  if (metrics.overflow)
    fail('overflow', 'Page extends beyond the viewport. Inspect fixed widths and text wrapping.')
  if (metrics.hiddenFocus)
    warn('input-obscured', 'Focused field extends beyond the viewport. Check scrolling with a real keyboard.')
  if (profile === 'web' && metrics.keyboard)
    warn('tab-order', metrics.keyboard + ' actions are outside the Tab order. Check keyboard alternatives.')
  if ((profile === 'ios' || profile === 'android') && metrics.small)
    warn(
      'touch-target',
      metrics.small +
        ' controls have a dimension under ' +
        metrics.min +
        ' CSS px. Inspect hit areas and spacing.',
    )
  if (profile === 'ios' && metrics.tiny)
    warn('input-size', metrics.tiny + ' fields use text under 16 CSS px. Check focus zoom on iOS.')
  if (profile === 'rtl' || /^ar(?:-|$)/i.test(locale)) {
    if (!metrics.rtl)
      fail('rtl-direction', 'Arabic profile rendered left-to-right. Check the main layout direction.')
    if (!metrics.arabic) warn('arabic-copy', 'No Arabic letters detected. Verify translated content.')
    if (metrics.numeric)
      warn('bidi-input', 'Check cursor order, digits and country prefixes in right-to-left numeric fields.')
  }
  return problems
}
