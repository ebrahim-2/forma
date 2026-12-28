import type { MediaDoc, MediaKeyframe, MediaLayer } from './media-model.ts'

type Channel = 'x' | 'y' | 'rotation' | 'opacity' | 'scale'
export type MediaImages = Map<string, HTMLImageElement>

function ease(t: number, easing: MediaKeyframe['easing']) {
  if (easing === 'ease-in') return t ** 3
  if (easing === 'ease-out') return 1 - (1 - t) ** 3
  if (easing === 'ease-in-out') return t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3
  return t
}

// A key affects just the specified channels. Each channel holds its last value
// until another key defines a destination and the ease into that destination.
function channel(layer: MediaLayer, key: Channel, seconds: number) {
  let value = key === 'scale' ? 1 : layer[key]
  let start = layer.start
  for (const frame of layer.keyframes) {
    const next = frame[key]
    if (next === undefined) continue
    if (frame.time > seconds) {
      if (seconds <= start) return value
      return value + (next - value) * ease((seconds - start) / (frame.time - start), frame.easing)
    }
    value = next
    start = frame.time
  }
  return value
}

export function sampleLayer(layer: MediaLayer, seconds: number) {
  return {
    x: channel(layer, 'x', seconds),
    y: channel(layer, 'y', seconds),
    rotation: channel(layer, 'rotation', seconds),
    opacity: channel(layer, 'opacity', seconds),
    scale: channel(layer, 'scale', seconds),
  }
}

export function visibleAt(layer: MediaLayer, seconds: number) {
  return !layer.hidden && seconds >= layer.start && (!layer.end || seconds < layer.end)
}

function rasterURL(src: string) {
  if (!/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/u.test(src)) {
    throw Error('Use an embedded PNG, JPEG or WebP image.')
  }
  return src
}

function family(layer: MediaLayer) {
  return layer.font === 'Outfit' || layer.font === 'Geist'
    ? '"' + layer.font + ' Variable", sans-serif'
    : layer.font
}
function font(layer: MediaLayer) {
  return layer.weight + ' ' + layer.size + 'px ' + family(layer)
}

export async function prepareMedia(doc: MediaDoc, previous?: MediaImages): Promise<MediaImages> {
  const images: MediaImages = new Map()
  const loading: Promise<unknown>[] = []
  for (const layer of doc.layers) {
    if (layer.hidden) continue
    if (layer.kind === 'text') loading.push(document.fonts.load(font(layer), layer.text))
    if (layer.kind !== 'image' || images.has(layer.src)) continue
    const cached = previous?.get(layer.src)
    if (cached) {
      images.set(layer.src, cached)
      continue
    }
    const image = new Image()
    image.src = rasterURL(layer.src)
    images.set(layer.src, image)
    loading.push(
      image.decode().catch(() => {
        throw Error('Could not decode the image in “' + layer.name + '”.')
      }),
    )
  }
  await Promise.all(loading)
  return images
}

function lines(ctx: CanvasRenderingContext2D, layer: MediaLayer) {
  ctx.font = font(layer)
  ctx.textAlign = layer.align
  ctx.textBaseline = 'alphabetic'
  const height = layer.lineHeight * layer.size
  const metrics = ctx.measureText('Mg')
  const ascent = metrics.fontBoundingBoxAscent ?? layer.size * 0.8
  const descent = metrics.fontBoundingBoxDescent ?? layer.size * 0.2
  const baseline = (height + ascent - descent) / 2
  const x = layer.align === 'left' ? 0 : layer.align === 'center' ? layer.width / 2 : layer.width
  return layer.text.split(/\r?\n/).map((value, index) => {
    const firstLetter = value.match(/\p{Letter}/u)?.[0] ?? ''
    const rtl = /[\u0590-\u08ff\ufb1d-\ufeff]/u.test(firstLetter)
    return { value, x, y: baseline + height * index, rtl }
  })
}

function radius(layer: MediaLayer) {
  return Math.min(layer.width / 2, layer.height / 2, layer.radius)
}

