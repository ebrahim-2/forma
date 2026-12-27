import { z } from 'zod'
import { schema, slug, stateKey, stateSchema, text } from './validate.ts'

// FDL is data. Styling values are single declarations, never rules or imports.
// React code goes through the existing isolated project compiler.
const value = z.union([z.string().max(10000), z.boolean(), z.number().finite()])
const values = z.record(slug, value)
const property = z.string().regex(/^[a-z][A-Za-z0-9-]{0,79}$/)
const cssValue = z
  .string()
  .min(1)
  .max(500)
  .refine(
    (s) => !/[{};<>@\\\u0000-\u001f]|\/\*|url\s*\(/i.test(s),
    'Use a single CSS value without rules, URLs or comments',
  )
const style = z.record(property, z.union([cssValue, z.number().finite()]))
const presentation = z.strictObject({
  style: style.optional(),
  at: z.record(slug, style).optional(),
  hover: style.optional(),
  focus: style.optional(),
  dark: style.optional(),
})
const action = z.strictObject({
  go: stateKey.optional(),
  set: values.optional(),
  toggle: slug.optional(),
  action: text.optional(),
})
const condition = z.strictObject({ field: slug, is: value })
const tag = z.enum([
  'main',
  'article',
  'section',
  'aside',
  'header',
  'footer',
  'nav',
  'div',
  'span',
  'h1',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'p',
  'strong',
  'em',
  'small',
  'time',
  'figure',
  'figcaption',
  'output',
  'blockquote',
  'fieldset',
  'legend',
  'label',
  'form',
  'input',
  'textarea',
  'button',
  'select',
  'option',
  'details',
  'summary',
])
const attributes = {
  ...presentation.shape,
  tag: tag.optional(),
  layout: z.enum(['row', 'stack', 'grid']).optional(),
  react: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9_-]{0,79}\.tsx$/)
    .optional(),
  props: values.optional(),
  text: z.string().max(10000).optional(),
  label: text.optional(),
  placeholder: text.optional(),
  type: z
    .enum(['text', 'email', 'date', 'checkbox', 'number', 'search', 'tel', 'submit', 'button'])
    .optional(),
  required: z.boolean().optional(),
  disabled: z.boolean().optional(),
  bind: slug.optional(),
  when: condition.optional(),
  on: action.optional(),
}
const atomic = z.strictObject({
  ...attributes,
  id: slug.optional(),
  use: slug.optional(),
  variant: slug.optional(),
})
export type FdlNode = z.infer<typeof atomic> & { children?: FdlNode[] }
const children: z.ZodOptional<z.ZodType<FdlNode[]>> = z.lazy(() => z.array(nodeSchema).max(500)).optional()
export const nodeSchema = atomic.extend({ children })
const component = z.strictObject({
  ...attributes,
  children: nodeSchema.shape.children,
  variants: z.record(slug, presentation).optional(),
})
const screen = schema.shape.screens.element.omit({ entry: true, components: true }).extend({
  states: z.array(stateSchema.extend({ ui: nodeSchema })).min(1),
})
export const documentSchema = schema.extend({
  version: z.literal(2),
  breakpoints: z.record(slug, z.number().int().min(200).max(4096)).optional(),
  values: values.optional(),
  components: z.record(slug, component).optional(),
  screens: z.array(screen).min(1),
  directions: z.array(schema.shape.directions.element.extend({ tokens: z.record(slug, cssValue) })).min(1),
})
export const fdlEdits = z
  .array(
    z.discriminatedUnion('op', [
      z.strictObject({ op: z.literal('node'), key: stateKey, id: slug, set: nodeSchema.omit({ id: true }) }),
      z.strictObject({ op: z.literal('component'), name: slug, set: component }),
      z.strictObject({ op: z.literal('variant'), name: slug, variant: slug, set: presentation }),
      z.strictObject({ op: z.literal('token'), direction: slug, name: slug, value: cssValue }),
      z.strictObject({ op: z.literal('value'), name: slug, value }),
    ]),
  )
  .min(1)
  .max(100)
export type FdlDocument = z.infer<typeof documentSchema>
export type FdlStyle = z.infer<typeof presentation>
export type FdlEdits = z.infer<typeof fdlEdits>
export type FdlComponent = z.infer<typeof component>
