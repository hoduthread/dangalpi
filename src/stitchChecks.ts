import { current, hits, type Book, type StitchCheck } from './model.ts'

const historyLimit = 100

// Always count completed rows, including repeats, regardless of the printed row number.
function position(b: Book) {
  const p = b.pieces[b.active]
  const r = current(b)
  return { target: p ?? r ?? b, done: p?.completed_rows ?? r?.done ?? b.freeRows ?? 0 }
}

export function toggleStitchCheck(b: Book, count: number) {
  const { target, done } = position(b)
  const checks = target.stitchChecks ?? []
  const last = checks.at(-1)
  if (last?.done === done) checks.pop()
  if (last?.done !== done || last.count !== count) checks.push({ done, count })
  target.stitchChecks = checks.length ? checks.slice(-historyLimit) : undefined
}

// A row reached again after undo or log restore needs a fresh check.
export function trimStitchChecks(b: Book) {
  function trim(target: { stitchChecks?: StitchCheck[] }, done: number) {
    const checks = target.stitchChecks
    if (checks && checks.at(-1)!.done > done) {
      const keep = checks.filter((c) => c.done <= done)
      target.stitchChecks = keep.length ? keep : undefined
    }
  }
  trim(b, b.freeRows ?? 0)
  for (const r of b.regions) trim(r, r.done)
  for (const p of b.pieces) trim(p, p.completed_rows)
}

export function stitchCheckStatus(b: Book, count: number) {
  const { target, done } = position(b)
  const last = target.stitchChecks?.at(-1)
  const since = last?.done ?? 0
  const rows = done - since
  const delta = last ? count - last.count : 0
  const checked = !!last && !rows && !delta
  const reminder = b.stitchReminder
  const r = current(b)
  const p = b.pieces[b.active]
  const offset = r ? r.first - 1 : 0
  // Count shaping instructions even when increases and decreases cancel out.
  const shaped =
    reminder?.shaping &&
    rows > 0 &&
    (r?.counters.some((t) => t.delta && hits(t, offset + done, r) > hits(t, offset + since, r)) ||
      p?.rules.some((t) => t.amount && hits(t, done) > hits(t, since)))
  const due = !!shaped || (!!reminder?.interval && rows >= reminder.interval)
  return { last, rows, delta, checked, due }
}

export function validChecks(checks: StitchCheck[] | undefined, done: number) {
  return (
    checks === undefined ||
    (Array.isArray(checks) &&
      checks.length > 0 &&
      checks.length <= historyLimit &&
      checks.every(
        (c, i) =>
          c &&
          Number.isSafeInteger(c.done) &&
          c.done > (i ? checks[i - 1].done : -1) &&
          c.done <= done &&
          Number.isSafeInteger(c.count) &&
          c.count > 0,
      ))
  )
}
