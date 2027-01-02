import { validAcross, setChartRow, undoChartRow, type Across } from './chart.ts'
import { fitted, gridBounds, gridMap, gridContains, validChartCorners } from './chartGeometry.ts'
import { tr } from './i18n.ts'
import { positive, type Gauge } from './gauge.ts'
import { inPassage, validLinks, type Links } from './links.ts'
import { validLineGroups } from './groupBands.ts'
import { validMotifs, type Motif } from './motifs.ts'
import { validPath, type ChartPath } from './chartPath.ts'
import {
  hasPartial,
  repeatPlan,
  repeatStep,
  validRepeat,
  visits,
  type RepeatRange,
  type RepeatBlock,
} from './repeats.ts'
export type Box = [number, number, number, number]
export type Point = [number, number]
export type SavedPlace = { page: number; rect: Box; name?: string }
export type Bookmark = SavedPlace & { x: number; chartU?: number }
export type ReferenceArea = SavedPlace & { expanded: boolean; turn?: number }
export type PortalEnd = { page: number; rect: Box }
export type Portal = { id: string; name: string; color: number; from: PortalEnd; to: PortalEnd }
export type Task = {
  pattern?: { row: number; scope?: 'first' | 'last'; line?: number }
  label: string
  start: number
  interval: number
  times: number
  delta: number
  part?: number
  within?: number
  count?: number
}
export type StitchPart = { name: string; initial: number }
export type StitchCheck = { done: number; count: number }
export const modes = ['한 줄씩', '영역 고정', '구간 반복', '길이 도달', '수동 이동', '차트 ↑']
export const faces = ['표시 안 함', '겉면 시작', '안면 시작', '원통뜨기']
export const sizes = ['1줄', '3줄', '5줄', '전체']
export type Region = {
  stitchChecks?: StitchCheck[]
  title: string
  page: number
  rect: Box
  mode: number
  targetCm?: number
  startCm?: number
  // Inherit the work's swatch by default. null explicitly turns estimates off.
  rowGauge?: number | null
  rows: number
  first: number
  times: number
  repeatRange?: RepeatRange
  repeatRanges?: RepeatBlock[]
  done: number
  cursor: number
  face: number
  reverseChart?: boolean
  chartCorners?: Point[]
  chartTurn?: number // Clockwise quarter turns in focus. Corners are in reading order.
  chartEdges?: number[] // Top to bottom, normalized in the rectified chart.
  chartCurves?: number[][] // One list of row boundaries per horizontal sample.
  path?: ChartPath
  across?: Across
  bands: Point[]
  sourceBands?: Point[]
  links?: Links
  notes: Record<string, string>
  initial: number
  counters: Task[]
  parts?: StitchPart[]
  motifs?: Motif[]
}
// A check with a boolean state is a reusable checkbox. Older round checks have no state.
export type Stroke = {
  tool: 'pen' | 'check' | 'highlight'
  color: string
  width: number
  pts: Point[]
  checked?: boolean
}
export type Piece = {
  stitchChecks?: StitchCheck[]
  name: string
  source: string
  method: string
  first_side: string
  cast_on: number
  sections: { from: number; to: number; pattern: number; text: string; source: string }[]
  rules: { start: number; interval: number; times: number; kind: number; amount: number; source: string }[]
  manual: { after: number; source: string }[]
  setup_done: boolean
  completed_rows: number
  manual_done: number
  finished: boolean
  notes: string
  corrections: { step: number; row: number; manual: number; count: number }[]
}
export const counterUnits = ['단', '코', '회'] as const
export type IndependentCounter = {
  id: string
  name: string
  value: number
  unit: (typeof counterUnits)[number]
}
export const projectStates = ['planned', 'knitting', 'paused', 'finished'] as const
export type ProjectState = (typeof projectStates)[number]
export const stateNames: Record<ProjectState, string> = {
  planned: '뜰 예정',
  knitting: '뜨는 중',
  paused: '잠시 보류',
  finished: '완성',
}
export type Book = {
  stitchReminder?: { interval: number; shaping: boolean }
  stitchChecks?: StitchCheck[] // Free counter, before the first section.
  materials?: import('./materials.ts').Materials
  gauge?: Gauge
  sizeChoice?: import('./patternSize.ts').SizeChoice
  projectState?: ProjectState
  favorite?: boolean
  folder?: string
  independent?: IndependentCounter[]
  selectedCounter?: string
  hideCounter?: boolean
  log?: import('./log').LogEntry[]
  workTime?: import('./workTime').WorkTime
  id: string
  title: string
  kind: 'pdf' | 'image' | 'demo' | 'text'
  file: string
  pages: number
  page: number
  zoom: number
  focusZoom?: number
  focus: boolean
  window: number
  stitch: boolean
  regions: Region[]
  // Rows worked before the first section remain part of the overall total.
  freeRows?: number
  freeStitches?: number
  readingLine?: { page: number; rect: Box }
  stickies?: import('./stickies.ts').Sticky[]
  hideStickies?: boolean
  index: number
  ink: Record<number, Stroke[]>
  // The active positions keep the original shape for old projects and backups.
  pin?: Bookmark
  otherPins?: Bookmark[]
  reference?: ReferenceArea
  otherReferences?: ReferenceArea[]
  portals?: Portal[]
  note: string
  updated: number
  pieces: Piece[]
  active: number
  contrast: boolean
  // Clockwise quarter turns. Annotations stay in source coordinates.
  pageTurns?: Record<number, number>
  scans?: Record<number, import('./photoScan.ts').Scan>
}
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
export function makeBook(id: string, title: string, kind: Book['kind'], file = '', pages = 1): Book {
  return {
    id,
    title,
    kind,
    file,
    pages,
    page: 0,
    zoom: 100,
    focus: false,
    window: 2,
    stitch: false,
    regions: [],
    index: 0,
    ink: {},
    note: '',
    updated: Date.now(),
    pieces: [],
    active: 0,
    contrast: false,
  }
}
export function region(page: number, rect: Box, title: string, rows = 1, mode = 0): Region {
  return {
    page,
    rect,
    title,
    rows,
    mode,
    done: 0,
    cursor: 0,
    times: mode === 2 ? 2 : 1,
    face: 0,
    first: 1,
    bands: [],
    notes: {},
    initial: 0,
    counters: [],
  }
}
export const current = (b: Book): Region | undefined => b.regions[b.index]
export const freeReading = (b: Book) => !b.regions.length && b.kind !== 'text'

