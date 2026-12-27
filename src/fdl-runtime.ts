// Emitted as source alongside each project's declarative model. The renderer
// keeps one React state per direction, shared across its screens and states.
export const runtime = String.raw`import {createElement, useState} from 'react'

export default function Scene(preview) {
  const [values, update] = useState(model.values)
  const key = preview.screen + '/' + preview.state
  const expand = value => value?.replace(/\{\{([a-z0-9-]+)\}\}/g, (_, name) => String(values[name]))
  const change = patch => update(previous => ({...previous, ...patch}))
  function act(action) {
    update(previous => {
      const next = {...previous, ...action.set}
      if (action.toggle) next[action.toggle] = !next[action.toggle]
      return next
    })
    if (action.go) preview.go(...action.go.split('/'))
  }
  function draw(node, index) {
    if (node.when && values[node.when.field] !== node.when.is) return null
    const attrs = {
      key: node.id ?? index,
      className: node.className,
      'data-id': node.id,
      'data-component': node.use,
      'data-variant': node.variant,
      'aria-label': expand(node.label),
      type: node.type ?? (node.tag === 'button' ? 'button' : undefined),
      placeholder: expand(node.placeholder),
      disabled: node.disabled,
      required: node.required,
    }
    if (node.on) {
      if (node.tag === 'form') {
        // Native navigation is disabled in the sandbox. Validate and commit
        // locally before the browser attempts to send the form.
        function submit(e) {
          e.preventDefault()
          if (e.currentTarget.reportValidity()) act(node.on)
        }
        attrs.onSubmit = submit
        attrs.onClick = e => {
          if (e.target.closest('button[type="submit"]')) submit(e)
        }
        attrs.onKeyDown = e => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.target.matches('input:not([type="checkbox"])')) {
            e.preventDefault()
            e.currentTarget.querySelector('button[type="submit"]')?.click()
          }
        }
      } else attrs.onClick = () => act(node.on)
    }
    if (node.bind) {
      const prop = node.type === 'checkbox' ? 'checked' : 'value'
      attrs[prop] = values[node.bind]
      attrs.onChange = e => change({[node.bind]: e.target[prop]})
    }
    const content = node.children?.map(draw) ?? expand(node.text)
    if (node.react) {
      const widget = createElement(widgets[node.react], {
        preview, values, change, params: node.props ?? {},
      }, content)
      return createElement(node.tag, attrs, widget)
    }
    return createElement(node.tag, attrs, content)
  }
  return <div className="fdl" key={key}>{draw(model.scenes[key],0)}</div>
}
`

export const defaults = `
.fdl{min-height:100dvh}
.fdl *,.fdl *::before,.fdl *::after{box-sizing:border-box;min-inline-size:0}
.fdl :where(h1,h2,h3,h4,h5,h6,p,ul,ol,li,blockquote,figure,fieldset){margin:0}
.fdl :where(input,select,textarea,button){font:inherit;color:inherit}
.fdl :where(button){cursor:pointer}
.fdl :where(button:disabled){cursor:default}
.fdl :where(:focus-visible){outline:3px solid currentColor;outline-offset:3px}
@media (prefers-reduced-motion:reduce){.fdl *{animation-duration:0s!important;transition-duration:0s!important}}
`
