import { z } from 'zod'
import { googleFonts, type GoogleFamily } from './google-font-catalog.ts'

export const fontSearchArgs = {
  query: z.string().trim().max(128).optional(),
  script: z.string().trim().max(64).optional(),
  category: z.string().trim().max(50).optional(),
  offset: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(100).optional(),
}
const schema = z.strictObject(fontSearchArgs)
export function searchFonts(args: z.input<typeof schema>) {
  const { query = '', script, category, offset = 0, limit = 30 } = schema.parse(args)
  const norm = (str: string) => str.toLowerCase().replace(/[ -]/g, '')
  const q = norm(query)
  const match = (row: GoogleFamily) =>
    (!script || row.subsets.includes(script.toLowerCase())) &&
    (!category || norm(category) === norm(row.category)) &&
    norm(row.family).includes(q)
  const rank = (row: GoogleFamily) => (q && norm(row.family) === q ? -1 : row.popularity)
  const found = googleFonts.filter(match).sort((a, b) => rank(a) - rank(b))
  return { total: found.length, offset, items: found.slice(offset, offset + limit) }
}
