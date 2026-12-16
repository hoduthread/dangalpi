import { tr } from './i18n.ts'
import type { PhotoFiles } from './photos'
import { useEffect, useMemo, useReducer, useRef } from 'react'
import { disconnected, type Drive, type Entry } from './drive'
import { fonts, type AppFont } from './fonts'
import type { Book } from './model'
import { digest, find, syncKey, replaceProgress, rememberSynced, type AdvanceCheck } from './storage'
import { projects, includesClock, type Clock, type Project } from './projects'

export type Preferences = { font: AppFont; side: 'left' | 'right'; confirm: AdvanceCheck }
export type Connection = { drive: Drive; folder?: string }
type Link = {
  slot: string
  project?: string
  clock?: Clock
  hash?: string
  disabled?: boolean
  synced?: number
}
const bookHash = (b: Book) => digest(new Blob([JSON.stringify({ ...b, updated: 0 })]))
type Options = { settings: boolean; changes: Partial<Preferences>; links: Record<string, Link> }

function parse(data: Record<string, string>): Partial<Preferences> {
  const result: Partial<Preferences> = {}
  const font = fonts.find((f) => f.id === data.font)
  if (font) result.font = font.id
  if (data.side === 'left' || data.side === 'right') result.side = data.side
  if (data.confirm === 'space' || data.confirm === 'always' || data.confirm === 'off')
    result.confirm = data.confirm
  return result
}
function read(folder: string): Options {
  try {
    const saved = JSON.parse(localStorage.getItem(syncKey(folder)) || 'null')
    if (saved) {
      const links: Record<string, Link> = {}
      for (const [id, link] of Object.entries(saved.links) as [string, Link][]) {
        if (/^[\w-]+$/.test(id) && /^[a-f0-9-]{36}$/.test(link.slot)) links[id] = link
      }
      return { settings: saved.settings === true, changes: parse(saved.changes), links }
    }
  } catch {
    /* Local storage may be unavailable. */
  }
  return { settings: false, changes: {}, links: {} }
}

function kitEnabled(folder: string) {
  try {
    return localStorage.getItem(syncKey(folder) + ':kit') === 'on'
  } catch {
    return false
  }
}
export function usedSync(folder: string | null) {
  if (!folder) return false
  const options = read(folder)
  return (
    kitEnabled(folder) || options.settings || Object.values(options.links).some((link) => !link.disabled)
  )
}

type Callbacks = {
  safe: (b: Book) => boolean
  received: (before: Book, after: Book) => void
  preferences: Preferences
  apply: (p: Partial<Preferences>) => void
  expired: () => void
}

