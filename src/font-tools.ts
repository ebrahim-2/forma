import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { json, type Item } from './assets-library.ts'
import { digest, publishDirectory, writeFiles } from './store-history.ts'
import {
  defaultType,
  faces,
  familyAllowed,
  lineHeight,
  missingGlyphs,
  proof,
  proofText,
  readCoverage,
  roles,
  variation,
  type TypeRecipe,
} from './font-samples.ts'
import { makeVariable } from './font-variable.ts'

const role = z.strictObject({
  weight: z.number().int().min(100).max(900).optional(),
  width: z.number().int().min(63).max(100).optional(),
  size: z.number().int().min(11).max(96).optional(),
})
export const typeSpec = z.strictObject({
  family: z
    .string()
    .trim()
    .min(1)
    .max(38)
    .refine(
      familyAllowed,
      'Give the new family an original name using Arabic or Latin letters, numbers and spaces.',
    )
    .optional(),
  face: z.enum(['sans', 'kufi']).optional(),
  sample: z.string().trim().min(1).max(200).optional(),
  numerals: z.enum(['proportional', 'tabular']).optional(),
  title: role.optional(),
  body: role.optional(),
  label: role.optional(),
})
function resolveType(input: unknown): TypeRecipe {
  const spec = typeSpec.parse(input)
  const recipe = {
    family: spec.family ?? defaultType.family,
    face: spec.face ?? defaultType.face,
    sample: spec.sample ?? defaultType.sample,
    numerals: spec.numerals ?? defaultType.numerals,
    body: { ...defaultType.body, ...spec.body },
    title: { ...defaultType.title, ...spec.title },
    label: { ...defaultType.label, ...spec.label },
  }
  if (!faces[recipe.face].width && roles.some((name) => recipe[name].width !== 100))
    throw Error('Kufi has a fixed width. Select Sans to adjust the width.')
  return recipe
}

function roleCSS(recipe: TypeRecipe) {
  const base = [
    '@font-face {',
    '  font-family: "' + recipe.family + '";',
    '  src: url("./brand.ttf") format("truetype");',
    '  font-display: swap;',
    '  font-weight: 100 900;',
    '}',
    ':root { --forma-type-family: "' + recipe.family + '", system-ui, sans-serif; }',
  ]
  for (const name of roles) {
    const value = recipe[name]
    base.push(
      '.forma-type-' + name + ' {',
      '  font-family: var(--forma-type-family);',
      '  font-size: ' + value.size / 16 + 'rem;',
      '  line-height: ' + lineHeight[name] + ';',
      '  font-weight: ' + value.weight + ';',
      '  font-variation-settings: ' + variation(recipe.face, value) + ';',
      '  font-variant-numeric: ' + recipe.numerals + '-nums;',
      '  font-synthesis: none;',
      '}',
    )
  }
  return base.join('\n') + '\n'
}

function preview(recipe: TypeRecipe, missing: string[]) {
  const escape = (text: string) =>
    text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const rows = roles.map((name) => {
    const role = recipe[name]
    return (
      '<section><h2>' +
      name +
      ' · ' +
      role.weight +
      ' weight · ' +
      role.width +
      '% width · ' +
      role.size +
      ' px</h2>' +
      '<div class="forma-type-' +
      name +
      '"><p dir="auto">' +
      escape(recipe.sample) +
      '</p><p dir="rtl" lang="ar">' +
      proof.arabic +
      '</p>' +
      '<p>' +
      proof.latin +
      '</p><p>' +
      proof.numbers +
      '</p></div></section>'
    )
  })
  return [
    '<!doctype html><html lang="en"><meta charset="utf-8">',
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; font-src 'self' file:; style-src 'self' file: 'unsafe-inline'\">",
    '<title>' + recipe.family + ' · Forma type proof</title><link rel="stylesheet" href="./type/type.css">',
    '<style>body{margin:42px auto;padding-inline:24px;max-width:900px;color:#1b1b25;font:15px/1.45 system-ui,sans-serif}section{border-top:1px solid #dddde6;margin-top:28px}h2{font-size:15px;font-weight:600;color:#555a71;text-transform:capitalize}p{margin:0;overflow-wrap:anywhere}h1{overflow-wrap:anywhere}a{color:#4737c8}</style>',
    '<main><h1><bdi>' + recipe.family + '</bdi></h1>',
    '<p>Variable TrueType · Derived from ' +
      faces[recipe.face].name +
      ' · <a href="./type/OFL.txt">SIL OFL 1.1</a></p>',
    missing.length
      ? '<p>Fallback needed for <bdi>' + escape(missing.join(' ')) + '</bdi></p>'
      : '<p>Every sample character is mapped. Inspect joining and marks in the target app.</p>',
    ...rows,
    '</main></html>',
  ].join('\n')
}

export async function exportType(input: unknown, out: string) {
  const recipe = resolveType(input)
  const face = faces[recipe.face]
  const master = readFileSync(new URL('../fonts/' + recipe.face + '.ttf', import.meta.url))
  const ofl = readFileSync(new URL('../fonts/' + recipe.face + '-OFL.txt', import.meta.url))
  const font = makeVariable(master, recipe)
  const missing = missingGlyphs(
    proofText(recipe),
    readCoverage(new DataView(font.buffer, font.byteOffset, font.length)),
  )
  const source =
    face.name + ' ' + face.version + ' · https://github.com/google/fonts/tree/main/ofl/' + face.folder
  const tokens = {
    family: recipe.family,
    numerals: recipe.numerals,
    source,
    roles: Object.fromEntries(
      roles.map((name) => [
        name,
        { ...recipe[name], lineHeight: lineHeight[name], variation: variation(recipe.face, recipe[name]) },
      ]),
    ),
  }
  const files: Record<string, Buffer> = {
    'brand.ttf': font,
    'type.css': Buffer.from(roleCSS(recipe)),
    'tokens.json': json(tokens),
  }
  const items: Item[] = Object.entries(files).map(([path, bytes]) => ({
    path,
    sha256: digest(bytes),
    source: path === 'brand.ttf' ? source : 'Forma Type studio',
    subject: recipe.family,
    kind: path === 'brand.ttf' ? 'font' : path === 'type.css' ? 'style' : 'tokens',
    license: path === 'brand.ttf' ? 'SIL Open Font License 1.1' : null,
  }))
  publishDirectory(out, (stage) => {
    writeFiles(join(stage, 'type'), {
      ...files,
      'OFL.txt': ofl,
      'recipe.json': json(recipe),
      'forma-assets.json': json({ version: 1, items }),
      'NOTICE.txt': Buffer.from(
        [
          source,
          'Source SHA-256 ' + digest(master),
          'Copyright 2022 The Noto Project Authors (https://github.com/notofonts/arabic)',
          ...(recipe.face === 'kufi' ? ['Copyright 2019-2022 Google LLC. All Rights Reserved.'] : []),
          'Forma generated the ' +
            recipe.family +
            ' family with a new identity and product-specific variable instances.',
          'The original outlines and OpenType shaping, positioning and variation data are retained.',
          'Distribute this font with its SIL Open Font License 1.1 (OFL.txt).',
        ].join('\n') + '\n',
      ),
    })
    writeFiles(stage, { 'preview.html': Buffer.from(preview(recipe, missing)) })
  })
  return {
    path: out,
    previewPath: join(out, 'preview.html'),
    directory: join(out, 'type'),
    fontPath: join(out, 'type', 'brand.ttf'),
    manifest: join(out, 'type', 'forma-assets.json'),
    tokens,
    missing,
    source,
    license: 'OFL-1.1',
    sha256: digest(font),
  }
}