export function clearReadingLine(b: Book) {
  if (b.readingLine?.page === b.page && freeReading(b)) b.focus = false
  delete b.readingLine
}

export function toggleReadingLine(b: Book, p: Point, bounds: Point) {
  if (!freeReading(b)) return
  if (b.readingLine?.page === b.page && inside(p, b.readingLine.rect)) {
    clearReadingLine(b)
    return
  }
  const top = Math.max(0, bounds[0] - 0.002)
  const bottom = Math.min(1, bounds[1] + 0.002)
  const rect: Box = (b.pageTurns?.[b.page] ?? 0) % 2 ? [top, 0, bottom - top, 1] : [0, top, 1, bottom - top]
  b.readingLine = { page: b.page, rect }
}
export function duplicateRegion(r: Region): Region {
  const copy = structuredClone(r)
  delete copy.stitchChecks
  copy.title = tr('{0} 사본', r.title)
  copy.done = 0
  copy.cursor = 0
  copy.counters.forEach((t) => delete t.count)
  return copy
}
export function removeBookmark(b: Book) {
  b.pin = b.otherPins?.shift()
  b.stitch = false
  if (current(b)?.page !== b.page && b.readingLine?.page !== b.page) b.focus = false
}
export const openEnd = (r: Region) => [3, 4].includes(r.mode)
// Length controls when to stop. Existing single-area goals stay fixed,
// while multi-line goals follow the repeating source index from line().
export const fixedBand = (r: Region) => r.mode === 1 || (r.mode === 3 && r.rows === 1 && !r.links)
export const limit = (r: Region) => repeatPlan(r).total
// Earlier versions could encode "every row" as a finite task covering exactly
// the original section. Only that legacy rule should grow when we add repeats.
export function everyRow(r: Region) {
  const t = r.counters[0]
  return (
    r.counters.length === 1 &&
    !t.pattern &&
    !r.parts &&
    !t.within &&
    t.start === r.first &&
    t.interval === 1 &&
    t.delta !== 0 &&
    (!t.times || (!openEnd(r) && t.times === limit(r)))
  )
}
export function setRepeats(r: Region, times: number, followLength: boolean): Region {
  const mode = r.mode === 3 ? 3 : r.mode === 5 ? 5 : times > 1 ? 2 : 0
  const counters =
    followLength && r.counters.length === 1 && r.counters[0].times
      ? [{ ...r.counters[0], times: 0 }]
      : r.counters
  const links = r.links && times <= 1 ? { ...r.links, last: undefined } : r.links
  return { ...r, mode, times, counters, links }
}
export function finalStitches(r: Region) {
  if (!r.initial || openEnd(r)) return null
  const last = r.first + limit(r) - 1
  return r.initial + r.counters.reduce((n, t) => n + t.delta * hits(t, last, r), 0)
}
// A sleeve or a new piece can start with a different count. Offer the
// previous value for explicit reuse, never silently propagate it.
export function previousStitches(b: Book, index: number) {
  const at = index < 0 ? b.regions.length : index
  if (!at) return b.freeStitches
  const prev = b.regions[at - 1]
  if (!prev?.initial) return
  const count = at <= b.index ? status(prev).before : finalStitches(prev)
  return count && count > 0 && count <= 99999 ? count : undefined
}
type Schedule = Pick<Task, 'start' | 'interval' | 'times' | 'pattern'>
// For nested loops the distance between visits can change between passes.
// Numeric interval rules continue to use absolute knitting rows.
function printedVisits(r: Region, t: Schedule) {
  return t.pattern && !t.pattern.scope && hasPartial(r) && validRepeat(r)
    ? visits(r, t.pattern.row)
    : undefined
}
export function hits(rule: Schedule, row: number, r?: Region) {
  const series = r && printedVisits(r, rule)
  if (r && series) return series.countThrough(Math.min(row - r.first + 1, openEnd(r) ? Infinity : limit(r)))
  return Math.min(rule.times || Infinity, Math.max(0, 1 + Math.floor((row - rule.start) / rule.interval)))
}
export function taskRow(r: Region, t: Task, index: number) {
  const series = printedVisits(r, t)
  return series ? r.first - 1 + series.at(index) : t.start + index * t.interval
}
function addChanges(r: Region, t: Task, values: Float64Array | Int32Array, offset = 0) {
  const series = printedVisits(r, t)
  const count = hits(t, r.first + values.length - 1 - offset, r)
  for (let i = 0; i < count; i++) {
    const n = series ? series.at(i) - 1 : t.start - r.first + i * t.interval
    values[n + offset] += t.delta
  }
}