// The path keeps its own coordinate system when the user resizes its box.
// Compensate for the geometric mean to keep strokes exact on uniform resize.
function pathScale(layer: MediaLayer) {
  const sx = layer.width / (layer.pathWidth ?? layer.width)
  const sy = layer.height / (layer.pathHeight ?? layer.height)
  return { sx, sy, line: layer.strokeWidth / Math.sqrt(sx * sy) }
}

function drawContent(ctx: CanvasRenderingContext2D, layer: MediaLayer, images: MediaImages) {
  const { width, height, strokeWidth } = layer
  ctx.fillStyle = layer.fill
  ctx.strokeStyle = layer.stroke
  ctx.lineWidth = strokeWidth || 1
  if (layer.kind === 'text') {
    for (const { value, x, y, rtl } of lines(ctx, layer)) {
      ctx.direction = rtl ? 'rtl' : 'ltr'
      ctx.fillText(value, x, y)
      if (strokeWidth) ctx.strokeText(value, x, y)
    }
    return
  }

  const path = layer.kind === 'path' ? new Path2D(layer.path) : new Path2D()
  if (layer.kind === 'path') {
    const { sx, sy, line } = pathScale(layer)
    ctx.scale(sx, sy)
    if (line) ctx.lineWidth = line
  }
  if (layer.kind === 'rect' || layer.kind === 'image') path.roundRect(0, 0, width, height, radius(layer))
  if (layer.kind === 'ellipse') path.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, 2 * Math.PI)
  if (layer.kind === 'image') {
    const image = images.get(layer.src)
    if (!image) return
    const ratio = Math.max(width / image.naturalWidth, height / image.naturalHeight)
    const w = image.naturalWidth * ratio
    const h = image.naturalHeight * ratio
    ctx.save()
    ctx.clip(path)
    ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h)
    ctx.restore()
  } else {
    ctx.fill(path)
  }
  if (strokeWidth) ctx.stroke(path)
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  doc: MediaDoc,
  seconds: number,
  images: MediaImages,
) {
  ctx.save()
  ctx.setTransform(ctx.canvas.width / doc.width, 0, 0, ctx.canvas.height / doc.height, 0, 0)
  ctx.clearRect(0, 0, doc.width, doc.height)
  ctx.fillStyle = doc.background
  ctx.fillRect(0, 0, doc.width, doc.height)
  for (const layer of doc.layers) {
    if (!visibleAt(layer, seconds)) continue
    const { x, y, scale, opacity, rotation } = sampleLayer(layer, seconds)
    if (!opacity || !scale) continue
    ctx.save()
    ctx.translate(x + layer.width / 2, y + layer.height / 2)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.scale(scale, scale)
    ctx.translate(-layer.width / 2, -layer.height / 2)
    ctx.globalAlpha = opacity
    drawContent(ctx, layer, images)
    ctx.restore()
  }
  ctx.restore()
}

export function frameContext(doc: MediaDoc, images: MediaImages) {
  if (doc.layers.some((layer) => !layer.hidden && layer.kind === 'image' && !images.has(layer.src))) {
    throw Error('An image has not loaded yet. Try exporting again.')
  }
  const canvas = document.createElement('canvas')
  canvas.width = doc.width
  canvas.height = doc.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Could not allocate a canvas. Try a smaller size.')
  return ctx
}

export async function exportPNG(doc: MediaDoc, seconds: number, images: MediaImages) {
  const ctx = frameContext(doc, images)
  drawFrame(ctx, doc, seconds, images)
  return new Promise<Blob>((resolve, reject) => {
    ctx.canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error('The PNG could not be encoded.'))),
      'image/png',
    )
  })
}

