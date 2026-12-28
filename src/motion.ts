import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { Store } from './store.ts'
import {
  frames,
  hex,
  inputs,
  stateNames,
  sceneSchema,
  still,
  validateScene,
  type Scene,
} from './motion-scene.ts'
import { rive } from './motion-rive.ts'
import { presetScene, motionPresets } from './motion-presets.ts'
import { previewComponent } from './motion-react.ts'

import { publishDirectory, writeFiles } from './store-history.ts'
import { previewPage } from './motion-page.ts'

export const motionSpec = z.strictObject({ scene: sceneSchema })

export const motionOps = {
  motion: [
    'Author a local Rive state machine from a scene or preset. Emits a reduced-motion Rive variant, SVG states, React companion and optional offline runtime proof.',
    {
      out: z.string().trim().min(1).max(4096).describe('New output directory'),
      preset: z.enum(motionPresets).optional(),
      color: hex.optional().describe('Preset accent, #RRGGBB'),
      scene: sceneSchema
        .optional()
        .describe(
          'Custom scene in place of a preset. Set keys and an optional independent input on each layer. Up to four Boolean inputs.',
        ),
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
  return writeMotion(scene, access(a.out), a.proof !== 'skip')
}

export async function exportMotion(spec: unknown, out: string) {
  const { scene } = motionSpec.parse(spec)
  return writeMotion(validateScene(scene), out, true)
}

async function writeMotion(scene: Scene, out: string, verify: boolean) {
  if (existsSync(out)) throw Error('Choose a new output directory.')
  const normal = rive(scene),
    reduced = rive(scene, true)
  const proof = !verify
    ? undefined
    : await (await import('./motion-proof.ts')).proveMotion(scene, normal, reduced)
  const projectFiles = {
    'animation.riv': normal,
    'reduced.riv': reduced,
    'idle.svg': still(scene, false),
    'active.svg': still(scene, true),
    'Motion.tsx': previewComponent(scene),
  }
  const controls = inputs(scene).map((name, index) => ({
    name,
    type: 'boolean',
    initial: false,
    states: stateNames(index),
  }))
  const manifest = {
    format: 'RIVE 7.0',
    artboard: scene.name,
    width: scene.width,
    height: scene.height,
    machine: 'Interact',
    input: { name: scene.input ?? 'active', type: 'boolean', initial: false },
    inputs: controls,
    states: controls.flatMap((c) => c.states),
    fps: 60,
    frames: frames(scene),
    durationMs: Math.round((frames(scene) * 1000) / 60),
    assets: Object.keys(projectFiles).map((file) => 'motion/' + file),
    reducedMotion:
      'Use reduced.riv for instant state changes or idle.svg and active.svg for static presentation.',
    preview:
      controls.length > 1
        ? 'Pass values in manifest.inputs order to ./motion/Motion, or active for all channels. The SVG preview respects prefers-reduced-motion.'
        : 'Import Motion from ./motion/Motion and pass active as a boolean. The SVG preview respects prefers-reduced-motion.',
    proof: proof ? { ...proof.report, images: Object.keys(proof.images).map((f) => 'renders/' + f) } : null,
  }
  publishDirectory(out, (stage) => {
    const save = (path: string, content: string) =>
      writeFileSync(join(stage, path), content, { flag: 'wx', mode: 0o600 })
    writeFiles(
      join(stage, 'motion'),
      Object.fromEntries(Object.entries(projectFiles).map(([name, data]) => [name, Buffer.from(data)])),
    )
    if (proof) writeFiles(join(stage, 'renders'), proof.images)
    save('scene.json', json(scene))
    save('manifest.json', json(manifest))
    save('preview.html', previewPage(scene, proof?.report))
  })
  return { out, previewPath: join(out, 'preview.html'), ...manifest }
}
