// Shared by the desktop picker and agent-side SVG exports. Packs are pinned
// local dependencies. Recipes select names, never arbitrary SVG documents.
import { iconData } from './icon-path.ts'

export const families = ['hugeicons', 'lucide', 'tabler'] as const
export type IconFamily = (typeof families)[number]
export type IconPack = {
  prefix: IconFamily
  notice?: string
  icons: Record<string, { body: string; hidden?: boolean }>
}
export type IconPick =
  | { id: string; icon: string }
  | { id: string; path: string; detail?: string; source: string; license?: string }
type Settings = { color?: string; size?: number; stroke?: number }
export type IconRecipe = Settings & { icons: IconPick[] }

const names = new WeakMap<IconPack, string[]>()
const synonyms: Record<string, string[]> = {
  booking: ['calendar', 'appointment', 'ticket'],
  soccer: ['football', 'soccer'],
  football: ['football', 'soccer'],
  revenue: ['coins', 'wallet', 'chart'],
  'كرة-القدم': ['soccer', 'football'],
  'كرة-قدم': ['soccer', 'football'],
  'ملعب-كرة-قدم': ['soccer-field', 'football-pitch'],
  حجز: ['calendar', 'appointment', 'ticket'],
  تقويم: ['calendar'],
  جدول: ['calendar', 'schedule'],
  ملعب: ['stadium', 'football', 'soccer', 'field'],
  كرة: ['football', 'soccer', 'ball'],
  بحث: ['search'],
  الرئيسية: ['home', 'house'],
  إعدادات: ['settings'],
  إيرادات: ['wallet', 'chart', 'coins'],
}

export function searchIcons(pack: IconPack, query: string): string[] {
  let list = names.get(pack)
  if (!list) {
    list = Object.keys(pack.icons)
      .filter((name) => !pack.icons[name].hidden)
      .sort()
    names.set(pack, list)
  }
  const term = query.trim().toLowerCase().replace(/[ _]+/g, '-')
  if (!term) return list.slice()
  const words = Object.hasOwn(synonyms, term) ? [term, ...synonyms[term]] : [term]
  // Prefer the base icon and its numbered variants over compound names.
  const pitch = ['ملعب', 'soccer', 'كرة-القدم', 'كرة-قدم', 'ملعب-كرة-قدم'].includes(term)
  const groups: string[][] = [[], [], [], []]
  for (const name of list) {
    if (pitch && /american-football|football-helmet/.test(name)) continue
    if (pitch && /^(football-pitch|soccer-field|stadium)$/.test(name)) groups[0].push(name)
    else if (name === term) groups[0].push(name)
    else if (name.startsWith(term + '-')) groups[1].push(name)
    else if (words.some((word) => name.startsWith(word))) groups[2].push(name)
    else if (words.some((word) => name.includes(word))) groups[3].push(name)
  }
  return groups.flat()
}

export function iconSvg(pick: IconPick, pack?: IconPack, settings: Settings = {}) {
  const { size = 24, color = '#17191c', stroke } = settings
  if (typeof pick.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(pick.id))
    throw Error('Use a short lowercase name with letters, digits or hyphens.')
  if (!Number.isInteger(size) || size < 12 || size > 96) throw Error('Choose a size between 12 and 96.')
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw Error('Use a six-digit hex color.')
  if (stroke !== undefined && (!Number.isFinite(stroke) || stroke < 1 || stroke > 3))
    throw Error('Stroke must be between 1 and 3.')
  let body: string
  if ('icon' in pick) {
    const match = typeof pick.icon === 'string' && /^([a-z]+):([a-z0-9-]+)$/.exec(pick.icon)
    if (
      !match ||
      !pack ||
      !families.includes(pack.prefix) ||
      match[1] !== pack.prefix ||
      !Object.hasOwn(pack.icons, match[2]) ||
      pack.icons[match[2]].hidden
    )
      throw Error('Unknown icon. Use an exact searchable family:name.')
    body = pack.icons[match[2]].body
    if (stroke !== undefined) body = body.replace(/stroke-width="[\d.]+"/g, 'stroke-width="' + stroke + '"')
    body = body.replaceAll('currentColor', color)
  } else {
    if (typeof pick.source !== 'string' || !pick.source.trim())
      throw Error('Name the source of the original artwork.')
    const width = stroke ?? 2
    const d = iconData(pick.path, width)
    const detail = pick.detail === undefined ? '' : '<path d="' + iconData(pick.detail, width) + '"/>'
    body = `<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/>${detail}</g>`
  }
  const inherited =
    stroke !== undefined && body.includes('stroke=') && !body.includes('stroke-width=')
      ? ` stroke-width="${stroke}"`
      : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"${inherited}>${body}</svg>\n`
}

// A single icon copied outside a project's asset folder must carry its own credit.
export function creditedSvg(svg: string, notice: string) {
  const safe = notice
    .replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
  return svg.replace('</svg>', () => '<metadata>' + safe + '</metadata></svg>')
}
