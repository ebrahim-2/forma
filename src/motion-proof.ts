import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { launch } from './qa-browser.ts'
import { frames, inputs, stateNames, type Scene } from './motion-scene.ts'

type Capture = { states: string[]; images: string[]; isolated: string[] }
const runtimeDir = dirname(fileURLToPath(import.meta.resolve('@rive-app/canvas-advanced')))

function pixels(a: Buffer, b: Buffer) {
  const first = PNG.sync.read(a).data,
    second = PNG.sync.read(b).data
  let changed = 0
  for (let i = 0; i < first.length; i += 4) if (first.readUInt32LE(i) !== second.readUInt32LE(i)) changed++
  return changed
}

// Drive both state machines inside stock Rive Canvas. Serve only the installed
// JS/WASM pair from memory to an offline browser. No CDN or local HTTP server.
export async function proveMotion(scene: Scene, normal: Buffer, reduced: Buffer) {
  const browser = await launch()
  try {
    const page = await browser.newPage({ offline: true, serviceWorkers: 'block' })
    const origin = 'https://motion.invalid'
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url === origin + '/')
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Motion check</title>' })
      if (url === origin + '/runtime.mjs')
        return route.fulfill({
          contentType: 'application/javascript',
          path: join(runtimeDir, 'canvas_advanced.mjs'),
        })
      if (url === origin + '/rive.wasm')
        return route.fulfill({ contentType: 'application/wasm', path: join(runtimeDir, 'rive.wasm') })
      return route.abort()
    })
    // Keep TypeScript runner function labels available in the isolated page.
    await page.addInitScript({ content: 'Object.defineProperty(window,"__name",{value:fn=>fn})' })
    await page.goto(origin)
    const clips = await page.evaluate(
      async ({ files, width, height, name, controls, duration }) => {
        const entry = '/runtime.mjs'
        const { default: Rive } = (await import(entry)) as typeof import('@rive-app/canvas-advanced')
        const runtime = await Rive({ locateFile: () => '/rive.wasm' })
        const results: Capture[] = []
        const combinations = new Map<number, Uint32Array>()
        for (const [i, bytes] of files.entries()) {
          const file = await runtime.load(Uint8Array.from(bytes), undefined, false)
          if (!file) throw Error('Rive could not load the animation')
          const board = file.defaultArtboard()
          if (
            board.name !== name ||
            board.animationCount() !== controls.length * 3 ||
            board.stateMachineCount() !== 1
          )
            throw Error('Unexpected Rive artboard')
          const machine = new runtime.StateMachineInstance(board.stateMachineByName('Interact'), board)
          if (machine.inputCount() !== controls.length) throw Error('Unexpected number of inputs')
          const buttons = controls.map((control, index) => {
            const input = machine.input(index).asBool()
            if (input.name !== control.name || input.value !== false) throw Error('Unexpected Rive input')
            return input
          })
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          // Set the readback hint before Rive obtains the context. Switching
          // rasterizers mid-proof can change antialiasing on curved edges.
          const context = canvas.getContext('2d', { willReadFrequently: true })
          if (!context) throw Error('Cannot read Rive canvas pixels')
          const renderer = runtime.makeRenderer(canvas)
          const rgba = () => new Uint32Array(context.getImageData(0, 0, width, height).data.buffer)
          const matches = (expected: Uint32Array | undefined) =>
            expected && rgba().every((pixel, index) => pixel === expected[index])
          const states: string[] = [],
            images: string[] = [],
            isolated: string[] = []
          let idle: Uint32Array | undefined
          const draw = () => {
            renderer.clear()
            renderer.save()
            board.draw(renderer)
            renderer.restore()
            renderer.flush()
            runtime.resolveAnimationFrame()
          }
          // Rive consumes a transition before applying its timeline. Seek the
          // endpoint in a single step so a sequence of interpolated transforms
          // cannot leave rounding differences on antialiased edges.
          const advance = (ticks: number, reached?: string[]) => {
            machine.advanceAndApply(ticks / 60)
            if (reached)
              for (let j = 0; j < machine.stateChangedCount(); j++)
                reached.push(machine.stateChangedNameByIndex(j))
          }
          const capture = () => {
            draw()
            return canvas.toDataURL('image/png')
          }
          const reduced = i === 1
          for (const stage of [0, 1, 2]) {
            for (const input of buttons) input.value = stage === 1
            advance(1, states)
            if (stage !== 0 && reduced) images.push(capture())
            advance(stage === 0 ? 1 : reduced ? 4 : duration + 1, states)
            images.push(capture())
            if (stage === 0 && buttons.length > 1) idle = rgba()
          }
          const settle = (reached?: string[]) => {
            advance(1, reached)
            if (!reduced) advance(duration + 1, reached)
          }
          if (buttons.length > 1) {
            for (const [index, input] of buttons.entries()) {
              for (const value of [true, false]) {
                input.value = value
                const reached: string[] = []
                settle(reached)
                if (reached.length !== 1 || reached[0] !== controls[index].states[value ? 1 : 2])
                  throw Error('Rive input did not switch its own layer: ' + input.name)
                draw()
                if (value) isolated.push(canvas.toDataURL('image/png'))
                else if (!matches(idle)) throw Error('Rive input did not reset: ' + input.name)
              }
            }
            // The runs above cover all-off, all-on and each singleton. Check
            // the remaining combinations too, at most ten for four inputs.
            for (let mask = 1; mask < (1 << buttons.length) - 1; mask++) {
              if ((mask & (mask - 1)) === 0) continue
              buttons.forEach((input, index) => {
                input.value = !!(mask & (1 << index))
              })
              settle()
              draw()
              if (i === 0) combinations.set(mask, rgba())
              else if (!matches(combinations.get(mask)))
                throw Error('Reduced state differs for input mask ' + mask)
            }
          }
          if (!reduced) {
            // Replay at 60 Hz for the actual motion samples, independently of
            // the terminal-pose comparisons above.
            for (const input of buttons) input.value = false
            settle()
            for (const input of buttons) input.value = true
            const stops = [0.25, 0.5, 0.75].map((fraction) => Math.round(duration * fraction))
            const samples: string[] = []
            for (let tick = 0; tick <= stops[2]; tick++) {
              advance(1)
              if (stops.includes(tick)) samples.push(capture())
            }
            images.splice(1, 0, ...samples)
          }
          results.push({ states, images, isolated })
          renderer.delete()
          machine.delete()
          board.delete()
          file.unref()
        }
        return results
      },
      {
        files: [Array.from(normal), Array.from(reduced)],
        name: scene.name,
        width: scene.width,
        height: scene.height,
        controls: inputs(scene).map((name, i) => ({ name, states: stateNames(i) })),
        duration: frames(scene),
      },
    )
    const names = inputs(scene)
    const expected = names
      .flatMap((_, i) => stateNames(i))
      .sort()
      .join('/')
    for (const clip of clips)
      if ([...clip.states].sort().join('/') !== expected)
        throw Error('Unexpected Rive states: ' + clip.states.join('/'))
    const decode = (clip: Capture) => clip.images.map((uri) => Buffer.from(uri.split(',')[1], 'base64'))
    const [idle, quarter, mid, late, active, restored] = decode(clips[0])
    const [rest, snapOn, holdOn, snapOff, holdOff] = decode(clips[1])
    const changed = pixels(idle, active)
    if (!changed)
      throw Error('The two states produce identical pixels. Check visibility, order and placement.')
    const inputChanges = names.map((name, index) => {
      if (names.length === 1) return { name, changedPixels: changed }
      const [first, second] = clips.map((c) => Buffer.from(c.isolated[index].split(',')[1], 'base64'))
      const changedPixels = pixels(first, idle)
      if (!changedPixels) throw Error('No visible change for input: ' + name)
      if (pixels(first, second)) throw Error('Reduced state differs for input: ' + name)
      return { name, changedPixels }
    })
    if (![quarter, mid, late].some((image) => pixels(image, idle) > 0 && pixels(image, active) > 0))
      throw Error('No visible motion was sampled between states. Check the timing of your keyframes.')
    if (
      [restored, rest, snapOff, holdOff].some((img) => pixels(img, idle) > 0) ||
      [snapOn, holdOn].some((img) => pixels(img, active) > 0)
    )
      throw Error('Reduced or returning state did not match its intended endpoint')
    const version = JSON.parse(readFileSync(join(runtimeDir, 'package.json'), 'utf8')).version
    return {
      report: {
        runtime: '@rive-app/canvas-advanced@' + version,
        browser: browser.version(),
        states: clips[0].states,
        changedPixels: changed,
        inputChanges,
        verifiedCombinations: 1 << names.length,
        reducedMatches: true,
      },
      images: {
        'idle.png': idle,
        'quarter.png': quarter,
        'midpoint.png': mid,
        'late.png': late,
        'active.png': active,
      },
    }
  } finally {
    await browser.close()
  }
}
