import {
  channels,
  frames,
  initial,
  inputs,
  layerInput,
  type Channel,
  type Layer,
  type Scene,
} from './motion-scene.ts'

// The editor samples the authored tracks in SVG. Rive playback is checked by
// the export worker, keeping the WASM runtime out of the desktop bundle.
type Sample = { frame: number; value: number | string }

function eased(t: number, ease: Scene['ease']) {
  if (ease === 'linear' || t <= 0 || t >= 1) return t
  const curve = (u: number, a: number, b: number) =>
    3 * (1 - u) * (1 - u) * u * a + 3 * (1 - u) * u * u * b + u * u * u
  const [a, b, c, d] = ease === 'out' ? [0.22, 0.85, 0.24, 1] : [0.4, 0, 0.2, 1]
  let low = 0,
    high = 1
  for (let step = 0; step < 14; step++) {
    const u = (low + high) / 2
    if (curve(u, a, c) < t) low = u
    else high = u
  }
  return curve((low + high) / 2, b, d)
}

function mix(a: number | string, b: number | string, t: number) {
  if (t === 0 || a === b) return a
  if (t === 1) return b
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t
  return (
    '#' +
    [1, 3, 5]
      .map((index) => {
        const from = parseInt(String(a).slice(index, index + 2), 16)
        const to = parseInt(String(b).slice(index, index + 2), 16)
        return Math.round(from + (to - from) * t)
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}

function interpolate(samples: Sample[], frame: number, ease: Scene['ease']) {
  const after = samples.findIndex((s) => s.frame > frame)
  if (after < 0) return samples.at(-1)!.value
  if (after === 0) return samples[0].value
  const start = samples[after - 1],
    end = samples[after]
  const t = (frame - start.frame) / (end.frame - start.frame)
  return mix(start.value, end.value, eased(t, ease))
}

export function sampler(scene: Scene) {
  const length = frames(scene)
  const names = inputs(scene)
  const layers = scene.layers.map((layer) => {
    const input = names.indexOf(layerInput(scene, layer))
    const tracks = new Map<Channel, Sample[]>()
    for (const channel of channels) {
      const samples = [{ frame: 0, value: initial(layer, channel) }]
      for (const key of layer.keys ?? []) {
        const value = key[channel]
        if (value !== undefined) samples.push({ frame: Math.round(key.at * length), value })
      }
      if (samples.length > 1) tracks.set(channel, samples)
    }
    return { input, tracks, layer }
  })
  return (progress: readonly number[]) =>
    layers.map(({ input, tracks, layer }) => {
      if (!tracks.size) return layer
      const frame = Math.round((progress[input] ?? 0) * length)
      const pose: Layer = { ...layer }
      for (const [channel, samples] of tracks) {
        Object.assign(pose, { [channel]: interpolate(samples, frame, scene.ease) })
      }
      return pose
    })
}
