import { Cloud, CloudUpload, CloudDownload, FolderPlus, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { connect, disconnected, driveEnabled, prepareGoogle, type Drive } from './drive'
import { type Book, rowProgress } from './model'
import { Modal } from './ui'
import { lastFolder } from './storage'
import type { Connection, FolderSync } from './useDriveSync'

type Entries = Awaited<ReturnType<Drive['records']>>
type Props = {
  book: Book
  connection?: Connection
  sync?: FolderSync
  change: (value?: Connection) => void
  close: () => void
  backup: () => void
  activate: (book: Book, file?: Blob) => Promise<void>
}
export function DrivePanel({ book, connection, sync, change, close, backup, activate }: Props) {
  const [ready, setReady] = useState(false)
  const closed = useRef(false)
  const [waiting, setWaiting] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [folders, setFolders] = useState<Entries>([])
  const [records, setRecords] = useState<Entries>([])
  const [creating, create] = useState(false)
  const [name, setName] = useState('단갈피')
  const [selected, select] = useState<string>()
  const [saveCopy, setSaveCopy] = useState(false)
  const [retry, setRetry] = useState(0)
  const drive = connection?.drive
  const saved = sync?.lastEntry
  useEffect(() => {
    if (saved) setRecords((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)])
  }, [saved])
  const folder = connection?.folder
  const choice = records.find((r) => r.id === selected)
  const fail = (e: unknown) => {
    if (e instanceof Error && e.message === disconnected) change()
    setError(
      e instanceof Error && !(e instanceof TypeError) && !(e instanceof SyntaxError)
        ? e.message
        : '연결과 파일을 확인한 뒤 다시 시도하세요.',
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
      setWaiting('')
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
      setRecords([])
      setWaiting('')
      create(false)
      setName('단갈피')
      return
    }
    let active = true
    setWaiting('저장한 기록 확인 중…')
    select(undefined)
    setRecords([])
    ;(async () => {
      const list = await drive.folders()
      if (!active) return
      setFolders(list)
      const preferred = folder ?? lastFolder()
      const id = list.find((f) => f.id === preferred)?.id ?? list[0]?.id
      if (!id) {
        create(true)
        return
      }
      if (folder !== id) {
        change({ drive, folder: id })
        return
      }
      lastFolder(id)
      const entries = await drive.records(id)
      if (active) setRecords(entries)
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
    <Modal
      title="다른 기기에서 이어 뜨기"
      close={() => {
        if (!waiting || !drive) {
          closed.current = true
          close()
        }
      }}
    >
      <div className="transfer">
        {!drive ? (
          <>
            <div className="transferHero">
              <Cloud size={25} />
              <b>내 Google Drive</b>
              <p>
                로그인 없이도 단갈피의 모든 뜨개 기능은 무료예요. 기기를 옮길 때만 개인 Drive를 연결하세요.
              </p>
            </div>
            {driveEnabled ? (
              <>
                <p>
                  자동 저장을 켜 둔 도안과 화면 설정은 같은 폴더에 다시 연결하면 동기화돼요. 처음에는 두
                  기능 모두 꺼져 있어요.
                </p>
                <button
                  className="primary"
                  disabled={!ready || !!waiting}
                  onClick={() =>
                    run('Google 연결 중…', async () => {
                      const next = await connect()
                      if (!closed.current) change({ drive: next })
                    })
                  }
                >
                  Google 계정으로 연결
                </button>
                <a className="link" href="./privacy.html" target="_blank" rel="noopener">
                  개인정보와 연결 해제 안내
                </a>
                {!ready && error && (
                  <button
                    className="soft"
                    onClick={() => {
                      setError('')
                      setRetry((n) => n + 1)
                    }}
                  >
                    다시 시도
                  </button>
                )}
              </>
            ) : (
              <p>Google 연결은 준비 중이에요. 지금은 백업 파일을 옮겨 다른 기기에서 열 수 있어요.</p>
            )}
            <button className="soft" disabled={!!waiting} onClick={backup}>
              로그인 없이 파일로 옮기기
            </button>
          </>
        ) : (
          <>
            <div className="spread">
              <b>{drive.email}</b>
              <button
                className="link"
                disabled={!!waiting}
                onClick={() => {
                  drive.disconnect()
                  change()
                  setMessage('이 기기의 도안과 Drive 파일은 남아 있어요.')
                  setError('')
                }}
              >
                연결 해제
              </button>
            </div>
            {folders.length > 0 && (
              <div className="row">
                <select
                  aria-label="Drive 저장 폴더"
                  disabled={!!waiting}
                  value={folder ?? ''}
                  onChange={(e) => {
                    create(false)
                    setMessage('')
                    setError('')
                    change({ drive, folder: e.target.value })
                  }}
                >
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      내 드라이브 / {f.name}
                    </option>
                  ))}
                </select>
                <button
                  className="ico"
                  aria-label="저장 폴더 만들기"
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
                  run('폴더 만드는 중…', async () => {
                    if (folders.some((f) => f.name === name.trim()))
                      throw Error('이미 있는 폴더 이름이에요.')
                    const f = await drive.createFolder(name)
                    setFolders([f, ...folders])
                    change({ drive, folder: f.id })
                    create(false)
                  })
                }}
              >
                <label>
                  내 드라이브에 새 폴더 만들기
                  <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
                </label>
                <small>단갈피에서 만든 비공개 폴더만 사용해요.</small>
                <button className="primary" disabled={!!waiting || !name.trim()}>
                  폴더 만들기
                </button>
                {!!folders.length && (
                  <button type="button" className="link" onClick={() => create(false)}>
                    취소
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
                          aria-label="화면 설정 동기화"
                          aria-checked={sync.settings}
                          onClick={() => sync.setSettings(!sync.settings)}
                        >
                          <span>
                            화면 설정 동기화
                            <small>
                              폴더에 저장된 글꼴 · 패널 위치 · 완료 확인 설정을 가져와요. 없으면 이 기기의
                              설정을 저장해요.
                            </small>
                          </span>
                          <i />
                        </button>
                        <button
                          role="switch"
                          aria-label="이 도안 자동 저장"
                          aria-checked={sync.enabled(book.id)}
                          onClick={() => sync.setBook(book, !sync.enabled(book.id))}
                        >
                          <span>
                            이 도안 자동 저장
                            <small>‘{book.title}’ 원본과 작업 기록을 저장하고 변경 시 갱신해요.</small>
                          </span>
                          <i />
                        </button>
                        {sync.temporary && <small>이 기기에서 선택을 기억할 수 없어요.</small>}
                        {sync.error ? (
                          <div className="spread">
                            <small role="alert" className="danger">
                              {sync.error}
                            </small>
                            <button className="link" onClick={() => sync.retry()}>
                              다시 시도
                            </button>
                          </div>
                        ) : (
                          sync.status && <small role="status">{sync.status}</small>
                        )}
                      </div>
                    )}
                    <div className="transferHero">
                      <b>
                        {book.title} · {rowProgress(book).done}단 완료
                      </b>
                      <p>
                        {sync?.enabled(book.id)
                          ? '이 기기의 자동 저장본은 하나만 유지돼요. 지금 기록을 따로 남기려면 아래 버튼을 누르세요.'
                          : '원본과 작업 기록을 별도로 저장해요. 다른 기기에서 같은 폴더를 열어 불러오세요.'}
                      </p>
                      <button
                        className="primary"
                        disabled={
                          !!waiting ||
                          !!(sync?.pending && sync?.enabled(book.id) && !sync?.error && navigator.onLine)
                        }
                        onClick={() =>
                          run('Drive에 저장 중…', async () => {
                            const entry = await drive.send(folder, book)
                            setRecords([entry, ...records])
                            select(undefined)
                            setMessage('현재 기록을 따로 저장했어요.')
                          })
                        }
                      >
                        <CloudUpload size={18} />
                        {sync?.enabled(book.id) ? '별도 사본 저장' : '현재 도안 Drive에 저장'}
                      </button>
                    </div>
                  </>
                )}
                <div className="spread">
                  <b>저장한 기록</b>
                  <button
                    className="ico"
                    aria-label="Drive 새로고침"
                    disabled={!!waiting}
                    onClick={() => {
                      setError('')
                      setMessage('')
                      sync?.retry()
                      setRetry((n) => n + 1)
                    }}
                  >
                    <RefreshCw size={17} />
                  </button>
                </div>
                {choice && folder ? (
                  <div className="transferHero">
                    <b>{choice.name.replace(/\.dangalpi\.json$/, '')}</b>
                    <small>
                      {new Date(choice.modifiedTime).toLocaleString('ko-KR')} · {choice.appProperties.done}
                      단 완료
                    </small>
                    기존 도안을 유지하고 이 기기에 사본을 추가해요.
                    {sync && (
                      <div className="syncOptions">
                        <button
                          role="switch"
                          aria-label="새 사본도 자동 저장"
                          aria-checked={saveCopy}
                          disabled={!!waiting}
                          onClick={() => setSaveCopy(!saveCopy)}
                        >
                          <span>새 사본도 자동 저장</span>
                          <i />
                        </button>
                      </div>
                    )}
                    <button
                      className="primary"
                      disabled={!!waiting}
                      onClick={() =>
                        run('도안 확인 중…', async () => {
                          const result = await drive.receive(folder, choice.id)
                          await activate(result.book, result.blob)
                          if (saveCopy) sync?.setBook(result.book, true)
                        })
                      }
                    >
                      사본으로 열기
                    </button>
                    <button className="link" disabled={!!waiting} onClick={() => select(undefined)}>
                      취소
                    </button>
                  </div>
                ) : (
                  <div className="remoteList">
                    {!waiting && !error && !records.length && <small>아직 저장한 기록이 없어요.</small>}
                    {records.map((r) => (
                      <button
                        key={r.id}
                        className="libraryItem"
                        disabled={!!waiting}
                        onClick={() => {
                          setMessage('')
                          setError('')
                          setSaveCopy(false)
                          select(r.id)
                        }}
                      >
                        <CloudDownload size={18} />
                        <span>
                          <b>{r.name.replace(/\.dangalpi\.json$/, '')}</b>
                          <small>
                            {new Date(r.modifiedTime).toLocaleString('ko-KR')} · {r.appProperties.done}단
                            완료
                          </small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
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
    </Modal>
  )
}
