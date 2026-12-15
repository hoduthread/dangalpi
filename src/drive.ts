import { tr } from './i18n.ts'
import { rowProgress, type Book } from './model'
import { checkBook, digest, fileFor, snapshot } from './storage'
import { inspect } from './render'

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
export const driveEnabled = !!clientId
const scope = 'https://www.googleapis.com/auth/drive.file'
const base = 'https://www.googleapis.com'
const folderType = 'application/vnd.google-apps.folder'
type Token = { access_token: string; expires_in: number; scope: string; error?: string }
type OAuth = {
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
// Only request Google code when someone explicitly opens Drive.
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
export async function connect() {
  const google = oauth()
  if (!google || !clientId) throw Error(tr('Google 연결 설정을 확인하세요.'))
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
      .requestAccessToken({ prompt: 'select_account' })
  })
  const drive = new Drive(token)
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
  readonly expires: number
  #token: string
  constructor(t: Token) {
    this.#token = t.access_token
    this.expires = Date.now() + t.expires_in * 1000 - 15000
  }
  async identify() {
    const { user } = await (await this.request('/drive/v3/about?fields=user(emailAddress)')).json()
    if (!user?.emailAddress) throw Error(tr('연결한 계정을 확인할 수 없어요.'))
    this.email = user.emailAddress
  }
  disconnect() {
    const token = this.#token
    this.#token = ''
    if (token) oauth()?.revoke(token, () => {})
  }
  private async request(path: string, init: RequestInit = {}) {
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
    return this.list(
      "'" + folder + "' in parents and appProperties has { key='dangalpi' and value='progress-v1' }",
    )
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
  // A random slot belongs to just one local copy. Manual checkpoints never have a slot.
  async send(folder: string, b: Book): Promise<Entry>
  async send(folder: string, b: Book, slot: string, cancelled: () => boolean): Promise<Entry | undefined>
  async send(folder: string, b: Book, slot?: string, cancelled = () => false) {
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
    const payload = new Blob([JSON.stringify({ version: 1, book, original })], { type: 'application/json' })
    return this.upload(
      folder,
      (slot ? tr('[자동]') + ' ' : '') + book.title + '.dangalpi.json',
      payload,
      {
        dangalpi: 'progress-v1',
        done: String(rowProgress(book).done),
        ...(slot ? { auto: slot } : {}),
      },
      prior?.id,
      cancelled,
    )
  }
  async receive(folder: string, id: string) {
    if (!validId(id) || !validId(folder)) throw Error(tr('선택한 기록을 확인하세요.'))
    const data = await (await this.request('/drive/v3/files/' + id + '?alt=media')).json()
    if (data.version !== 1) throw Error(tr('지원하지 않는 Drive 기록이에요.'))
    const book: Book = data.book
    checkBook(book)
    let blob: Blob | undefined
    if (book.kind === 'pdf' || book.kind === 'image') {
      const { id: source, sha } = data.original ?? {}
      if (!validId(source) || !/^[a-f0-9]{64}$/.test(sha)) throw Error(tr('원본 정보가 없어요.'))
      const meta = await (
        await this.request('/drive/v3/files/' + source + '?fields=parents,appProperties,trashed')
      ).json()
      if (
        meta.trashed ||
        !meta.parents?.includes(folder) ||
        meta.appProperties?.dangalpi !== 'original-v1' ||
        meta.appProperties?.sha !== sha
      )
        throw Error(tr('같은 폴더에서 원본을 찾을 수 없어요.'))
      blob = await (await this.request('/drive/v3/files/' + source + '?alt=media')).blob()
      if ((await digest(blob)) !== sha || (await inspect(blob, book.kind === 'pdf')) !== book.pages)
        throw Error(tr('원본이 바뀌어 복원을 중단했어요.'))
    }
    book.id = crypto.randomUUID()
    book.updated = Date.now()
    return { book, blob }
  }
}
