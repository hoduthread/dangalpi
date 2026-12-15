// Each action inserts a stitch between two stitches (M1), or works two
// stitches together. Keep the two protected edges outside of the repeat.
export function distribute(current: number, target: number, edge = 0) {
  if (
    ![current, target, edge].every(Number.isInteger) ||
    current < 1 ||
    target < 1 ||
    current > 99999 ||
    target > 99999 ||
    edge < 0
  )
    return 'invalid'
  if (current === target) return 'same'
  const increase = target > current
  const changes = Math.abs(target - current)
  const available = current - 2 * edge
  const consumed = increase ? 0 : 2
  if (available <= 0 || (increase ? changes >= available : changes * 2 > available)) return 'impossible'
  let repeats = available,
    rem = changes
  while (rem) [repeats, rem] = [rem, repeats % rem]
  const width = available / repeats,
    actions = changes / repeats
  const groups: { plain: number; times: number }[] = []
  let used = 0
  for (let i = 0; i < actions; i++) {
    // Work the first action at the centre of the first interval. Rounding
    // cumulative positions prevents an uneven tail on non-divisible rows.
    const position = Math.round(((i + 0.5) * width) / actions - consumed / 2)
    const plain = position - used
    const last = groups.at(-1)
    if (last?.plain === plain) last.times++
    else groups.push({ plain, times: 1 })
    used = position + consumed
  }
  return { increase, changes, edge, repeats, groups, tail: width - used }
}
export const unitPairs = [
  ['cm', 'in', 2.54],
  ['m', 'yd', 0.9144],
  ['g', 'oz', 28.349523125],
  ['g', 'lb', 453.59237],
] as const
export function convert(value: number, index: number, reverse: boolean) {
  const factor = unitPairs[index][2]
  return reverse ? value * factor : value / factor
}
