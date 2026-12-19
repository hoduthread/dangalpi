import type { Region } from './model.ts'
import { repeatStep } from './repeats.ts'

// Runs are in the rectified chart's coordinates, top to bottom. A blank
// stitch is still a cell. Only actual breaks in the grid split a run.
export type Run = { left: number; right: number; cells: number }
export type Start = { x: number; flip: boolean }
export type ChartPath = { runs: Run[][]; picks: Record<string, Start> }

const unit = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1
export function validPath(r: Region) {
  const p = r.path
  if (p === undefined) return true
  if (
    !p ||
    r.mode !== 5 ||
    r.across ||
    !r.face ||
    !Array.isArray(p.runs) ||
    p.runs.length !== r.rows ||
    r.rows > 500 ||
    !p.picks ||
    typeof p.picks !== 'object' ||
    Array.isArray(p.picks)
  )
    return false
  return (
    p.runs.every(
      (row) =>
        Array.isArray(row) &&
        row.every(
          (s, i) =>
            s &&
            unit(s.left) &&
            unit(s.right) &&
            s.right > s.left &&
            Number.isInteger(s.cells) &&
            s.cells > 0 &&
            s.cells <= 4096 &&
            (!i || row[i - 1].right < s.left),
        ),
    ) &&
    Object.entries(p.picks).every(
      ([key, v]) => /^\d{1,6}$/.test(key) && v && unit(v.x) && typeof v.flip === 'boolean',
    )
  )
}
export function cellAt(runs: Run[], x: number) {
  const run = runs.find((s) => x >= s.left && x <= s.right)
  if (!run) return
  const width = (run.right - run.left) / run.cells
  const left = run.left + Math.min(run.cells - 1, Math.floor((x - run.left) / width)) * width
  return { left, right: left + width, run }
}
export function pickPath(path: ChartPath, done: number, start: Start): ChartPath {
  const picks = Object.fromEntries(Object.entries(path.picks).filter(([k]) => +k < done))
  picks[done] = start
  return { ...path, picks }
}
export function pathFlip(r: Region) {
  if (!r.path) return false
  // Direction is relative to the normal flat/round direction at the time
  // of the pick, so undo and row jumps need no additional cursor state.
  let last = -1
  for (const n in r.path.picks) if (+n <= r.done && +n > last) last = +n
  return r.path.picks[last]?.flip ?? false
}
export function pathRun(r: Region) {
  const path = r.path
  if (!path || r.mode !== 5 || path.runs.length !== r.rows) return
  const row = (done: number) => r.rows - repeatStep(r, done).source
  const active = row(r.done)
  // Walk back to the most recent pick or the beginning of this repeat.
  let first = r.done
  while (first > 0 && !path.picks[first] && row(first - 1) === row(first) + 1) first--
  const base = row(first)
  const runs = path.runs[base]
  if (!runs) return
  const pick = path.picks[first] ?? (base === r.rows - 1 ? path.picks[0] : undefined)
  const cell = pick && cellAt(runs, pick.x)
  let run = cell?.run ?? (!pick && runs.length === 1 ? runs[0] : undefined)
  if (!run) return
  for (let i = base - 1; i >= active; i--) {
    const prev: Run = run
    const options = path.runs[i].filter(
      (s) => Math.min(s.right, prev.right) - Math.max(s.left, prev.left) > 1e-6,
    )
    if (options.length !== 1) return
    run = options[0]
  }
  return { run, cell: first === r.done ? cell : undefined }
}

export function pathRange(r: Region, rtl: boolean) {
  const match = pathRun(r)
  if (!match) return
  const { run, cell } = match
  return { left: !rtl && cell ? cell.left : run.left, right: rtl && cell ? cell.right : run.right }
}