// Repeating the printed lines doesn't restart the shaping schedule.
export function shapingPreview(r: Region, t: Task) {
  const end = openEnd(r) ? Infinity : r.first + limit(r) - 1
  const count = hits(t, end, r)
  const rows = Array.from({ length: Math.min(count, 4) }, (_, i) => taskRow(r, t, i))
  return { rows, more: count > rows.length, total: Number.isFinite(count) ? count : null }
}
export function line(r: Region) {
  if (r.mode === 4) return r.cursor
  const i = hasPartial(r) ? repeatStep(r, r.done).source - 1 : r.done % r.rows
  return r.mode === 5 ? r.rows - 1 - i : i
}
export function repeatLabel(step: ReturnType<typeof repeatStep>) {
  if (step.path.length > 1 || step.path[0]?.outer) {
    return step.path
      .map(({ from, to, outer, pass, times }) => {
        const label = outer ? tr('전체 반복') : tr('{0}단', from === to ? from : from + '~' + to)
        return label + ' ' + pass + '/' + times + tr('회')
      })
      .join(' · ')
  }
  if (step.pass) return tr('반복') + ' ' + step.pass + ' / ' + step.times + tr('회')
  return step.phase === 'before'
    ? tr('반복 전')
    : step.phase === 'between'
      ? tr('반복 사이')
      : tr('반복 후')
}
export const rightSide = (r: Region) => (r.done + r.face) % 2 === 1
export const face = (r: Region) =>
  !r.face ? '' : r.face === 3 ? tr('원통') : rightSide(r) ? tr('겉면 RS') : tr('안면 WS')
