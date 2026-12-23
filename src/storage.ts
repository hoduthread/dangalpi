import { tr, language } from './i18n.ts'
import { validBox } from './links.ts'
import { validPlaces } from './places.ts'
import { validMotifs } from './motifs.ts'
import { validScans } from './photoScan.ts'
import { validGauge } from './gauge.ts'
import { validMaterials } from './materials.ts'
import type { KitItem } from './kit.ts'
import { cleanItem, tick, type KitRow } from './kitData.ts'
import { digest } from './photos.ts'
import { validSize } from './patternSize.ts'
import { validStickies } from './stickies.ts'
import { validChecks } from './stitchChecks.ts'
import { openDB, type DBSchema } from 'idb'
import {
  counterUnits,
  projectStates,
  type ProjectState,
  makeBook,
  validateRegion,
  type Book,
  type Piece,
  type Box,
  type Stroke,
} from './model'
import { getFont, type AppFont } from './fonts'
import { demo } from './sample'
import { validLog } from './log'
import { pauseTimer, validTime } from './workTime'
import { timerSession } from './timerSession'
import { photoIds, photoError, photoLimit, verifyPhoto, type PhotoFiles } from './photos'
export { digest } from './photos'

interface Library extends DBSchema {
  books: { key: string; value: Book }
  files: { key: string; value: Blob }
  settings: { key: string; value: string }
}
const appPath = new URL('./', location.href).pathname
// Keep the original Pages library and pending edits across the repository rename.
// Local previews and other deployments retain their own storage namespaces.
const dbName = 'knit:' + (appPath.toLowerCase() === '/dangalpi/' ? '/knitting-companion/' : appPath)
const timers = timerSession(dbName)
export const watchTimer = timers.watch
export const syncKey = (folder: string) => dbName + ':drive-sync:' + folder
// Device-only reminders. Never include these in a book, duplicate or Drive payload.
type HistoryField = 'file' | 'drive' | 'later' | 'resume'
export type WorkHistory = Partial<Record<HistoryField, number>>
const historyKey = (id: string) => dbName + ':history:' + id
export function readHistory(id: string): WorkHistory {
  try {
    return JSON.parse(localStorage.getItem(historyKey(id)) || '{}') ?? {}
  } catch {
    return {}
  }
}
export function recordHistory(id: string, field: HistoryField, at = Date.now()) {
  try {
    localStorage.setItem(historyKey(id), JSON.stringify({ ...readHistory(id), [field]: at }))
    window.dispatchEvent(new Event('dangalpi-history'))
  } catch {
    // An unavailable reminder must not turn a successful export into a failure.
  }
}
export function lastFolder(id?: string | null) {
  try {
    const key = dbName + ':drive-folder'
    if (id === null) localStorage.removeItem(key)
    else if (id) localStorage.setItem(key, id)
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
export type AdvanceCheck = 'space' | 'always' | 'off'
export function readAdvanceCheck(): AdvanceCheck {
  try {
    const mode = localStorage.getItem(dbName + ':advanceCheck')
    if (mode === 'always' || mode === 'off') return mode
  } catch {
    // Use the safe default when local preferences are unavailable.
  }
  return 'space'
}
export function saveAdvanceCheck(mode: AdvanceCheck) {
  localStorage.setItem(dbName + ':advanceCheck', mode)
}
export function readPanelLeft() {
  try {
    return localStorage.getItem(dbName + ':panelSide') === 'left'
  } catch {
    return false
  }
}
export function savePanelLeft(left: boolean) {
  localStorage.setItem(dbName + ':panelSide', left ? 'left' : 'right')
}
export function readAppFont(): AppFont {
  try {
    return getFont(localStorage.getItem(dbName + ':font')).id
  } catch {
    return 'pretendard'
  }
}
export function saveAppFont(font: AppFont) {
  localStorage.setItem(dbName + ':font', font)
}
const database = openDB<Library>(dbName, 1, {
  upgrade(db) {
    db.createObjectStore('books')
    db.createObjectStore('files')
    db.createObjectStore('settings')
  },
})
export const fileFor = async (id: string) => (await database).get('files', id)
const photoKey = (sha: string) => 'photo:' + sha
export const photoFor = (sha: string) => fileFor(photoKey(sha))
// Keep v1 items readable. Revisions include tombstones so a stale device
// cannot bring deleted items back on the next sync.
const kitKey = (id: string) => 'kit:' + id
const kitRange = () => IDBKeyRange.bound('kit:', 'kit:\uffff')
const kitRevision = 'kit-revision'
export const kitRevisionId = async () => (await database).get('settings', kitRevision)
const kitChanged = () => window.dispatchEvent(new Event('dangalpi-kit'))
const versions = new WeakMap<KitItem, string | undefined>()
export class KitChanged extends Error {}
async function writerId() {
  const tx = (await database).transaction('settings', 'readwrite')
  const writer = await tx.store.get('kit-writer')
  if (writer) return writer
  const id = crypto.randomUUID()
  await Promise.all([tx.store.put(id, 'kit-writer'), tx.done])
  return id
}
export async function kitItems(): Promise<KitItem[]> {
  const tx = (await database).transaction('settings')
  const rows = await tx.store.getAll(kitRange())
  return Promise.all(
    rows.map(async (row) => {
      const item: KitItem = JSON.parse(row)
      versions.set(item, await tx.store.get('kit-meta:' + item.id))
      return item
    }),
  )
}
export async function storeKit(item: KitItem, photo?: Blob | null, remove = false, initial = item) {
  const writer = await writerId()
  const hash = photo ? await digest(photo) : undefined
  const tx = (await database).transaction(['files', 'settings'], 'readwrite')
  const prefs = tx.objectStore('settings')
  const key = kitKey(item.id)
  const file = photoKey(key)
  const meta = 'kit-meta:' + item.id
  const before = await prefs.get(meta)
  if (before !== versions.get(initial)) throw new KitChanged()
  const prev = before ? JSON.parse(before) : undefined
  const clock = tick(prev?.clock ?? { [item.id]: 1 }, writer)
  const sha = !remove && item.photo ? (hash ?? prev?.sha) : undefined
  const next = JSON.stringify({ id: item.id, clock, sha })
  await Promise.all([
    prefs.put(next, meta),
    prefs.put(crypto.randomUUID(), kitRevision),
    remove
      ? tx.objectStore('settings').delete(key)
      : tx.objectStore('settings').put(JSON.stringify(item), key),
    remove || photo === null
      ? tx.objectStore('files').delete(file)
      : photo && tx.objectStore('files').put(photo, file),
    tx.done,
  ])
  versions.set(item, next)
  kitChanged()
}
export async function kitSnapshot() {
  const writer = await writerId()
  const tx = (await database).transaction(['settings', 'files'])
  const prefs = tx.objectStore('settings')
  const [revision, items, metadata] = await Promise.all([
    prefs.get(kitRevision),
    prefs.getAll(kitRange()),
    prefs.getAll(IDBKeyRange.bound('kit-meta:', 'kit-meta:\uffff')),
  ])
  const rows = new Map<string, KitRow>()
  for (const raw of metadata) {
    const meta = JSON.parse(raw)
    rows.set(meta.id, { id: meta.id, item: undefined, sha: meta.sha, clock: meta.clock })
  }
  const photos: PhotoFiles = new Map()
  const reads = items.map((raw) => {
    const item = cleanItem(JSON.parse(raw))
    const row: KitRow = rows.get(item.id) ?? { id: item.id, item, sha: undefined, clock: { [item.id]: 1 } }
    row.item = item
    rows.set(item.id, row)
    return { row, photo: item.photo ? tx.objectStore('files').get(photoKey(kitKey(item.id))) : undefined }
  })
  for (const { row, photo } of reads)
    if (photo) {
      const blob = await photo
      if (!blob) throw photoError()
      row.sha ??= await digest(blob)
      photos.set(row.sha, blob)
    }
  return { writer, revision, photos, rows: [...rows.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) }
}
export async function applyKit(
  snapshot: Awaited<ReturnType<typeof kitSnapshot>>,
  rows: KitRow[],
  notify = true,
  cancelled = () => false,
) {
  const prev = new Map(snapshot.rows.map((r) => [r.id, r]))
  const changes = rows.filter((r) => JSON.stringify(r) !== JSON.stringify(prev.get(r.id)))
  if (!changes.length) return
  for (const r of changes) if (r.sha && !snapshot.photos.has(r.sha)) throw photoError()
  const tx = (await database).transaction(['files', 'settings'], 'readwrite')
  const prefs = tx.objectStore('settings')
  if ((await prefs.get(kitRevision)) !== snapshot.revision || cancelled()) throw new KitChanged()
  const files = tx.objectStore('files')
  await Promise.all([
    ...changes.flatMap(({ id, item, clock, sha }) => {
      const key = kitKey(id)
      return [
        prefs.put(JSON.stringify({ id, clock, sha }), 'kit-meta:' + id),
        item ? prefs.put(JSON.stringify(item), key) : prefs.delete(key),
        sha ? files.put(snapshot.photos.get(sha)!, photoKey(key)) : files.delete(photoKey(key)),
      ]
    }),
    prefs.put(crypto.randomUUID(), kitRevision),
    tx.done,
  ])
  if (notify) kitChanged()
  else window.dispatchEvent(new Event('dangalpi-kit-received'))
}
// A photo can be used by a copy, a different project or a recoverable revision.
// Only inspect those references when a photo might actually have been removed.
export async function releasePhotos(candidates: string[]) {
  if (!candidates.length) return
  const tx = (await database).transaction(['books', 'files', 'settings'], 'readwrite')
  const pending = new Set(candidates)
  const keep = (book: Book) => photoIds(book).forEach((id) => pending.delete(id))
  const journal = readJournal()
  if (journal) keep(journal)
  const [books, history] = await Promise.all([
    tx.objectStore('books').getAll(),
    tx.objectStore('settings').getAll(IDBKeyRange.bound('revisions:', 'revisions:\uffff')),
  ])
  books.forEach(keep)
  for (const raw of history) (JSON.parse(raw) as Book[]).forEach(keep)
  await Promise.all([
    ...Array.from(pending, (sha) => tx.objectStore('files').delete(photoKey(sha))),
    tx.done,
  ])
}
export async function library() {
  const db = await database
  return (await db.getAll('books')).map((book) => timers.read(book)).sort((a, b) => b.updated - a.updated)
}

// Keep calendar filters local to this library. Do not mark the projects as edited.
export function readCalendarExclusions(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(dbName + ':calendarExcluded') ?? '[]')
    if (Array.isArray(ids)) return ids.filter((id) => typeof id === 'string')
  } catch {
    /* Preferences may be disabled. */
  }
  return []
}
export function saveCalendarExclusions(ids: string[]) {
  localStorage.setItem(dbName + ':calendarExcluded', JSON.stringify(ids))
}

