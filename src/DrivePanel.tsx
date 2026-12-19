import { tr } from './i18n.ts'
import { countFeature } from './visits'
import { Cloud, CloudUpload, FolderPlus, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { connect, disconnected, driveEnabled, prepareGoogle, forgetServer, type Drive } from './drive'
import { authOrigin } from './driveSession'
import { type Book, rowProgress } from './model'
import { lastFolder } from './storage'
import type { Connection, FolderSync } from './useDriveSync'
import type { DriveSession } from './useDriveSession'

type Entries = Awaited<ReturnType<Drive['records']>>
export type DriveProps = {
  session: DriveSession
  book: Book
  connection?: Connection
  sync?: FolderSync
  change: (value?: Connection) => void
  library: () => void
}
export function DrivePanel({
  session,
  book,
  connection,
  sync,
  change,
  library,
  waiting,
  setWaiting,
}: DriveProps & {
  waiting: string
  setWaiting: (label: string) => void
}) {
  const [ready, setReady] = useState(false)
  const closed = useRef(false)
  // Ignore a login popup that returns after switching sections or closing settings.
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
    }
  }, [])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [folders, setFolders] = useState<Entries>([])
  const [creating, create] = useState(false)
  const [name, setName] = useState(tr('단갈피'))
  const [retry, setRetry] = useState(0)
  const drive = connection?.drive
  const folder = connection?.folder
  const fail = (e: unknown) => {
    if (e instanceof Error && e.message === disconnected) session.expire()
    setError(
      e instanceof Error && !(e instanceof TypeError) && !(e instanceof SyntaxError)
        ? tr(e.message)
        : tr('연결과 파일을 확인한 뒤 다시 시도하세요.'),
    )
  }
  async function run(label: string, task: () => Promise<void>) {
    if (waiting) return
    setWaiting(label)
    setError('')
    setMessage('')
    try {
      await task()
    } catch (e) {
      fail(e)
    } finally {
      if (!closed.current) setWaiting('')
    }
  }
  useEffect(() => {
    if (!driveEnabled || drive) return
    let active = true
    prepareGoogle()
      .then(() => {
        if (active) setReady(true)
      })
      .catch((e) => {
        if (active) fail(e)
      })
    return () => {
      active = false
    }
  }, [drive, retry])
  useEffect(() => {
    if (!drive) {
      setFolders([])
      setWaiting('')
      create(false)
      setName(tr('단갈피'))
      return
    }
    let active = true
    setWaiting(tr('저장한 기록 확인 중…'))
    ;(async () => {
      const list = await drive.folders()
      if (!active) return
      setFolders(list)
      const preferred = folder ?? lastFolder()
      const id =
        list.find((f) => f.id === preferred)?.id ??
        (!preferred && list.length === 1 ? list[0]?.id : undefined)
      if (!id && list.length) {
        create(false)
        return
      }
      if (!id) {
        create(true)
        return
      }
      if (folder !== id) {
        change({ drive, folder: id })
        return
      }
      lastFolder(id)
    })()
      .catch((e) => {
        if (active) fail(e)
      })
      .finally(() => {
        if (active) setWaiting('')
      })
    return () => {
      active = false
    }
  }, [drive, folder, retry])
  return (
    <div className="transfer">
      {driveEnabled && (
        <div className="syncOptions">
          <button
            role="switch"
            aria-label={tr(authOrigin ? '이 기기에서 30일간 연결 유지' : '새로고침 후 연결 유지')}
            aria-checked={session.remember}
            disabled={!!waiting || session.connecting}
            onClick={() => {
              if (!authOrigin) {
                session.keep(!session.remember)
                return
              }
              if (!session.remember && !drive) {
                session.keep(true)
                return
              }
              void run(tr('Google 연결 중…'), async () => {
                if (session.remember) {
                  await forgetServer()
                  if (drive) drive.session = undefined
                  session.keep(false)
                } else if (drive) {
                  const next = await connect(true, true)
                  session.keep(true)
                  change({ drive: next, folder: await next.resumeFolder(folder) })
                }
              })
            }}
          >
            <span>
              {tr(authOrigin ? '이 기기에서 30일간 연결 유지' : '새로고침 후 연결 유지')}
              <small>
                {authOrigin
                  ? tr('단갈피 인증 서버에 갱신 권한을 암호화해 보관해요. 개인 기기에서만 켜세요.')
                  : tr(
                      '이 탭에 암호화한 임시 권한을 보관해요. 만료되면 상단에서 다시 연결하세요. 개인 기기에서만 켜세요.',
                    )}
              </small>
            </span>
            <i />
          </button>
        </div>
      )}
      {!drive ? (
        <>
          <div className="transferHero">
            <Cloud size={25} />
            <b>{tr('내 Google Drive')}</b>
            <p>{tr('다른 기기에서 이어 뜨려면 Google 계정을 연결하고 같은 폴더를 선택하세요.')}</p>
          </div>
          {driveEnabled ? (
            <>
              <p>
                {tr(
                  '도안별 자동 저장, 화면 설정, 도구함 동기화는 처음에는 꺼져 있어요. 같은 폴더에 다시 연결하면 이전 선택이 적용돼요.',
                )}
              </p>
              <button
                className="primary"
                disabled={!ready || !!waiting || session.connecting || session.restoring}
                onClick={() =>
                  run(tr('Google 연결 중…'), async () => {
                    const next = await connect(false, session.remember)
                    if (!closed.current) {
                      change({ drive: next })
                      countFeature('drive')
                    }
                  })
                }
              >
                {session.restoring ? tr('Drive 복원 중') : tr('Google 계정으로 연결')}
              </button>
              <a className="link" href="./privacy.html" target="_blank" rel="noopener">
                {tr('개인정보와 연결 해제 안내')}
              </a>
              {!ready && error && (
                <button
                  className="soft"
                  onClick={() => {
                    setError('')
                    setRetry((n) => n + 1)
                  }}
                >
                  {tr('다시 시도')}
                </button>
              )}
            </>
          ) : (
            <p>{tr('Google 연결은 준비 중이에요. 백업 및 복원에서 파일을 옮길 수 있어요.')}</p>
          )}
        </>
      ) : (
        <>
          <div className="spread">
            <b>{drive.email}</b>
            <button
              className="link"
              disabled={!!waiting}
              onClick={() =>
                run(tr('연결 해제'), async () => {
                  await drive.disconnect()
                  change()
                  setMessage(tr('이 기기의 도안과 Drive 파일은 남아 있어요.'))
                  setError('')
                })
              }
            >
              {tr('연결 해제')}
            </button>
          </div>
          {folders.length > 0 && (
            <div className="row">
              <select
                aria-label={tr('Drive 저장 폴더')}
                disabled={!!waiting}
                value={folders.some((entry) => entry.id === folder) ? folder : ''}
                onChange={(e) => {
                  create(false)
                  setMessage('')
                  setError('')
                  change({ drive, folder: e.target.value })
                }}
              >
                {!folders.some((entry) => entry.id === folder) && (
                  <option value="" disabled>
                    {tr('저장 폴더를 선택하세요.')}
                  </option>
                )}
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {tr('내 드라이브 /')} {f.name}
                  </option>
                ))}
              </select>
              <button
                className="ico"
                aria-label={tr('저장 폴더 만들기')}
                disabled={!!waiting}
                onClick={() => {
                  setName('')
                  create(!creating)
                }}
              >
                <FolderPlus size={20} />
              </button>
            </div>
          )}
          {creating ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                run(tr('폴더 만드는 중…'), async () => {
                  if (folders.some((f) => f.name === name.trim()))
                    throw Error(tr('이미 있는 폴더 이름이에요.'))
                  const f = await drive.createFolder(name)
                  setFolders([f, ...folders])
                  change({ drive, folder: f.id })
                  create(false)
                })
              }}
            >
              <label>
                {tr('내 드라이브에 새 폴더 만들기')}
                <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
              </label>
              <small>{tr('단갈피에서 만든 비공개 폴더만 사용해요.')}</small>
              <button className="primary" disabled={!!waiting || !name.trim()}>
                {tr('폴더 만들기')}
              </button>
              {!!folders.length && (
                <button type="button" className="link" onClick={() => create(false)}>
                  {tr('취소')}
                </button>
              )}
            </form>
          ) : (
            <>
              {folder && folders.some((f) => f.id === folder) && (
                <>
                  {sync && (
                    <div className="syncOptions">
                      <button
                        role="switch"
                        aria-label={tr('화면 설정 동기화')}
                        aria-checked={sync.settings}
                        onClick={() => sync.setSettings(!sync.settings)}
                      >
                        <span>
                          {tr('화면 설정 동기화')}
                          <small>
                            {tr(
                              '폴더에 저장된 글꼴 · 패널 위치 · 완료 확인 설정을 가져와요. 없으면 이 기기의 설정을 저장해요.',
                            )}
                          </small>
                        </span>
                        <i />
                      </button>
                      <button
                        role="switch"
                        aria-label={tr('도구함 동기화')}
                        aria-checked={sync.kit}
                        onClick={() => sync.setKit(!sync.kit)}
                      >
                        <span>
                          {tr('도구함 동기화')}
                          <small>
                            {tr(
                              '실·바늘과 구매 정보를 합치고 삭제도 반영해요. 실 사진은 Drive 용량을 사용해요. 동시에 다르게 수정하면 두 항목을 남겨요.',
                            )}
                          </small>
                        </span>
                        <i />
                      </button>
                      <button
                        role="switch"
                        aria-label={tr('이 도안 자동 저장')}
                        aria-checked={sync.enabled(book.id)}
                        onClick={() => sync.setBook(book, !sync.enabled(book.id))}
                      >
                        <span>
                          {tr('이 도안 자동 저장')}
                          <small>
                            ‘{book.title}
                            {tr('’ 원본과 작업 기록을 저장하고 변경 시 갱신해요.')}{' '}
                            {tr('작업 사진도 내 Google 계정의 저장 공간을 사용해요.')}
                          </small>
                        </span>
                        <i />
                      </button>
                      {sync.synced(book.id) && (
                        <small>
                          {tr('마지막 동기화')} · {new Date(sync.synced(book.id)!).toLocaleString()}
                        </small>
                      )}
                      {sync.temporary && <small>{tr('이 기기에서 선택을 기억할 수 없어요.')}</small>}
                      {sync.error ? (
                        <div className="spread">
                          <small role="alert" className="danger">
                            {sync.error}
                          </small>
                          <button className="link" onClick={() => sync.retry()}>
                            {tr('다시 시도')}
                          </button>
                        </div>
                      ) : (
                        sync.status && <small role="status">{sync.status}</small>
                      )}
                    </div>
                  )}
                  <div className="transferHero">
                    <b>
                      {book.title} · {rowProgress(book).done}
                      {tr('단 완료')}
                    </b>
                    <p>
                      {sync?.enabled(book.id)
                        ? tr(
                            '이 기기의 자동 저장본은 하나만 유지돼요. 지금 기록을 따로 남기려면 아래 버튼을 누르세요.',
                          )
                        : tr(
                            '원본과 작업 기록을 별도로 저장해요. 다른 기기에서 같은 폴더를 열어 불러오세요.',
                          )}
                    </p>
                    {book.log?.some((e) => e.photos?.length) && (
                      <small>
                        {tr(
                          '작업 사진은 Drive에 별도 파일로 저장돼요. 기록에서 사진을 빼도 Drive 파일은 남아요.',
                        )}
                      </small>
                    )}
                    <button
                      className="primary"
                      disabled={
                        !!waiting ||
                        !!(sync?.pending && sync?.enabled(book.id) && !sync?.error && navigator.onLine)
                      }
                      onClick={() =>
                        run(tr('Drive에 저장 중…'), async () => {
                          await drive.send(folder, book)
                          setMessage(tr('현재 기록을 따로 저장했어요.'))
                        })
                      }
                    >
                      <CloudUpload size={18} />
                      {sync?.enabled(book.id) ? tr('별도 사본 저장') : tr('현재 도안 Drive에 저장')}
                    </button>
                  </div>
                </>
              )}
              <div className="spread">
                <button className="link" disabled={!!waiting} onClick={library}>
                  {tr('내 도안에서 이어 뜨기')}
                </button>
                <button
                  className="ico"
                  aria-label={tr('Drive 새로고침')}
                  disabled={!!waiting}
                  onClick={() => {
                    sync?.retry()
                    setRetry((n) => n + 1)
                  }}
                >
                  <RefreshCw size={17} />
                </button>
              </div>
            </>
          )}
        </>
      )}
      {waiting && <small role="status">{waiting}</small>}
      {message && <p role="status">{message}</p>}
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