export const inside = ([x, y]: Point, [a, b, w, h]: Box) => x >= a && x <= a + w && y >= b && y <= b + h
export const box = ([a, b]: Point, [x, y]: Point): Box => [
  Math.min(a, x),
  Math.min(b, y),
  Math.abs(a - x),
  Math.abs(b - y),
]
export function band(r: Region, i = line(r)): Box {
  if (fitted(r)) return gridBounds(r, i, i + 1)
  if (fixedBand(r)) return r.rect
  if (r.links?.rows[i]) return inPassage(r.rect, r.links.rows[i])
  const [x, y, w, h] = r.rect
  const pair = r.bands[i]
  return pair ? [x, pair[0], w, pair[1] - pair[0]] : [x, y + (h * i) / r.rows, w, h / r.rows]
}
// Only the reading guide gets extra space. Ink, pins and the stored line
// boundaries stay in the original page coordinates.
export function readingBand(r: Region, i = line(r)): Box {
  const raw = band(r, i)
  if (r.links || fixedBand(r) || r.mode === 5) return raw
  const [x, y, w, h] = raw
  const pad = Math.min(h * 0.2, 0.004)
  const prev = r.bands[i - 1]
  const next = r.bands[i + 1]
  const above = Math.min(pad, y, prev ? Math.max(0, (y - prev[1]) / 2) : pad)
  const below = Math.min(pad, 1 - y - h, next ? Math.max(0, (next[0] - y - h) / 2) : pad)
  return [x, y - above, w, h + above + below]
}
export function locate(r: Region, y: number, x?: number) {
  if (fitted(r)) {
    const v = gridMap(r.chartCorners, r.chartEdges, r.chartCurves).inverse([
      x ?? r.rect[0] + r.rect[2] / 2,
      y,
    ])[1]
    return clamp(Math.floor(v * r.rows), 0, r.rows - 1)
  }
  if (r.links) {
    let best = 0,
      distance = Infinity
    r.links.rows.forEach((area, i) => {
      const [left, top, w, h] = inPassage(r.rect, area)
      const dx = x === undefined ? 0 : Math.max(0, left - x, x - left - w)
      const d = Math.hypot(dx, Math.max(0, top - y, y - top - h))
      if (d < distance) {
        best = i
        distance = d
      }
    })
    return best
  }
  if (r.bands.length)
    return r.bands.reduce(
      (best, [a, b], i) =>
        Math.abs((a + b) / 2 - y) < Math.abs((r.bands[best][0] + r.bands[best][1]) / 2 - y) ? i : best,
      0,
    )
  return clamp(Math.floor(((y - r.rect[1]) / r.rect[3]) * r.rows), 0, r.rows - 1)
}

// A fixed area can contain a whole paragraph. Only use row-based regions as guides.
export function markedRow(b: Book, p: Point): Point | undefined {
  const matches = (r: Region) => r.page === b.page && !fixedBand(r) && gridContains(r, p)
  const active = current(b)
  const r = active && matches(active) ? active : b.regions.find(matches)
  if (!r) return
  const index = locate(r, p[1], p[0])
  if ((r.chartTurn ?? 0) % 2) return
  if (fitted(r)) {
    const map = gridMap(r.chartCorners, r.chartEdges, r.chartCurves)
    const u = map.inverse(p)[0]
    return [map.at(u, index / r.rows)[1], map.at(u, (index + 1) / r.rows)[1]]
  }
  const [, top, , height] = band(r, index)
  return [top, top + height]
}

