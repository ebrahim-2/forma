import type { Layer, Scene } from './motion-scene.ts'

const white = '#ffffff'
function burst(color: string): Layer[] {
  return Array.from({ length: 8 }, (_, i) => {
    const angle = ((i + 0.5) * Math.PI) / 4
    const x = (radius: number) => Math.round(100 + radius * Math.cos(angle))
    const y = (radius: number) => Math.round(100 + radius * Math.sin(angle))
    return {
      name: 'spark-' + i,
      shape: 'rect',
      x: x(52),
      y: y(52),
      width: 15,
      height: 5,
      radius: 2.5,
      opacity: 0,
      rotation: (i + 0.5) * 45,
      fill: color,
      scaleX: 0.2,
      keys: [
        { at: 0.35, opacity: 0 },
        { at: 0.56, x: x(73), y: y(73), scaleX: 1, opacity: 1 },
        { at: 0.95, x: x(91), y: y(91), scaleX: 0.1, opacity: 0 },
      ],
    }
  })
}

export function presetScene(preset: 'switch' | 'bookmark' | 'confirm', color?: string): Scene {
  const ink = color ?? '#2451a3'
  if (preset === 'switch')
    return {
      name: 'Nightfall',
      width: 236,
      height: 132,
      durationMs: 510,
      layers: [
        {
          name: 'sky',
          shape: 'rect',
          width: 224,
          height: 120,
          x: 118,
          y: 66,
          radius: 60,
          fill: '#9cd8fb',
          keys: [{ at: 1, fill: ink }],
        },
        {
          name: 'cloud',
          shape: 'rect',
          x: 163,
          y: 57,
          width: 70,
          height: 20,
          radius: 10,
          fill: white,
          keys: [{ at: 0.5, x: 188, opacity: 0 }],
        },
        {
          name: 'cloud-dome',
          shape: 'ellipse',
          x: 173,
          y: 48,
          width: 35,
          height: 35,
          fill: white,
          keys: [{ at: 0.5, x: 198, opacity: 0 }],
        },
        {
          name: 'cloud-wisp',
          shape: 'rect',
          x: 139,
          y: 85,
          width: 48,
          height: 10,
          radius: 5,
          opacity: 0.7,
          fill: white,
          keys: [{ at: 0.45, x: 154, opacity: 0 }],
        },
        ...[
          [56, 45, 13],
          [100, 57, 7],
          [78, 92, 9],
          [33, 81, 5],
        ].map(([x, y, r], i): Layer => ({
          name: 'star-' + i,
          shape: 'polygon',
          x,
          y,
          fill: white,
          opacity: 0,
          rotation: -28,
          scaleX: 0.4,
          scaleY: 0.4,
          points: [
            [0, -r],
            [0.22 * r, -0.25 * r],
            [r, 0],
            [0.22 * r, 0.25 * r],
            [0, r],
            [-0.22 * r, 0.25 * r],
            [-r, 0],
            [-0.22 * r, -0.25 * r],
          ],
          keys: [
            { at: 0.32, opacity: 0 },
            { at: 0.77, scaleX: 1.2, scaleY: 1.2, opacity: 1 },
            { at: 1, rotation: 0, scaleX: 1, scaleY: 1 },
          ],
        })),
        {
          name: 'orb',
          shape: 'ellipse',
          width: 92,
          height: 92,
          x: 66,
          y: 66,
          fill: '#ffda62',
          keys: [
            { at: 0.45, scaleX: 1.12, scaleY: 0.92 },
            { at: 1, x: 170, fill: '#fffcde', scaleX: 1, scaleY: 1 },
          ],
        },
        {
          name: 'eclipse',
          shape: 'ellipse',
          x: 110,
          y: 18,
          width: 74,
          height: 74,
          fill: '#9cd8fb',
          scaleX: 0.25,
          scaleY: 0.25,
          keys: [{ at: 1, x: 188, y: 51, scaleX: 1, scaleY: 1, fill: ink }],
        },
      ],
    }
  if (preset === 'bookmark')
    return {
      name: 'Keep',
      width: 200,
      height: 200,
      durationMs: 520,
      layers: [
        ...burst(ink),
        {
          name: 'ribbon',
          shape: 'polygon',
          x: 100,
          y: 100,
          fill: '#ced3df',
          points: [
            [-37, -53],
            [37, -53],
            [37, 53],
            [0, 30],
            [-37, 53],
          ],
          keys: [
            { at: 0.24, scaleX: 0.84, scaleY: 0.8 },
            { at: 0.58, y: 92, scaleX: 1.09, scaleY: 1.09, fill: ink },
            { at: 1, y: 100, scaleX: 1, scaleY: 1 },
          ],
        },
        {
          name: 'fold',
          shape: 'polygon',
          x: 100,
          y: 100,
          fill: '#081334',
          opacity: 0.12,
          points: [
            [0, -53],
            [37, -53],
            [37, 53],
            [0, 30],
          ],
          keys: [
            { at: 0.24, scaleX: 0.84, scaleY: 0.8 },
            { at: 0.58, y: 92, scaleX: 1.09, scaleY: 1.09 },
            { at: 1, y: 100, scaleX: 1, scaleY: 1 },
          ],
        },
        {
          name: 'mark',
          shape: 'polygon',
          x: 100,
          y: 86,
          fill: white,
          rotation: -45,
          scaleX: 0,
          scaleY: 0,
          points: [
            [0, -23],
            [5, -5],
            [21, 0],
            [5, 5],
            [0, 23],
            [-5, 5],
            [-21, 0],
            [-5, -5],
          ],
          keys: [
            { at: 0.32, scaleX: 0, scaleY: 0 },
            { at: 0.78, scaleX: 1.24, scaleY: 1.24 },
            { at: 1, rotation: 0, scaleX: 1, scaleY: 1 },
          ],
        },
      ],
    }
  const accent = color ?? '#127451'
  return {
    name: 'Confirmed',
    width: 200,
    height: 200,
    durationMs: 460,
    layers: [
      ...burst(accent),
      {
        name: 'seal',
        shape: 'ellipse',
        x: 100,
        y: 100,
        width: 116,
        height: 116,
        fill: '#dae4de',
        keys: [
          { at: 0.27, scaleX: 0.85, scaleY: 0.85 },
          { at: 0.64, fill: accent, scaleX: 1.08, scaleY: 1.08 },
          { at: 1, scaleX: 1, scaleY: 1 },
        ],
      },
      {
        name: 'cutout',
        shape: 'ellipse',
        x: 100,
        y: 100,
        width: 100,
        height: 100,
        fill: white,
        keys: [{ at: 0.48, scaleX: 0, scaleY: 0 }],
      },
      {
        name: 'check',
        shape: 'polygon',
        x: 100,
        y: 100,
        scaleX: 0,
        scaleY: 0,
        rotation: -16,
        fill: white,
        points: [
          [-36, 0],
          [-26, -10],
          [-9, 7],
          [24, -26],
          [34, -16],
          [-9, 27],
        ],
        keys: [
          { at: 0.29, scaleX: 0, scaleY: 0 },
          { at: 0.72, scaleX: 1.14, scaleY: 1.14 },
          { at: 1, scaleX: 1, scaleY: 1, rotation: 0 },
        ],
      },
    ],
  }
}
