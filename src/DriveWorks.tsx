import { useEffect, useState } from 'react'
import { Cloud, RefreshCw, ArrowLeft, Copy, History } from 'lucide-react'
import { tr, language } from './i18n'
import { Modal } from './ui'
import { disconnected, type Entry } from './drive'
import type { Connection, FolderSync } from './useDriveSync'
import { newWork, projects, type Project } from './projects'
import { digest, fileFor, find, revisions, replaceProgress, snapshot } from './storage'
import { rowProgress, type Book } from './model'
import type { PhotoFiles } from './photos'

export type WorkProps = {
  connection?: Connection
  sync?: FolderSync
  expired: () => void
  activate: (b: Book, file?: Blob, photos?: PhotoFiles) => Promise<void>
}
export type WorkChoice = { local?: Book; project?: Project; checkpoint?: Entry }
const title = (e: Entry) => e.name.replace(/\.dangalpi\.json$/, '').replace(/^\[[^\]]+\] /, '')
const time = (date: number | string) =>
  new Date(date).toLocaleString(language(), { dateStyle: 'short', timeStyle: 'short' })
const detail = (e: Entry) => e.appProperties.done + tr('단 완료') + ' · ' + time(e.modifiedTime)
const message = (e: unknown) =>
  e instanceof Error && !(e instanceof TypeError)
    ? tr(e.message)
    : tr('연결과 파일을 확인한 뒤 다시 시도하세요.')

export function DriveWorks({
  sync,
  visible,
  query,
  books,
  select,
  expired,
}: WorkProps & { visible: boolean; books: Book[]; query: string; select: (work: WorkChoice) => void }) {
  const [loading, setLoading] = useState(false),
    [error, setError] = useState('')
  async function reload() {
    setLoading(true)
    setError('')
    try {
      await sync?.refreshList()
    } catch (e) {
      if (e instanceof Error && e.message === disconnected) expired()
      setError(message(e))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    void reload()
  }, [sync])
  // Local cards also need the refreshed list to flag changes from other devices.
  if (!sync || !visible) return null
  const matches = (e: Entry) => title(e).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  const linked = new Map(books.map((b) => [sync.projectId(b.id), b]))
  const remote = sync.projects.filter((p) => matches(p.heads[0]))
  const manual = sync.entries.filter((e) => !e.appProperties.auto && matches(e))
  return (
    <>
      <div className="workBar">
        <Cloud size={17} /> Google Drive
        <button disabled={loading} aria-label={tr('Drive 새로고침')} onClick={reload}>
          <RefreshCw size={16} />
        </button>
        {error && <small role="alert">{error}</small>}
      </div>
      {remote.map((p) => (
        <button
          key={p.id}
          className="cloudWork"
          onClick={() => select({ project: p, local: linked.get(p.id) })}
        >
          <Cloud />
          <b>{title(p.heads[0])}</b>
          <small>{detail(p.heads[0])}</small>
          <span>{p.heads.length > 1 ? tr('두 기록 비교') : tr('이어서 뜨기')}</span>
        </button>
      ))}
      {!remote.length && !manual.length && !error && (
        <div className="shelfEmpty" role="status">
          {loading
            ? tr('도안을 불러오는 중…')
            : query.trim()
              ? tr('일치하는 도안이 없어요.')
              : tr('아직 이곳에 도안이 없어요.')}
        </div>
      )}
      {manual.length > 0 && (
        <details className="workBackups">
          <summary>
            {tr('별도 저장 기록')} · {manual.length}
          </summary>
          {manual.map((e) => (
            <button key={e.id} onClick={() => select({ checkpoint: e })}>
              <b>{title(e)}</b>
              <small>{detail(e)}</small>
            </button>
          ))}
        </details>
      )}
    </>
  )
}

// An immutable checkpoint can seed a project on multiple devices without
// matching by filename or accidentally joining two uses of the same pattern.
async function seed(e: Entry) {
  const hex = await digest(new Blob([e.id]))
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join(
    '-',
  )
}

