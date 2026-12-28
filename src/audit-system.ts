import { createHash } from 'node:crypto'
import { z } from 'zod'
import { slug } from './validate.ts'
import type { Source } from './types.ts'
import { groupBy, type AuditIssue, type RecordIssue } from './audit-review.ts'
import type { Scene, Sample } from './audit-observe.ts'

// Exceptions are scoped to the measured evidence, including environment,
// selector and dimensions. A changed measurement needs fresh judgment.
export function auditFingerprint(id: string, issue: AuditIssue) {
  return createHash('sha256')
    .update(JSON.stringify([1, id, issue]))
    .digest('hex')
    .slice(0, 24)
}

const property = z.enum([
  'color',
  'backgroundColor',
  'borderRadius',
  'fontSize',
  'fontWeight',
  'paddingInlineStart',
])
const binding = z.strictObject({
  variant: slug,
  property,
  token: z.string().min(1).max(150),
  theme: z.enum(['light', 'dark']).optional(),
})
const rule = z.strictObject({
  direction: slug,
  component: slug,
  requiredVariants: z.array(slug).min(1).max(50).optional(),
  bindings: z.array(binding).min(1).max(50).optional(),
})
export const auditPolicy = z.strictObject({
  version: z.literal(1),
  components: z.array(rule).max(250).default([]),
  exceptions: z
    .array(
      z.strictObject({
        fingerprint: z.string().regex(/^[a-f0-9]{24}$/),
        reason: z.string().trim().min(8).max(500),
      }),
    )
    .max(500)
    .default([]),
})
type Policy = z.output<typeof auditPolicy>

function rgb(value: string) {
  if (/^#[\da-f]{3}([\da-f]{3})?$/i.test(value)) {
    const hex = value.length === 4 ? value.slice(1).replace(/./g, (s) => s + s) : value.slice(1)
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  }
  const m = value.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i)
  if (m && m.slice(1).every((n) => Number(n) <= 255)) return m.slice(1).map(Number)
}
function expected(property: keyof Sample['style'], value: string) {
  if (property === 'color' || property === 'backgroundColor') {
    const color = rgb(value)
    if (color) return 'rgb(' + color.join(', ') + ')'
  } else if (property === 'fontWeight') {
    if (/^[1-9]\d{0,2}$|^1000$/.test(value)) return value
  } else if (/^(0|\d+(?:\.\d+)?px)$/.test(value)) return parseFloat(value) + 'px'
}

export function policyFrom(source: Source) {
  const bytes = source.files['audit.json']
  const policy = auditPolicy.parse(bytes ? JSON.parse(bytes.toString('utf8')) : { version: 1 })
  const seen = new Set<string>()
  for (const item of policy.components) {
    const dir = source.project.directions.find((d) => d.id === item.direction)
    if (!dir) throw Error('Unknown audit direction ' + item.direction)
    const key = item.direction + '/' + item.component
    if (seen.has(key)) throw Error('Duplicate audit component ' + key)
    seen.add(key)
    if (!item.requiredVariants && !item.bindings) throw Error('Missing variant or token checks for ' + key)
    for (const b of item.bindings ?? []) {
      const value = Object.hasOwn(dir.tokens, b.token) ? dir.tokens[b.token] : undefined
      if (!value || !expected(b.property, value))
        throw Error('Missing or unsupported token for ' + key + ' ' + b.property + ' → ' + b.token)
    }
  }
  if (new Set(policy.exceptions.map((e) => e.fingerprint)).size !== policy.exceptions.length)
    throw Error('Duplicate audit exception')
  return policy
}

type Instance = { scene: Scene; node: Sample; component: string; inferred: boolean }
function cohort({ scene, node }: Instance) {
  const { locale, theme, width, height, fontScale } = scene.target
  return JSON.stringify([
    node.role,
    node.variant,
    node.disabled,
    node.selected,
    locale,
    theme,
    width,
    height,
    fontScale,
  ])
}

function indexInstances(scenes: Scene[]) {
  const all: Instance[] = []
  for (const scene of scenes) {
    for (const node of scene.elements) {
      if (node.component) all.push({ scene, node, component: node.component, inferred: false })
      else if (node.family)
        all.push({ scene, node, component: node.role + '.' + node.family, inferred: true })
    }
  }
  return groupBy(all, (i) => JSON.stringify([i.scene.direction.id, i.component, i.inferred]))
}

