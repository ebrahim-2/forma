// This miniature review is local to the page. Nothing goes to Codex or a booking service.
const demo = document.querySelector('#demo')
const revision = demo.querySelector('#revision')
revision.hidden = false
demo.querySelector('.sample').textContent = 'Interactive example'
revision.addEventListener('click', () => {
  const updated = demo.classList.toggle('revised')
  revision.querySelector('use').setAttribute('href', updated ? '#redo' : '#play')
  revision.querySelector('span').textContent = updated ? 'Show original' : 'Preview change'
  demo.querySelector('#demo-status').textContent = updated
    ? 'Walking times added. Valley Falls takes two hours. Tenaya Lake takes 90 minutes.'
    : 'Original screens restored. Walking times are hidden.'
})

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

// The links also open standalone screenshots without JavaScript, or with a modifier key.
const screenshot = document.querySelector('.screenshot')
const views = document.querySelectorAll('.views a')
for (const link of views) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    for (const view of views) view.removeAttribute('aria-current')
    link.setAttribute('aria-current', 'true')
    const title = link.querySelector('strong').textContent
    const image = screenshot.querySelector('img')
    image.src = link.href
    image.alt = title
    screenshot.href = link.href
    screenshot.setAttribute('aria-label', title + '. Open full-size screenshot')
    document.querySelector('#tour-status').textContent = title + ' screenshot selected.'
  })
}

const copy = document.querySelector('.terminal button')
const commands = document.querySelector('pre code')
const result = document.querySelector('.clipboard')
copy.hidden = false
copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(commands.textContent)
    result.textContent = 'Setup commands copied.'
  } catch {
    const range = document.createRange()
    range.selectNodeContents(commands)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    result.textContent = 'Clipboard access unavailable. Copy the selected commands from the Edit menu.'
  }
})
