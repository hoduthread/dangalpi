import { tr } from './i18n.ts'
import { authOrigin, loadSession, storeSession } from './driveSession'
import { rowProgress, type Book } from './model'
import {
  applyKit,
  kitSnapshot,
  kitRevisionId,
  checkBook,
  digest,
  fileFor,
  photoFor,
  snapshot,
  lastFolder,
  recordHistory,
} from './storage'
import { photoIds, photoError, verifyPhoto, type PhotoFiles } from './photos'
import { inspect } from './render'
import type { Clock } from './projects'
import { kitBlob, kitLimit, mergeKit, readKit, type KitRow } from './kitData'

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
export const driveEnabled = !!clientId
const scope = 'https://www.googleapis.com/auth/drive.file'
const base = 'https://www.googleapis.com'
const folderType = 'application/vnd.google-apps.folder'
type Token = { access_token: string; expires_in: number; scope: string; error?: string }
type OAuth = {
  initCodeClient(config: {
    client_id: string
    scope: string
    include_granted_scopes: boolean
    ux_mode: 'popup'
    select_account: boolean
    callback: (response: { code?: string }) => void
    error_callback: () => void
  }): { requestCode(): void }
  initTokenClient(config: {
    client_id: string
    scope: string
    include_granted_scopes: boolean
    callback: (token: Token) => void
    error_callback: () => void
  }): { requestAccessToken(config: { prompt: string }): void }
  revoke(token: string, callback: (response: { successful: boolean }) => void): void
}
function oauth() {
  return (window as Window & { google?: { accounts?: { oauth2?: OAuth } } }).google?.accounts?.oauth2
}
let loading: Promise<void> | undefined
// Load on demand for the connection screen or an opted-in reconnect shortcut.
export function prepareGoogle() {
  if (loading) return loading
  if (oauth()) return Promise.resolve()
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    const failed = () => {
      loading = undefined
      script.remove()
      reject(new Error(tr('Google에 연결하지 못했어요. 인터넷 연결을 확인하세요.')))
    }
    const timeout = window.setTimeout(failed, 15000)
    script.src = 'https://accounts.google.com/gsi/client'
    script.onload = () => {
      clearTimeout(timeout)
      if (oauth()) resolve()
      else failed()
    }
    script.onerror = () => {
      clearTimeout(timeout)
      failed()
    }
    document.head.append(script)
  })
  return loading
}
async function authRequest(path: '/login' | '/refresh' | '/logout' | '/forget', code?: string) {
  if (!authOrigin || !authOrigin.startsWith('https://') || new URL(authOrigin).origin !== authOrigin)
    throw Error(tr('Google 연결 설정을 확인하세요.'))
  const r = await fetch(authOrigin + path, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'X-Requested-With': 'XmlHttpRequest', 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
    signal: AbortSignal.timeout(15000),
  })
  if (r.status === 401) throw Error(disconnected)
  if (r.status === 409) throw Error(tr('장기 연결 권한을 받지 못했어요. 연결 유지를 끄고 다시 연결하세요.'))
  if (!r.ok) throw Error(tr('Google에 연결하지 못했어요. 인터넷 연결을 확인하세요.'))
  if (r.status === 204) return
  const token = await r.json()
  if (!token.access_token || !(token.expires_in > 15) || !token.session) throw Error(disconnected)
  return token as Token & { session: string }
}
export async function forgetServer() {
  if (authOrigin) await authRequest('/forget')
}
export async function connect(resume = false, remember = false) {
  const google = oauth()
  if (!google || !clientId) throw Error(tr('Google 연결 설정을 확인하세요.'))
  if (authOrigin && remember) {
    const code = await new Promise<string>((resolve, reject) => {
      const cancelled = () => reject(Error(tr('Google 연결을 취소했거나 팝업이 차단됐어요.')))
      google
        .initCodeClient({
          client_id: clientId,
          scope,
          ux_mode: 'popup',
          include_granted_scopes: false,
          select_account: !resume,
          callback: (r) => (r.code ? resolve(r.code) : cancelled()),
          error_callback: cancelled,
        })
        .requestCode()
    })
    const t = await authRequest('/login', code)
    if (!t) throw Error(disconnected)
    const drive = new Drive(t.access_token, Date.now() + t.expires_in * 1000 - 15000, t.session)
    await drive.identify()
    return drive
  }
  const token = await new Promise<Token>((resolve, reject) => {
    const cancelled = () => reject(Error(tr('Google 연결을 취소했거나 팝업이 차단됐어요.')))
    google
      .initTokenClient({
        client_id: clientId,
        scope,
        include_granted_scopes: false,
        callback: (t) => (t.access_token && t.scope?.split(' ').includes(scope) ? resolve(t) : cancelled()),
        error_callback: cancelled,
      })
      .requestAccessToken({ prompt: resume ? '' : 'select_account' })
  })
  const drive = new Drive(token.access_token, Date.now() + token.expires_in * 1000 - 15000)
  await drive.identify()
  return drive
}
export type Entry = {
  id: string
  name: string
  modifiedTime: string
  appProperties: Record<string, string>
  shared?: boolean
  ownedByMe?: boolean
  mimeType: string
}
const fields = 'id,name,modifiedTime,appProperties,shared,ownedByMe,mimeType'
const validId = (id: string) => typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id)
export const disconnected = 'Google 연결이 만료됐어요. 다시 연결하세요.'
export class Drive {
  email = ''
  private originals = new Map<string, { id: string; sha: string }>()
  #token: string
  constructor(
    token: string,
    public expires: number,
    public session?: string,
  ) {
    this.#token = token
  }
  remember(folder?: string) {
    return storeSession({ token: this.#token, expires: this.expires, folder })
  }
  private renewal?: Promise<void>
  async renew() {
    if (!this.session) throw Error(disconnected)
    if (!this.renewal)
      this.renewal = authRequest('/refresh')
        .then((t) => {
          if (!t || t.session !== this.session) throw Error(disconnected)
          this.#token = t.access_token
          this.expires = Date.now() + t.expires_in * 1000 - 15000
        })
        .finally(() => {
          this.renewal = undefined
        })
    return this.renewal
  }
  static async restore() {
    if (authOrigin) {
      const t = await authRequest('/refresh')
      if (!t) throw Error(disconnected)
      const drive = new Drive(t.access_token, Date.now() + t.expires_in * 1000 - 15000, t.session)
      await drive.identify()
      return { drive, folder: await drive.resumeFolder(lastFolder()) }
    }
    const saved = await loadSession()
    if (!saved) return
    const drive = new Drive(saved.token, saved.expires)
    await drive.identify()
    return { drive, folder: await drive.resumeFolder(saved.folder) }
  }
  async resumeFolder(folder?: string | null) {
    if (folder && (await this.folders()).some((entry) => entry.id === folder)) return folder
    return undefined
  }
  async identify() {
    const { user } = await (await this.request('/drive/v3/about?fields=user(emailAddress)')).json()
    if (!user?.emailAddress) throw Error(tr('연결한 계정을 확인할 수 없어요.'))
    this.email = user.emailAddress
  }
  async disconnect() {
    if (this.session) {
      await authRequest('/logout')
      this.session = undefined
      this.#token = ''
      return
    }
    const token = this.#token
    this.#token = ''
    if (token)
      void prepareGoogle()
        .then(() => oauth()?.revoke(token, () => {}))
        .catch(() => {})
  }
  private async request(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
    if (this.session && Date.now() >= this.expires) await this.renew()
    if (!this.#token || Date.now() >= this.expires) throw Error(disconnected)
    const response = await fetch(base + path, {
      ...init,
      signal: AbortSignal.timeout?.(120000),
      cache: 'no-store',
      redirect: 'error',
      headers: {
        ...init.headers,
        Authorization: 'Bearer ' + this.#token,
      },
    })
    if (response.status === 401) {
      if (this.session && retry) {
        await this.renew()
        return this.request(path, init, false)
      }
      this.#token = ''
      throw Error(disconnected)
    }
    if (response.status === 403 || response.status === 429)
      throw Error(tr('Drive 권한, 남은 용량 또는 요청 한도를 확인하세요. 기기 기록은 유지돼요.'))
    if (!response.ok) throw Error(tr('Drive 요청에 실패했어요. 잠시 후 다시 시도하세요.'))
    return response
  }
  private async list(condition: string) {
    const entries: Entry[] = []
    const query = new URLSearchParams({
      q: "trashed=false and 'me' in owners and " + condition,
      fields: 'nextPageToken,incompleteSearch,files(' + fields + ')',
      orderBy: 'modifiedTime desc',
      spaces: 'drive',
      pageSize: '100',
    })
    do {
      const page = await (await this.request('/drive/v3/files?' + query)).json()
      if (page.incompleteSearch) throw Error(tr('Drive 목록을 다시 불러와 주세요.'))
      entries.push(...(page.files || []))
      if (!page.nextPageToken) break
      query.set('pageToken', page.nextPageToken)
    } while (true)
    return entries
  }
  async folders() {
    const folders = await this.list(
      "mimeType='" + folderType + "' and appProperties has { key='dangalpi' and value='folder-v1' }",
    )
    return folders.filter((f) => !f.shared && validId(f.id))
  }
  async createFolder(name: string): Promise<Entry> {
    if (!name.trim() || name.length > 60) throw Error(tr('폴더 이름을 확인하세요.'))
    return (
      await this.request('/drive/v3/files?fields=' + fields, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          mimeType: folderType,
          appProperties: { dangalpi: 'folder-v1' },
        }),
      })
    ).json()
  }
  async records(folder: string) {
    if (!validId(folder)) throw Error(tr('저장 폴더를 확인하세요.'))
    return (
      await this.list(
        "'" + folder + "' in parents and appProperties has { key='dangalpi' and value='progress-v1' }",
      )
    ).filter((e) => !e.shared && e.ownedByMe && validId(e.id))
  }
  private async upload(
    folder: string,
    name: string,
    data: Blob,
    appProperties: Record<string, string>,
    updateId?: string,
    cancelled = () => false,
  ): Promise<Entry> {
    const mimeType = data.type || 'application/octet-stream'
    const path = '/upload/drive/v3/files' + (updateId ? '/' + updateId : '')
    const start = await this.request(path + '?uploadType=resumable&fields=' + fields, {
      method: updateId ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(data.size),
      },
      body: JSON.stringify({ name, mimeType, parents: updateId ? undefined : [folder], appProperties }),
    })
    const target = new URL(start.headers.get('Location') || '')
    if (cancelled()) throw Error(tr('자동 저장이 중지됐어요.'))
    if (target.origin !== base || !target.pathname.startsWith('/upload/drive/'))
      throw Error(tr('Drive 업로드 주소를 확인할 수 없어요.'))
    return (
      await this.request(target.pathname + target.search, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: data,
      })
    ).json()
  }
  private async privateFolder(folder: string) {
    if (!validId(folder)) throw Error(tr('저장 폴더를 선택하세요.'))
    const info: Entry = await (
      await this.request('/drive/v3/files/' + folder + '?fields=' + fields + ',trashed')
    ).json()
    if (
      info.shared ||
      !info.ownedByMe ||
      info.mimeType !== folderType ||
      info.appProperties?.dangalpi !== 'folder-v1' ||
      ('trashed' in info && info.trashed)
    )
      throw Error(tr('공유되지 않은 내 단갈피 폴더를 선택하세요.'))
    return info
  }
  async preferences(folder: string, changes: Record<string, string> = {}) {
    const info = await this.privateFolder(folder)
    if (!Object.keys(changes).length) return info.appProperties
    // Drive merges individual property keys. Keep unrelated settings on other devices.
    const updated: Entry = await (
      await this.request('/drive/v3/files/' + folder + '?fields=appProperties', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appProperties: { dangalpi: 'folder-v1', ...changes } }),
      })
    ).json()
    return updated.appProperties
  }
  private async photosIn(folder: string) {
    const entries = await this.list(
      "'" + folder + "' in parents and appProperties has { key='dangalpi' and value='photo-v1' }",
    )
    return entries.filter(
      (e) =>
        !e.shared &&
        e.ownedByMe &&
        validId(e.id) &&
        e.appProperties.dangalpi === 'photo-v1' &&
        e.mimeType === 'image/jpeg',
    )
  }
  private kitCache = new Map<string, KitRow[]>()
  private lastKitCheck?: string
  async syncKit(folder: string, cancelled: () => boolean) {
    await this.privateFolder(folder)
    if (cancelled()) return
    const entries = (
      await this.list(
        "'" + folder + "' in parents and appProperties has { key='dangalpi' and value='kit-v1' }",
      )
    ).filter((e) => !e.shared && e.ownedByMe && validId(e.id) && e.appProperties.dangalpi === 'kit-v1')
    // Avoid reading an entire photo library again on every one-minute poll.
    const stamp = JSON.stringify([
      folder,
      await kitRevisionId(),
      entries.map((e) => [e.id, e.modifiedTime, e.appProperties.hash]),
    ])
    if (stamp === this.lastKitCheck || cancelled()) return
    const snapshot = await kitSnapshot()
    const all = [...snapshot.rows]
    // Each browser writes only its own manifest. A reader merges all known
    // versions before committing anything to IndexedDB.
    const own = entries.find((e) => e.appProperties.auto === snapshot.writer)
    for (const e of entries) {
      if (cancelled()) return
      const hash = e.appProperties.hash
      let rows = this.kitCache.get(hash)
      if (!rows) {
        const file = await (await this.request('/drive/v3/files/' + e.id + '?alt=media')).blob()
        if (file.size > kitLimit || (await digest(file)) !== hash) throw Error()
        rows = readKit(await file.text())
        this.kitCache.set(hash, rows)
      }
      all.push(...rows)
    }
    const rows = await mergeKit(all)
    if (!rows.length || cancelled()) return
    const manifest = kitBlob(rows)
    const hash = await digest(manifest)
    const hashes = new Set(rows.flatMap((r) => (r.sha ? [r.sha] : [])))
    if (hashes.size) {
      const files = new Map((await this.photosIn(folder)).map((e) => [e.appProperties.sha, e.id]))
      for (const sha of hashes) {
        if (cancelled()) return
        const local = snapshot.photos.get(sha)
        const id = files.get(sha)
        if (!id) {
          if (!local || (await digest(local)) !== sha) throw photoError()
          if (cancelled()) return
          await this.upload(
            folder,
            'Dangalpi-' + sha.slice(0, 16) + '.jpg',
            local,
            { dangalpi: 'photo-v1', sha },
            undefined,
            cancelled,
          )
        } else if (!local) {
          const file = await (await this.request('/drive/v3/files/' + id + '?alt=media')).blob()
          snapshot.photos.set(sha, await verifyPhoto(sha, file))
        }
      }
    }
    if (cancelled()) return
    await applyKit(snapshot, rows, false, cancelled)
    const current = own
      ? own.appProperties.hash === hash
      : entries.some((e) => e.appProperties.hash === hash)
    if (!cancelled() && !current) {
      await this.upload(
        folder,
        'Dangalpi-' + snapshot.writer.slice(0, 8) + '.kit.json',
        manifest,
        { dangalpi: 'kit-v1', auto: snapshot.writer, hash },
        own?.id,
        cancelled,
      )
      this.kitCache.set(hash, rows)
    }
    const keep = new Set([...entries.map((e) => e.appProperties.hash), hash])
    for (const key of this.kitCache.keys()) if (!keep.has(key)) this.kitCache.delete(key)
    if (!cancelled()) this.lastKitCheck = stamp
  }
  // Upload immutable pictures first. A failed transfer must not publish a broken log.
  private async sendPhotos(folder: string, book: Book, cancelled: () => boolean) {
    const ids = photoIds(book)
    if (!ids.length) return
    const existing = new Map((await this.photosIn(folder)).map((e) => [e.appProperties.sha, e.id]))
    const photos: Record<string, string> = {}
    for (const sha of ids) {
      if (cancelled()) return
      let id = existing.get(sha)
      if (!id) {
        const blob = await photoFor(sha)
        if (!blob || (await digest(blob)) !== sha) throw photoError()
        if (cancelled()) return
        id = (
          await this.upload(
            folder,
            'Dangalpi-' + sha.slice(0, 16) + '.jpg',
            blob,
            { dangalpi: 'photo-v1', sha },
            undefined,
            cancelled,
          )
        ).id
      }
      photos[sha] = id
    }
    return photos
  }
  private async receivePhotos(folder: string, book: Book, ids?: Record<string, string>) {
    const photos: PhotoFiles = new Map()
    const hashes = photoIds(book)
    if (!hashes.length) return photos
    const available = new Map((await this.photosIn(folder)).map((e) => [e.id, e.appProperties.sha]))
    for (const sha of hashes) {
      const id = ids?.[sha]
      if (!id || available.get(id) !== sha) throw photoError()
      const local = await photoFor(sha)
      if (local && (await digest(local)) === sha) continue
      const blob = await (await this.request('/drive/v3/files/' + id + '?alt=media')).blob()
      photos.set(sha, await verifyPhoto(sha, blob))
    }
    return photos
  }
  // A random slot belongs to just one local copy. Manual checkpoints never have a slot.
  async send(folder: string, b: Book): Promise<Entry>
  async send(
    folder: string,
    b: Book,
    slot: string,
    cancelled: () => boolean,
    revision: { project: string; clock: Clock },
  ): Promise<Entry | undefined>
  async send(
    folder: string,
    b: Book,
    slot?: string,
    cancelled = () => false,
    revision?: { project: string; clock: Clock },
  ) {
    await this.privateFolder(folder)
    if (cancelled()) return
    const book = snapshot(b)
    checkBook(book)
    const key = folder + ':' + book.id
    let original = slot ? this.originals.get(key) : undefined
    if (original && slot) {
      const meta = await (
        await this.request(
          '/drive/v3/files/' + original.id + '?fields=parents,appProperties,trashed,shared',
        )
      ).json()
      if (
        meta.trashed ||
        meta.shared ||
        !meta.parents?.includes(folder) ||
        meta.appProperties?.sha !== original.sha
      )
        original = undefined
    }
    if (!original && (book.kind === 'pdf' || book.kind === 'image')) {
      const blob = await fileFor(book.id)
      if (!blob) throw Error(tr('기기에서 원본을 찾을 수 없어요.'))
      const sha = await digest(blob)
      const files = await this.list(
        "'" +
          folder +
          "' in parents and appProperties has { key='sha' and value='" +
          sha +
          "' } and appProperties has { key='dangalpi' and value='original-v1' }",
      )
      if (cancelled()) return
      const file =
        files.find((f) => !f.shared && f.appProperties.sha === sha && validId(f.id)) ??
        (await this.upload(folder, book.file, blob, { dangalpi: 'original-v1', sha }, undefined, cancelled))
      original = { id: file.id, sha }
      this.originals.set(key, original)
    }
    if (cancelled()) return
    let prior: Entry | undefined
    if (slot) {
      if (!validId(slot)) throw Error(tr('자동 저장 정보를 확인하세요.'))
      const matches = await this.list(
        "'" +
          folder +
          "' in parents and appProperties has { key='dangalpi' and value='progress-v1' } and appProperties has { key='auto' and value='" +
          slot +
          "' }",
      )
      prior = matches.find(
        (f) => f.appProperties.auto === slot && !f.shared && f.ownedByMe && validId(f.id),
      )
    }
    if (cancelled()) return
    const photos = await this.sendPhotos(folder, book, cancelled)
    if (cancelled()) return
    const payload = new Blob([JSON.stringify({ version: 1, book, original, photos })], {
      type: 'application/json',
    })
    const uploaded = await this.upload(
      folder,
      (slot ? tr('[자동]') + ' ' : '') + book.title + '.dangalpi.json',
      payload,
      {
        dangalpi: 'progress-v1',
        done: String(rowProgress(book).done),
        ...(slot && revision
          ? {
              auto: slot,
              project: revision.project,
              ...Object.fromEntries(
                Object.entries(revision.clock).map(([writer, n]) => ['v_' + writer, String(n)]),
              ),
            }
          : {}),
      },
      prior?.id,
      cancelled,
    )
    if (uploaded && !cancelled()) recordHistory(book.id, 'drive')
    return uploaded
  }
  async receive(folder: string, id: string, localId?: string) {
    if (!validId(id) || !validId(folder)) throw Error(tr('선택한 기록을 확인하세요.'))
    await this.privateFolder(folder)
    const meta = await (
      await this.request('/drive/v3/files/' + id + '?fields=' + fields + ',parents,trashed')
    ).json()
    if (
      meta.shared ||
      meta.trashed ||
      !meta.ownedByMe ||
      !meta.parents?.includes(folder) ||
      meta.appProperties?.dangalpi !== 'progress-v1'
    )
      throw Error(tr('선택한 기록을 확인하세요.'))
    const data = await (await this.request('/drive/v3/files/' + id + '?alt=media')).json()
    if (data.version !== 1) throw Error(tr('지원하지 않는 Drive 기록이에요.'))
    const book: Book = data.book
    checkBook(book)
    let blob: Blob | undefined
    if (book.kind === 'pdf' || book.kind === 'image') {
      const { id: source, sha } = data.original ?? {}
      if (!validId(source) || !/^[a-f0-9]{64}$/.test(sha)) throw Error(tr('원본 정보가 없어요.'))
      const meta = await (
        await this.request(
          '/drive/v3/files/' + source + '?fields=parents,appProperties,trashed,shared,ownedByMe',
        )
      ).json()
      if (
        meta.trashed ||
        meta.shared ||
        !meta.ownedByMe ||
        !meta.parents?.includes(folder) ||
        meta.appProperties?.dangalpi !== 'original-v1' ||
        meta.appProperties?.sha !== sha
      )
        throw Error(tr('같은 폴더에서 원본을 찾을 수 없어요.'))
      const cached = localId ? await fileFor(localId) : undefined
      if (cached && (await digest(cached)) !== sha) throw Error(tr('원본이 바뀌어 복원을 중단했어요.'))
      blob = cached ?? (await (await this.request('/drive/v3/files/' + source + '?alt=media')).blob())
      if ((await digest(blob)) !== sha || (await inspect(blob, book.kind === 'pdf')) !== book.pages)
        throw Error(tr('원본이 바뀌어 복원을 중단했어요.'))
    }
    book.id = localId ?? crypto.randomUUID()
    book.updated = Date.now()
    return { book, blob, photos: await this.receivePhotos(folder, book, data.photos) }
  }
}
