import type { Box } from './model.ts'

// Text runs in passage coordinates. y is the estimated centre, not the baseline.
export type Run = { text: string; x: number; y: number; width: number; height: number }
export type Suggestion = {
  size?: import('./patternSize.ts').SizeDefaults
  rows: (Box | undefined)[]
  sources: number[]
  inferred: boolean
  last?: number
}

const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[\x00\u00a0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const heading =
  /^[*•·\s]*(?:(?:mc|cc)\d*\s+)?(?:rows?|rnds?|rounds?)\s*(?:\((?:평면단|원형단|원통단)\)\s*)?(\d+)(?!\d)(?:\s*(and|&|to|[-–~])\s*(\d+)(?!\d)(?!\s*(?:k\d|p\d|sts?\b|stitches\b|times\b|코)))?/i
const korean = /^[*•·\s]*(?:제\s*)?(\d+)\s*(?:단\s*)?(?:(,|과|와|및|[-–~])\s*(\d+)\s*)?단(?=\s|[:：(.]|$)/
const maxRows = 1000
function numbers(a: string, sep?: string, b?: string) {
  const first = Number(a),
    last = Number(b ?? a)
  if (!Number.isInteger(first) || first < 1 || last < first || last > maxRows) return []
  if (!sep) return [first]
  if (/^(and|&|,|과|와|및)$/i.test(sep)) return [first, last]
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}
function header(text: string) {
  const m = text.match(heading) ?? text.match(korean)
  if (!m) return
  const tail = text.slice(m[0].length).trim()
  // Reject partial lists and prose such as "Row 1 once more".
  if (/^(?:[,/&]\s*\d|and\s+\d|once more|more times|을|를|마다)/i.test(tail)) return
  const nums = numbers(m[1], m[2], m[3])
  if (nums.length) return { nums, tail }
}

function reference(body: string) {
  // Only redirect instructions consisting solely of a reference. Preserve
  // exceptions, colour changes and additional directions at their own location.
  const text = body.replace(/^[\s:–-]+/, '').trim()
  const m =
    text.match(
      /^(?:like|repeat|rep\.?|as)\s+(?:rows?|rnds?|rounds?)\s*(\d+)(?:\s*(and|&|to|[-–~])\s*(\d+))?\s*[.]?$/i,
    ) ?? text.match(/^(\d+)\s*(?:([-~–])\s*(\d+))?\s*단(?:과\s*같이|을?\s*반복|처럼)\s*(?:뜬다|뜨기)?[.]?$/)
  return m ? numbers(m[1], m[2], m[3]) : undefined
}

type Block = { nums: number[]; body: string; box: Box; color?: string }
function getLines(runs: Run[]) {
  const groups: Run[][] = []
  for (const run of runs.sort((a, b) => a.y - b.y)) {
    const group = groups.at(-1)
    if (group && run.y - group[0].y <= Math.min(group[0].height, run.height) * 0.4) group.push(run)
    else groups.push([run])
  }
  return groups.map((group) => {
    group.sort((a, b) => a.x - b.x)
    return {
      y: group[0].y,
      height: Math.max(...group.map((t) => t.height)),
      text: group.map((t) => t.text).join(' '),
    }
  })
}

export function suggestRows(input: Run[]): Suggestion | undefined {
  if (input.length > 12000) return
  const runs = input
    .map((t) => ({ ...t, text: normalize(t.text) }))
    .filter((t) => t.text && t.height > 0 && t.width > 0)
  // A second column needs its own line grouping, even on a shared baseline.
  const starts = runs
    .filter((t) => header(t.text))
    .map((t) => t.x)
    .sort((a, b) => a - b)
  const cols = [0]
  for (const x of starts) {
    if (x - cols.at(-1)! > 0.23 && x < 0.85 && starts[0] < x - 0.2) cols.push(x)
  }
  if (cols.length > 3) return
  const blocks: Block[] = []
  const stops = new Set<number>()
  for (const [i, col] of cols.entries()) {
    const right = cols[i + 1] ?? 1
    const items = runs.filter(
      (t) => (i === 0 || t.x >= col - 0.015) && (right === 1 || t.x < right - 0.015),
    )
    const lines = getLines(items)
    let active: Block | undefined
    const left = i ? Math.max(0, col - 0.01) : 0
    const width = (i + 1 < cols.length ? right - 0.01 : 1) - left
    for (const [j, l] of lines.entries()) {
      const stop =
        l.text.match(/stop\b.*\bfinal repeat.*\b(?:row|rnd)\s*(\d+)/i) ??
        l.text.match(/마지막\s*반복.*?(\d+)\s*단까지/)
      if (stop) stops.add(Number(stop[1]))
      if (stop || /^[*\s]*(?:stop\b|repeat\b.*\btimes\b|note\s*:|주의|참고)/i.test(l.text)) {
        active = undefined
        continue
      }
      const top = Math.max(0, l.y - l.height * 0.63, j ? (lines[j - 1].y + l.y) / 2 : 0)
      const bottom = Math.min(
        1,
        l.y + l.height * 0.63,
        j + 1 < lines.length ? (l.y + lines[j + 1].y) / 2 : 1,
      )
      const title = header(l.text)
      if (title) {
        active = {
          nums: title.nums,
          body: title.tail,
          box: [left, top, width, bottom - top],
          color: l.text.match(/^(?:mc|cc)\d*/i)?.[0].toLowerCase(),
        }
        blocks.push(active)
      } else if (active) {
        if (j && l.y - lines[j - 1].y > l.height * 1.95) {
          active = undefined
          continue
        }
        active.body += ' ' + l.text
        active.box[3] = bottom - active.box[1]
      }
    }
  }
  if (!blocks.length || blocks.length > maxRows || blocks[0].nums[0] !== 1) return
  const owners = new Map<number, Block | null>()
  let count = 0
  for (const b of blocks)
    for (const n of b.nums) {
      owners.set(n, owners.has(n) ? null : b)
      count = Math.max(count, n)
    }
  if (count < 2 || (count > blocks.length * 4 + 8 && owners.size !== count)) return
  const commonBlocks = blocks.filter(
    (b) =>
      b.nums.length === 1 &&
      /^(?:and\s+all\s+(?:even|odd|wrong[ -]side|right[ -]side|ws|rs)\s+(?:rows?|rnds?|rounds?)\b|(?:및|과|와)?\s*모든\s*(?:짝수|홀수|겉면|안면)\s*단)/i.test(
        b.body,
      ),
  )
  const shared = commonBlocks.length === 1 ? commonBlocks[0] : undefined
  const common = shared?.nums[0]
  const inferred = !!common && common === 2 && count % 2 === 1 && count < maxRows
  if (inferred) count++
  const rows: Array<Box | undefined> = Array(count).fill(undefined)
  const sources: number[] = Array(count).fill(0)
  for (let n = 1; n <= count; n++) {
    const block = owners.has(n)
      ? owners.get(n)
      : common && n > common && (n - common) % 2 === 0
        ? shared
        : undefined
    if (!block || !block.body.replace(/[\s:–-]/g, '')) continue
    if (block === shared && n !== common && sources[common! - 1] === 0) continue
    const refs = reference(block.body)
    if (refs) {
      if (refs.length !== block.nums.length && refs.length !== 1) continue
      const ref = refs.length === 1 ? refs[0] : refs[block.nums.indexOf(n)]
      if (!ref || ref >= n || !rows[ref - 1]) continue
      if (!block.color || block.color === owners.get(ref)?.color) {
        rows[n - 1] = rows[ref - 1]
        sources[n - 1] = sources[ref - 1]
        continue
      }
    }
    rows[n - 1] = block.box
    sources[n - 1] = block.nums[0]
  }
  if (!rows.some(Boolean)) return
  const last = [...stops][0]
  return {
    rows,
    sources,
    inferred,
    last: stops.size === 1 && last > 0 && last < count ? last : undefined,
  }
}
