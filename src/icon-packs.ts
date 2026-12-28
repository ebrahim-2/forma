// Both studio hosts and the CLI read the exact same lockfile-pinned SVG data.
// Never use project input, a free-form path or a remote CDN to resolve a pack.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { families, type IconFamily, type IconPack } from './icon-catalog.ts'

const require = createRequire(import.meta.url)
const packs = new Map<IconFamily, IconPack>()
const details = {
  hugeicons: ['Hugeicons Free', 'MIT', 'https://github.com/hugeicons/hugeicons'],
  lucide: ['Lucide', 'ISC + MIT (Feather)', 'https://github.com/lucide-icons/lucide'],
  tabler: ['Tabler Icons', 'MIT', 'https://github.com/tabler/tabler-icons'],
}

export function iconPackPath(family: IconFamily) {
  if (!families.includes(family)) throw Error('Unknown icon family')
  return require.resolve('@iconify-json/' + family + '/icons.json')
}

export function readIconPack(family: IconFamily): IconPack {
  const cached = packs.get(family)
  if (cached) return cached
  const data = JSON.parse(readFileSync(iconPackPath(family), 'utf8'))
  if (data.prefix !== family || data.width !== 24 || data.height !== 24 || !data.icons)
    throw Error('Invalid icon pack')
  packs.set(family, data)
  return data
}

export function iconCredit(family: IconFamily) {
  if (!families.includes(family)) throw Error('Unknown icon family')
  const [name, license, url] = details[family]
  const pkg = '@iconify-json/' + family
  const version = require(pkg + '/package.json').version
  const source = name + ' · ' + url + ' · ' + pkg + '@' + version
  const file =
    family === 'lucide'
      ? new URL('../node_modules/lucide-react/LICENSE', import.meta.url)
      : new URL('../licenses/' + family + '-license.txt', import.meta.url)
  return { source, license, notice: readFileSync(file, 'utf8').trim() }
}

export function iconPackDocument(family: IconFamily) {
  const { prefix, icons } = readIconPack(family)
  const { source, notice } = iconCredit(family)
  return JSON.stringify({ prefix, icons, notice: source + '\n\n' + notice })
}