// Keep the same two-corner representation as previous web and desktop backups.
export function markerPoints(
  startX: number,
  endX: number,
  [top, bottom]: Point,
  scale: number,
  aspect: number,
  clip: Box,
): Point[] {
  const center = (top + bottom) / 2
  const half = ((bottom - top) * scale) / 2
  const x = clamp(endX, clip[0], clip[0] + clip[2])
  // A tap leaves a small dab. A swipe follows the starting line in either direction.
  const pad = Math.max(0, half * aspect - Math.abs(x - startX) / 2)
  return [
    [Math.max(clip[0], Math.min(startX, x) - pad), Math.max(clip[1], center - half)],
    [Math.min(clip[0] + clip[2], Math.max(startX, x) + pad), Math.min(clip[1] + clip[3], center + half)],
  ]
}
// Shift the whole window at either edge instead of clipping its missing half.
// Use row indices for sections, page coordinates for a standalone reading line.
function focusSpan(at: number, radius: number, extent: number, unit = 1): Point {
  const size = Math.min(extent, (2 * radius + 1) * unit)
  return [clamp(at - radius * unit, 0, extent - size), size]
}
export function crop(b: Book): Box | undefined {
  const r = current(b)
  const all = b.window === 3
  if (freeReading(b) && b.readingLine?.page === b.page) {
    if (all) return [0, 0, 1, 1]
    const [x, y, w, h] = b.readingLine.rect
    if (h === 1 && w < 1) {
      const [left, width] = focusSpan(x, b.window, 1, w)
      return [left, 0, width, 1]
    }
    const [top, height] = focusSpan(y, b.window, 1, h)
    return [0, top, 1, height]
  }
  if (!r || b.page !== r.page) return b.pin?.page === b.page ? b.pin.rect : undefined
  if (fixedBand(r)) return r.rect
  if (all && r.mode === 5) return gridBounds(r)
  if (r.links) {
    // Keep the physical context around a reused instruction, even across columns.
    if (all) return r.rect
    const [x, y, w, h] = band(r)
    const [offset, height] = focusSpan(y - r.rect[1], b.window, r.rect[3], h)
    return [x, r.rect[1] + offset, w, height]
  }
  const [start, count] = all ? [0, r.rows] : focusSpan(line(r), b.window, r.rows)
  if (fitted(r)) return gridBounds(r, start, start + count)
  const first = readingBand(r, start)
  const last = readingBand(r, start + count - 1)
  const top = all ? Math.min(first[1], r.rect[1]) : first[1]
  const bottom = all ? Math.max(last[1] + last[3], r.rect[1] + r.rect[3]) : last[1] + last[3]
  return [first[0], top, first[2], bottom - top]
}
export function move(b: Book, action: 1 | -1 | 0) {
  if (freeReading(b)) {
    if (action) b.freeRows = clamp((b.freeRows ?? 0) + action, 0, 999999)
    return
  }
  let r = current(b)
  if (action === -1) {
    if (!r || !r.done) {
      if (!b.index) return
      r = b.regions[--b.index]
      if (openEnd(r)) {
        b.page = r.page
        return
      }
    }
    undoChartRow(b, r)
  } else {
    if (!r || (!action && !openEnd(r))) return
    if (action) setChartRow(r, r.done + 1)
    if (!action || (!openEnd(r) && r.done === limit(r))) b.index++
  }
  const next = current(b)
  if (next) b.page = next.page
  else b.focus = false
}
export function partCounts(r: Region) {
  const row = r.first + r.done
  return (
    r.parts?.map(({ name, initial }, i) => {
      const rules = r.counters.filter((t) => t.part === i)
      const before = rules.reduce((n, t) => n + t.delta * hits(t, row - 1, r), initial)
      const after = rules.reduce((n, t) => n + t.delta * hits(t, row, r), initial)
      return { name, before, after }
    }) ?? []
  )
}

export function withinRow(r: Region) {
  const row = r.first + r.done
  return r.counters.flatMap((t, i) =>
    t.within && hits(t, row, r) > hits(t, row - 1, r)
      ? [{ i, label: t.label, count: t.count ?? 0, goal: t.within }]
      : [],
  )
}

export function status(r: Region) {
  const row = r.first + r.done
  const before = r.initial + r.counters.reduce((n, t) => n + t.delta * hits(t, row - 1, r), 0)
  const due = r.counters.filter((t) => hits(t, row, r) > hits(t, row - 1, r))
  const delta = due.reduce((n, t) => n + t.delta, 0)
  return { row, before, after: before + delta, due, delta }
}

// Index 0 is the cast-on count. A result is a number of finished rows,
// independent of the printed starting number and the chart reading direction.
export function matchingRows(r: Region, count: number): number[] {
  if (!r.initial || !Number.isSafeInteger(count) || count < 1) return []
  const end = openEnd(r) ? Math.min(r.done, 999999) : limit(r)
  const changes = new Float64Array(end + 1)
  for (const t of r.counters) {
    if (!t.delta) continue
    addChanges(r, t, changes, 1)
  }
  const matches: number[] = []
  let stitches = r.initial
  for (let i = 0; i <= end; i++) {
    stitches += changes[i]
    if (stitches === count) matches.push(i)
  }
  return matches
}

