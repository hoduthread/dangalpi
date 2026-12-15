import { tr } from './i18n.ts'
import { useEffect, useMemo, useReducer, useRef } from 'react'
import { disconnected, type Drive, type Entry } from './drive'
import { fonts, type AppFont } from './fonts'
import type { Book } from './model'
import { digest, find, syncKey, type AdvanceCheck } from './storage'

export type Preferences = { font: AppFont; side: 'left' | 'right'; confirm: AdvanceCheck }
export type Connection = { drive: Drive; folder?: string }
type Link = { slot: string; hash?: string; disabled?: boolean }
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

type Callbacks = {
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
  private delay = 10000
  private generation = 0
  status = ''
  error = ''
  temporary = false
  lastEntry?: Entry
  constructor(
    private drive: Drive,
    private folder: string,
    private callbacks: () => Callbacks,
    private update: () => void,
  ) {
    this.options = read(folder)
  }
  get settings() {
    return this.options.settings
  }
  enabled(id: string) {
    const link = this.options.links[id]
    return !!link?.slot && !link.disabled
  }
  get pending() {
    return this.running || this.queued.size > 0 || this.refresh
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
    for (const id of Object.keys(this.options.links)) if (this.enabled(id)) this.queued.set(id, undefined)
    const resume = () => {
      if (!document.hidden) this.retry()
    }
    const poll = window.setInterval(() => {
      if (this.settings && !this.pending) resume()
    }, 60000)
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', resume)
    this.retry()
    return () => {
      this.active = false
      window.clearInterval(poll)
      window.clearTimeout(this.timer)
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }
  retry() {
    this.refresh = this.settings
    if (this.queued.size || this.refresh) this.schedule(0)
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
      this.options.links[b.id] = { slot: this.options.links[b.id]?.slot ?? crypto.randomUUID() }
      this.queued.set(b.id, b)
    } else {
      if (this.options.links[b.id])
        this.options.links[b.id] = { slot: this.options.links[b.id].slot, disabled: true }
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
    if (!this.refresh && !this.queued.size) {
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
          const hash = await digest(new Blob([JSON.stringify({ ...book, updated: 0 })]))
          if (cancelled() || this.queued.get(id) !== queued) continue
          if (link.hash !== hash) {
            const file = await this.drive.send(this.folder, book, link.slot, cancelled)
            if (cancelled() || !file) continue
            this.lastEntry = file
            link.hash = hash
            this.remember()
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
            this.settings || Object.keys(this.options.links).some((id) => this.enabled(id))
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
