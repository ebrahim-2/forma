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
        const combinations = new Map<number, string>()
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
          const renderer = runtime.makeRenderer(canvas)
          const states: string[] = [],
            images: string[] = [],
            isolated: string[] = []
          const draw = () => {
            renderer.clear()
            renderer.save()
            board.draw(renderer)
            renderer.restore()
            renderer.flush()
            runtime.resolveAnimationFrame()
            return canvas.toDataURL('image/png')
          }
          // Use exact 60 Hz steps. A transition is evaluated before its timeline advances.
          const end = i === 0 ? duration : 4
          for (const stage of [0, 1, 2]) {
            for (const input of buttons) input.value = stage === 1
            const stops =
              stage === 0
                ? [1]
                : i === 1
                  ? [0, end]
                  : stage === 1
                    ? [Math.round(end * 0.25), Math.round(end * 0.5), Math.round(end * 0.75), end + 1]
                    : [end + 1]
            for (let tick = 0; tick <= stops[stops.length - 1]; tick++) {
              machine.advanceAndApply(1 / 60)
              for (let j = 0; j < machine.stateChangedCount(); j++)
                states.push(machine.stateChangedNameByIndex(j))
              if (!stops.includes(tick)) continue
              images.push(draw())
            }
          }
          if (buttons.length > 1) {
            for (const [index, input] of buttons.entries()) {
              for (const value of [true, false]) {
                input.value = value
                const reached: string[] = []
                for (let tick = 0; tick <= (i ? 0 : end + 1); tick++) {
                  machine.advanceAndApply(1 / 60)
                  for (let j = 0; j < machine.stateChangedCount(); j++)
                    reached.push(machine.stateChangedNameByIndex(j))
                }
                if (reached.length !== 1 || reached[0] !== controls[index].states[value ? 1 : 2])
                  throw Error('Rive input did not switch its own layer: ' + input.name)
                const image = draw()
                if (value) isolated.push(image)
                else if (image !== images[0]) throw Error('Rive input did not reset: ' + input.name)
              }
            }
            // The runs above cover all-off, all-on and each singleton. Check
            // the remaining combinations too, at most ten for four inputs.
            for (let mask = 1; mask < (1 << buttons.length) - 1; mask++) {
              if ((mask & (mask - 1)) === 0) continue
              buttons.forEach((input, index) => {
                input.value = !!(mask & (1 << index))
              })
              for (let tick = 0; tick <= (i ? 0 : end + 1); tick++) machine.advanceAndApply(1 / 60)
              const frame = draw()
              if (i === 0) combinations.set(mask, frame)
              else if (frame !== combinations.get(mask))
                throw Error('Reduced state differs for input mask ' + mask)
            }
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