export type FolderChange =
  | { kind: 'create'; name: string }
  | { kind: 'rename'; from: string; name: string }
  | { kind: 'remove'; from: string }
  | { kind: 'move'; ids: string[]; name: string }

// Older libraries and imported backups only have Book.folder. Keep a separate
// list for empty folders, and never change the last open book or its timestamp.
export async function bookshelf(change?: FolderChange) {
  const db = await database
  const tx = db.transaction(['books', 'settings'], 'readwrite')
  const items = tx.objectStore('books')
  const prefs = tx.objectStore('settings')
  const [books, saved, sort] = await Promise.all([
    items.getAll(),
    prefs.get('folders'),
    prefs.get('librarySort'),
  ])
  const folders = new Set<string>(saved ? JSON.parse(saved) : [])
  for (const book of books) if (book.folder) folders.add(book.folder)
  const changed: Book[] = []
  if (change) {
    const name = change.kind === 'remove' ? '' : change.name.trim()
    if (name.length > 60 || (!name && (change.kind === 'create' || change.kind === 'rename')))
      throw Error(tr('폴더 이름을 1~60자로 입력하세요.'))
    if ((change.kind === 'create' || change.kind === 'rename') && folders.has(name))
      throw Error(tr('이미 있는 폴더 이름이에요.'))
    if ('from' in change && !folders.delete(change.from))
      throw Error(tr('폴더가 이미 변경됐어요. 내 도안을 다시 열어 주세요.'))
    if (name) folders.add(name)
    const ids = change.kind === 'move' ? new Set(change.ids) : undefined
    for (const book of books) {
      const match = 'from' in change ? book.folder === change.from : ids?.has(book.id)
      if (!match || (book.folder ?? '') === name) continue
      if (name) book.folder = name
      else delete book.folder
      changed.push(book)
    }
    await Promise.all([
      prefs.put(JSON.stringify([...folders]), 'folders'),
      ...changed.map((book) => items.put(book, book.id)),
      tx.done,
    ])
  }
  return {
    books: books.map((book) => timers.read(book)),
    folders: [...folders].sort((a, b) => a.localeCompare(b, language())),
    changed,
    sort,
  }
}
export async function saveLibrarySort(order: string) {
  await (await database).put('settings', order, 'librarySort')
}
// Patch only the selected records. Organizing a shelf must not change the
// last-open book, its knitting progress or the recent-work ordering.
export type ShelfMark = { projectState: ProjectState } | { favorite: boolean } | { title: string }
export async function markBooks(ids: string[], mark: ShelfMark) {
  const tx = (await database).transaction('books', 'readwrite')
  const books = await Promise.all(ids.map((id) => tx.store.get(id)))
  const updated = books.map((book) => {
    if (!book) throw Error(tr('도안 목록이 바뀌었어요. 내 도안을 다시 열어 주세요.'))
    return { ...book, ...mark }
  })
  await Promise.all([...updated.map((book) => tx.store.put(book, book.id)), tx.done])
  return updated.map((book) => timers.read(book))
}
// Copy the file and the saved progress together, without switching the reader's last book.
export async function duplicateBook(id: string, titles: string[]) {
  const tx = (await database).transaction(['books', 'files'], 'readwrite')
  const books = tx.objectStore('books')
  const files = tx.objectStore('files')
  const [source, file] = await Promise.all([books.get(id), files.get(id)])
  if (!source) throw Error(tr('도안 목록이 바뀌었어요. 내 도안을 다시 열어 주세요.'))
  if (!file && (source.kind === 'pdf' || source.kind === 'image'))
    throw Error(tr('원본을 찾을 수 없어 사본을 만들지 못했어요.'))
  const copy = snapshot(timers.read(source))
  copy.id = crypto.randomUUID()
  copy.updated = Date.now()
  const base = tr('{0} 사본', source.title)
  const used = new Set(titles)
  copy.title = base
  for (let n = 2; used.has(copy.title); n++) copy.title = base + ' ' + n
  await Promise.all([books.add(copy, copy.id), file && files.add(file, copy.id), tx.done])
  return copy
}
export async function start() {
  const db = await database
  // A browser can abort in-flight IndexedDB transactions on reload. Recover
  // the latest pending metadata only for a project still in this library.
  const pending = readJournal()
  if (pending) {
    const saved = await db.get('books', pending.id)
    if (saved && saved.updated <= pending.updated) await save(pending)
    clearJournal()
  }
  const id = await db.get('settings', 'last')
  const book = id && (await db.get('books', id))
  if (book) return { initial: timers.read(book, true), firstVisit: false }
  const existing = (await library())[0]
  const first = existing ?? demo()
  await save(first)
  return { initial: first, firstVisit: !id && !existing }
}
const journalKey = dbName + ':pending'
function readJournal(): Book | undefined {
  try {
    const b = JSON.parse(localStorage.getItem(journalKey) || 'null')
    if (b) {
      checkBook(b)
      return b
    }
  } catch {
    /* IndexedDB remains the authoritative store. */
  }
}
export function clearJournal() {
  try {
    localStorage.removeItem(journalKey)
  } catch {
    /* disabled storage */
  }
}
export function journal(book: Book) {
  try {
    localStorage.setItem(journalKey, JSON.stringify(book))
  } catch {
    /* quota: rely on the ongoing IndexedDB write */
  }
}
export async function save(book: Book, file?: Blob, photos?: PhotoFiles, kit: KitItem[] = []) {
  const db = await database
  const tx = db.transaction(
    file || photos?.size ? ['books', 'files', 'settings'] : ['books', 'settings'],
    'readwrite',
  )
  await Promise.all([
    ...Array.from(photos ?? [], ([sha, blob]) => tx.objectStore('files').put(blob, photoKey(sha))),
    ...kit.map((item) => tx.objectStore('settings').add(JSON.stringify(item), kitKey(item.id))),
    kit.length && tx.objectStore('settings').put(crypto.randomUUID(), kitRevision),
    tx.objectStore('books').put(book, book.id),
    tx.objectStore('settings').put(book.id, 'last'),
    file && tx.objectStore('files').put(file, book.id),
    tx.done,
  ])
  if (kit.length) kitChanged()
}
export async function remove(id: string) {
  const db = await database
  const tx = db.transaction(['books', 'files', 'settings'], 'readwrite')
  const [book, history] = await Promise.all([
    tx.objectStore('books').get(id),
    tx.objectStore('settings').get('revisions:' + id),
  ])
  await Promise.all([
    tx.objectStore('books').delete(id),
    tx.objectStore('files').delete(id),
    tx.objectStore('settings').delete('revisions:' + id),
    tx.done,
  ])
  timers.forget(id)
  try {
    localStorage.removeItem(historyKey(id))
  } catch {
    // Storage may be disabled.
  }
  if (book)
    void releasePhotos([
      ...photoIds(book),
      ...(JSON.parse(history ?? '[]') as Book[]).flatMap(photoIds),
    ]).catch(() => {})
}
export async function revisions(id: string): Promise<Book[]> {
  const raw = await (await database).get('settings', 'revisions:' + id)
  return raw ? JSON.parse(raw) : []
}
export async function rememberSynced(b: Book) {
  const db = await database
  const tx = db.transaction(['settings', 'books'], 'readwrite')
  const settings = tx.objectStore('settings'),
    key = 'revisions:' + b.id
  const [raw, exists] = await Promise.all([settings.get(key), tx.objectStore('books').getKey(b.id)])
  if (!exists) return
  const previous: Book[] = raw ? JSON.parse(raw) : []
  await Promise.all([settings.put(JSON.stringify([snapshot(b), ...previous].slice(0, 8)), key), tx.done])
  releaseOldPhotos(previous, b)
}
function releaseOldPhotos(previous: Book[], next: Book) {
  if (previous.length < 8) return
  const kept = new Set([next, ...previous.slice(0, 7)].flatMap(photoIds))
  void releasePhotos(
    previous
      .slice(7)
      .flatMap(photoIds)
      .filter((id) => !kept.has(id)),
  ).catch(() => {})
}
// Save the previous metadata in the same transaction as an incoming revision.
// A local edit or a full disk cancels the replacement. Originals stay immutable.
export async function replaceProgress(
  before: Book,
  after: Book,
  valid: () => boolean,
  photos?: PhotoFiles,
) {
  const db = await database
  const tx = db.transaction(['books', 'settings', 'files'], 'readwrite')
  const items = tx.objectStore('books'),
    prefs = tx.objectStore('settings')
  const key = 'revisions:' + before.id
  const [current, raw] = await Promise.all([items.get(before.id), prefs.get(key)])
  if (!current || current.updated !== before.updated || before.id !== after.id || !valid()) return false
  const snapshots: Book[] = raw ? JSON.parse(raw) : []
  await Promise.all([
    prefs.put(JSON.stringify([snapshot(timers.read(current)), ...snapshots].slice(0, 8)), key),
    ...Array.from(photos ?? [], ([sha, blob]) => tx.objectStore('files').put(blob, photoKey(sha))),
    items.put(after, after.id),
    tx.done,
  ])
  releaseOldPhotos(snapshots, current)
  return true
}
export async function find(id: string) {
  const book = await (await database).get('books', id)
  return book && timers.read(book)
}
export function checkBook(b: Book) {
  const page = (n: number) => Number.isInteger(n) && n >= 0 && n < b.pages
  const wrong = () => {
    throw Error(tr('도안 백업의 내용이나 버전을 확인하세요.'))
  }
  if (
    !['pdf', 'image', 'demo', 'text'].includes(b.kind) ||
    (b.pageTurns !== undefined &&
      (!b.pageTurns ||
        typeof b.pageTurns !== 'object' ||
        Array.isArray(b.pageTurns) ||
        Object.entries(b.pageTurns).some(
          ([key, turn]) => String(Number(key)) !== key || !page(Number(key)) || ![1, 2, 3].includes(turn),
        ))) ||
    (b.scans !== undefined && (b.kind !== 'image' || !validScans(b.scans, b.pages))) ||
    (b.gauge !== undefined && !validGauge(b.gauge)) ||
    (b.materials !== undefined && !validMaterials(b.materials)) ||
    (b.sizeChoice !== undefined && !validSize(b.sizeChoice)) ||
    (b.projectState !== undefined && !projectStates.includes(b.projectState)) ||
    (b.favorite !== undefined && typeof b.favorite !== 'boolean') ||
    (b.folder !== undefined && (typeof b.folder !== 'string' || b.folder.length > 60)) ||
    !b.title.trim() ||
    !Number.isInteger(b.pages) ||
    b.pages > 100000 ||
    !page(b.page) ||
    !Number.isInteger(b.index) ||
    b.index < 0 ||
    b.index > b.regions.length ||
    (b.freeRows !== undefined &&
      (b.kind === 'text' || !Number.isInteger(b.freeRows) || b.freeRows < 0 || b.freeRows > 999999)) ||
    (b.freeStitches !== undefined &&
      (b.kind === 'text' ||
        !Number.isInteger(b.freeStitches) ||
        b.freeStitches < 1 ||
        b.freeStitches > 99999)) ||
    (b.readingLine !== undefined &&
      (!b.readingLine ||
        b.kind === 'text' ||
        b.regions.length > 0 ||
        !page(b.readingLine.page) ||
        !validBox(b.readingLine.rect))) ||
    !Number.isFinite(b.zoom) ||
    (b.focusZoom !== undefined &&
      (!Number.isFinite(b.focusZoom) ||
        b.focusZoom < 50 ||
        b.focusZoom > (b.kind === 'pdf' ? 2400 : 400))) ||
    !Array.isArray(b.pieces) ||
    typeof b.note !== 'string'
  )
    wrong()
  if (b.kind === 'text' && !b.pieces[b.active]) wrong()
  if (!validChecks(b.stitchChecks, b.freeRows ?? 0)) wrong()
  const reminder = b.stitchReminder
  if (reminder !== undefined && (!reminder || !Number.isInteger(reminder.interval) ||
    reminder.interval < 0 || reminder.interval > 9999 || typeof reminder.shaping !== 'boolean')) wrong()
  if (b.stickies !== undefined && (b.kind === 'text' || !validStickies(b.stickies, b.pages))) wrong()
  if (b.hideStickies !== undefined && typeof b.hideStickies !== 'boolean') wrong()
  if (b.hideCounter !== undefined && typeof b.hideCounter !== 'boolean') wrong()
  if (b.independent !== undefined) {
    const ids = new Set<string>()
    if (!Array.isArray(b.independent)) wrong()
    for (const c of b.independent) {
      if (
        !c ||
        typeof c.id !== 'string' ||
        !c.id ||
        ids.has(c.id) ||
        typeof c.name !== 'string' ||
        !c.name.trim() ||
        !counterUnits.includes(c.unit) ||
        !Number.isSafeInteger(c.value) ||
        c.value < 0
      )
        wrong()
      ids.add(c.id)
    }
    if (b.selectedCounter !== undefined && !ids.has(b.selectedCounter)) wrong()
  }
  for (const p of b.pieces) {
    if (
      !validChecks(p.stitchChecks, p.completed_rows) ||
      !p.name.trim() ||
      typeof p.source !== 'string' ||
      typeof p.notes !== 'string' ||
      ![p.sections, p.rules, p.manual, p.corrections].every(Array.isArray)
    )
      wrong()
    if (
      !p.sections.length ||
      p.sections.some((s) => typeof s.text !== 'string' || typeof s.source !== 'string') ||
      [...p.rules, ...p.manual].some((t) => typeof t.source !== 'string')
    )
      wrong()
  }
  if (!validPlaces(b)) wrong()
  b.regions.forEach((r, i) => {
    if (
      !validChecks(r.stitchChecks, r.done) ||
      !page(r.page) ||
      (r.links?.partner && !page(r.links.partner.page)) ||
      !validBox(r.rect) ||
      !Number.isInteger(r.done) ||
      r.done < 0 ||
      !Number.isInteger(r.mode) ||
      r.mode < 0 ||
      r.mode > 5 ||
      !Array.isArray(r.counters) ||
      !validMotifs(r.motifs, b.pages) ||
      !Array.isArray(r.bands) ||
      r.bands.some((p) => !Number.isFinite(p[0]) || !(p[1] > p[0])) ||
      Object.values(r.notes).some((s) => typeof s !== 'string') ||
      validateRegion(r, i < b.index)
    )
      wrong()
  })
  if (!validLog(b) || !validTime(b.workTime)) wrong()
  for (const items of Object.values(b.ink)) {
    if (!Array.isArray(items)) wrong()
    for (const e of items)
      if (
        !['check', 'pen', 'highlight'].includes(e.tool) ||
        (e.checked !== undefined &&
          (e.tool !== 'check' ||
            typeof e.checked !== 'boolean' ||
            e.pts.length !== 1 ||
            !(e.width > 0 && e.width <= 1))) ||
        !/^#[0-9a-f]{6}$/i.test(e.color) ||
        !Number.isFinite(e.width) ||
        !e.pts.length ||
        e.pts.some((p) => p.length !== 2 || !p.every(Number.isFinite))
      )
        wrong()
  }
}
export function snapshot(b: Book) {
  const book = structuredClone(b)
  pauseTimer(book)
  return book
}
export async function backup(b: Book) {
  const { zipSync, strToU8 } = await import('fflate')
  const file = await fileFor(b.id)
  const book = snapshot(b)
  if ((b.kind === 'pdf' || b.kind === 'image') && !file)
    throw Error(tr('원본을 찾을 수 없어 백업을 만들지 못했어요.'))
  if (file && file.size > 300 * 1024 * 1024) throw Error(tr('파일 백업은 원본 300MB까지 지원해요.'))
  const data: Record<string, Uint8Array> = { 'book.json': strToU8(JSON.stringify({ version: 1, book })) }
  if (file) data.original = new Uint8Array(await file.arrayBuffer())
  for (const sha of photoIds(book)) {
    const blob = await photoFor(sha)
    if (!blob) throw photoError()
    data['photos/' + sha + '.jpg'] = new Uint8Array(await blob.arrayBuffer())
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(zipSync(data, { level: 0 }))], { type: 'application/zip' }),
  )
  a.download = b.title + '.knit.zip'
  a.click()
  recordHistory(b.id, 'file')
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export async function restore(file: File) {
  const { unzipSync, strFromU8 } = await import('fflate')
  const data = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) =>
      (['book.json', 'original'].includes(f.name) && f.originalSize <= 300 * 1024 * 1024) ||
      (/^photos\/[a-f0-9]{64}\.jpg$/.test(f.name) && f.originalSize <= photoLimit),
  })
  const { version, book: b } = JSON.parse(strFromU8(data['book.json'])) as { version: number; book: Book }
  if (version !== 1) throw Error(tr('지원하지 않는 백업 버전입니다.'))
  checkBook(b)
  const photos: PhotoFiles = new Map()
  for (const sha of photoIds(b)) {
    const bytes = data['photos/' + sha + '.jpg']
    if (!bytes) throw photoError()
    photos.set(sha, await verifyPhoto(sha, new Blob([new Uint8Array(bytes)])))
  }
  const blob = data.original ? new Blob([new Uint8Array(data.original)]) : undefined
  if (['pdf', 'image'].includes(b.kind) && !blob) throw Error(tr('원본이 없는 백업입니다.'))
  b.id = crypto.randomUUID()
  b.updated = Date.now()
  return { book: b, blob, photos }
}
// Desktop backups contain paths, not file bytes. Match explicitly selected originals by digest.
type DesktopDoc = Omit<
  Book,
  'ink' | 'id' | 'kind' | 'file' | 'note' | 'pieces' | 'active' | 'contrast' | 'title' | 'updated'
