import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import type { Store } from './store.ts'
import { frames, hex, sceneSchema, still, validateScene } from './motion-scene.ts'
import { rive } from './motion-rive.ts'
import { presetScene } from './motion-presets.ts'
import { previewComponent } from './motion-react.ts'

export const motionOps = {
  motion: [
    'Author a local Rive state machine from a scene or preset. Emits a reduced-motion Rive variant, SVG states, React companion and optional offline runtime proof.',
    {
      out: z.string().trim().min(1).max(4096).describe('New output directory'),
      preset: z.enum(['switch', 'bookmark', 'confirm']).optional(),
      color: hex.optional().describe('Preset accent, #RRGGBB'),
      scene: sceneSchema
        .optional()
        .describe('Custom scene in place of a preset. Add keys to a layer to animate it.'),
      proof: z
        .enum(['render', 'skip'])
        .optional()
        .describe('Render and check the two .riv files in Chromium by default'),
    },
  ],
} as const

const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n'

export async function motionOperation(
  _store: Store,
  op: string,
  args: unknown,
  access: (path: string) => string,
) {
  if (op !== 'motion') throw Error('Unknown motion operation')
  const a = z.strictObject(motionOps.motion[1]).parse(args)
  if (a.scene && (a.color || a.preset))
    throw Error('Provide either a custom scene or a preset with an optional color.')
  const scene = validateScene(a.scene ?? sceneSchema.parse(presetScene(a.preset ?? 'switch', a.color)))
  const out = access(a.out)
  if (existsSync(out)) throw Error('Choose a new output directory.')
  const normal = rive(scene),
    reduced = rive(scene, true)
  const proof =
    a.proof === 'skip'
      ? undefined
      : await (await import('./motion-proof.ts')).proveMotion(scene, normal, reduced)
  const projectFiles = {
    'animation.riv': normal,
    'reduced.riv': reduced,
    'idle.svg': still(scene, false),
    'active.svg': still(scene, true),
    'Motion.tsx': previewComponent(scene),
  }
  const manifest = {
    format: 'RIVE 7.0',
    artboard: scene.name,
    width: scene.width,
    height: scene.height,
    machine: 'Interact',
    input: { name: scene.input ?? 'active', type: 'boolean', initial: false },
    states: ['Idle', 'On', 'Off'],
    fps: 60,
    frames: frames(scene),
    durationMs: Math.round((frames(scene) * 1000) / 60),
    assets: Object.keys(projectFiles).map((file) => 'motion/' + file),
    reducedMotion:
      'Use reduced.riv for instant state changes or idle.svg and active.svg for static presentation.',
    preview:
      'Import Motion from ./motion/Motion and pass active as a boolean. The SVG preview respects prefers-reduced-motion.',
    proof: proof ? { ...proof.report, images: Object.keys(proof.images).map((f) => 'renders/' + f) } : null,
  }
  // Validate before creating the export and reserve a fresh folder exclusively.
  mkdirSync(dirname(out), { recursive: true, mode: 0o700 })
  mkdirSync(out, { mode: 0o700 })
  const save = (path: string, content: string | Buffer) =>
    writeFileSync(join(out, path), content, { flag: 'wx', mode: 0o600 })
  mkdirSync(join(out, 'motion'), { mode: 0o700 })
  for (const [file, data] of Object.entries(projectFiles)) save('motion/' + file, data)
  if (proof) {
    mkdirSync(join(out, 'renders'), { mode: 0o700 })
    for (const [file, data] of Object.entries(proof.images)) save('renders/' + file, data)
  }
  save('scene.json', json(scene))
  save('manifest.json', json(manifest))
  return { out, ...manifest }
}
