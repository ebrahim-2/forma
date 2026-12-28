import { z } from 'zod'

export const hex = z.string().regex(/^#[\da-fA-F]{6}$/)
const name = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[^\u0000-\u001f]+$/)
const distance = z.number().min(-4096).max(4096)
const size = z.number().positive().max(4096)
const scale = z.number().min(0).max(16)
const unit = z.number().min(0).max(1)
const pose = {
  x: distance,
  y: distance,
  fill: hex,
  rotation: z.number().min(-1080).max(1080).optional(),
  opacity: unit.optional(),
  scaleX: scale.optional(),
  scaleY: scale.optional(),
}
const keyframe = z.strictObject({
  ...pose,
  x: distance.optional(),
  y: distance.optional(),
  fill: hex.optional(),
  at: unit.positive().describe('Fraction of the duration, greater than 0 and at most 1'),
})
const layer = {
  ...pose,
  name,
  input: name
    .optional()
    .describe('Animate this layer with an independent Boolean. Defaults to the scene input.'),
  keys: z
    .array(keyframe)
    .min(1)
    .max(32)
    .optional()
    .describe('Animate only the specified properties. Rotation uses degrees.'),
}
const frame = { width: size, height: size }
const circle = z.strictObject({ ...layer, shape: z.literal('ellipse'), ...frame })
const rect = z.strictObject({
  ...layer,
  shape: z.literal('rect'),
  ...frame,
  radius: z.number().min(0).max(2048).optional(),
})
const polygon = z.strictObject({
  ...layer,
  shape: z.literal('polygon'),
  points: z
    .array(z.tuple([distance, distance]))
    .min(3)
    .max(128),
})
const dimension = z.int().min(8).max(1024)
export const sceneSchema = z.strictObject({
  name,
  width: dimension,
  height: dimension,
  input: name.optional().describe('Boolean input. Defaults to active.'),
  durationMs: z.int().min(80).max(3000),
  ease: z.enum(['linear', 'smooth', 'out']).optional(),
  layers: z
    .array(z.discriminatedUnion('shape', [rect, circle, polygon]))
    .min(1)
    .max(64)
    .describe('Back to front. Positions are centers. Polygon coordinates are relative to the pivot.'),
})
export type Scene = z.infer<typeof sceneSchema>
export type Layer = Scene['layers'][number]
export const channels = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity', 'fill'] as const
export type Channel = (typeof channels)[number]
export const frames = (s: Scene) => Math.round(s.durationMs * 0.06)
export const layerInput = (scene: Scene, layer: Layer) => layer.input ?? scene.input ?? 'active'
export const inputs = (scene: Scene) => [
  ...new Set([scene.input ?? 'active', ...scene.layers.map((layer) => layerInput(scene, layer))]),
]

export function stateNames(index: number) {
  return ['Idle', 'On', 'Off'].map((state) => (index === 0 ? state : state + ' ' + (index + 1)))
}

export function validateScene(scene: Scene) {
  const names = new Set<string>()
  const moves = new Set<string>()
  const controls = inputs(scene)
  if (controls.length > 4) throw Error('Use up to four independent inputs on a single artboard.')
  for (const layer of scene.layers) {
    if (names.has(layer.name)) throw Error('Duplicate layer name: ' + layer.name)
    names.add(layer.name)
    if (layer.shape === 'rect' && (layer.radius ?? 0) > Math.min(layer.width, layer.height) / 2)
      throw Error('Corner radius exceeds half the short side: ' + layer.name)
    let previous = 0
    for (const key of layer.keys ?? []) {
      const frame = Math.round(key.at * frames(scene))
      if (frame <= previous)
        throw Error('Keyframes must increase and occupy separate frames at 60 fps: ' + layer.name)
      previous = frame
      if (!channels.some((c) => key[c] !== undefined)) throw Error('Empty keyframe: ' + layer.name)
      if (channels.some((c) => key[c] !== undefined && key[c] !== initial(layer, c)))
        moves.add(layerInput(scene, layer))
    }
  }
  for (const control of controls)
    if (!moves.has(control)) throw Error('Animate at least one layer for the input “' + control + '”.')
  return scene
}

export function initial(layer: Layer, channel: Channel) {
  return layer[channel] ?? (channel === 'rotation' ? 0 : 1)
}

export function still(scene: Scene, on: boolean | ReadonlySet<string>) {
  const parts = scene.layers.map((layer) => {
    const active = typeof on === 'boolean' ? on : on.has(layerInput(scene, layer))
    const p = active ? Object.assign({}, layer, ...(layer.keys ?? [])) : layer
    const attrs = `fill="${p.fill}" opacity="${p.opacity ?? 1}" transform="translate(${p.x} ${p.y}) rotate(${p.rotation ?? 0}) scale(${p.scaleX ?? 1} ${p.scaleY ?? 1})"`
    if (layer.shape === 'polygon')
      return `<polygon points="${layer.points.map((pair) => pair.join(',')).join(' ')}" ${attrs}/>`
    const { width: w, height: h } = layer
    return layer.shape === 'ellipse'
      ? `<ellipse rx="${w / 2}" ry="${h / 2}" ${attrs}/>`
      : `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${layer.radius ?? 0}" ${attrs}/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${scene.width}" height="${scene.height}" viewBox="0 0 ${scene.width} ${scene.height}">\n  ${parts.join('\n  ')}\n</svg>\n`
}
