import { families, type IconFamily, type IconPack } from '../src/icon-catalog'

const pending = new Map<IconFamily, Promise<IconPack>>()

export async function loadIconPack(family: IconFamily): Promise<IconPack> {
  if (!families.includes(family)) throw Error('Unknown icon family')
  const cached = pending.get(family)
  if (cached) return cached
  const request = fetch('/icons-' + family + '.json')
    .then(async (response) => {
      if (!response.ok) throw Error('Could not load the local icon library.')
      const pack: IconPack = await response.json()
      if (pack.prefix !== family || !pack.icons || !pack.notice) throw Error('Invalid local icon library.')
      return pack
    })
    .catch((error) => {
      pending.delete(family)
      throw error
    })
  pending.set(family, request)
  return request
}