export function reviewSystem(scenes: Scene[], policy: Policy, complete: boolean, add: RecordIssue) {
  const groups = indexInstances(scenes)
  const summary = []
  for (const instances of groups.values()) {
    const first = instances[0]
    const direction = first.scene.direction.id
    // Only infer a family if it recurs outside the additional stress views.
    const baseline = instances.filter(
      (i) =>
        i.scene.target.fontScale === 1 &&
        i.scene.target.theme === 'light' &&
        i.scene.target.locale === 'en' &&
        i.scene.target.width === i.scene.direction.width,
    )
    if (first.inferred && baseline.length < 2) continue
    const variants = [...new Set(instances.map((i) => i.node.variant))].sort()
    const states = [...new Set(instances.map((i) => i.scene.target.key))]
    let variations = 0
    for (const peers of groupBy(instances, cohort).values()) {
      const styles = [...groupBy(peers, (i) => JSON.stringify(i.node.style)).values()].sort(
        (a, b) => b.length - a.length,
      )
      if (styles.length < 2) continue
      variations += styles.length - 1
      const base = styles[0][0]
      for (const [outlier] of styles.slice(1)) {
        const changed = (Object.keys(outlier.node.style) as (keyof Sample['style'])[])
          .filter((k) => outlier.node.style[k] !== base.node.style[k])
          .map((k) => k + ' ' + base.node.style[k] + ' → ' + outlier.node.style[k])
        add({
          code: 'component-drift',
          severity: first.inferred ? 'review' : 'warning',
          target: outlier.scene.target,
          selector: outlier.node.selector,
          evidence:
            first.component +
            '/' +
            outlier.node.variant +
            ' differs from ' +
            base.scene.target.key +
            ' ' +
            base.node.selector +
            ' in the same environment. ' +
            changed.join(', ') +
            '.',
          repair: first.inferred
            ? 'Verify that the repeated class identifies the same component. Name intentional variants explicitly.'
            : 'Reuse the shared component styling or mark the intentional difference with data-variant.',
        })
      }
    }
    summary.push({
      direction,
      component: first.component,
      inferred: first.inferred,
      variants,
      states: states.length,
      instances: instances.length,
      variations,
    })
  }
  reviewBindings(scenes, policy, complete, add, groups)
  return summary
}

export function reviewBindings(
  scenes: Scene[],
  policy: Policy,
  complete: boolean,
  add: RecordIssue,
  groups = indexInstances(scenes),
) {
  for (const rule of policy.components) {
    const available = scenes.filter((s) => s.direction.id === rule.direction)
    if (!available.length) continue
    const instances = groups.get(JSON.stringify([rule.direction, rule.component, false])) ?? []
    for (const variant of new Set(rule.requiredVariants)) {
      if (!complete || instances.some((i) => i.node.variant === variant)) continue
      const where =
        instances[0]?.scene ?? available.find((s) => s.target.key === s.direction.start) ?? available[0]
      add({
        code: 'missing-variant',
        severity: 'error',
        target: where.target,
        evidence:
          'No displayed ' +
          rule.component +
          '/' +
          variant +
          ' across ' +
          available.length +
          ' cases in ' +
          rule.direction +
          '.',
        repair:
          'Add a rendered state with data-component="' +
          rule.component +
          '" and data-variant="' +
          variant +
          '" or revise the requirement.',
      })
    }
    for (const b of rule.bindings ?? []) {
      const candidates = instances.filter(
        ({ node, scene }) =>
          node.variant === b.variant &&
          (!b.theme || scene.target.theme === b.theme) &&
          (b.property !== 'fontSize' || scene.target.fontScale === 1),
      )
      if (!candidates.length && complete)
        add({
          code: 'unverified-binding',
          severity: 'warning',
          target: available[0].target,
          evidence:
            'No eligible ' +
            rule.component +
            '/' +
            b.variant +
            ' sample for ' +
            b.property +
            ' → ' +
            b.token +
            (b.theme ? ' in ' + b.theme : '') +
            '.',
          repair: 'Render the bound variant and theme before relying on the system check.',
        })
      for (const { scene, node } of candidates) {
        const value = expected(b.property, scene.direction.tokens[b.token])
        if (node.style[b.property] === value) continue
        add({
          code: 'token-mismatch',
          severity: 'error',
          target: scene.target,
          selector: node.selector,
          evidence:
            rule.component +
            '/' +
            b.variant +
            ' computes ' +
            b.property +
            ' as ' +
            node.style[b.property] +
            ' while ' +
            b.token +
            ' is ' +
            value +
            '.',
          repair:
            'Use the declared token in this component or narrow the policy to the intended variant and theme.',
        })
      }
    }
  }
}

// A close match is evidence for review only. Semantic color roles must be
// declared before Forma can safely call a color difference a contract error.
export function reviewColors(scene: Scene, add: RecordIssue) {
  if (scene.target.theme !== 'light') return
  const colors = Object.entries(scene.direction.tokens)
    .map(([name, value]) => ({ name, rgb: rgb(value) }))
    .filter((c) => c.rgb)
  if (!colors.length) return
  const nodes = scene.elements.filter((n) => n.interactive || n.component || n.role === 'heading')
  for (const property of ['color', 'backgroundColor'] as const) {
    for (const [value, peers] of groupBy(nodes, (n) => n.style[property])) {
      const actual = rgb(value)
      if (!actual || peers.length < 2 || actual.every((v) => v === 255) || actual.every((v) => v === 0))
        continue
      const nearest = colors
        .map((c) => ({ name: c.name, distance: Math.max(...c.rgb!.map((v, i) => Math.abs(actual[i] - v))) }))
        .sort((a, b) => a.distance - b.distance)[0]
      if (!nearest.distance || nearest.distance > 8) continue
      add({
        code: 'near-token',
        severity: 'review',
        target: scene.target,
        selector: peers[0].selector,
        evidence:
          peers.length +
          ' instances use ' +
          property +
          ' ' +
          value +
          ', within ' +
          nearest.distance +
          ' per RGB channel of ' +
          nearest.name +
          ' (' +
          scene.direction.tokens[nearest.name] +
          ').',
        repair:
          'Compare the semantic role and contrast. Use the token if equivalent or name a distinct role.',
      })
    }
  }
}
