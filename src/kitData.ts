import { kitName, needleKinds, type KitItem } from './kit.ts'
import { units } from './materials.ts'
import { digest, photoId } from './photos.ts'
import { includesClock, joinClocks, type Clock } from './projects.ts'

export type KitRow = { id: string; item?: KitItem; sha?: string; clock: Clock }
export const kitLimit = 8 * 1024 * 1024
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const optional = [
  'color',
  'weight',
  'length',
  'fiber',
  'stock',
  'cost',
  'store',
  'cable',
  'material',
  'note',
] as const
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid kit')
}
// Normalize optional fields and property order before comparing different devices.
export function cleanItem(t: KitItem): KitItem {
  check(t && (t.kind === 'yarn' || t.kind === 'needle') && typeof t.id === 'string' && uuid.test(t.id))
  check(
    typeof t.brand === 'string' &&
      typeof t.name === 'string' &&
      t.brand.length <= 120 &&
      t.name.length <= 120,
  )
  check(
    kitName(t) &&
      kitName(t).length <= 120 &&
      Array.isArray(t.sizes) &&
      t.sizes.every((s) => typeof s === 'string' && s.trim() && s.length <= 120),
  )
  check(t.kind === 'yarn' ? !t.sizes.length : t.sizes.length && t.type && needleKinds.includes(t.type))
  check(t.unit === undefined || units.includes(t.unit))
  check(t.photo === undefined || (t.kind === 'yarn' && typeof t.photo === 'boolean'))
  const out: KitItem = { id: t.id, kind: t.kind, brand: t.brand, name: t.name, sizes: t.sizes }
  if (t.kind === 'needle') out.type = t.type
  if (t.unit) out.unit = t.unit
  if (t.photo) out.photo = true
  for (const key of optional) {
    const value = t[key]
    if (value !== undefined) {
      check(typeof value === 'string' && value.length <= (key === 'note' ? 1000 : 120))
      if (value) out[key] = value
    }
  }
  return out
}
export function readKit(text: string): KitRow[] {
  const data = JSON.parse(text)
  check(data?.version === 1 && Array.isArray(data.rows))
  const seen = new Set<string>()
  return data.rows.map(({ id, item, clock, sha }: KitRow) => {
    check(typeof id === 'string' && uuid.test(id) && !seen.has(id))
    seen.add(id)
    check(
      clock &&
        typeof clock === 'object' &&
        !Array.isArray(clock) &&
        Object.keys(clock).length &&
        Object.entries(clock).every(
          ([k, n]) => uuid.test(k) && Number.isSafeInteger(n) && n > 0 && n < Number.MAX_SAFE_INTEGER,
        ),
    )
    check(item === undefined || item.id === id)
    check(item?.photo ? typeof sha === 'string' && photoId.test(sha) : sha === undefined)
    return { id, item: item === undefined ? undefined : cleanItem(item), sha, clock }
  })
}
export function kitBlob(rows: KitRow[]) {
  const blob = new Blob([JSON.stringify({ version: 1, rows })], { type: 'application/json' })
  check(blob.size <= kitLimit)
  return blob
}
function ordered(clock: Clock): Clock {
  return Object.fromEntries(
    Object.keys(clock)
      .sort()
      .map((id) => [id, clock[id]]),
  )
}
export function tick(clock: Clock, writer: string): Clock {
  return ordered({ ...clock, [writer]: (clock[writer] ?? 0) + 1 })
}
const content = (row: KitRow) => JSON.stringify([row.item, row.sha])
const byId = (a: KitRow, b: KitRow) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
// A deterministic ID prevents two devices (or two imports) creating duplicate copies.
async function fork(row: KitRow) {
  const hash = await digest(new Blob([content(row)]))
  const id = [
    hash.slice(0, 8),
    hash.slice(8, 12),
    hash.slice(12, 16),
    hash.slice(16, 20),
    hash.slice(20, 32),
  ].join('-')
  return { ...row, id, item: { ...row.item!, id }, clock: { [id]: 1 } }
}

export async function mergeKit(rows: KitRow[]) {
  const groups = new Map<string, KitRow[]>()
  for (const row of rows) {
    const group = groups.get(row.id) ?? []
    group.push(row)
    groups.set(row.id, group)
  }
  const merged: KitRow[] = []
  const copies = new Map<string, KitRow>()
  for (const group of groups.values()) {
    const heads = group.filter(
      (a) => !group.some((b) => includesClock(b.clock, a.clock) && !includesClock(a.clock, b.clock)),
    )
    // A concurrent edit survives deletion. Keep distinct edits as separate items.
    const live = new Map(heads.filter((r) => r.item).map((r) => [content(r), r]))
    const keys = [...live.keys()].sort()
    const main = live.get(keys[0]) ?? heads[0]
    const clock = ordered(joinClocks(...heads.map((r) => r.clock)))
    merged.push({ ...main, clock })
    for (const key of keys.slice(1)) {
      let copy = await fork(live.get(key)!)
      while (groups.has(copy.id) && !groups.get(copy.id)!.some((r) => content(r) === content(copy)))
        copy = await fork(copy)
      if (!groups.has(copy.id)) copies.set(copy.id, copy)
    }
  }
  return [...merged, ...copies.values()].sort(byId)
}

// A file restore is additive. A deleted entry can be explicitly restored, but
// an existing, edited entry must never be replaced by an older backup.
export async function importKit(local: KitRow[], incoming: KitRow[], writer: string) {
  const rows = new Map(local.map((r) => [r.id, r]))
  let added = 0
  for (let row of incoming) {
    check(row.item)
    let prior = rows.get(row.id)
    while (prior?.item && content(prior) !== content(row)) {
      row = await fork(row)
      prior = rows.get(row.id)
    }
    if (prior?.item) continue
    rows.set(row.id, { ...row, clock: tick(joinClocks(prior?.clock ?? {}, row.clock), writer) })
    added++
  }
  return { rows: [...rows.values()].sort(byId), added }
}
