import type { Project } from './types.ts'

// Derive the comparison from this product's contract and authored actions.
// No generated screen, policy or market observation is treated as evidence.
export function exploreProduct(p: Project, key?: string) {
  const states = p.screens.flatMap((sc) =>
    sc.states.map((st) => ({
      key: sc.id + '/' + st.id,
      goal: st.goal,
      direction: sc.direction,
      actions: st.next ?? [],
      name: st.name,
    })),
  )
  const current = states.find((v) => v.key === (key ?? p.directions[0].start))
  if (!current) throw Error('Select a screen in this revision.')
  const req = p.product?.requirements?.find((r) => r.targets.includes(current.key))
  const byKey = new Map(states.map((s) => [s.key, s]))
  const action = current.actions[0]
  const next = action && byKey.get(action.to)
  const task = req?.statement ?? current.goal
  const success = req?.acceptance ?? action?.outcome ?? next?.goal ?? p.product?.outcome ?? current.goal
  const first = action?.action ?? current.goal
  const alternative = current.actions[1]?.action ?? next?.actions[0]?.action
  const constraint =
    p.product?.mode === 'enhance'
      ? 'Keep the existing shell, type and navigation. Change the local decision only.'
      : 'Keep the brief, content, user data, viewport, time limit and setback fixed across candidates.'
  const approaches = [
    {
      title: 'Direct action',
      instruction:
        'Open on “' +
        first +
        '”. Use a single prominent control. Put optional choices behind an edit action.',
      cost: 'A default may be wrong. Show the result and a reversible edit before commitment.',
    },
    {
      title: 'Compare first',
      instruction:
        'Surface the deciding difference before “' +
        first +
        '”. ' +
        (alternative
          ? 'Place “' + alternative + '” in the same decision context.'
          : 'Let the person compare the current value and a proposed change.'),
      cost: 'Extra reading may slow repeat use. Keep the last decision visible and test a repeat visit.',
    },
    {
      title: 'Guided preview',
      instruction:
        'Start with a preview of “' +
        success +
        '”. Change one input in place and show its consequence before continuing.',
      cost: 'A preview may suggest an action is final. Distinguish edits, confirmation and the saved result.',
    },
  ]
  return {
    key: current.key,
    task,
    success,
    audience: p.product?.audience,
    constraint,
    preserve: p.product?.preserve ?? [],
    experiment:
      'Interrupt after the first meaningful change. Return, correct one choice and finish. Check the final value, steps and retained inputs.',
    approaches,
    paths: p.directions.map((d) => {
      const entry = byKey.get(d.start)!
      const queue = [d.start],
        seen = new Set(queue)
      for (let i = 0; i < queue.length; i++) {
        for (const edge of byKey.get(queue[i])?.actions ?? []) {
          if (!seen.has(edge.to) && byKey.get(edge.to)?.direction === d.id) {
            queue.push(edge.to)
            seen.add(edge.to)
          }
        }
      }
      return {
        direction: d.id,
        start: d.start,
        first: entry.actions.map((a) => a.action),
        second: entry.actions
          .flatMap((a) => byKey.get(a.to)?.actions.map((b) => b.action) ?? [])
          .slice(0, 12),
        reachable: seen.size,
        states: states.filter((s) => s.direction === d.id).length,
      }
    }),
  }
}
