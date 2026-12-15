import type { Box } from './model.ts'
import type { Run } from './suggest.ts'

export type SizeChoice = { labels: string[]; index: number }
export function validSize(value: SizeChoice) {
  return (
    !!value &&
    Number.isInteger(value.index) &&
    value.index >= 0 &&
    Array.isArray(value.labels) &&
    value.labels.length >= 2 &&
    value.labels.length <= 40 &&
    value.index < value.labels.length &&
    value.labels.every((s) => typeof s === 'string' && s.length <= 24 && s.trim()) &&
    new Set(value.labels).size === value.labels.length
  )
}
export const sizeName = (choice: SizeChoice) => choice.labels[choice.index]
export const splitLabels = (value: string) =>
  value
    .normalize('NFKC')
    .split(/[\s,、;()[\]–—-]+/)
    .filter(Boolean)

// Only preselect a list, never the user's position in it.
export function findLabels(text: string) {
  const normal = text.normalize('NFKC').replace(/\0/g, ' ').toUpperCase()
  const labels = /\b(?:X{1,4}[SL]|[SML]|[1-9]X[SL]?)(?![A-Z0-9])/g
  for (const line of normal.split(/\r?\n/)) {
    const clean = line.replace(/(?:사이즈|SIZES?|TALLAS?|サイズ|尺码|尺寸)\s*[:：]?\s*/g, ' ')
    const hits = [...clean.matchAll(labels)]
    const list = hits.map((m) => m[0])
    if (list.length < 2 || !validSize({ labels: list, index: 0 })) continue
    if (
      hits
        .slice(1)
        .every((m, i) =>
          /^[\s,、()[\]–—-]+$/.test(clean.slice(hits[i].index! + hits[i][0].length, m.index)),
        )
    )
      return list
  }
}

type Value = { rect: Box; number: number; unit: string; start: number; end: number; top: number }
export type SizeDefaults = { times: number; target?: number; initial?: number; delta?: number }
const series =
  /(?<![\d.,(\[–—-])\d{1,5}(?:(?:\s*\(\s*\d{1,5}\s*\)(?:\s*\d{1,5})?)+|\s*[(\[]\s*\d{1,5}(?:\s*[,、]\s*\d{1,5})+\s*[)\]]|(?:\s*[-–—]\s*\d{1,5}){2,})\s*(번|회|코|단|cm\b|times?\b|sts?\b|stitches\b|rows?\b|puntos?\b|veces\b|目|段|回|针|針|行|次)/gi
// Keep each run's offset so a value after a line break stays on its own line.
export function sizeValues(runs: Run[], choice: SizeChoice) {
  let text = ''
  const chunks: { index: number; run: Run }[] = []
  for (const run of runs) {
    const s = run.text.normalize('NFKC').replace(/\0/g, ' ')
    if (!s.trim()) continue
    chunks.push({ index: text.length, run: { ...run, text: s } })
    text += s + ' '
  }
  const values: Value[] = []
  let chunk = 0
  for (const match of text.matchAll(series)) {
    const digits = [...match[0].matchAll(/\d+/g)]
    if (digits.length !== choice.labels.length) continue
    const start = match.index!,
      end = start + match[0].length
    // Disallow a matching suffix of a larger sequence or a shaping formula.
    const before = text.slice(Math.max(0, start - 12), start)
    if (/\d\s*[-–—.,(\[)\]]\s*$/.test(before)) continue
    if (!/[([]/.test(match[0]) && digits.length < 4) continue
    const digit = digits[choice.index],
      at = start + digit.index!
    while (chunk + 1 < chunks.length && chunks[chunk + 1].index <= at) chunk++
    const { index, run } = chunks[chunk]
    const step = run.width / run.text.length
    const left = run.x + (at - index) * step
    const top = run.y - run.height * 0.57
    values.push({
      rect: [left, top, digit[0].length * step, run.height * 1.14],
      number: Number(digit[0]),
      unit: match[1],
      start,
      end,
      top: run.y,
    })
  }
  return { text, values, chunks }
}

// A local repeat must explicitly name exactly this range of rows. A nearby
// stitch total is a check, not a cast-on count. Infer the latter only for
// a single, quantified change on the first row and a matching previous total.
export function sizeDefaults(
  runs: Run[],
  choice: SizeChoice,
  rect: Box,
  count: number,
): SizeDefaults | undefined {
  const { text, values, chunks } = sizeValues(runs, choice)
  const [x, y, w, h] = rect
  const nearby = values.filter(
    (v) => v.top >= y && v.top <= y + h + 0.065 && v.rect[0] >= x - 0.02 && v.rect[0] <= x + w + 0.02,
  )
  const candidates = nearby.filter((v) => {
    if (!/^(번|회|times?|veces|回|次)$/i.test(v.unit)) return false
    const pre = text.slice(Math.max(0, v.start - 80), v.start).replace(/\s+/g, '')
    const m = pre.match(
      /(?:row(?:s|\(평면단\)|\(원형단\))?|rnds?|rounds?)1[-~–](\d+)(?:를|을)?(?:총|atotalof)?$/i,
    )
    return !!m && Number(m[1]) === count && /총$|atotalof$/i.test(pre)
  })
  if (candidates.length !== 1) return
  const repeat = candidates[0]
  const settings: SizeDefaults = { times: repeat.number }
  const target = nearby.find(
    (v) =>
      v.start > repeat.end &&
      v.unit === '코' &&
      /바늘에총$/.test(text.slice(repeat.end, v.start).replace(/\s+/g, '')),
  )
  if (!target || !target.number) return settings
  settings.target = target.number
  const body = text.slice(chunks.find((c) => c.run.y >= y)?.index ?? 0, repeat.start).replace(/\s+/g, '')
  const changes = [...body.matchAll(/\((\d+)코가(늘어납니다|줄어듭니다)\.?\)/g)]
  const previous = values.filter((v) => v.end < repeat.start && v.unit === '코').at(-1)
  if (
    !repeat.number ||
    !previous ||
    changes.length !== 1 ||
    !/^Row\(평면단\)1\(겉\)/i.test(body.slice(body.search(/Row\(/i))) ||
    !body.match(/코가(?:늘어납니다|줄어듭니다)\.?\)Row\(평면단\)2\(안\)/i)
  )
    return settings
  const delta = Number(changes[0][1]) * (changes[0][2] === '늘어납니다' ? 1 : -1)
  if (delta && previous.number > 0 && previous.number + delta * repeat.number === target.number) {
    settings.initial = previous.number
    settings.delta = delta
  }
  return settings
}