// One writer per connected folder. The queue survives closing the dialog.
// Reconnect checks locally saved books, so an interrupted upload can be retried.
export class FolderSync {
  private options: Options
  private queued = new Map<string, Book | undefined>()
  private timer?: number
  private running = false
  private active = false
  private refresh = false
  private kitPending = false
  private kitGeneration = 0
  kit = false
  private delay = 10000
  private generation = 0
  status = ''
  error = ''
  temporary = false
  lastEntry?: Entry
  entries: Entry[] = []
  conflicts = new Set<string>()
  incoming = new Set<string>()
  private listing = 0
  get projects() {
    return projects(this.entries)
  }
  projectId(id: string) {
    const l = this.options.links[id]
    return l?.project ?? l?.slot
  }
  linked(project: string) {
    return Object.keys(this.options.links).find((id) => this.projectId(id) === project)
  }
  synced(id: string) {
    return this.options.links[id]?.synced
  }
  newer(id: string, p: Project) {
    const l = this.options.links[id]
    return !!l && !includesClock(l.clock ?? (l.hash ? { [l.slot]: 1 } : {}), p.clock)
  }
  async dirty(b: Book) {
    return this.options.links[b.id]?.hash !== (await bookHash(b))
  }
  async refreshList() {
    const request = ++this.listing
    const rows = await this.drive.records(this.folder)
    if (this.active && this.listing === request) {
      this.entries = rows
      this.update()
    }
    return rows
  }
  async attach(b: Book, p: Project) {
    if (!this.active) throw Error(disconnected)
    const existing = this.linked(p.id)
    if (existing && existing !== b.id && (await find(existing))) throw Error(tr('이미 연결된 작품이에요.'))
    const hash = await bookHash(b)
    if (existing && existing !== b.id) delete this.options.links[existing]
    this.options.links[b.id] = {
      slot: crypto.randomUUID(),
      project: p.id,
      clock: p.clock,
      hash,
      synced: Date.now(),
    }
    this.remember()
    this.update()
  }
  // Explicitly resolving a conflict creates a successor to exactly the heads
  // seen by the user. A newer remote edit must be reviewed again.
  async resolve(before: Book, choice: Book, project: Project, photos?: PhotoFiles) {
    const latest = projects(await this.refreshList()).find((p) => p.id === project.id)
    if (
      !this.active ||
      (!latest && project.heads.length) ||
      (latest &&
        (!includesClock(project.clock, latest.clock) || !includesClock(latest.clock, project.clock)))
    )
      throw Error(tr('기록이 바뀌었어요. 다시 열어 주세요.'))
    const prior = this.options.links[before.id]
    if (!prior || this.projectId(before.id) !== project.id) throw Error(tr('저장 폴더를 확인하세요.'))
    const next = { ...choice, id: before.id, updated: Date.now() }
    if (
      !(await replaceProgress(
        before,
        next,
        () => this.active && this.options.links[before.id] === prior,
        photos,
      ))
    )
      throw Error(tr('기록이 바뀌었어요. 다시 열어 주세요.'))
    this.options.links[before.id] = { ...prior, disabled: false, hash: undefined, clock: project.clock }
    this.conflicts.delete(before.id)
    this.incoming.delete(before.id)
    this.remember()
    this.edited(next)
    return next
  }
  constructor(
    private drive: Drive,
    private folder: string,
    private callbacks: () => Callbacks,
    private update: () => void,
  ) {
    this.options = read(folder)
    this.kit = kitEnabled(folder)
    // Show pending on the first render after reconnect, before start() runs.
    for (const id of Object.keys(this.options.links)) if (this.enabled(id)) this.queued.set(id, undefined)
  }
  get settings() {
    return this.options.settings
  }
  enabled(id: string) {
    const link = this.options.links[id]
    return !!link?.slot && !link.disabled
  }
  get pending() {
    return this.running || this.queued.size > 0 || this.refresh || this.kitPending
  }
  get uploading() {
    return this.running
  }
  private remember() {
    try {
      localStorage.setItem(syncKey(this.folder), JSON.stringify(this.options))
    } catch {
      this.temporary = true
    }
  }
  start() {
    this.active = true
    const resume = () => {
      if (!document.hidden) this.retry()
    }
    const poll = window.setInterval(() => {
      if (
        (this.kit || this.settings || Object.keys(this.options.links).some((id) => this.enabled(id))) &&
        !this.pending
      )
        resume()
    }, 60000)
    window.addEventListener('online', resume)
    const changed = () => {
      if (this.kit) {
        this.kitPending = true
        this.schedule(900)
      }
    }
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key === syncKey(this.folder) + ':kit')
        this.setKit(kitEnabled(this.folder), false)
    }
    window.addEventListener('dangalpi-kit', changed)
    window.addEventListener('storage', storage)
    document.addEventListener('visibilitychange', resume)
    this.retry()
    return () => {
      this.active = false
      window.clearInterval(poll)
      window.clearTimeout(this.timer)
      window.removeEventListener('online', resume)
      window.removeEventListener('dangalpi-kit', changed)
      window.removeEventListener('storage', storage)
      document.removeEventListener('visibilitychange', resume)
    }
  }
  retry() {
    for (const id of Object.keys(this.options.links))
      if (this.enabled(id) && !this.queued.has(id)) this.queued.set(id, undefined)
    this.refresh = this.settings
    this.kitPending = this.kit
    if (this.queued.size || this.refresh || this.kitPending) this.schedule(0)
  }
  setKit(on: boolean, remember = true) {
    if (remember) {
      try {
        localStorage.setItem(syncKey(this.folder) + ':kit', on ? 'on' : 'off')
      } catch {
        this.temporary = true
      }
    }
    this.kitGeneration++
    this.kit = on
    this.kitPending = on
    this.schedule(0)
  }
  setSettings(on: boolean) {
    this.options.settings = on
    this.options.changes = {}
    this.generation++
    this.refresh = on
    this.remember()
    this.schedule(0)
  }
  change(values: Partial<Preferences>) {
    if (!this.settings || !this.active) return
    Object.assign(this.options.changes, values)
    this.remember()
    this.refresh = true
    this.schedule(900)
  }
  setBook(b: Book, on: boolean) {
    if (on) {
      this.options.links[b.id] = {
        ...this.options.links[b.id],
        slot: this.options.links[b.id]?.slot ?? crypto.randomUUID(),
        disabled: false,
      }
      this.queued.set(b.id, b)
    } else {
      if (this.options.links[b.id])
        this.options.links[b.id] = { ...this.options.links[b.id], disabled: true }
      this.conflicts.delete(b.id)
      this.incoming.delete(b.id)
      this.queued.delete(b.id)
    }
    this.remember()
    this.schedule(0)
  }
  edited(b: Book) {
    if (!this.enabled(b.id) || !this.active) return
    this.queued.set(b.id, b)
    this.schedule(2200)
  }
  private schedule(ms: number) {
    if (!this.active) return
    this.error = ''
    clearTimeout(this.timer)
    if (!this.refresh && !this.queued.size && !this.kitPending) {
      this.status = ''
      this.update()
      return
    }
    this.status = navigator.onLine ? tr('저장 대기 중') : tr('오프라인 · 연결 후 다시 저장해요')
    this.update()
    this.timer = window.setTimeout(() => void this.flush(), ms)
  }
  private async syncSettings() {
    const generation = this.generation
    const patch = { ...this.options.changes }
    let remote = parse(await this.drive.preferences(this.folder, patch))
    if (!this.active || generation !== this.generation) return
    if (!Object.keys(remote).length && !Object.keys(patch).length) {
      remote = parse(await this.drive.preferences(this.folder, this.callbacks().preferences))
      if (!this.active || generation !== this.generation) return
    }
    // Don't revert changes made locally during the request.
    for (const key of Object.keys(this.options.changes) as (keyof Preferences)[]) {
      if (this.options.changes[key] === patch[key] && remote[key] === patch[key])
        delete this.options.changes[key]
      else delete remote[key]
    }
    this.remember()
    this.callbacks().apply(remote)
  }
  private async flush() {
    if (this.running || !this.active || !navigator.onLine) return
    this.running = true
    this.error = ''
    this.status = tr('Drive 동기화 중…')
    this.update()
    let failed = false
    try {
      if (this.refresh) {
        this.refresh = false
        try {
          await this.syncSettings()
        } catch (e) {
          if (e instanceof Error && e.message === disconnected) throw e
          this.refresh = this.settings
          failed = this.settings
          if (failed) this.error = tr('화면 설정 동기화 실패 · 다시 시도할게요.')
        }
      }
      const remote = this.queued.size ? projects(await this.refreshList()) : []
      for (const [id, queued] of [...this.queued]) {
        if (!this.active) return
        const link = this.options.links[id]
        if (!link || link.disabled) continue
        const cancelled = () => !this.active || this.options.links[id] !== link
        try {
          const book = queued ?? (await find(id))
          if (cancelled()) continue
          if (!book) {
            delete this.options.links[id]
            this.queued.delete(id)
            this.remember()
            continue
          }
          // Opening a book changes its sort timestamp, not its content.
          const hash = await bookHash(book)
          if (cancelled() || this.queued.get(id) !== queued) continue
          const project = link.project ?? link.slot
          const group = remote.find((p) => p.id === project)
          const known = link.clock ?? (link.hash ? { [link.slot]: 1 } : {})
          if (group && !includesClock(known, group.clock)) {
            if (group.heads.length > 1 || link.hash !== hash || book.workTime?.since !== undefined) {
              this.conflicts.add(id)
            } else if (this.callbacks().safe(book)) {
              const { book: remoteBook, photos } = await this.drive.receive(
                this.folder,
                group.heads[0].id,
                id,
              )
              const remoteHash = await bookHash(remoteBook)
              const valid = () =>
                !cancelled() && this.queued.get(id) === queued && this.callbacks().safe(book)
              if (await replaceProgress(book, remoteBook, valid, photos)) {
                this.callbacks().received(book, remoteBook)
                link.hash = remoteHash
                link.clock = group.clock
                link.synced = Date.now()
                this.incoming.delete(id)
                this.remember()
              } else this.incoming.add(id)
            } else this.incoming.add(id)
            if (this.queued.get(id) === queued) this.queued.delete(id)
            continue
          }
          if (link.hash !== hash) {
            const clock = { ...known, [link.slot]: (known[link.slot] || 0) + 1 }
            const file = await this.drive.send(this.folder, book, link.slot, cancelled, { project, clock })
            if (cancelled() || !file) continue
            this.lastEntry = file
            this.listing++
            this.entries = [file, ...this.entries.filter((e) => e.id !== file.id)]
            link.clock = clock
            link.synced = Date.now()
            link.hash = hash
            this.remember()
            await rememberSynced(book).catch(() => {
              this.temporary = true
            })
          }
          if (this.queued.get(id) === queued) this.queued.delete(id)
        } catch (e) {
          if (cancelled()) continue
          if (e instanceof Error && e.message === disconnected) throw e
          failed = true
          this.error =
            e instanceof Error && !(e instanceof TypeError)
              ? e.message
              : tr('Drive 저장 실패 · 다시 시도할게요.')
        }
      }
      if (this.active && this.kitPending) {
        this.kitPending = false
        const generation = this.kitGeneration
        const cancelled = () => !this.active || !this.kit || generation !== this.kitGeneration
        const run = () => (cancelled() ? Promise.resolve() : this.drive.syncKit(this.folder, cancelled))
        try {
          if (navigator.locks) await navigator.locks.request(syncKey(this.folder) + ':kit', run)
          else await run()
        } catch (e) {
          if (!cancelled()) {
            if (e instanceof Error && e.message === disconnected) throw e
            this.kitPending = true
            failed = true
            this.error = tr('도구함 동기화 실패 · 다시 시도할게요.')
          }
        }
      }
    } catch (e) {
      if (!this.active) return
      if (e instanceof Error && e.message === disconnected) {
        this.callbacks().expired()
        return
      }
      failed = true
      this.error = tr('Drive 저장 실패 · 다시 시도할게요.')
    } finally {
      this.running = false
      if (this.active) {
        clearTimeout(this.timer)
        if (!failed) this.delay = 10000
        if (this.pending) {
          this.status = failed ? tr('저장 대기 중') : tr('변경사항 저장 중…')
          this.timer = window.setTimeout(() => void this.flush(), failed ? this.delay : 1200)
          if (failed) this.delay = Math.min(this.delay * 2, 120000)
        } else
          this.status =
            this.kit || this.settings || Object.keys(this.options.links).some((id) => this.enabled(id))
              ? tr('Drive 동기화 완료')
              : ''
        this.update()
      }
    }
  }
}

export function useDriveSync(connection: Connection | undefined, callbacks: Callbacks) {
  const latest = useRef(callbacks)
  latest.current = callbacks
  const [, update] = useReducer((i: number) => i + 1, 0)
  const drive = connection?.drive,
    folder = connection?.folder
  const sync = useMemo(
    () => (drive && folder ? new FolderSync(drive, folder, () => latest.current, update) : undefined),
    [drive, folder],
  )
  useEffect(() => sync?.start(), [sync])
  return sync
}