export function upcoming(r: Region) {
  const row = r.first + r.done
  const last = openEnd(r) ? Infinity : r.first + limit(r) - 1
  return r.counters
    .flatMap((t) => {
      const completed = hits(t, row, r)
      const next = taskRow(r, t, completed)
      if (
        (t.times && completed >= t.times) ||
        next > last ||
        (!t.pattern && t.interval === 1 && row >= t.start)
      )
        return []
      return [{ label: t.label, row: next, away: next - row }]
    })
    .sort((a, b) => a.away - b.away)
}
export function validateRegion(r: Region, completed = false) {
  if (!r.title.trim()) return tr('구간 이름을 입력하세요.')
  if (!validMotifs(r.motifs))
    return tr('무늬 이름과 단수를 확인하세요. 시작 위치는 무늬 단수 이내로 입력하세요.')
  if (
    (r.repeatRange !== undefined || r.repeatRanges !== undefined) &&
    (![0, 2, 3, 5].includes(r.mode) || (r.mode === 3 && r.times !== 1) || !validRepeat(r))
  )
    return tr('반복할 단의 범위를 확인하세요.')
  if (!validLinks(r) || !validLineGroups(r)) return tr('연결된 설명과 마지막 반복 단수를 확인하세요.')
  if (!validChartCorners(r)) return tr('차트의 네 모서리를 확인하세요.')
  if (!validPath(r)) return tr('격자와 시작 칸을 확인하세요.')
  if (r.targetCm !== undefined && (!Number.isFinite(r.targetCm) || r.targetCm <= 0))
    return tr('목표 길이는 0보다 큰 숫자로 입력하거나 비워 두세요.')
  if (r.rowGauge != null && !positive(r.rowGauge)) return tr('10cm당 단수는 0보다 큰 숫자로 입력하세요.')
  if (
    r.startCm !== undefined &&
    (!Number.isFinite(r.startCm) || r.startCm < 0 || (r.targetCm !== undefined && r.startCm >= r.targetCm))
  )
    return tr('시작 길이는 0 이상, 목표 길이보다 작게 입력하세요.')
  if (
    ![r.rows, r.times, r.first].every((n) => Number.isInteger(n) && n >= 1 && n <= 99999) ||
    limit(r) > 999999
  )
    return tr('단수와 반복 횟수, 시작 단을 확인하세요.')
  if (
    r.mode === 5 &&
    (![0, 1, 2, 3].includes(r.face) ||
      (r.reverseChart !== undefined && typeof r.reverseChart !== 'boolean'))
  )
    return tr('차트의 첫 단과 방향을 확인하세요.')
  if (
    r.across !== undefined &&
    (r.mode !== 5 ||
      !r.face ||
      !validAcross(r.across) ||
      !Number.isInteger(r.cursor) ||
      r.cursor < 0 ||
      r.cursor > r.across.stitches * r.across.repeats)
  )
    return tr('무늬 코 수와 횟수는 양의 정수로, 합계는 99,999코 이하로 입력하세요.')
  if (r.counters.length > 1000) return tr('구간당 단별 작업은 최대 1,000개입니다.')
  if (!openEnd(r) && (completed ? r.done !== limit(r) : r.done >= limit(r)))
    return tr('이미 진행한 단수를 확인하세요.')
  if (!openEnd(r) && Object.keys(r.notes).some((key) => Number(key) >= limit(r)))
    return tr('새 범위 밖에 단 메모가 있어요.')
  if (!Number.isInteger(r.initial) || r.initial < 0 || r.initial > 99999)
    return tr('시작 코 수를 확인하세요.')
  const last = openEnd(r) ? Infinity : r.first + limit(r) - 1
  if (
    r.parts !== undefined &&
    (!Array.isArray(r.parts) ||
      !r.parts.length ||
      r.parts.length > 50 ||
      r.parts.some(
        (p) =>
          !p ||
          typeof p.name !== 'string' ||
          !p.name.trim() ||
          p.name.length > 60 ||
          !Number.isInteger(p.initial) ||
          p.initial < 0,
      ) ||
      new Set(r.parts.map((p) => p.name.trim())).size !== r.parts.length ||
      r.parts.reduce((n, p) => n + p.initial, 0) !== r.initial ||
      !r.initial)
  )
    return tr('부위 이름과 시작 코 수를 확인하세요. 이름은 서로 다르게 입력해 주세요.')
  for (const t of r.counters) {
    if (!t.label.trim()) return tr('작업 이름을 입력하세요.')
    if (
      t.pattern !== undefined &&
      (!t.pattern ||
        !Number.isInteger(t.pattern.row) ||
        t.pattern.row < 1 ||
        t.pattern.row > r.rows ||
        ![undefined, 'first', 'last'].includes(t.pattern.scope) ||
        (t.pattern.line !== undefined &&
          (!Number.isInteger(t.pattern.line) || t.pattern.line < 0 || t.pattern.line >= 99999)))
    )
      return tr('범위 밖에 코 증감이 있어요. 줄 수나 단별 작업을 확인하세요.')
    if (
      (t.part !== undefined && (!Number.isInteger(t.part) || !r.parts?.[t.part])) ||
      (r.parts && t.delta && t.part === undefined)
    )
      return tr('코 수가 바뀌는 부위를 선택하세요.')
    if (
      (t.within !== undefined && (!Number.isInteger(t.within) || t.within < 1 || t.within > 99999)) ||
      (t.count !== undefined &&
        (!t.within || !Number.isInteger(t.count) || t.count < 0 || t.count > t.within))
    )
      return tr('한 단 안의 반복 횟수를 확인하세요.')
    if (
      ![t.start, t.interval, t.times, t.delta].every(Number.isSafeInteger) ||
      t.start < r.first ||
      t.interval < 1 ||
      t.times < 0 ||
      taskRow(r, t, Math.max(0, t.times - 1)) > last
    )
      return tr('작업의 첫 단, 간격, 횟수를 구간에 맞춰 주세요.')
  }
  for (const [index, part] of (r.parts ?? []).entries()) {
    const rules = r.counters.filter((t) => t.part === index && t.delta)
    const end = Number.isFinite(last) ? last : r.first + r.done - 1
    if (rules.reduce((n, t) => n + Math.min(0, t.delta) * hits(t, end, r), part.initial) >= 0) continue
    const changes = new Float64Array(Math.min(1000000, end - r.first + 1))
    for (const t of rules) addChanges(r, t, changes)
    let n = part.initial
    for (const delta of changes) if ((n += delta) < 0) return tr('{0}의 코 수가 음수가 돼요.', part.name)
  }
  if (
    r.initial &&
    Number.isFinite(last) &&
    r.counters.reduce((n, t) => n + Math.min(0, t.delta) * hits(t, last, r), r.initial) <= 0
  ) {
    let n = r.initial
    const changes = new Int32Array(limit(r))
    for (const t of r.counters) if (t.delta) addChanges(r, t, changes)
    for (let i = r.first; i <= last; i++) {
      n += changes[i - r.first]
      if (n < 1) return i + tr('단 후 남은 코가 없어요.')
    }
  }
  return ''
}
export const sampleText =
  '몸판. 평면뜨기. 1단은 겉면에서 시작한다.\n80코를 잡는다.\n1~10단은 2코 고무뜨기한다.\n11~50단은 메리야스뜨기한다.\n42단부터 2단마다 양쪽에서 1코씩 총 5회 줄인다.'