export function WorkActions({
  choice,
  back,
  activate,
  connection,
  sync,
  expired,
}: WorkProps & { choice: WorkChoice; back: () => void }) {
  const { local, checkpoint, project } = choice
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  const [history, setHistory] = useState<Book[]>([])
  const [dirty, setDirty] = useState<boolean>()
  useEffect(() => {
    if (local) {
      void revisions(local.id)
        .then((items) => {
          const seen = new Set([JSON.stringify({ ...local, updated: 0 })])
          setHistory(
            items.filter((b) => {
              const key = JSON.stringify({ ...b, updated: 0 })
              if (seen.has(key)) return false
              seen.add(key)
              return true
            }),
          )
        })
        .catch((e) => fail(message(e)))
      if (sync)
        void sync
          .dirty(local)
          .then(setDirty)
          .catch((e) => fail(message(e)))
    }
  }, [local, sync])
  const newer = local && project && sync?.newer(local.id, project)
  const conflict =
    !!project &&
    (project.heads.length > 1 ||
      !!(
        local &&
        (sync?.conflicts.has(local.id) || (newer && (dirty || local.workTime?.since !== undefined)))
      ))
  const first = checkpoint ?? project?.heads[0]
  async function run(task: () => Promise<void>) {
    if (busy) return
    wait(true)
    fail('')
    try {
      await task()
    } catch (e) {
      if (e instanceof Error && e.message === disconnected) expired()
      fail(message(e))
    } finally {
      wait(false)
    }
  }
  async function fetchBook(e: Entry, id?: string) {
    if (!connection?.folder) throw Error(disconnected)
    return connection.drive.receive(connection.folder, e.id, id)
  }
  async function copy(b: Book, file?: Blob, fresh = false, photos?: PhotoFiles) {
    const next = fresh ? newWork(b) : snapshot(b)
    next.id = crypto.randomUUID()
    next.title = b.title + ' · ' + tr(fresh ? '새 작품' : '사본')
    await activate(next, file, fresh ? undefined : photos)
  }
  async function continueWork(entry: Entry, keepBoth = false) {
    if (!sync) throw Error(disconnected)
    let p = project
    if (checkpoint) {
      const id = await seed(checkpoint)
      p = projects(await sync.refreshList()).find((group) => group.id === id) ?? {
        id,
        heads: [],
        clock: {},
      }
      const linked = sync.linked(id)
      if (linked && (await find(linked))) throw Error(tr('이미 연결된 작품이에요.'))
      if (p.heads.length) throw Error(tr('이미 연결된 작품이에요.'))
    }
    if (!p) return
    const { book, blob, photos } = await fetchBook(entry, local?.id)
    if (local) {
      if (keepBoth) {
        await copy(book, blob, false, photos)
        await sync.resolve(local, local, p)
        return
      }
      await activate(await sync.resolve(local, book, p, photos))
    } else {
      await activate(book, blob, photos)
      await sync.attach(book, p)
      if (checkpoint || p.heads.length > 1) await sync.resolve((await find(book.id))!, book, p)
    }
  }
  const description = (b: Book) => rowProgress(b).done + tr('단 완료') + ' · ' + time(b.updated)
  const entries = checkpoint ? [checkpoint] : (project?.heads ?? [])
  return (
    <Modal
      title={tr(conflict ? '두 기록 비교' : '작품 관리')}
      close={() => {
        if (!busy) back()
      }}
    >
      <div className="workChoice" inert={busy}>
        <button className="link" onClick={back}>
          <ArrowLeft size={16} />
          {tr('내 도안')}
        </button>
        <h3>{local?.title ?? (first && title(first))}</h3>
        {conflict && (
          <p>
            {tr('두 곳에서 수정했어요. 이어 갈 기록을 선택하세요. 단수가 낮아도 최근 작업일 수 있어요.')}
          </p>
        )}
        {local && (
          <div className="workCard">
            <b>{tr('이 기기')}</b>
            <small>{description(local)}</small>
            <button
              className="soft"
              onClick={() =>
                run(async () =>
                  activate(project && conflict && sync ? await sync.resolve(local, local, project) : local),
                )
              }
            >
              {tr(conflict ? '이 기기 기록 사용' : '이어서 뜨기')}
            </button>
          </div>
        )}
        {(!local || newer || conflict) &&
          entries.map((e) => (
            <div key={e.id} className="workCard">
              <b>Google Drive</b>
              <small>{detail(e)}</small>
              <button
                className="primary"
                disabled={!!local && dirty === undefined}
                onClick={() => run(() => continueWork(e))}
              >
                {tr(local || conflict ? 'Drive 기록 사용' : '이어서 뜨기')}
              </button>
              {local && conflict && (
                <button className="soft" onClick={() => run(() => continueWork(e, true))}>
                  {tr('두 기록 모두 보관')}
                </button>
              )}
              {!local && <small>{tr('이어서 뜨면 이 작품의 변경 사항이 Drive에 자동 저장돼요.')}</small>}
            </div>
          ))}
        {history.length > 0 && local && (
          <details>
            <summary>
              <History size={16} />
              {tr('이전 기록 복원')}
            </summary>
            {history.map((b, i) => (
              <button
                className="soft"
                key={i}
                onClick={() =>
                  run(async () => {
                    const next = { ...b, updated: Date.now() }
                    if (!(await replaceProgress(local, next, () => true)))
                      throw Error(tr('기록이 바뀌었어요. 다시 열어 주세요.'))
                    await activate(next)
                    sync?.edited(next)
                  })
                }
              >
                {description(b)}
              </button>
            ))}
          </details>
        )}
        {[false, true].map((fresh) => (
          <button
            key={String(fresh)}
            className="soft"
            onClick={() =>
              run(async () => {
                const result = local
                  ? { book: local, blob: await fileFor(local.id), photos: undefined }
                  : await fetchBook(first!)
                await copy(result.book, result.blob, fresh, result.photos)
              })
            }
          >
            <Copy size={16} />
            {tr(fresh ? '새 작품 시작' : '사본으로 열기')}
          </button>
        ))}
        <small>{tr('새 작품은 단수와 작업 기록을 초기화해요. 사본은 현재 진행 상태를 유지해요.')}</small>
      </div>
      {busy && <small role="status">{tr('도안 확인 중…')}</small>}
      {error && (
        <small className="danger" role="alert">
          {error}
        </small>
      )}
    </Modal>
  )
}
