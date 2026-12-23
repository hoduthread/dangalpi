import type { Entry } from './drive'
import type { Book } from './model'

// A project may have several writers. A device only updates its own Drive
// file. Incomparable revisions remain visible even after simultaneous writes.
export type Clock = Record<string, number>
const uuid = /^[a-f0-9-]{36}$/
export const projectOf = (e: Entry) => e.appProperties.project || e.appProperties.auto
export function version(e: Entry): Clock {
  const out: Clock = {}
  for (const [key, value] of Object.entries(e.appProperties)) {
    if (key.startsWith('v_') && uuid.test(key.slice(2)) && Number.isSafeInteger(+value) && +value > 0)
      out[key.slice(2)] = +value
  }
  // Old single-device autosaves predate revision counters.
  const writer = e.appProperties.auto
  if (writer && !out[writer]) out[writer] = 1
  return out
}
export function includesClock(a: Clock, b: Clock) {
  return Object.entries(b).every(([writer, n]) => (a[writer] || 0) >= n)
}
export function joinClocks(...versions: Clock[]) {
  const out: Clock = {}
  for (const v of versions) for (const [id, n] of Object.entries(v)) out[id] = Math.max(out[id] || 0, n)
  return out
}
export function projects(entries: Entry[]) {
  const groups = new Map<string, Entry[]>()
  for (const e of entries) {
    const id = projectOf(e)
    if (!id || !uuid.test(id) || !uuid.test(e.appProperties.auto) || e.shared || !e.ownedByMe) continue
    const group = groups.get(id) ?? []
    group.push(e)
    groups.set(id, group)
  }
  return [...groups].map(([id, items]) => {
    const heads = items.filter(
      (e) =>
        !items.some(
          (other) =>
            includesClock(version(other), version(e)) && !includesClock(version(e), version(other)),
        ),
    )
    return { id, heads, clock: joinClocks(...heads.map(version)) }
  })
}
export type Project = ReturnType<typeof projects>[number]
export function newWork(source: Book) {
  const b = structuredClone(source)
  b.id = crypto.randomUUID()
  b.projectState = 'knitting'
  b.page = b.active = b.index = b.freeRows = 0
  b.stitch = b.focus = false
  delete b.pin
  delete b.otherPins
  delete b.readingLine
  delete b.workTime
  delete b.log
  delete b.stitchChecks
  b.ink = {}
  b.independent?.forEach((c) => (c.value = 0))
  b.regions.forEach((r) => {
    delete r.stitchChecks
    r.done = r.cursor = 0
    r.counters.forEach((t) => delete t.count)
  })
  b.pieces.forEach((p) => {
    delete p.stitchChecks
    p.setup_done = p.finished = false
    p.completed_rows = p.manual_done = 0
    p.corrections = []
  })
  return b
}
