import { documentSchema, type FdlDocument, type FdlNode, type FdlStyle } from './fdl-schema.ts'
import type { Files, Source, State, Screen, Project } from './types.ts'
import { sourceFrom } from './validate.ts'
import { defaults, runtime } from './fdl-runtime.ts'

export const designName = 'design.fdl.json'
export const generated = (file: string) =>
  ['project.json', designName].includes(file) || file.startsWith('fdl-out/')

function required<T>(obj: Record<string, T> | undefined, name: string, kind: string): T {
  if (!obj || !Object.hasOwn(obj, name)) throw Error('Unknown ' + kind + ' ' + name)
  return obj[name]
}

// Merge by declaration so changing the gap on one breakpoint preserves its
// columns and all other breakpoints. Properties can use CSS or JS spelling.
export function mergeStyle<T extends FdlStyle>(a: T, b: FdlStyle): T {
  const merged = { ...a, ...b }
  for (const prop of ['style', 'dark', 'focus', 'hover'] as const) {
    if (b[prop]) merged[prop] = { ...a[prop], ...b[prop] }
  }
  if (b.at) {
    merged.at = { ...a.at }
    for (const [key, value] of Object.entries(b.at)) merged.at[key] = { ...a.at?.[key], ...value }
  }
  return merged
}

function sheet(tokens: Record<string, string>, breakpoints: Record<string, number>) {
  const cache = new Map<string, string>()
  const rules = [defaults]
  function declarations(properties: FdlStyle['style']) {
    return Object.entries(properties ?? {})
      .map(([name, raw]) => {
        const prop = name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
        const value = String(raw).replace(/\$([a-z0-9-]+)/g, (_, token) => {
          required(tokens, token, 'token')
          return 'var(--fdl-' + token + ')'
        })
        return prop + ':' + value
      })
      .join(';')
  }
  rules.push(
    '.fdl{' +
      Object.entries(tokens)
        .map(([k, v]) => {
          if (/\$[a-z0-9]/.test(v)) throw Error('Direction tokens must contain literal values')
          return '--fdl-' + k + ':' + v
        })
        .join(';') +
      '}',
  )
  function classFor(node: FdlNode) {
    const base: Record<string, string> = {}
    if (node.layout) {
      base.display = node.layout === 'grid' ? 'grid' : 'flex'
      if (node.layout === 'stack') base.flexDirection = 'column'
    }
    const at = Object.entries(node.at ?? {})
      .map(([name, props]) => ({
        width: required(breakpoints, name, 'breakpoint'),
        css: declarations(props),
      }))
      .sort((a, b) => a.width - b.width)
    const style = declarations({ ...base, ...node.style })
    const dark = declarations(node.dark)
    const hover = declarations(node.hover)
    const focus = declarations(node.focus)
    if (!style && !dark && !hover && !focus && !at.length) return
    const key = JSON.stringify({ style, at, dark, hover, focus })
    if (cache.has(key)) return cache.get(key)
    const name = 'f' + cache.size
    const selector = '.fdl .' + name
    cache.set(key, name)
    if (style) rules.push(selector + '{' + style + '}')
    for (const rule of at)
      rules.push('@media(min-width:' + rule.width + 'px){' + selector + '{' + rule.css + '}}')
    if (dark) rules.push('[data-theme="dark"] ' + selector + '{' + dark + '}')
    if (hover) rules.push('@media(hover:hover){' + selector + ':hover{' + hover + '}}')
    if (focus) rules.push(selector + ':focus-visible{' + focus + '}')
    return name
  }
  return { classFor, rules }
}

function checkBindings(node: FdlNode, values: FdlDocument['values']) {
  const { tag, bind, type, on, react, when, children, text } = node
  const field = (name: string) => required(values, name, 'field')
  function assign(name: string, value: unknown) {
    if (typeof field(name) !== typeof value) throw Error('Incompatible value for ' + name)
  }
  for (const s of [text, node.label, node.placeholder]) {
    if (!s) continue
    for (const match of s.matchAll(/\{\{([a-z0-9-]+)\}\}/g)) field(match[1])
    if (/\{\{|\}\}/.test(s.replace(/\{\{[a-z0-9-]+\}\}/g, ''))) throw Error('Invalid field expression')
  }
  if (when) assign(when.field, when.is)
  if (bind) {
    if (!['input', 'select', 'textarea'].includes(tag!)) throw Error('Bind requires a form field')
    assign(bind, type === 'checkbox' ? false : '')
  }
  if (
    type &&
    (tag === 'button'
      ? !['submit', 'button'].includes(type)
      : tag !== 'input' || ['submit', 'button'].includes(type))
  )
    throw Error('Invalid type for ' + tag)
  if ((tag === 'input' || tag === 'textarea') && (text !== undefined || children || react))
    throw Error('Fields use bind, not children')
  if (children && text !== undefined) throw Error('Choose text or children')
  if (node.props && !react) throw Error('Only React components receive props')
  if (on) {
    if (!['button', 'form'].includes(tag!) || type === 'submit') throw Error('Use on with a button or form')
    if (!on.go && !on.toggle && !Object.keys(on.set ?? {}).length) throw Error('Empty action')
    if (on.toggle) assign(on.toggle, true)
    for (const [name, value] of Object.entries(on.set ?? {})) assign(name, value)
  }
}

