import { z } from 'zod'
import { families } from './icon-catalog.ts'
import type { Store } from './store.ts'
import { revision, slug } from './validate.ts'

export const iconNames = [
  'home',
  'search',
  'add',
  'back',
  'forward',
  'check',
  'close',
  'settings',
  'user',
  'heart',
  'star',
  'clock',
  'calendar',
  'pin',
  'bookmark',
  'bag',
  'mail',
  'menu',
  'layers',
  'download',
  'play',
  'pause',
  'camera',
  'share',
] as const
export const scenes = ['arrival', 'invitation', 'discovery', 'service', 'growth', 'delivery'] as const
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const caption = z.string().trim().min(1).max(180)
const iconPath = z
  .string()
  .trim()
  .max(3000)
  .regex(/^M[MLHVQCZ0-9 ,.+-]+$/)
  .describe('Absolute SVG commands M L H V Q C Z in a 24 unit square. Repeat commands explicitly.')
const customIcon = z.strictObject({
  id: slug,
  path: iconPath,
  detail: iconPath.optional(),
  source: caption,
  license: caption.optional(),
})
export const kitSpec = z.strictObject({
  name: caption.optional(),
  color: color.optional(),
  highlight: color.optional(),
  style: z.enum(['balanced', 'expressive', 'compact']).optional(),
  mark: z.enum(['bloom', 'orbit', 'fan']).optional(),
  stroke: z.number().min(1).max(3).optional(),
  corners: z.enum(['round', 'square']).optional(),
  ink: z.enum(['text', 'accent', 'duotone']).optional(),
  icons: z.array(z.enum(iconNames)).max(iconNames.length).optional(),
  custom: z.array(customIcon).max(64).optional(),
  illustrations: z.array(z.enum(scenes)).max(scenes.length).optional(),
  font: z
    .strictObject({
      family: z
        .string()
        .trim()
        .regex(/^[A-Za-z][A-Za-z0-9 ]{0,37}$/)
        .optional(),
      style: z.enum(['dot', 'tile', 'bar']).optional(),
      weight: z.number().int().min(50).max(96).optional(),
      width: z.number().int().min(70).max(130).optional(),
      overrides: z
        .strictObject({
          source: caption,
          license: caption.optional(),
          glyphs: z.record(
            z.string().regex(/^[!-~]$/),
            z
              .array(z.string().regex(/^[.#]{5}$/))
              .min(1)
              .max(9),
          ),
        })
        .optional(),
      tracking: z.number().int().min(0).max(180).optional(),
    })
    .optional(),
  license: caption.optional().describe('User supplied license declaration for generated work only'),
})
export type KitSpec = z.infer<typeof kitSpec>
export const assetKind = z.enum([
  'mark',
  'icon',
  'illustration',
  'image',
  'font',
  'video',
  'motion',
  'tokens',
  'style',
])
const out = z.string().min(1).max(4096)
const iconId = slug.refine(
  (s) => !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9]|constructor|prototype)$/.test(s),
  'Use a portable icon filename',
)
const iconRecipe = z.strictObject({
  icons: z
    .array(
      z.union([
        z.strictObject({
          id: iconId,
          icon: z
            .string()
            .max(150)
            .regex(/^[a-z0-9-]+:[a-z0-9][a-z0-9-]*$/)
            .describe('Qualified icon from search, e.g. hugeicons:calendar-01'),
        }),
        customIcon.extend({ id: iconId }),
      ]),
    )
    .min(1)
    .max(64),
  color: color.optional(),
  size: z.number().int().min(12).max(96).optional(),
  stroke: z.number().min(1).max(3).optional(),
})
export const assetOps = {
  icons: [
    'Search local icon packs by family and query. Alternatively supply a spec to render original paths or named icons. Omit out for inline SVG or export a new directory with previews and licenses.',
    {
      family: z.enum(families).optional(),
      query: z.string().trim().max(120).optional(),
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      spec: iconRecipe.optional(),
      out: out.trim().min(1).optional(),
    },
  ],
  'brand-kit': [
    'Create a standalone brand kit including light and dark SVG families, a generated Latin display OTF, CSS, design tokens, source recipes and a visual proof.',
    { id: slug, revision, direction: slug.optional(), spec: kitSpec.optional(), out },
  ],
  assets: [
    'List assets and provenance in a project revision. Optionally export all matched originals and their index to a new folder.',
    {
      id: slug,
      revision,
      kind: assetKind.optional(),
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().min(1).max(200).optional(),
      out: out.optional(),
    },
  ],
} as const
export async function assetOperation(store: Store, op: string, args: unknown, access: (s: string) => string) {
  if (op === 'icons') {
    const { spec, out, ...filters } = z.strictObject(assetOps.icons[1]).parse(args)
    const { findIcons, renderIcons } = await import('./icon-export.ts')
    if (!spec) {
      if (out) throw Error('Supply an icon spec to export a folder')
      return findIcons(filters)
    }
    if (Object.values(filters).some((v) => v !== undefined))
      throw Error(
        'Use family, query, offset and limit for search only. Name the family on each icon in spec.',
      )
    return renderIcons(spec, out ? access(out) : undefined)
  }
  if (op === 'brand-kit') {
    const a = z.strictObject(assetOps[op][1]).parse(args)
    const { generateKit } = await import('./assets-kit.ts')
    return generateKit(
      store.source(a.id, a.revision).project,
      a.revision,
      a.direction ?? store.summary(a.id, a.revision).selected ?? undefined,
      a.spec ?? {},
      access(a.out),
    )
  }
  if (op === 'assets') {
    const a = z.strictObject(assetOps[op][1]).parse(args)
    const { catalog } = await import('./assets-library.ts')
    return catalog(store.source(a.id, a.revision).files, { ...a, out: a.out ? access(a.out) : undefined })
  }
  throw Error('Unknown asset operation')
}
