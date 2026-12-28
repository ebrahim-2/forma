// Convert user input to a bounded, canonical subset of path data before export.
// Explicit commands and absolute points keep validation independent of a DOM.
export function iconData(path: string, stroke: number) {
  if (typeof path !== 'string' || path.length > 3000 || !/^M[MLHVQCZ0-9 ,.+-]+$/.test(path))
    throw Error('Use an absolute SVG path starting with M, at most 3,000 characters.')
  const arity: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, Z: 0 }
  const parts = path.match(/[MLHVQCZ]|[^\s,MLHVQCZ]+/g) ?? []
  const commands: string[] = []
  let draws = 0
  for (let i = 0; i < parts.length;) {
    const op = parts[i++]
    if (!Object.hasOwn(arity, op)) throw Error('Repeat the command for each icon path segment')
    commands.push(op)
    for (let j = 0; j < arity[op]; j++) {
      const point = Number(parts[i++])
      if (!Number.isFinite(point) || point < stroke / 2 || point > 24 - stroke / 2)
        throw Error('Icon path needs a valid point inside the 24 unit grid with stroke clearance')
      commands.push(String(point))
    }
    if (!['M', 'Z'].includes(op)) draws++
  }
  if (!draws) throw Error('Icon path needs at least one drawing segment')
  return commands.join(' ')
}