function xml(value: string) {
  return value
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

// Only static element/attribute names are used. All values are escaped here,
// including path data. Child markup comes from other tags or escaped text.
function tag(name: string, attrs: Record<string, string | number>, content?: string) {
  const start =
    '<' +
    name +
    Object.entries(attrs)
      .map(([key, value]) => ' ' + key + '="' + xml(String(value)) + '"')
      .join('')
  return content === undefined ? start + '/>' : start + '>' + content + '</' + name + '>'
}

// Both the app and the offline renderer bundle Fontsource as data URLs.
// Only copy known WOFF2 faces, never arbitrary CSS or remote resources.
function embeddedFonts(faces: Set<string>) {
  if (!faces.size) return ''
  const styles: string[] = []
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue
      const face = rule.style.getPropertyValue('font-family').replace(/['"]/g, '')
      if (!faces.has(face)) continue
      const data = rule.style.getPropertyValue('src').match(/data:[\w.+/-]+;base64,([a-zA-Z0-9+/]+=*)/)
      const range = rule.style.getPropertyValue('unicode-range')
      if (!data || !/^[u+0-9a-f\s,?-]*$/i.test(range)) continue
      styles.push(
        '@font-face{font-family:"' +
          face +
          '";font-weight:100 900;src:url(data:font/woff2;base64,' +
          data[1] +
          ') format("woff2");' +
          (range ? 'unicode-range:' + range : '') +
          '}',
      )
    }
  }
  return styles.length ? '<style>' + xml(styles.join('')) + '</style>' : ''
}

function svgContent(ctx: CanvasRenderingContext2D, layer: MediaLayer, index: number) {
  const { width, height } = layer
  switch (layer.kind) {
    case 'ellipse':
      return tag('ellipse', { cx: width / 2, cy: height / 2, rx: width / 2, ry: height / 2 })
    case 'path': {
      const { sx, sy, line } = pathScale(layer)
      return tag('path', { transform: `scale(${sx} ${sy})`, 'stroke-width': line, d: layer.path })
    }
    case 'rect':
      return tag('rect', { width, height, rx: radius(layer) })
    case 'image': {
      const id = 'frame-' + index
      const rect = tag('rect', { width, height, rx: radius(layer) })
      return (
        tag('clipPath', { id }, rect) +
        tag('image', {
          width,
          height,
          href: rasterURL(layer.src),
          'clip-path': `url(#${id})`,
          preserveAspectRatio: 'xMidYMid slice',
        }) +
        (layer.strokeWidth ? tag('g', { fill: 'none' }, rect) : '')
      )
    }
    case 'text':
      return lines(ctx, layer)
        .map(({ value, x, y, rtl }) => {
          const anchor =
            layer.align === 'center' ? 'middle' : (layer.align === 'right') === rtl ? 'start' : 'end'
          return tag(
            'text',
            {
              x,
              y,
              direction: rtl ? 'rtl' : 'ltr',
              'xml:space': 'preserve',
              'font-family': family(layer),
              'font-weight': layer.weight,
              'font-size': layer.size,
              'text-anchor': anchor,
            },
            xml(value),
          )
        })
        .join('')
  }
}

export function exportSVG(doc: MediaDoc, seconds: number) {
  const { width, height } = doc
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) throw Error('Could not measure the text.')
  const elements: string[] = [tag('rect', { width, height, fill: doc.background })]
  const faces = new Set<string>()
  for (const [index, layer] of doc.layers.entries()) {
    if (!visibleAt(layer, seconds)) continue
    const { x, y, rotation, scale, opacity } = sampleLayer(layer, seconds)
    if (!opacity || !scale) continue
    if (layer.kind === 'text' && (layer.font === 'Geist' || layer.font === 'Outfit'))
      faces.add(layer.font + ' Variable')
    const cx = layer.width / 2,
      cy = layer.height / 2
    elements.push(
      tag(
        'g',
        {
          'data-layer': layer.id,
          opacity,
          fill: layer.fill,
          stroke: layer.stroke,
          'stroke-width': layer.strokeWidth,
          transform: `translate(${x + cx} ${y + cy}) rotate(${rotation}) scale(${scale}) translate(${-cx} ${-cy})`,
        },
        svgContent(ctx, layer, index),
      ),
    )
  }
  return tag(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
    },
    tag('title', {}, xml(doc.title)) + embeddedFonts(faces) + elements.join(''),
  )
}