export function parsePiece(source: string, name: string): Piece {
  const p: Piece = {
    name,
    source,
    method: 'flat',
    first_side: 'RS',
    cast_on: 0,
    sections: [],
    rules: [],
    manual: [],
    setup_done: false,
    finished: false,
    completed_rows: 0,
    manual_done: 0,
    corrections: [],
    notes: '',
  }
  for (const raw of source
    .split(/\.(?!\d)|[;。\n]/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    const s = raw.replace(/\s/g, '')
    if (/^(몸판|앞판|뒤판|등판|[왼오른쪽]*소매|목둘레)$/.test(s)) {
      p.name = raw
      continue
    }
    if (s.includes('원통뜨기')) p.method = 'round'
    if (/^(원통뜨기|평면뜨기)$/.test(s)) continue
    if (
      /^(평면뜨기,?|원통뜨기,?)?(1단|첫단|시작면)(은|을|:)?(겉면|안면)(에서|으로)?(시작한다|시작)?$/.test(s)
    ) {
      p.first_side = s.includes('겉면') ? 'RS' : 'WS'
      continue
    }
    const cast = s.match(/^(\d+)코[를로]?잡(기|는다|습니다|아준다)?$/)
    if (cast) {
      p.cast_on = +cast[1]
      continue
    }
    if (/^코잡기는단수에서제외한다$/.test(s)) continue
    const rule = s.match(
      /^(\d+)단(?:부터|에서|에|:)?(?:(\d+)단마다)?(양쪽|양끝)?(?:에서|에)?(\d+)코(?:씩|를)?(?:총?(\d+)(?:회|번))?(줄인다|늘린다|줄이기|늘리기|줄임|늘림)$/,
    )
    if (rule) {
      p.rules.push({
        start: +rule[1],
        interval: +rule[2] || 1,
        kind: (rule[3] ? 0 : 2) + (rule[6].startsWith('늘') ? 1 : 0),
        amount: +rule[4],
        times: +rule[5] || (rule[2] ? 0 : 1),
        source: raw,
      })
      continue
    }
    const m = s.match(/^(\d+)(?:(?:단)?(?:[~～–-]|부터)(\d+))?단(?!부터|마다)(?:은|도|:)?(.+)$/)
    if (m) {
      const text = m[3]
      const pattern = /^메리야스뜨기(한다|를이어간다|로뜬다)?$/.test(text)
        ? 0
        : /^(2코고무뜨기|겉뜨기2코,?안뜨기2코)(한다|를반복한다|반복|로뜬다)?$/.test(text)
          ? 1
          : /^겉뜨기(한다|로뜬다)?$/.test(text)
            ? 2
            : /^안뜨기(한다|로뜬다)?$/.test(text)
              ? 3
              : 4
      p.sections.push({ from: +m[1], to: +(m[2] || m[1]), pattern, text, source: raw })
      continue
    }
    p.manual.push({ source: raw, after: p.sections.at(-1)?.to || 0 })
  }
  return p
}
export const total = (p: Piece) => p.sections.at(-1)?.to || 0
export const step = (p: Piece) => +p.setup_done + p.completed_rows + p.manual_done + +p.finished
export const phase = (p: Piece) =>
  !p.setup_done
    ? 'setup'
    : p.manual[p.manual_done]?.after === p.completed_rows
      ? 'manual'
      : p.completed_rows < total(p)
        ? 'row'
        : p.finished
          ? 'done'
          : 'finish'
// Count rows across the pattern, independent of printed row numbers and work logs.
export function rowProgress(b: Book) {
  const p = b.pieces[b.active]
  if (p) {
    const done = b.pieces.reduce((sum, piece) => sum + piece.completed_rows, 0)
    const goal = b.pieces.reduce((sum, piece) => sum + total(piece), 0)
    return { done, goal, row: phase(p) === 'row' ? done + 1 : null }
  }
  const prior = b.freeRows ?? 0
  if (freeReading(b)) return { done: prior, goal: null, row: prior + 1 }
  const done = b.regions.reduce((sum, r) => sum + r.done, prior)
  const goal = b.regions.some((r, i) => i >= b.index && openEnd(r))
    ? null
    : b.regions.reduce((sum, r) => sum + (openEnd(r) ? r.done : limit(r)), prior)
  return { done, goal, row: current(b) ? done + 1 : null }
}
export function movePiece(p: Piece, forward: boolean) {
  const now = phase(p)
  if (forward) {
    if (now === 'setup') p.setup_done = true
    if (now === 'manual') p.manual_done++
    if (now === 'row') p.completed_rows++
    if (now === 'finish') p.finished = true
  } else {
    if (p.finished) p.finished = false
    else if (p.manual[p.manual_done - 1]?.after === p.completed_rows) p.manual_done--
    else if (p.completed_rows) p.completed_rows--
    else p.setup_done = false
    p.corrections = p.corrections.filter((c) => c.step <= step(p))
  }
}
export function countAt(p: Piece, row: number) {
  const c = p.corrections.filter((c) => c.row <= row && c.manual <= p.manual_done).at(-1)
  if ((c?.manual || 0) < p.manual_done) return null
  const count = c?.count ?? p.cast_on
  return count
    ? count +
        p.rules.reduce(
          (n, t) => n + t.amount * [-2, 2, -1, 1][t.kind] * (hits(t, row) - hits(t, c?.row || 0)),
          0,
        )
    : null
}
// Preview the step being confirmed, even when it ends the current section.
export function stitchesAfterStep(b: Book): number | null {
  if (freeReading(b)) return b.freeStitches ?? null
  const p = b.pieces[b.active]
  if (p) {
    const state = phase(p)
    if (state === 'manual' || state === 'done') return null
    const count = countAt(p, p.completed_rows + (state === 'row' ? 1 : 0))
    return count !== null && count > 0 ? count : null
  }
  const r = current(b)
  if (!r?.initial) return null
  const { before, after } = status(r)
  return before > 0 && after > 0 ? after : null
}
export function describe(p: Piece, row: number) {
  const rs = (p.first_side === 'RS') !== (p.method === 'flat' && row % 2 === 0)
  const part = p.sections.find((s) => s.from <= row && s.to >= row)
  const before = countAt(p, row - 1),
    after = countAt(p, row)
  const due = p.rules.filter((t) => hits(t, row) > hits(t, row - 1))
  const rib =
    before && before % 4 === 0 && !due.length ? ' · ' + before / 4 + tr('회 반복') : ' ' + tr('· 반복 확인')
  const work = part
    ? [
        rs ? tr('겉뜨기') : tr('안뜨기'),
        tr('겉뜨기 2코, 안뜨기 2코') + rib,
        tr('겉뜨기'),
        tr('안뜨기'),
        part.text,
      ][part.pattern]
    : ''
  return { work, rs, due, before, after }
}
