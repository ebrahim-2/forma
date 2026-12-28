import { mediaLayer, parseMedia, type MediaDoc, type MediaLayer } from './media-model.ts'

export const mediaTemplates = ['phase', 'afterglow', 'print', 'blank', 'movie'] as const
export type Template = (typeof mediaTemplates)[number]

function type(
  id: string,
  text: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  extra: Partial<MediaLayer> = {},
) {
  return mediaLayer({
    id,
    kind: 'text',
    name: text.replace(/\n/g, ' '),
    x,
    y,
    text,
    size,
    fill,
    width: Math.ceil(Math.max(...text.split('\n').map((line) => line.length)) * size * 0.54),
    height: Math.ceil(1.22 * size * text.split('\n').length),
    ...extra,
  })
}
function disc(
  id: string,
  name: string,
  x: number,
  y: number,
  d: number,
  fill: string,
  extra: Partial<MediaLayer> = {},
) {
  return mediaLayer({ id, name, kind: 'ellipse', x, y, width: d, height: d, fill, ...extra })
}
function phase() {
  const ink = '#161534',
    paper = '#f1f1fa',
    blue = '#4325ec'
  const layers = [
    type('edition', 'FORMA  /  MOTION STUDIES', 100, 88, 26, ink, { font: 'Geist', weight: 650 }),
    type('number', '01   —   06', 1580, 88, 26, ink, {
      font: 'Geist',
      weight: 550,
      width: 240,
      align: 'right',
    }),
    type('phase', 'Phase', 85, 232, 262, ink, {
      weight: 560,
      keyframes: [
        { time: 0, x: 50, opacity: 0.15 },
        { time: 0.8, x: 85, opacity: 1, easing: 'ease-out' },
        { time: 5.6, x: 85, opacity: 1 },
        { time: 6, x: 50, opacity: 0.15, easing: 'ease-in' },
      ],
    }),
    type('shift', 'Shift', 85, 466, 262, ink, {
      weight: 560,
      keyframes: [
        { time: 0, y: 514, opacity: 0.15 },
        { time: 0.92, y: 466, opacity: 1, easing: 'ease-out' },
        { time: 5.6, y: 466, opacity: 1 },
        { time: 6, y: 514, opacity: 0.15, easing: 'ease-in' },
      ],
    }),
    type('caption', 'A study in rhythm and repetition', 103, 933, 33, ink, { font: 'Geist', weight: 480 }),
    disc('dot', 'Signal', 1800, 956, 20, '#ff5c26', {
      keyframes: [
        { time: 0, scale: 1 },
        { time: 3, scale: 2.1, easing: 'ease-in-out' },
        { time: 6, scale: 1, easing: 'ease-in-out' },
      ],
    }),
  ]
  // Each loop is a separate vector. Half a turn returns the same silhouette.
  for (let i = 0; i < 28; i++) {
    const t = i / 27,
      angle = t * Math.PI * 2
    const x = 1244 + Math.cos(angle) * 201,
      y = 294 + Math.sin(angle) * 165
    const rotation = 24 + t * 193
    const frames = Array.from({ length: 13 }, (_, j) => {
      const phase = (j * Math.PI) / 6
      return {
        time: j / 2,
        x: x + 28 * (Math.sin(phase + angle) - Math.sin(angle)),
        y: y + 34 * (Math.cos(phase + angle) - Math.cos(angle)),
        rotation: rotation + j * 15,
      }
    })
    layers.push(
      disc('ring-' + i, 'Orbit ' + (i + 1), x, y, 224, i === 27 ? '#ff5c26' : blue, {
        height: 485,
        rotation,
        stroke: paper,
        strokeWidth: 5,
        keyframes: frames,
      }),
    )
  }
  return layers
}
function afterglow() {
  const dark = '#132e39',
    cream = '#fff5d7'
  const landscape = (id: string, name: string, path: string, fill: string) =>
    mediaLayer({ id, name, kind: 'path', path, width: 1200, height: 1500, fill })
  return [
    type('label', 'THE FIELD JOURNAL', 78, 73, 27, dark, { font: 'Geist', weight: 700 }),
    type('issue', 'ISSUE  12', 904, 73, 27, dark, { width: 216, align: 'right', font: 'Geist' }),
    type('title', 'Afterglow', 62, 144, 204, dark, { weight: 520, width: 1080 }),
    type('subtitle', 'In search of the last light', 81, 387, 38, dark, { font: 'serif', weight: 400 }),
    disc('sun', 'Setting sun', 534, 466, 536, '#ff5624'),
    landscape(
      'summit',
      'Sunlit summit',
      'M0 895 L215 758 L309 773 L455 659 L494 683 L697 522 L774 647 L836 628 L982 742 L1200 564 V1300 H0 Z',
      '#eba55d',
    ),
    landscape(
      'peak',
      'Mountain shade',
      'M0 978 L241 818 L390 834 L697 522 L609 722 L637 745 L523 885 L743 792 L882 812 L1200 564 V1310 H0 Z',
      '#b65a42',
    ),
    landscape(
      'canyon',
      'Distant ridge',
      'M0 670 L164 805 L227 797 L437 969 L603 958 L946 773 L1200 680 V1180 H0 Z',
      '#7c4845',
    ),
    landscape(
      'slope',
      'Near ridge',
      'M0 781 L159 947 L228 949 L450 1069 L706 988 L876 933 L965 836 L1041 833 L1200 707 V1185 H0 Z',
      '#39414a',
    ),
    landscape('water', 'Lake', 'M0 1108 H1200 V1500 H0 Z', '#ff8753'),
    landscape(
      'glare',
      'Sun on the lake',
      'M569 1120 h334 l-123 8 h-188 Z M642 1144 h325 l-280 8 Z M568 1174 h355 l-105 9 h-193 Z M660 1212 h311 l-175 8 Z M653 1247 h135 l42 7 h-250 Z M711 1280 h184 l-107 7 Z',
      cream,
    ),
    landscape(
      'shore',
      'Shoreline',
      'M0 861 L128 1003 L193 1023 L280 1115 L475 1141 L184 1155 L654 1242 L285 1261 L691 1366 L1200 1176 V1500 H0 Z',
      dark,
    ),
    landscape(
      'trees',
      'Pines',
      'M100 1050 l36 -91 h-22 l27 -61 h-14 l26 -80 l27 80 h-14 l27 61 h-20 l35 91 Z M20 1025 l34 -94 h-21 l28 -70 h-12 l26 -73 l25 73 h-14 l29 70 h-19 l34 94 Z M191 1096 l27 -68 h-16 l23 -66 h-10 l20 -53 l20 53 h-11 l23 66 h-17 l29 68 Z',
      dark,
    ),
    type('bottom', 'Outdoors    /    Photography    /    Travel', 78, 1382, 32, cream, {
      font: 'Geist',
      weight: 460,
    }),
  ]
}
function print() {
  const ink = '#37225d',
    cream = '#f9efcf'
  const layers = [
    type('head', 'Open studio', 58, 41, 153, ink, { width: 962, weight: 560 }),
    type('footer', 'Saturday  10—6', 62, 953, 43, ink, { font: 'Geist', weight: 600 }),
    type('address', '18 Mercer St.', 610, 953, 43, ink, {
      font: 'Geist',
      align: 'right',
      width: 401,
      weight: 600,
    }),
  ]
  for (let i = 0; i < 14; i++) {
    const r = (Math.PI * 2 * i) / 14
    layers.push(
      disc(
        'petal-' + i,
        'Petal ' + (i + 1),
        540 + 179 * Math.sin(r) - 84,
        565 - 179 * Math.cos(r) - 167,
        168,
        i % 2 === 0 ? ink : cream,
        { height: 334, rotation: (r * 180) / Math.PI },
      ),
    )
  }
  layers.push(disc('hub', 'Centre', 425, 450, 230, '#ff6330'), disc('hole', 'Eye', 498, 523, 84, ink))
  return layers
}

export function templateDoc(key: Template, id: string): MediaDoc {
  const movie = key === 'phase' || key === 'movie'
  return parseMedia({
    format: 'forma.media/1',
    id,
    title: {
      phase: 'Phase Shift',
      afterglow: 'Afterglow',
      print: 'Open studio',
      blank: 'Untitled graphic',
      movie: 'Untitled movie',
    }[key],
    width: movie ? 1920 : key === 'afterglow' ? 1200 : 1080,
    height: key === 'afterglow' ? 1500 : 1080,
    duration: movie ? 6 : 0,
    background:
      key === 'phase' ? '#f1f1fa' : key === 'afterglow' ? '#ffdfa0' : key === 'print' ? '#e9adf4' : '#ffffff',
    layers: key === 'phase' ? phase() : key === 'afterglow' ? afterglow() : key === 'print' ? print() : [],
  })
}