// Expand component references before generating assets. Bound depth and total
// work, including repeated component instances, independently of input size.
export function compileFdl(input: unknown, extras: Files = {}): Source {
  const doc = documentSchema.parse(input)
  const { version: _v, components, breakpoints = {}, values = {}, screens, ...metadata } = doc
  const project: Project = { ...metadata, screens: [] }
  const files: Files = Object.create(null)
  for (const [name, bytes] of Object.entries(extras)) {
    if (generated(name)) throw Error('Reserved FDL file ' + name)
    files[name] = bytes
  }
  if (new Set(Object.values(breakpoints)).size !== Object.keys(breakpoints).length)
    throw Error('Duplicate breakpoint widths')
  const save = (name: string, content: string) => {
    files[name] = Buffer.from(content)
  }
  save(designName, JSON.stringify(doc, null, 2) + '\n')
  let remaining = 20000,
    bytes = 0
  const built = new Map<string, Screen>()
  for (const direction of doc.directions) {
    const css = sheet(direction.tokens, breakpoints)
    const scenes: Record<string, unknown> = Object.create(null)
    const widgets = new Set<string>()
    const stem = 'fdl-out/' + direction.id
    for (const screen of screens.filter((s) => s.direction === direction.id)) {
      const used = new Set<string>()
      const states = screen.states.map(({ ui, next: links, ...state }) => {
        const key = screen.id + '/' + state.id
        const ids = new Set<string>()
        const next: NonNullable<State['next']> = [...(links ?? [])]
        function expand(input: FdlNode, stack: string[], depth = 0): unknown {
          if (--remaining < 0 || depth > 40) throw Error('FDL expansion limit exceeded')
          const { use, variant } = input
          let node = input
          let inherited = stack
          if (use) {
            if (stack.includes(use)) throw Error('Component cycle ' + stack.concat(use).join(' > '))
            const { variants, ...base } = required(components, use, 'component')
            const style = variant ? required(variants, variant, 'variant on ' + use + ':') : {}
            node = mergeStyle(mergeStyle(base, style), input)
            used.add(use)
            if (input.children === undefined) inherited = stack.concat(use)
          } else if (variant) throw Error('Variant requires use')
          const {
            children,
            style: _style,
            hover: _hover,
            focus: _focus,
            at: _at,
            dark: _dark,
            layout: _layout,
            ...attrs
          } = node
          attrs.tag ??= 'div'
          checkBindings(attrs.tag === node.tag ? node : { ...node, tag: attrs.tag }, values)
          if (attrs.id) {
            if (ids.has(attrs.id)) throw Error('Duplicate element ' + attrs.id)
            ids.add(attrs.id)
          }
          if (attrs.react) {
            required(files, attrs.react, 'React module')
            widgets.add(attrs.react)
          }
          if (attrs.on?.go) {
            const action = attrs.on.action ?? attrs.label ?? attrs.text ?? attrs.id
            if (!action) throw Error('Name the navigation action')
            if (!next.some((e) => e.to === attrs.on!.go && e.action === action))
              next.push({ action, to: attrs.on.go })
          }
          bytes += JSON.stringify({
            ...attrs,
            style: _style,
            at: _at,
            hover: _hover,
            focus: _focus,
            dark: _dark,
          }).length
          if (bytes > 6_000_000) throw Error('Expanded FDL is too large')
          return {
            ...attrs,
            className: css.classFor(node),
            children: children?.map((n) => expand(n, inherited, depth + 1)),
          }
        }
        try {
          scenes[key] = expand(ui, [])
        } catch (error) {
          throw Error(key + ': ' + (error as Error).message)
        }
        return { ...state, next }
      })
      built.set(screen.id, { ...screen, states, entry: stem + '.tsx', components: [...used] })
    }
    const modules = [...widgets].sort()
    const imports = modules.map((name, i) => 'import Widget' + i + ' from "../' + name + '"')
    const registry = modules.map((name, i) => JSON.stringify(name) + ':Widget' + i).join(',')
    save(
      stem + '.tsx',
      [
        'import model from "./' + direction.id + '.json"',
        'import "./' + direction.id + '.css"',
        ...imports,
        'const widgets = {' + registry + '}',
        runtime,
      ].join('\n'),
    )
    save(stem + '.css', css.rules.join('\n'))
    save(stem + '.json', JSON.stringify({ values, scenes }))
  }
  project.screens = screens.map((s) => {
    const screen = built.get(s.id)
    if (!screen) throw Error('Unknown direction on ' + s.id)
    return screen
  })
  save('project.json', JSON.stringify(project, null, 2) + '\n')
  return sourceFrom(files)
}
