import { z } from 'zod'

export const subjects = [
  'finance',
  'learning',
  'travel',
  'health',
  'football',
  'inbox',
  'delivery',
  'calendar',
] as const
export const artStyles = ['paper', 'outline', 'duotone'] as const
export type Subject = (typeof subjects)[number]
export type Theme = 'light' | 'dark'
export const artboard = { width: 360, height: 244 }
const color = z.string().regex(/^#[\da-fA-F]{6}$/)
const paint = z.union([z.enum(['paper', 'ink', 'primary', 'accent', 'muted', 'shade', 'none']), color])
const commands: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, Z: 0 }

// Keep the editable recipe independent of XML. Explicit absolute segments
// bound both the size of the artwork and the cost of rendering imported paths.
function validPath(data: string) {
  if (data.length > 8192 || !data.startsWith('M') || !/^[MLHVCQZ0-9. ]+$/.test(data)) return false
  const tokens = data.match(/[MLHVCQZ]|[0-9.]+/g) ?? []
  let drawn = false,
    closed = false
  for (let i = 0; i < tokens.length;) {
    const cmd = tokens[i++],
      count = commands[cmd]
    if (count === undefined || (closed && cmd !== 'M')) return false
    closed = cmd === 'Z'
    for (let j = 0; j < count; j++) {
      const token = tokens[i++]
      if (!token || !/^(?:\d+|\d*\.\d+)$/.test(token)) return false
      if (Number(token) > (cmd === 'V' || j % 2 ? artboard.height : artboard.width)) return false
    }
    if (cmd !== 'M' && cmd !== 'Z') drawn = true
  }
  return drawn
}
const artLayer = z
  .strictObject({
    path: z
      .string()
      .trim()
      .max(8192)
      .refine(validPath, 'Use explicit M L H V Q C Z commands with absolute coordinates inside 360 × 244.'),
    fill: paint.default('none'),
    stroke: paint.default('ink'),
    strokeWidth: z.number().positive().max(32).default(3),
    opacity: z.number().positive().max(1).default(1),
  })
  .refine((layer) => layer.fill !== 'none' || layer.stroke !== 'none', 'Give this layer a fill or stroke.')
type Layer = z.infer<typeof artLayer>
const metadata = z.string().trim().min(1).max(500)
export const artSpec = z
  .strictObject({
    subject: z.enum([...subjects, 'custom']),
    primary: color.default('#2555c4'),
    accent: color.default('#ffac49'),
    style: z.enum(artStyles).default('paper'),
    background: z.enum(['transparent', 'solid']).default('transparent'),
    layers: z.array(artLayer).max(64).default([]),
    source: metadata.optional(),
    license: metadata.optional(),
    description: z.string().trim().min(1).max(180).optional(),
  })
  .superRefine((spec, ctx) => {
    if (spec.subject === 'custom' && !spec.layers.length)
      ctx.addIssue({ code: 'custom', path: ['layers'], message: 'Add at least one layer to custom art.' })
    if (spec.layers.length && !spec.source)
      ctx.addIssue({ code: 'custom', path: ['source'], message: 'Describe the origin of custom layers.' })
  })
export type ArtSpec = z.infer<typeof artSpec>

