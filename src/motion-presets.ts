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

export const motionPresets = ['player', 'steps', 'favorite', 'switch', 'bookmark', 'confirm', 'menu'] as const
export type MotionPreset = (typeof motionPresets)[number]

export function presetScene(preset: MotionPreset, color?: string): Scene {
  if (preset === 'player') return player(color ?? '#5a42dc')
  if (preset === 'steps') return steps(color ?? '#117d6a')
  if (preset === 'favorite') return favorite(color ?? '#e94661')
  if (preset === 'menu') return menu(color ?? '#142368')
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

function contrastInk(fill: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(fill.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18 ? white : '#141727'
}

// Two independent state channels. These are host-controlled transitions, not a timer.
function player(accent: string): Scene {
  const ink = contrastInk(accent)
  const quiet = '#d1d4e5'
  const waveform = [8, 21, 12, 33, 18, 48, 14, 30, 22, 9, 26, 14, 8, 14, 32, 50, 38, 17, 29, 12, 18, 10]
  return {
    name: 'Soundcheck',
    input: 'playing',
    width: 336,
    height: 112,
    durationMs: 460,
    ease: 'smooth',
    layers: [
      { name: 'panel', shape: 'rect', width: 332, height: 100, radius: 50, x: 168, y: 56, fill: white },
      {
        name: 'button',
        shape: 'ellipse',
        width: 76,
        height: 76,
        x: 52,
        y: 56,
        fill: accent,
        keys: [
          { at: 0.25, scaleX: 0.87, scaleY: 0.87 },
          { at: 0.64, scaleX: 1.07, scaleY: 1.07 },
          { at: 1, scaleX: 1, scaleY: 1 },
        ],
      },
      {
        name: 'play',
        shape: 'polygon',
        points: [
          [-9, -16],
          [16, 0],
          [-9, 16],
        ],
        x: 52,
        y: 56,
        fill: ink,
        keys: [{ at: 0.42, scaleX: 0.25, scaleY: 0.25, rotation: 24, opacity: 0 }],
      },
      ...[-1, 1].map((side): Layer => ({
        name: side === 1 ? 'right' : 'left',
        shape: 'rect',
        x: 52,
        y: 56,
        width: 8,
        height: 30,
        radius: 3,
        fill: ink,
        opacity: 0,
        scaleY: 0.5,
        keys: [
          { at: 0.25, opacity: 0 },
          { at: 0.62, x: 52 + side * 9, scaleY: 1.16, opacity: 1 },
          { at: 1, x: 52 + side * 7, scaleY: 1 },
        ],
      })),
      ...waveform.map((height, i): Layer => ({
        name: 'sample-' + i,
        shape: 'rect',
        x: 112 + i * 6.4,
        y: 56,
        width: 4.2,
        height: 4.2,
        radius: 2.1,
        fill: quiet,
        scaleY: height / 6,
        keys: [
          { at: 0.11 + 0.009 * i, scaleY: height / 6 },
          { at: 0.43 + 0.012 * i, scaleY: height / 3.8, fill: accent },
          { at: 0.75 + 0.011 * i, scaleY: height / 4.4, fill: '#313653' },
        ],
      })),
      { name: 'separator', shape: 'rect', x: 266, y: 56, width: 1, height: 38, fill: '#d7daea' },
      {
        name: 'speaker',
        input: 'muted',
        shape: 'polygon',
        x: 293,
        y: 56,
        fill: '#202338',
        points: [
          [-11, -5],
          [-5, -5],
          [4, -13],
          [4, 13],
          [-5, 5],
          [-11, 5],
        ],
        keys: [{ at: 1, fill: '#777b96' }],
      },
      ...[0, 1].map((i): Layer => ({
        name: 'volume-' + i,
        input: 'muted',
        shape: 'rect',
        x: 303 + i * 6,
        y: 56,
        width: 3,
        height: i ? 19 : 10,
        radius: 1.5,
        fill: accent,
        keys: [{ at: 0.47, x: 299, scaleY: 0.1, opacity: 0 }],
      })),
      {
        name: 'slash',
        input: 'muted',
        shape: 'rect',
        width: 4,
        height: 38,
        radius: 2,
        x: 296,
        y: 56,
        fill: '#e54b49',
        rotation: -45,
        scaleY: 0,
        keys: [
          { at: 0.6, scaleY: 1.15 },
          { at: 1, scaleY: 1 },
        ],
      },
    ],
  }
}

function steps(accent: string): Scene {
  const ink = contrastInk(accent)
  const layers: Layer[] = [
    { name: 'rail', shape: 'rect', width: 196, height: 5, x: 160, y: 52, fill: '#d5d8e4' },
  ]
  for (let i = 0; i < 3; i++) {
    const input = 'step-' + (i + 1)
    const x = 62 + i * 98
    const common = { input, x, y: 52 }
    layers.push(
      {
        ...common,
        name: input + '-circle',
        shape: 'ellipse',
        width: 56,
        height: 56,
        fill: '#d5d8e4',
        keys: [
          { at: 0.25, scaleX: 0.88, scaleY: 0.88 },
          { at: 0.66, scaleX: 1.09, scaleY: 1.09, fill: accent },
          { at: 1, scaleX: 1, scaleY: 1 },
        ],
      },
      {
        ...common,
        name: input + '-core',
        shape: 'ellipse',
        width: 45,
        height: 45,
        fill: white,
        keys: [{ at: 0.5, scaleX: 0, scaleY: 0 }],
      },
      {
        ...common,
        name: input + '-tick',
        shape: 'polygon',
        points: [
          [-14, 0],
          [-10, -4],
          [-4, 2],
          [10, -12],
          [14, -8],
          [-4, 11],
        ],
        fill: ink,
        scaleX: 0,
        scaleY: 0,
        keys: [
          { at: 0.35, scaleX: 0 },
          { at: 0.75, scaleX: 1.2, scaleY: 1.2 },
          { at: 1, scaleX: 1, scaleY: 1 },
        ],
      },
    )
  }
  return { name: 'Milestones', input: 'step-1', width: 320, height: 104, durationMs: 400, layers }
}

function favorite(accent: string): Scene {
  return {
    name: 'Favorite',
    input: 'liked',
    width: 200,
    height: 200,
    durationMs: 570,
    layers: [
      ...burst(accent),
      {
        name: 'heart',
        shape: 'polygon',
        x: 100,
        y: 101,
        fill: '#afb5c8',
        points: [
          [0, 48],
          [-43, 7],
          [-49, -2],
          [-51, -11],
          [-49, -22],
          [-43, -32],
          [-34, -38],
          [-24, -40],
          [-14, -39],
          [-6, -35],
          [0, -29],
          [6, -35],
          [14, -39],
          [24, -40],
          [34, -38],
          [43, -32],
          [49, -22],
          [51, -11],
          [49, -2],
          [43, 7],
        ],
        keys: [
          { at: 0.18, scaleX: 0.8, scaleY: 0.8 },
          { at: 0.43, fill: accent, scaleX: 1.18, scaleY: 1.18, rotation: -12 },
          { at: 0.76, scaleX: 0.96, scaleY: 0.96, rotation: 7 },
          { at: 1, scaleX: 1, scaleY: 1, rotation: 0 },
        ],
      },
      {
        name: 'highlight',
        shape: 'ellipse',
        width: 13,
        height: 6,
        x: 75,
        y: 74,
        rotation: -20,
        fill: white,
        opacity: 0,
        keys: [
          { at: 0.48, opacity: 0 },
          { at: 0.84, opacity: 0.62 },
          { at: 1, opacity: 0.47 },
        ],
      },
    ],
  }
}

function menu(accent: string): Scene {
  return {
    name: 'Navigation',
    input: 'expanded',
    width: 128,
    height: 128,
    durationMs: 300,
    layers: [-1, 0, 1].map((position): Layer => ({
      name: 'line-' + (position + 2),
      shape: 'rect',
      width: 76,
      height: 8,
      radius: 4,
      x: 64,
      y: 64 + position * 24,
      fill: accent,
      keys: position
        ? [
            { at: 0.42, y: 64 },
            { at: 1, rotation: 45 * position },
          ]
        : [{ at: 0.45, opacity: 0, scaleX: 0 }],
    })),
  }
}
