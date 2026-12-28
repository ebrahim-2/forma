import {
  channels,
  frames,
  initial,
  inputs,
  layerInput,
  stateNames,
  type Scene,
  type Channel,
  type Layer,
} from './motion-scene.ts'

// RIVE 7.0 baseline object stream. The numeric tags are the public typeKey and
// propertyKey constants from rive-runtime/include/rive/generated. See docs/motion.md.
const kind = {
  backboard: 23,
  artboard: 1,
  shape: 3,
  ellipse: 4,
  rect: 7,
  polygon: 16,
  vertex: 5,
  fill: 20,
  solid: 18,
  cubic: 28,
  timeline: 31,
  target: 25,
  property: 26,
  numberKey: 30,
  colorKey: 37,
  machine: 53,
  boolean: 59,
  layer: 57,
  entry: 63,
  any: 62,
  exit: 64,
  state: 61,
  transition: 65,
  condition: 71,
}
const property = { x: 13, y: 14, rotation: 15, scaleX: 16, scaleY: 17, opacity: 18, fill: 37 }
const floatKeys = new Set([7, 8, 13, 14, 15, 16, 17, 18, 20, 21, 24, 25, 31, 63, 64, 65, 66, 70])

class Stream {
  // Local file ID 0. Baseline fields only, so the extension table is empty.
  private data = [...Buffer.from('RIVE'), 7, 0, 0, 0]
  private scratch = Buffer.alloc(4)
  private uint(value: number) {
    while (value >= 128) {
      this.data.push((value & 127) | 128)
      value >>>= 7
    }
    this.data.push(value)
  }
  object(type: keyof typeof kind, fields: Record<number, string | number> = {}) {
    this.uint(kind[type])
    for (const [tag, v] of Object.entries(fields)) {
      const id = Number(tag)
      this.uint(id)
      if (id === 37 || id === 88) {
        this.scratch.writeUInt32LE(0xff000000 + parseInt(String(v).slice(1), 16))
        this.data.push(...this.scratch)
      } else if (typeof v === 'string') {
        const text = Buffer.from(v)
        this.uint(text.length)
        this.data.push(...text)
      } else if (floatKeys.has(id)) {
        this.scratch.writeFloatLE(v)
        this.data.push(...this.scratch)
      } else this.uint(v)
    }
    this.uint(0)
  }
  bytes() {
    return Buffer.from(this.data)
  }
}

type Track = { object: number; channel: Channel; samples: { frame: number; value: number | string }[] }
const encode = (c: Channel, v: string | number) => (c === 'rotation' ? (Number(v) * Math.PI) / 180 : v)

function tracks(layer: Layer, shape: number, solid: number, duration: number): Track[] {
  const result: Track[] = []
  for (const channel of channels) {
    const samples = [{ frame: 0, value: initial(layer, channel) }]
    for (const key of layer.keys ?? []) {
      const value = key[channel]
      if (value !== undefined) samples.push({ frame: Math.round(key.at * duration), value })
    }
    if (samples.length === 1) continue
    const last = samples.at(-1)!
    if (last.frame < duration) samples.push({ frame: duration, value: last.value })
    result.push({ object: channel === 'fill' ? solid : shape, channel, samples })
  }
  return result
}

function drawLayers(w: Stream, scene: Scene) {
  // Component references are indices in the artboard, with the board itself at
  // zero. Rive draws siblings in reverse order. Our scene lists the back first.
  let next = 1
  const animated = new Map<string, Track[]>(inputs(scene).map((input) => [input, []]))
  for (const layer of [...scene.layers].reverse()) {
    const shape = next++
    const path = next++
    w.object('shape', {
      4: layer.name,
      5: 0,
      13: layer.x,
      14: layer.y,
      15: encode('rotation', layer.rotation ?? 0),
      16: layer.scaleX ?? 1,
      17: layer.scaleY ?? 1,
      18: layer.opacity ?? 1,
    })
    if (layer.shape === 'polygon') {
      w.object('polygon', { 5: shape, 32: 1 })
      for (const [x, y] of layer.points) {
        w.object('vertex', { 5: path, 24: x, 25: y })
        next++
      }
    } else {
      const bounds = { 5: shape, 20: layer.width, 21: layer.height }
      if (layer.shape === 'ellipse') w.object('ellipse', bounds)
      else w.object('rect', { ...bounds, 31: layer.radius ?? 0 })
    }
    const fill = next++,
      solid = next++
    w.object('fill', { 5: shape })
    w.object('solid', { 5: fill, 37: layer.fill })
    animated.get(layerInput(scene, layer))!.push(...tracks(layer, shape, solid, frames(scene)))
  }
  let curve = 0
  if (scene.ease !== 'linear') {
    curve = next
    const [a, b, c, d] = scene.ease === 'out' ? [0.22, 0.85, 0.24, 1] : [0.4, 0, 0.2, 1]
    w.object('cubic', { 63: a, 64: b, 65: c, 66: d })
  }
  return { animated, curve }
}

function timeline(
  w: Stream,
  name: string,
  state: number,
  tracks: Track[],
  duration: number,
  curve: number,
  reduced: boolean,
) {
  const snap = reduced || state === 0
  w.object('timeline', { 55: name, 56: 60, 57: snap ? 1 : duration })
  let target = 0
  for (const { object, channel, samples } of tracks) {
    if (target !== object) {
      w.object('target', { 51: object })
      target = object
    }
    w.object('property', { 53: property[channel] })
    const keys = snap
      ? [{ frame: 0, value: state === 1 ? samples.at(-1)!.value : samples[0].value }]
      : state === 1
        ? samples
        : [...samples].reverse().map((s) => ({ frame: duration - s.frame, value: s.value }))
    for (const { frame, value } of keys) {
      const timing: Record<number, number> =
        curve && !snap ? { 67: frame, 68: 2, 69: curve } : { 67: frame, 68: 1 }
      if (channel === 'fill') w.object('colorKey', { ...timing, 88: value })
      else w.object('numberKey', { ...timing, 70: encode(channel, value) })
    }
  }
}

// Layer slots 0..2 are the entry, any and exit pseudo-states. Idle holds the
// initial pose. On and Off each play once and stay on the terminal keyframe.
function machine(w: Stream, controls: string[]) {
  w.object('machine', { 55: 'Interact' })
  for (const input of controls) w.object('boolean', { 138: input })
  for (const [index, input] of controls.entries()) machineLayer(w, index, input)
}

function machineLayer(w: Stream, index: number, input: string) {
  w.object('layer', { 138: index === 0 ? 'Main' : input })
  w.object('entry')
  w.object('transition', { 151: 3 })
  w.object('any')
  w.object('exit')
  for (const animation of [0, 1, 2]) {
    // Animation IDs address the artboard. Transition destinations and state
    // slots are local to this machine layer.
    w.object('state', { 149: index * 3 + animation })
    const returning = animation === 1
    w.object('transition', { 151: returning ? 5 : 4 })
    w.object('condition', { 155: index, 156: returning ? 1 : 0 })
  }
}

export function rive(scene: Scene, reduced = false) {
  const w = new Stream()
  w.object('backboard')
  w.object('artboard', { 4: scene.name, 7: scene.width, 8: scene.height })
  const { animated, curve } = drawLayers(w, scene)
  for (const [index, tracks] of [...animated.values()].entries())
    for (const [state, name] of stateNames(index).entries())
      timeline(w, name, state, tracks, frames(scene), curve, reduced)
  machine(w, [...animated.keys()])
  return w.bytes()
}