> & {
  path: string
  hash: string
  marks: { page: number; color: number; rect: Box }[]
  ink?: Record<number, { tool: number; color: number; weight: number; points: number[] }[]>
}
export type Legacy = {
  version: number
  pdfs?: DesktopDoc[]
  projects: { title: string; pieces: Piece[]; active: number }[]
}
export function migrate(old: DesktopDoc) {
  const file = old.path.split(/[\\/]/).at(-1)!
  const b = makeBook(
    crypto.randomUUID(),
    file.replace(/\.[^.]+$/, ''),
    /\.pdf$/i.test(file) ? 'pdf' : 'image',
    file,
    old.pages,
  )
  Object.assign(b, {
    page: old.page,
    index: old.index,
    window: old.window,
    focus: old.focus,
    zoom: old.zoom,
    regions: old.regions,
    stitch: old.stitch,
  })
  if (old.pin?.rect) b.pin = old.pin
  if (old.reference?.rect) b.reference = old.reference
  const add = (page: number, stroke: Stroke) => (b.ink[page] ??= []).push(stroke)
  for (const {
    page,
    rect: [x, y, w, h],
    color,
  } of old.marks) {
    add(page, {
      tool: 'highlight',
      color: ['#ffc629', '#ff758b', '#28c7a8'][color],
      width: 1,
      pts: [
        [x, y],
        [x + w, y + h],
      ],
    })
  }
  for (const [page, items] of Object.entries(old.ink || {}))
    for (const e of items) {
      const pts: Stroke['pts'] = []
      for (let i = 0; i < e.points.length; i += 2) pts.push([e.points[i] / 10000, e.points[i + 1] / 10000])
      add(+page, {
        tool: e.tool ? 'check' : 'pen',
        color: ['#302d38', '#bd3835', '#185fa4', '#09725a', '#824a9d'][e.color],
        width: (e.tool ? [3, 6, 9] : [0.8, 1.8, 3.6])[e.weight] / 700,
        pts,
      })
    }
  checkBook(b)
  return b
}