// Original motifs. Each path is regular recipe data, so a preset can be
// converted to custom layers and reworked with exactly the same controls.
export function drawSubject(subject: Subject) {
  const layers: Layer[] = []
  function p(path: string, fill = 'none', stroke = 'ink', strokeWidth = 3, opacity = 1) {
    layers.push({ path, fill, stroke, strokeWidth, opacity })
  }
  function disk(x: number, y: number, r: number, fill: string, stroke = 'ink', width = 3) {
    const s = Number((r * 0.55228).toFixed(1))
    p(
      `M${x - r} ${y} C${x - r} ${y - s} ${x - s} ${y - r} ${x} ${y - r} C${x + s} ${y - r} ${x + r} ${y - s} ${x + r} ${y} C${x + r} ${y + s} ${x + s} ${y + r} ${x} ${y + r} C${x - s} ${y + r} ${x - r} ${y + s} ${x - r} ${y} Z`,
      fill,
      stroke,
      width,
    )
  }
  function spark(x: number, y: number, r: number) {
    p(
      `M${x} ${y - r} Q${x + 1} ${y - 1} ${x + r} ${y} Q${x + 1} ${y + 1} ${x} ${y + r} Q${x - 1} ${y + 1} ${x - r} ${y} Q${x - 1} ${y - 1} ${x} ${y - r} Z`,
      'accent',
      'ink',
      2,
    )
  }
  if (subject === 'finance') {
    p('M68 138 L199 44 Q219 32 228 53 L252 119 L112 166 Z', 'ink')
    p('M96 114 L183 28 Q193 19 205 29 L257 82 L140 150 Z', 'muted')
    p('M114 115 L190 40 Q196 46 202 41 L236 76 L146 132 Z', 'paper', 'ink', 2)
    disk(182, 83, 21, 'accent')
    p(
      'M73 100 L242 69 Q257 65 263 82 L282 169 Q285 186 269 190 L98 220 Q81 223 78 205 L59 122 Q55 104 73 100Z',
      'ink',
    )
    p(
      'M73 94 L238 65 Q255 61 258 78 L275 161 Q279 178 262 182 L95 212 Q78 215 75 198 L57 113 Q54 98 73 94Z',
      'primary',
    )
    p('M69 113 L88 199 L161 186', 'none', 'paper', 2, 0.75)
    p(
      'M271 100 L225 108 C189 115 198 160 231 156 L280 147 Q287 146 286 138 L280 107 Q279 99 271 100 Z',
      'accent',
    )
    disk(226, 132, 8, 'paper')
    disk(99, 62, 28, 'accent')
    disk(99, 62, 20, 'accent', 'ink', 1.6)
    p('M103 51 L92 65 L104 61 L96 74', 'none', 'ink', 3.5)
    spark(288, 60, 15)
    spark(52, 188, 10)
  }
  if (subject === 'learning') {
    p('M55 91 Q114 70 180 107 Q239 71 305 91 L299 206 Q247 183 180 218 Q116 184 60 206 Z', 'ink')
    p('M48 82 Q114 59 180 96 Q245 59 312 82 L298 197 Q242 177 180 210 Q117 177 62 197 Z', 'primary')
    p('M66 72 Q125 57 180 91 Q236 57 294 72 L284 185 Q225 171 180 202 Q135 171 76 185 Z', 'muted')
    p('M80 54 Q131 43 180 83 V194 Q128 155 89 170 Z', 'paper')
    p('M280 54 Q229 43 180 83 V194 Q232 155 271 170 Z', 'paper')
    p(
      'M104 82 Q130 80 157 97 M106 102 Q130 100 157 117 M108 122 Q129 122 144 131 M207 133 Q224 122 252 119 M207 152 Q224 141 244 139',
      'none',
      'ink',
      2,
    )
    p('M203 108 L218 76 L230 85 L244 67 L265 96 Q239 95 203 108 Z', 'accent', 'ink', 2.5)
    p('M228 177 L226 208 L239 195 L252 202 L255 170 Q233 172 228 177Z', 'accent')
    spark(177, 37, 18)
    spark(222, 31, 8)
  }
  if (subject === 'travel') {
    disk(172, 129, 88, 'muted')
    p(
      'M84 128 Q111 186 255 101 M105 72 Q146 121 227 60 M122 201 Q189 205 257 145 M153 43 C87 115 188 219 213 206 M147 45 C214 51 247 175 211 207 M147 45 L211 207',
      'none',
      'primary',
      2.5,
    )
    p('M157 30 C112 13 8 185 55 200 C79 208 122 187 155 164', 'none', 'ink', 3)
    p('M132 116 L300 34 L254 162 L207 133 L175 170 L173 126 Z', 'ink')
    p('M125 108 L301 28 L248 151 L203 123 L170 162 L169 119 Z', 'paper')
    p('M169 119 L301 28 L193 117 L170 162 Z', 'primary')
    p('M193 117 L203 123 L170 162 Z', 'accent')
    p('M193 117 L301 28 L248 151 Z', 'accent')
    disk(85, 188, 10, 'accent')
    spark(68, 67, 13)
    spark(285, 178, 8)
  }
  if (subject === 'health') {
    p(
      'M180 217 C135 193 65 150 65 91 C65 29 144 18 180 73 C216 18 295 29 295 91 C295 150 225 193 180 217 Z',
      'ink',
    )
    p(
      'M180 205 C135 181 65 142 65 86 C65 24 144 13 180 68 C216 13 295 24 295 86 C295 142 225 181 180 205 Z',
      'primary',
    )
    p('M84 87 Q88 58 117 54', 'none', 'paper', 6)
    const trace = 'M44 122 H135 L149 99 L166 146 L189 78 L207 129 L221 112 L227 122 H313'
    p(trace, 'none', 'ink', 12)
    p(trace, 'none', 'paper', 6)
    disk(44, 122, 9, 'accent')
    disk(313, 122, 9, 'accent')
    spark(270, 178, 18)
    spark(49, 55, 11)
  }
  if (subject === 'football') {
    p('M43 189 L173 116 L323 166 L166 222 Z', 'ink')
    p('M42 181 L170 107 L322 157 L166 214 Z', 'primary')
    p(
      'M70 178 L171 121 L290 159 L166 202 Z M101 163 L142 174 L113 185 M129 193 L230 140 M151 184 C121 172 173 145 209 156 C249 169 188 197 151 184 Z',
      'none',
      'paper',
      2.5,
    )
    p('M56 112 L98 90 M42 101 L120 61 M81 124 L117 104', 'none', 'ink', 4)
    disk(192, 91, 70, 'paper', 'ink', 3.5)
    p(
      'M156 48 L165 87 L134 111 M212 76 L219 45 L194 22 M216 115 L247 124 L261 104 M183 116 L175 149 L153 149 M175 149 L201 160 M131 64 L156 48 L159 30 M219 45 L244 44',
      'none',
      'ink',
      3,
    )
    p(
      'M162 84 L187 61 L216 75 L217 108 L182 120 Z M219 45 L213 24 Q234 30 245 47 Z M156 48 L131 64 Q138 42 159 30 Z M134 111 L145 144 Q128 132 123 106 Z M175 149 L201 160 Q180 163 158 152 Z M247 124 L229 151 Q254 136 261 104 Z',
      'ink',
    )
    spark(293, 91, 14)
    spark(112, 44, 10)
  }
  if (subject === 'inbox') {
    p('M61 112 L175 32 Q181 27 190 33 L300 114 V197 Q300 213 282 213 H79 Q61 213 61 197 Z', 'ink')
    p('M61 105 L175 25 Q181 20 190 26 L300 106 V192 Q300 205 282 205 H79 Q61 205 61 192 Z', 'muted')
    p('M103 165 L87 67 Q85 57 96 55 L242 37 Q252 36 254 45 L270 165 Z', 'paper')
    p('M124 88 L205 78 M126 104 L225 92 M129 120 L179 114', 'none', 'ink', 3)
    p('M61 105 L180 170 L300 106 V191 Q300 205 282 205 H79 Q61 205 61 191 Z', 'primary')
    p('M65 201 L158 141 Q180 126 202 141 L296 201 Q292 205 282 205 H79 Q68 205 65 201 Z', 'muted')
    disk(262, 60, 31, 'accent')
    p('M262 43 V62 M262 73 V74', 'none', 'ink', 6)
    spark(52, 64, 13)
    spark(316, 148, 9)
  }
  if (subject === 'delivery') {
    p('M58 178 H307 M72 209 H132 M186 209 H270', 'none', 'ink', 3)
    p('M88 90 H226 L218 173 H73 Z', 'muted')
    p('M215 94 H264 Q272 94 278 103 L305 139 V176 H205 Z', 'primary')
    p('M234 107 H264 L285 137 H230 Z', 'paper')
    p('M243 149 H232 M288 150 H305', 'none', 'ink', 3)
    p('M89 41 H211 Q221 41 220 51 L207 151 H75 Z', 'accent')
    p('M142 41 H170 L166 83 L153 72 L137 83 Z', 'paper')
    p('M91 137 H122 M94 125 H111 M35 84 H99 M45 102 H73 M27 121 H54', 'none', 'ink', 4)
    for (const x of [122, 258]) {
      disk(x, 178, 29, 'ink')
      disk(x, 178, 18, 'paper')
      disk(x, 178, 7, 'primary')
    }
    spark(266, 52, 17)
    spark(300, 75, 9)
  }
  if (subject === 'calendar') {
    p('M82 63 Q82 48 99 48 H267 Q282 48 282 63 V193 Q282 210 267 210 H99 Q82 210 82 193 Z', 'ink')
    p('M75 55 Q75 40 92 40 H260 Q275 40 275 55 V183 Q275 200 260 200 H92 Q75 200 75 183 Z', 'paper')
    p('M75 55 Q75 40 92 40 H260 Q275 40 275 55 V82 H75 Z', 'primary')
    p('M118 29 V58 M232 29 V58', 'none', 'ink', 15)
    p('M118 29 V58 M232 29 V58', 'none', 'paper', 8)
    for (const x of [109, 153, 197, 241])
      for (const y of [111, 140, 169]) if (x < 197 || y === 111) disk(x, y, 8, 'muted', 'ink', 2)
    disk(251, 172, 46, 'accent')
    p('M230 172 L244 185 L273 156', 'none', 'ink', 9)
    spark(42, 84, 13)
    spark(305, 58, 10)
  }
  return layers
}
function mix(from: string, to: string, weight: number) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          parseInt(from.slice(i, i + 2), 16) * (1 - weight) + parseInt(to.slice(i, i + 2), 16) * weight,
        )
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
export function renderArt(value: unknown, theme: Theme = 'light') {
  const spec = artSpec.parse(value)
  const dark = theme === 'dark'
  const paper = dark ? '#151921' : '#ffffff'
  const ink = dark ? '#f5f5ef' : '#192033'
  const primary = dark ? mix(spec.primary, paper, 0.15) : spec.primary
  const colors: Record<string, string> = {
    paper,
    ink,
    primary,
    accent: spec.accent,
    muted: mix(paper, primary, 0.3),
    shade: mix(primary, ink, 0.52),
    none: 'none',
  }
  if (spec.style === 'outline') Object.assign(colors, { primary: paper, muted: paper, shade: ink })
  if (spec.style === 'duotone')
    Object.assign(colors, { accent: mix(primary, paper, 0.48), ink: colors.shade })
  const layers = spec.subject === 'custom' ? spec.layers : [...drawSubject(spec.subject), ...spec.layers]
  const paint = (color: string) => colors[color] ?? color
  const paths = layers
    .map(
      (l) =>
        `<path d="${l.path}" fill="${paint(l.fill)}" stroke="${paint(l.stroke)}" stroke-width="${l.strokeWidth}" opacity="${l.opacity}"/>`,
    )
    .join('')
  const bg = spec.background === 'solid' ? `<rect width="360" height="244" fill="${paper}"/>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 244" width="360" height="244" stroke-linecap="round" stroke-linejoin="round">${bg}${paths}</svg>`
}
