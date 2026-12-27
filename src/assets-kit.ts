import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { iconNames, scenes, type KitSpec } from './assets.ts'
import { drawIcon, drawMark, illustration } from './assets-draw.ts'
import { displayFont } from './assets-font.ts'
import { json, type Item } from './assets-library.ts'
import { proof } from './assets-proof.ts'
import { creative } from './creative.ts'
import { digest, publishDirectory, writeFiles } from './store-history.ts'
import type { Files, Project } from './types.ts'

const themes = ['light', 'dark'] as const
function palette(color: string, theme: (typeof themes)[number]) {
  const value = creative({ kind: 'palette', color, theme })
  if (value.kind !== 'palette') throw Error('Missing color tokens')
  return value
}
function tokens(spec: ReturnType<typeof recipe>) {
  const type = creative({ kind: 'type', variant: spec.style })
  const motion = creative({ kind: 'motion', variant: spec.style })
  if (type.kind !== 'type' || motion.kind !== 'motion') throw Error('Missing design tokens')
  return {
    light: palette(spec.color, 'light'),
    dark: palette(spec.color, 'dark'),
    type,
    motion,
    font: { ...spec.font, coverage: 'U+0020–007E', role: 'Display', numerals: 'Tabular' },
    spacing: [4, 8, 12, 16, 24, 32, 48, 64],
    highlight: spec.highlight,
  }
}
export type KitTokens = ReturnType<typeof tokens>

function declarations(colors: Record<string, string>, prefix = '') {
  return Object.entries(colors)
    .map(
      ([role, value]) =>
        '  --forma-' + prefix + role.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()) + ': ' + value + ';',
    )
    .join('\n')
}
function css(t: KitTokens) {
  return `@font-face {
  font-family: "${t.font.family}";
  src: url("./display.otf") format("opentype");
  font-display: swap;
  font-style: normal;
  font-weight: 400;
  unicode-range: U+0020-007E;
}
:root {
  --forma-font: "${t.font.family}", system-ui, sans-serif;
  --forma-highlight: ${t.highlight};
${declarations(t.type.tokens, 'type-')}
${declarations(t.motion.tokens, 'motion-')}
${t.spacing.map((n) => '  --forma-space-' + n + ': ' + n / 16 + 'rem;').join('\n')}
}
:root, [data-theme="light"] {
${declarations(t.light.tokens)}
}
[data-theme="dark"] {
${declarations(t.dark.tokens)}
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
${declarations(t.dark.tokens)}
  }
}
@media (prefers-reduced-motion: reduce) {
  :root {
    --forma-motion-duration: 0ms;
    --forma-motion-lift: 0px;
  }
}
`
}
function recipe(project: Project, direction: Project['directions'][number], spec: KitSpec) {
  const name = spec.name ?? project.name.slice(0, 180)
  const root = name
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .slice(0, 26)
  const family = /^[a-z]/i.test(root) ? root + ' Display' : 'Forma Display'
  const icons = spec.icons ?? [...iconNames]
  const custom = spec.custom ?? []
  const ids = [...icons, ...custom.map((c) => c.id)]
  if (new Set(ids).size !== ids.length) throw Error('Duplicate icon names')
  const illustrations = spec.illustrations ?? [...scenes]
  if (new Set(illustrations).size !== illustrations.length) throw Error('Duplicate illustration names')
  const color =
    spec.color ?? [direction.tokens.brand, direction.accent].find((c) => /^#[A-Fa-f0-9]{6}$/.test(c))
  if (!color) throw Error('Specify a six-digit hex color in the kit spec')
  return {
    name,
    color,
    highlight: spec.highlight ?? '#ed8247',
    style: spec.style ?? 'balanced',
    mark: spec.mark ?? 'bloom',
    stroke: spec.stroke ?? 1.8,
    corners: spec.corners ?? 'round',
    ink: spec.ink ?? 'duotone',
    icons,
    custom,
    illustrations,
    license: spec.license,
    font: {
      overrides: spec.font?.overrides,
      family: spec.font?.family ?? family,
      style: spec.font?.style ?? 'bar',
      weight: spec.font?.weight ?? 85,
      width: spec.font?.width ?? 100,
      tracking: spec.font?.tracking ?? 42,
    },
  }
}

export function generateKit(
  project: Project,
  revision: string,
  preferred: string | undefined,
  input: KitSpec,
  out: string,
) {
  const direction = preferred
    ? project.directions.find((d) => d.id === preferred)
    : (project.directions.find((d) => d.recommended) ?? project.directions[0])
  if (!direction) throw Error('Unknown brand direction')
  const spec = recipe(project, direction, input)
  const kit = tokens(spec)
  const files: Files = Object.create(null),
    items: Item[] = []
  const origin = { source: 'Generated locally from original Forma masters v1', license: spec.license ?? null }
  function add(
    path: string,
    body: Buffer | string,
    meta: Omit<Item, 'path' | 'sha256' | 'source' | 'license'>,
    from = origin,
  ) {
    const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body)
    if (Object.hasOwn(files, path)) throw Error('Duplicate asset path')
    files[path] = bytes
    items.push({ path, sha256: digest(bytes), ...meta, ...from })
  }
  add('tokens.json', json(kit), { kind: 'tokens' })
  add('brand.css', css(kit), { kind: 'style' })
  const overrides = spec.font.overrides
  const fontOrigin = overrides
    ? { source: 'Forma masters with glyphs from ' + overrides.source, license: overrides.license ?? null }
    : origin
  add(
    'display.otf',
    displayFont(spec.font, fontOrigin.license ?? undefined),
    { kind: 'font', subject: spec.font.family },
    fontOrigin,
  )
  for (const theme of themes) {
    const colors = kit[theme].tokens
    add(theme + '/mark.svg', drawMark(spec.mark, colors.accent), {
      kind: 'mark',
      subject: spec.mark,
      theme,
      width: 96,
      height: 96,
    })
    for (const item of [...spec.icons, ...spec.custom]) {
      const stock = typeof item === 'string',
        subject = stock ? item : item.id
      add(
        theme + '/icons/' + subject + '.svg',
        drawIcon(item, spec, colors),
        { kind: 'icon', subject, theme, width: 24, height: 24 },
        stock ? origin : { source: item.source, license: item.license ?? null },
      )
    }
    for (const subject of spec.illustrations) {
      add(theme + '/illustrations/' + subject + '.svg', illustration(subject, colors, spec.highlight), {
        kind: 'illustration',
        theme,
        subject,
        width: 320,
        height: 224,
      })
    }
  }
  const dir = direction.id
  files['forma-assets.json'] = json({
    version: 1,
    project: project.id,
    revision,
    direction: dir,
    spec,
    items,
  })
  return publishDirectory(out, (stage) => {
    writeFiles(join(stage, 'kit'), files)
    writeFileSync(join(stage, 'preview.html'), proof(spec.name, dir, items, kit), { flag: 'wx' })
    return {
      id: project.id,
      revision,
      direction: dir,
      path: out,
      preview: join(out, 'preview.html'),
      manifest: join(out, 'kit', 'forma-assets.json'),
      total: items.length,
      icons: spec.icons.length + spec.custom.length,
      illustrations: spec.illustrations.length,
      font: kit.font,
      contrast: { light: kit.light.ratios, dark: kit.dark.ratios },
      missingLicense: items.filter((i) => !i.license).length,
    }
  })
}
