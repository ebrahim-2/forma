// Shared by the desktop specimen and the exported CSS, including the actual
// variable axes. Only the two packaged and versioned font masters are accepted.
export const faces = {
  sans: { name: 'Noto Sans Arabic', version: '2.012', width: true, folder: 'notosansarabic' },
  kufi: { name: 'Noto Kufi Arabic', version: '2.109', width: false, folder: 'notokufiarabic' },
} as const
export type Typeface = keyof typeof faces
export type TypeRole = { weight: number; width: number; size: number }
export const roles = ['title', 'body', 'label'] as const
export type RoleName = (typeof roles)[number]
export type TypeRecipe = Record<RoleName, TypeRole> & {
  family: string
  face: Typeface
  numerals: 'proportional' | 'tabular'
  sample: string
}
export const defaultType: TypeRecipe = {
  face: 'sans',
  family: 'Forma Studio',
  sample: 'تفاصيل اليوم',
  numerals: 'tabular',
  title: { weight: 680, width: 100, size: 38 },
  body: { weight: 420, width: 100, size: 17 },
  label: { weight: 560, width: 100, size: 14 },
}
export const proof = {
  arabic: 'تَجْرِبَة سَلِسَة لكل يوم',
  latin: 'A little closer to home',
  numbers: '0123456789  ٠١٢٣٤٥٦٧٨٩',
}
export const lineHeight = { title: 1.5, body: 1.85, label: 1.65 }

// Spaces, Arabic letters and Latin letters can safely appear in both CSS
// and the family name. The PostScript name uses a separate ASCII identifier.
export const familyPattern =
  /^[a-zA-Z\u0620-\u063f\u0641-\u064a][a-zA-Z0-9 \u0620-\u063f\u0641-\u065f\u0660-\u0669]{0,37}$/
export function familyAllowed(text: string) {
  return familyPattern.test(text.trim()) && !/^noto/i.test(text.trim())
}
export function typeDefaults(product: string): TypeRecipe {
  const family = product
    .replace(/[^a-zA-Z0-9 \u0620-\u063f\u0641-\u065f\u0660-\u0669]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 38)
    .trim()
  return { ...defaultType, family: familyAllowed(family) ? family : defaultType.family }
}
export function variation(face: Typeface, role: TypeRole) {
  return '"wght" ' + role.weight + (faces[face].width ? ', "wdth" ' + role.width : '')
}
export function proofText(recipe: TypeRecipe) {
  return [recipe.family, recipe.sample, proof.arabic, proof.latin, proof.numbers].join(' ')
}

// Both bundled masters have a Unicode format 12 cmap. Check real codepoint
// coverage rather than relying on FontFaceSet.check, which permits fallback.
export function readCoverage(font: DataView) {
  const u16 = (i: number) => font.getUint16(i)
  const u32 = (i: number) => font.getUint32(i)
  for (let i = 12; i < 12 + 16 * u16(4); i += 16) {
    if (u32(i) !== 0x636d6170) continue // cmap
    const cmap = u32(i + 8)
    for (let j = cmap + 4; j < cmap + 4 + 8 * u16(cmap + 2); j += 8) {
      const table = cmap + u32(j + 4)
      if (u16(table) !== 12) continue
      const ranges: [number, number][] = []
      for (let pos = table + 16; pos < table + 16 + 12 * u32(table + 12); pos += 12) {
        ranges.push([u32(pos) + (u32(pos + 8) === 0 ? 1 : 0), u32(pos + 4)])
      }
      return ranges
    }
  }
  throw Error('Missing Unicode coverage table')
}
export function missingGlyphs(text: string, ranges: ReturnType<typeof readCoverage>) {
  const chars = Array.from(new Set(text.normalize('NFC')))
  return chars.filter((ch) => {
    if (/^[\s\p{Cf}\ufe00-\ufe0f]$/u.test(ch)) return false
    const cp = ch.codePointAt(0)!
    return !ranges.some(([start, end]) => cp >= start && cp <= end)
  })
}
