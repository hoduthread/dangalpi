import {
  ArrowLeftRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Cloud,
  Download,
  FileText,
  FolderOpen,
  HardDrive,
  ImagePlus,
  PanelLeft,
  PanelRight,
  Pencil,
  Settings,
  Plus,
  Text,
  Trash2,
  Upload,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { RegionEditor, TextEditor } from './Editors'
import { FontPicker } from './FontPicker'
import { getFont, fontStyle } from './fonts'
import './fonts.css'
import { CounterEditor } from './Counters'
import { WorkLog, LogButton } from './WorkLog'
import { RegionPreview, RowFinder } from './RowFinder'
import { pauseTimer } from './workTime'
import { sectionChanged, track } from './log'
import {
  countAt,
  current,
  limit,
  makeBook,
  move,
  movePiece,
  openEnd,
  region,
  removeBookmark,
  rowProgress,
  step,
  stitchesAfterStep,
  type Book,
} from './model'
import { advanceLabel, Progress, TextReader, WorkManager } from './Progress'
import { Reader, type Tool } from './Reader'
import { DrivePanel } from './DrivePanel'
import { useDriveSync, type Connection } from './useDriveSync'
import { ScreenTools } from './ScreenTools'
import { inspect } from './render'
import { demo } from './sample'
import {
  backup,
  checkBook,
  clearJournal,
  digest,
  find,
  journal,
  library,
  migrate,
  readAdvanceCheck,
  readAppFont,
  readPanelLeft,
  remove,
  restore,
  save,
  saveAdvanceCheck,
  saveAppFont,
  savePanelLeft,
  start,
  type AdvanceCheck,
  type Legacy,
} from './storage'
import './style.css'
import { Modal, type Dialog, type Edit } from './ui'
const format = { pdf: 'PDF', image: '사진', text: '글 도안', demo: '예시' }
const accept = '.pdf,.png,.jpg,.jpeg,application/pdf,image/jpeg,image/png'
const readable = (e: unknown) => (e instanceof Error ? e.message : '다시 시도하세요.')
const output = createRoot(document.getElementById('root')!)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker
    .register('./sw.js')
    .catch(() => console.warn('오프라인 저장을 시작하지 못했습니다.'))

function App({ initial }: { initial: Book }) {
  const [b, set] = useState(initial),
    latest = useRef(b)
  const [dialog, show] = useState<Dialog>(),
    [tool, setTool] = useState<Tool>('pan')
  const [editorLeft, setEditorLeft] = useState(true)
  const [editView, setEditView] = useState({ page: 0, zoom: 100, contrast: false })
  const [advanceCheck, setAdvanceCheck] = useState(readAdvanceCheck)
  const [font, setFont] = useState(readAppFont)
  const [panelLeft, setPanelLeft] = useState(readPanelLeft)
  const [locked, setLocked] = useState(false)
  const workspace = useRef<HTMLElement>(null)
  const [busy, wait] = useState(''),
    [toast, say] = useState(''),
    [error, fail] = useState(''),
    [saving, pending] = useState(false)
  const [connection, connectDrive] = useState<Connection>()
  const [search, setSearch] = useState('')
  const [folder, setFolder] = useState('')
  const [books, list] = useState<Book[]>([]),
    [legacy, loadLegacy] = useState<Legacy>()
  const folders = Array.from(
    new Set(books.map((book) => book.folder).filter((name): name is string => !!name)),
  ).sort()

  const [follow, scroll] = useState(0),
    [pinJump, jumpPin] = useState(0)
  const timer = useRef(0),
    serial = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null),
    backupInput = useRef<HTMLInputElement>(null)
  const r = current(b),
    p = b.pieces[b.active]
  const editing = dialog?.name === 'region' ? dialog.draft : dialog?.name === 'tasks' ? r : undefined
  const left = editing ? editorLeft : panelLeft
  // Reader navigation while editing should not overwrite the saved reading position.
  const readerBook = editing ? { ...b, ...editView, focus: false } : b
  const editReader: Edit = (change) => {
    const view = { ...readerBook }
    change(view)
    setEditView({ page: view.page, zoom: view.zoom, contrast: view.contrast })
  }
  const notice = useCallback((s: string) => {
    say(s)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), 3400)
  }, [])
  const expireDrive = useCallback(() => {
    connectDrive(undefined)
    notice('Drive 연결이 만료됐어요. 기기에 계속 저장해요. 다시 연결하면 동기화돼요.')
  }, [notice])
  useEffect(() => {
    if (!connection) return
    const timer = window.setTimeout(expireDrive, Math.max(0, connection.drive.expires - Date.now()))
    return () => window.clearTimeout(timer)
  }, [connection, expireDrive])
  const sync = useDriveSync(connection, {
    preferences: { font, side: panelLeft ? 'left' : 'right', confirm: advanceCheck },
    expired: expireDrive,
    apply: (remote) => {
      try {
        if (remote.font && remote.font !== font) {
          setFont(remote.font)
          saveAppFont(remote.font)
        }
        if (remote.side && (remote.side === 'left') !== panelLeft) {
          setPanelLeft(remote.side === 'left')
          savePanelLeft(remote.side === 'left')
        }
        if (remote.confirm && remote.confirm !== advanceCheck) {
          setAdvanceCheck(remote.confirm)
          saveAdvanceCheck(remote.confirm)
        }
      } catch {
        notice('기기 공간이 부족해 화면 설정을 저장하지 못했어요.')
      }
    },
  })
  function toggleLock() {
    if (!locked) {
      workspace.current?.querySelector('.progressPane')?.scrollTo(0, 0)
      changeTool('pan')
    }
    setLocked(!locked)
    notice(locked ? '도안 잠금을 풀었어요.' : '도안을 잠갔어요. 단 완료와 되돌리기는 계속 쓸 수 있어요.')
  }
  useEffect(() => {
    if (!locked) return
    const view = workspace.current!
    const block = (e: WheelEvent) => e.preventDefault()
    view.addEventListener('wheel', block, { passive: false })
    return () => view.removeEventListener('wheel', block)
  }, [locked])
  function close() {
    if (editing) setTool('pan')
    show(undefined)
  }
  function swapLayout() {
    if (editing) {
      setEditorLeft(!editorLeft)
      return
    }
    changePanelSide(!panelLeft)
  }
  function changePanelSide(nextLeft: boolean) {
    setPanelLeft(nextLeft)
    sync?.change({ side: nextLeft ? 'left' : 'right' })
    try {
      savePanelLeft(nextLeft)
    } catch {
      notice('저장 공간을 사용할 수 없어 이번에만 배치가 바뀌어요.')
    }
  }
  function open(d: Dialog) {
    if (d.name === 'region' || d.name === 'tasks') {
      if (!editing) {
        const section = d.name === 'region' ? d.draft : r!
        setEditView({ page: section.page, zoom: b.zoom, contrast: b.contrast })
        setEditorLeft(true)
      }
      setTool('pan')
    }
    if (d.name === 'text') expandedText.current = dialog?.name !== 'add'
    if (d.name === 'library') {
      setSearch('')
      setFolder('')
    }
    if (d.name === 'library' || d.name === 'folder')
      library()
        .then(list)
        .catch(() => notice('도안 목록을 열지 못했습니다.'))
    show(d)
  }
  function replace(next: Book) {
    latest.current = next
    set(next)
  }
  const edit: Edit = (change) => {
    const copy = structuredClone(latest.current)
    change(copy)
    copy.updated = Date.now()
    replace(copy)
    const key = ++serial.current
    pending(true)
    journal(copy)
    save(copy)
      .then(() => {
        sync?.edited(copy)
        if (key === serial.current) {
          clearJournal()
          fail('')
        }
      })
      .catch(() => fail('저장 실패 · 기기 공간을 확인하고 백업하세요.'))
      .finally(() => {
        if (key === serial.current) pending(false)
      })
  }
  async function activate(next: Book, file?: Blob, deleted = false) {
    const prev = latest.current
    if (!deleted && prev.id !== next.id && prev.workTime?.since !== undefined) {
      const paused = structuredClone(prev)
      pauseTimer(paused)
      await save(paused)
      sync?.edited(paused)
      replace(paused)
    }
    const updated = { ...next, updated: Date.now() }
    await save(updated, file)
    serial.current++
    clearJournal()
    pending(false)
    fail('')
    replace(updated)
    setTool('pan')
    close()
    scroll(0)
    jumpPin(0)
  }
  async function run(label: string, action: () => Promise<void>) {
    if (busy) return
    wait(label)
    try {
      await action()
    } catch (e) {
      notice(readable(e))
    } finally {
      wait('')
    }
  }
  async function upload(f: File, old?: NonNullable<Legacy['pdfs']>[number]) {
    await run('도안을 여는 중…', async () => {
      const pdf = /\.pdf$/i.test(f.name)
      if (!pdf && !/\.(png|jpe?g)$/i.test(f.name)) throw Error('PDF, JPG, PNG 파일을 선택하세요.')
      const id = await digest(f)
      if (old && id !== old.hash) throw Error('기존 기록과 파일 내용이 달라요. 같은 원본을 선택하세요.')
      const prior = await find(id)
      if (prior && !old) {
        await activate(prior)
        notice('저장된 도안을 이어서 열었어요.')
        return
      }
      const pages = await inspect(f, pdf).catch(() => {
        throw Error('파일을 열 수 없어요. 형식이나 암호 보호 여부를 확인하세요.')
      })
      const next = old
        ? migrate(old)
        : makeBook(id, f.name.replace(/\.[^.]+$/, '') || '새 도안', pdf ? 'pdf' : 'image', f.name, pages)
      if (next.pages !== pages) throw Error('원본 쪽 수가 기록과 달라요.')
      await activate(next, f)
    })
  }
  function restoreFile(f: File) {
    run('백업을 읽는 중…', async () => {
      if (f.name.toLowerCase().endsWith('.json')) {
        const data: Legacy = JSON.parse(await f.text())
        if (
          data.version !== 1 ||
          !Array.isArray(data.projects) ||
          !data.projects.every((v) => typeof v.title === 'string') ||
          (data.pdfs && !data.pdfs.every((v) => typeof v.path === 'string'))
        )
          throw Error('기존 앱의 projects.json 파일을 선택하세요.')
        loadLegacy(data)
        open({ name: 'legacy' })
        return
      }
      const { book, blob } = await restore(f)
      if (blob && (await inspect(blob, book.kind === 'pdf')) !== book.pages)
        throw Error('백업 안의 원본을 확인하세요.')
      await activate(book, blob)
      notice('기존 도안을 덮어쓰지 않고 사본으로 복원했어요.')
    })
  }
  function changeTool(t: Tool) {
    setTool(t)
  }
  function select() {
    close()
    setTool('select')
    edit((v) => {
      v.focus = false
    })
  }
  function applyStep(action: 1 | 0 | -1) {
    edit((v) => {
      const label = action === 1 ? advanceLabel(v)! : action === 0 ? '구간 종료' : '되돌림'
      track(
        v,
        label,
        () => {
          if (v.kind === 'text') movePiece(v.pieces[v.active], action === 1)
          else move(v, action)
        },
        action === 1,
      )
    })
  }
  function advance(action: 1 | 0 | -1, keyboard = false) {
    if (action === 1) {
      if (!advanceLabel(b)) return
      if (advanceCheck === 'always' || (keyboard && advanceCheck === 'space')) {
        open({ name: 'advance', keyboard })
        return
      }
    }
    applyStep(action)
  }
  useEffect(() => {
    if (dialog?.name !== 'advance') return
    const cancel = () => show((active) => (active === dialog ? undefined : active))
    const timeout = dialog.keyboard ? window.setTimeout(cancel, 8000) : undefined
    window.addEventListener('blur', cancel)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('blur', cancel)
    }
  }, [dialog])
  function go() {
    if (r) edit((v) => (v.page = r.page))
    scroll((n) => n + 1)
  }
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      const modified = e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing
      if (dialog?.name === 'advance') {
        // Only a fresh key press may activate the focused dialog button.
        if ((e.key === ' ' || e.key === 'Enter') && (e.repeat || modified)) e.preventDefault()
        return
      }
      if (
        dialog ||
        busy ||
        modified ||
        e.defaultPrevented ||
        (e.target as HTMLElement)?.isContentEditable ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as Element)?.tagName)
      )
        return
      if (e.key === ' ' || e.key === 'Backspace') {
        e.preventDefault()
        if (!e.repeat) advance(e.key === ' ' ? 1 : -1, true)
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  })
  const props = { b, edit, open, notice }
  const panel = {
    ...props,
    locked,
    advance,
    select: () => select(),
    go,
  }
  const add = () => open({ name: 'add' })
  const libraryOpen = () => open({ name: 'library' })
  function popup(title: string, children: ReactNode) {
    return (
      <Modal title={title} close={close}>
        {children}
      </Modal>
    )
  }
  function dialogUI(d: Dialog): ReactNode {
    switch (d.name) {
      case 'completed': {
        const region = b.regions[d.index]
        return (
          <Modal title={region.title} close={close} wide>
            <p>
              {region.page + 1}쪽 · {region.done}단 완료
            </p>
            <RegionPreview b={b} r={region} whole />
            <small>원문을 누르면 확대할 수 있어요.</small>
          </Modal>
        )
      }
      case 'manage':
        return (
          <WorkManager
            {...panel}
            close={close}
            reference={() => {
              close()
              changeTool('reference')
              if (b.focus)
                edit((v) => {
                  v.focus = false
                })
            }}
          />
        )
      case 'finder':
        return (
          <RowFinder
            {...props}
            close={close}
            follow={() => {
              changeTool('pan')
              scroll((n) => n + 1)
            }}
          />
        )
      case 'counter':
        return <CounterEditor b={b} edit={edit} id={d.id} close={close} />
      case 'log':
        return (
          <WorkLog
            b={b}
            edit={edit}
            close={close}
            restored={() => {
              close()
              changeTool('pan')
              scroll((n) => n + 1)
              notice('선택한 시점의 진행 상태로 돌아왔어요.')
            }}
          />
        )
      case 'advance': {
        const stitches = stitchesAfterStep(b)
        return popup(
          '단 완료 확인',
          <>
            <div className="advanceSummary">
              <span>{p?.name ?? r?.title}</span>
              <strong>{advanceLabel(b)}</strong>
              {stitches !== null ? (
                <b className="advanceStitches">완료 후 예상 {stitches}코</b>
              ) : (
                <span>{r && !r.initial ? '시작 코 수 미설정' : '코 수를 직접 확인하세요.'}</span>
              )}
              {d.keyboard && <span>8초 안에 스페이스바를 한 번 더 누르세요.</span>}
            </div>
            <footer className="advanceChoices">
              <button className="soft" onClick={close}>
                취소 {d.keyboard && <kbd aria-hidden="true">Esc</kbd>}
              </button>
              <button
                className="primary"
                data-initial-focus
                onClick={() => {
                  close()
                  applyStep(1)
                }}
              >
                완료 {d.keyboard && <kbd aria-hidden="true">Space</kbd>}
              </button>
            </footer>
          </>,
        )
      }
      case 'add':
        return popup(
          '도안 추가',
          <>
            <button className="fileDrop" onClick={() => fileInput.current?.click()}>
              <ImagePlus size={34} />
              <b>PDF 또는 사진 열기</b>
              <span>파일을 선택하거나 여기에 끌어다 놓으세요.</span>
              <small>PDF · JPG · PNG</small>
            </button>
            <button className="menuItem" onClick={() => open({ name: 'text' })}>
              <Text />
              <b>글 도안 입력</b>
              <ChevronRight />
            </button>
            <button className="menuItem" onClick={() => open({ name: 'backup' })}>
              <Upload />
              <b>백업에서 가져오기</b>
              <ChevronRight />
            </button>
            <p>
              <HardDrive /> 도안과 기록은 기본적으로 이 브라우저에 저장됩니다.
            </p>
          </>,
        )
      case 'drive':
        return (
          <DrivePanel
            book={b}
            connection={connection}
            sync={sync}
            change={connectDrive}
            activate={activate}
            close={close}
            backup={() => open({ name: 'backup' })}
          />
        )
      case 'folder':
        return popup(
          '폴더 이동',
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get('folder') || '').trim()
              edit((v) => {
                if (name) v.folder = name
                else delete v.folder
              })
              close()
            }}
          >
            <label>
              폴더 이름
              <input
                name="folder"
                maxLength={60}
                list="folderNames"
                defaultValue={b.folder ?? ''}
                placeholder="예: 스웨터"
              />
            </label>
            <datalist id="folderNames">
              {folders.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <small>
              기존 이름을 고르거나 새로 입력하세요. 비우면 폴더에서 꺼내요. 이 분류는 도안과 함께 백업돼요.
            </small>
            <button className="primary">저장</button>
          </form>,
        )
      case 'library':
        return popup(
          '내 도안',
          <>
            <button className="primary" onClick={add}>
              <Plus />
              도안 추가
            </button>
            <button className="soft" onClick={() => open({ name: 'drive' })}>
              <Cloud size={18} />
              다른 기기에서 이어 뜨기
            </button>
            <div className="librarySearch">
              <input
                type="search"
                aria-label="도안 검색"
                placeholder="도안 이름 검색"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {!!folders.length && (
                <select aria-label="폴더 선택" value={folder} onChange={(e) => setFolder(e.target.value)}>
                  <option value="">전체 폴더</option>
                  {folders.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              )}
            </div>
            <div className="localList">
              {books
                .filter(
                  (v) =>
                    (!folder || v.folder === folder) &&
                    v.title.toLowerCase().includes(search.trim().toLowerCase()),
                )
                .map((v) => (
                  <button
                    key={v.id}
                    className={'libraryItem ' + (v.id === b.id ? 'selected' : '')}
                    onClick={() => run('도안을 여는 중…', () => activate(v))}
                  >
                    {v.kind === 'image' ? <ImagePlus /> : v.kind === 'text' ? <Text /> : <FileText />}
                    <span>
                      <b>{v.title}</b>
                      <small>
                        {v.folder && v.folder + ' · '}
                        {format[v.kind]} ·{' '}
                        {v.kind === 'text' ? v.pieces[v.active].name : v.page + 1 + ' / ' + v.pages + '쪽'}{' '}
                        · 누적 {rowProgress(v).done}단 완료
                      </small>
                    </span>
                    {v.id === b.id ? <Check /> : <ChevronRight />}
                  </button>
                ))}
              <small>일치하는 도안이 없어요.</small>
            </div>
            <button className="soft" onClick={() => open({ name: 'backup' })}>
              백업 및 복원
            </button>
          </>,
        )
      case 'fonts':
        return (
          <FontPicker
            current={font}
            close={() => open({ name: 'settings' })}
            choose={(value) => {
              setFont(value)
              sync?.change({ font: value })
              try {
                saveAppFont(value)
              } catch {
                notice('저장 공간을 사용할 수 없어 이번에만 적용돼요.')
              }
              open({ name: 'settings' })
            }}
          />
        )
      case 'settings':
        return popup(
          '화면 설정',
          <>
            <small>이 브라우저의 모든 도안에 적용돼요.</small>
            <button
              className="fontChoice spread"
              aria-label="화면 글꼴"
              aria-haspopup="dialog"
              onClick={() => open({ name: 'fonts' })}
            >
              화면 글꼴
              <span>
                {getFont(font).label} <ChevronRight size={16} />
              </span>
            </button>

            <div className="panelPosition">
              <span>작업 패널 위치</span>
              <div className="typeChoice" role="group" aria-label="작업 패널 위치">
                <button aria-pressed={panelLeft} onClick={() => changePanelSide(true)}>
                  <PanelLeft size={17} /> 왼쪽
                </button>
                <button aria-pressed={!panelLeft} onClick={() => changePanelSide(false)}>
                  <PanelRight size={17} /> 오른쪽
                </button>
              </div>
            </div>
            <label>
              단 완료 확인
              <select
                value={advanceCheck}
                onChange={(e) => {
                  const mode = e.target.value as AdvanceCheck
                  setAdvanceCheck(mode)
                  sync?.change({ confirm: mode })
                  try {
                    saveAdvanceCheck(mode)
                  } catch {
                    notice('저장 공간을 사용할 수 없어 이번에만 적용돼요.')
                  }
                }}
              >
                <option value="space">스페이스바로 넘길 때만 확인</option>
                <option value="always">버튼을 눌러도 항상 확인</option>
                <option value="off">확인 없이 바로 완료</option>
              </select>
            </label>

            <button className="fontChoice spread" onClick={() => open({ name: 'drive' })}>
              다른 기기에서 이어 뜨기
              <span>
                <Cloud size={17} />
                {sync?.error
                  ? '저장 확인'
                  : sync?.pending
                    ? '동기화 중'
                    : sync?.enabled(b.id)
                      ? '자동 저장 켜짐'
                      : connection
                        ? '연결됨'
                        : '선택'}{' '}
                <ChevronRight size={16} />
              </span>
            </button>
            <button className="settingsHelp" onClick={() => open({ name: 'help' })}>
              <CircleHelp size={18} /> 단갈피 사용법 <ChevronRight size={16} />
            </button>
            <a className="link" href="./privacy.html" target="_blank" rel="noopener">
              개인정보 처리 안내
            </a>
          </>,
        )
      case 'pattern':
        return popup(
          '도안 관리',
          <>
            <p className="info">
              {b.title} · {format[b.kind]}
            </p>
            {p &&
              b.pieces.map((part, i) => (
                <button
                  key={i}
                  className="menuItem"
                  onClick={() => {
                    edit((v) => (v.active = i))
                    close()
                  }}
                >
                  {part.name}
                  {i === b.active && <Check />}
                </button>
              ))}
            {p && (
              <button className="menuItem" onClick={() => open({ name: 'text' })}>
                <Plus />
                부위 추가
              </button>
            )}
            <button className="menuItem" onClick={() => open({ name: 'folder' })}>
              <FolderOpen />
              폴더 이동{b.folder && ' · ' + b.folder}
            </button>
            <button className="menuItem" onClick={() => open({ name: 'rename' })}>
              <Pencil />
              이름 변경
            </button>
            <button className="menuItem" onClick={() => open({ name: 'note' })}>
              <BookOpen />
              메모
            </button>
            <button className="menuItem" onClick={() => open({ name: 'backup' })}>
              <Download />
              백업 및 복원
            </button>
            <button className="menuItem danger" onClick={() => open({ name: 'delete' })}>
              <Trash2 />이 도안 삭제
            </button>
          </>,
        )
      case 'rename':
        return popup(
          '도안 이름 변경',
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const title = String(new FormData(e.currentTarget).get('title')).trim()
              if (title) {
                edit((v) => (v.title = title))
                close()
              }
            }}
          >
            <input name="title" required defaultValue={b.title} />
            <button className="primary">저장</button>
          </form>,
        )
      case 'delete':
        return popup(
          '도안을 삭제할까요?',
          <>
            <p>
              “{b.title}”의 저장된 사본, 진행 기록, 필기가 이 브라우저에서 삭제됩니다. 기기의 원본 파일은
              유지됩니다.
            </p>
            <footer>
              <button onClick={close}>취소</button>
              <button
                className="primary"
                onClick={() =>
                  run('도안을 정리하는 중…', async () => {
                    const other = (await library()).find((v) => v.id !== b.id)
                    await remove(b.id)
                    if (sync?.enabled(b.id)) sync.setBook(b, false)
                    await activate(other || demo(), undefined, true)
                  })
                }
              >
                삭제
              </button>
            </footer>
          </>,
        )
      case 'backup':
        return popup(
          '백업 및 복원',
          <>
            <p>
              현재 도안 한 개와 작업 로그, 진행 기록, 메모, 필기를 로그인 없이 파일로 저장합니다. 다른
              기기에서는 이 파일을 불러오세요.
            </p>
            <button className="primary" onClick={() => run('백업 만드는 중…', () => backup(b))}>
              <Download />
              현재 도안 백업
            </button>
            <button className="soft" onClick={() => backupInput.current?.click()}>
              <Upload />
              백업 불러오기
            </button>
            <p>
              웹 백업(.knit.zip) 또는 Windows 앱의 projects.json을 선택하세요. 기존 앱 도안은 원본 PDF나
              사진도 필요합니다.
            </p>
          </>,
        )
      case 'legacy':
        return popup(
          'Windows 기록 가져오기',
          <>
            <p>가져올 작품을 고르세요. 파일 도안은 원본을 선택하면 내용이 일치하는지 확인합니다.</p>
            {legacy?.pdfs?.map((v, i) => (
              <label key={i} className="menuItem">
                {v.path.split(/[\\/]/).at(-1)}
                <input
                  type="file"
                  accept={accept}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) upload(f, v)
                    e.target.value = ''
                  }}
                />
              </label>
            ))}
            {legacy?.projects.map((v, i) => (
              <button
                key={i}
                className="menuItem"
                onClick={() =>
                  run('기록 확인 중…', async () => {
                    const next = {
                      ...makeBook(crypto.randomUUID(), v.title, 'text'),
                      pieces: v.pieces,
                      active: v.active,
                    }
                    checkBook(next)
                    await activate(next)
                  })
                }
              >
                {v.title} · 글 도안
                <ChevronRight />
              </button>
            ))}
          </>,
        )
      case 'text':
        return (
          <TextEditor
            append={!!p && expandedText.current}
            close={close}
            save={(title, piece) => {
              if (p && expandedText.current) {
                edit((v) => (v.active = v.pieces.push(piece) - 1))
                close()
              } else
                run('도안 저장 중…', () =>
                  activate({ ...makeBook(crypto.randomUUID(), title.trim(), 'text'), pieces: [piece] }),
                )
            }}
          />
        )
      case 'region':
      case 'tasks': {
        const index = d.name === 'region' ? d.index : b.index
        const draft = d.name === 'region' ? d.draft : r!
        return (
          <RegionEditor
            startNow={index < 0 && b.index === b.regions.length}
            initial={draft}
            preview={d.name === 'region' ? d.preview : undefined}
            bands={d.name === 'region' ? d.bands : undefined}
            index={index}
            tasks={d.name === 'tasks'}
            completed={index >= 0 && index < b.index}
            close={close}
            save={(value) => {
              edit((v) => {
                if (index < 0) v.regions.push(value)
                else {
                  const prev = v.regions[index]
                  if (
                    prev.mode !== value.mode ||
                    prev.first !== value.first ||
                    prev.rows !== value.rows ||
                    prev.times !== value.times
                  )
                    sectionChanged(v, index)
                  v.regions[index] = value
                }
                if (v.index === (index < 0 ? v.regions.length - 1 : index)) v.page = value.page
              })
              close()
              scroll((i) => i + 1)
            }}
            redrawing={tool === 'select'}
            redraw={() => setTool(tool === 'select' ? 'pan' : 'select')}
            erase={
              index < 0
                ? undefined
                : () => {
                    edit((v) => {
                      v.regions.splice(index, 1)
                      sectionChanged(v, index, true)
                      if (index < v.index) v.index--
                      v.page = current(v)?.page ?? v.page
                      v.focus = false
                    })
                    close()
                  }
            }
          />
        )
      }
      case 'note':
        return popup(
          '메모',
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              edit((v) => {
                const memo = String(data.get('memo'))
                if (p) v.pieces[v.active].notes = memo
                else v.note = memo
                if (r) {
                  const n = String(data.get('note'))
                  if (n) current(v)!.notes[r.done] = n
                  else delete current(v)!.notes[r.done]
                }
              })
              close()
            }}
          >
            {r && (
              <label>
                {r.title} · {r.first + r.done}단 메모
                <textarea
                  rows={3}
                  name="note"
                  placeholder="이 단에서 확인할 내용"
                  defaultValue={r.notes[r.done]}
                />
              </label>
            )}
            <label>
              {p ? '부위' : '작품'} 메모
              <textarea
                rows={5}
                name="memo"
                defaultValue={p ? p.notes : b.note}
                placeholder="사용하는 실, 바늘, 사이즈 등"
              />
            </label>
            <button className="primary">저장</button>
          </form>,
        )
      case 'measure':
      case 'jump': {
        const measure = d.name === 'measure',
          n = measure ? countAt(p, p.completed_rows) : r!.first + r!.done
        return popup(
          measure ? '실측 코 수' : '현재 단으로 이동',
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const x = Number(new FormData(e.currentTarget).get('value'))
              edit((v) =>
                track(v, measure ? '코 수 실측' : '단수 변경', () => {
                  if (measure) {
                    const t = v.pieces[v.active]
                    t.corrections = t.corrections.filter((c) => c.step !== step(t))
                    t.corrections.push({
                      step: step(t),
                      row: t.completed_rows,
                      manual: t.manual_done,
                      count: x,
                    })
                  } else {
                    current(v)!.done = x - r!.first
                    v.page = r!.page
                  }
                }),
              )
              close()
              scroll((i) => i + 1)
            }}
          >
            <p>
              {measure
                ? p.setup_done
                  ? '지금까지 뜬 코 수를 기준으로 다시 계산합니다.'
                  : '먼저 코잡기를 완료하세요.'
                : '이 단 직전까지 완료한 것으로 기록합니다. 단별 작업과 예상 코 수도 함께 바뀝니다.'}
            </p>
            <label>
              {measure ? '현재 코 수' : '뜨고 있는 단'}
              <input
                name="value"
                type="number"
                inputMode="numeric"
                required
                defaultValue={n ?? ''}
                min={measure ? 1 : r!.first}
                max={measure ? 99999 : openEnd(r!) ? 999999 : r!.first + limit(r!) - 1}
              />
            </label>
            <button className="primary" disabled={measure && !p.setup_done}>
              적용
            </button>
            {!measure && (
              <button type="button" className="soft" onClick={() => open({ name: 'finder' })}>
                코 수로 단 찾기
              </button>
            )}
          </form>,
        )
      }
      case 'guide':
        return popup(
          '책갈피',
          <>
            <button
              className="primary"
              onClick={() => {
                edit((v) => {
                  v.page = v.pin!.page
                  v.focus = false
                })
                close()
                jumpPin((i) => i + 1)
              }}
            >
              {b.pin!.page + 1}쪽으로 이동
            </button>
            <button
              className="soft"
              onClick={() =>
                open({
                  name: 'region',
                  index: -1,
                  draft: region(b.pin!.page, b.pin!.rect, '책갈피 구간', 1, 1),
                })
              }
            >
              이 위치로 구간 만들기
            </button>
            <button
              className="danger"
              onClick={() => {
                edit(removeBookmark)
                changeTool('pan')
                close()
              }}
            >
              책갈피 지우기
            </button>
          </>,
        )
      case 'help':
        return popup(
          '단갈피 사용법',
          <>
            <h3>도안 열기</h3>
            <p>
              내 도안에서 작업을 이어가거나 PDF·사진·글을 추가하세요. 사진은 햇빛 아이콘으로 대비를 높일 수
              있습니다.
            </p>
            <h3>화면 설정</h3>
            <p>
              상단 톱니바퀴에서 화면 글꼴과 단 완료 확인 방식을 바꿀 수 있어요. 도안과 작업 패널이 나란히
              보이면 작업 패널 위치도 고를 수 있어요. 이 설정은 같은 브라우저의 모든 도안에 적용됩니다.
              PDF와 사진 속 글자는 그대로예요.
            </p>
            <h3>작업 관리</h3>
            <p>
              구간이나 부위 목록, 메모, 단별 작업, 카운터는 작업 관리에서 열 수 있어요. 첫 구간은 구간
              지정으로 만들고, 다음부터는 작업 패널의 ＋ 구간 추가를 누르세요. 완료 구간을 펼치고 이름을
              누르면 진행 위치를 바꾸지 않고 원문을 볼 수 있어요.
            </p>
            <h3>구간과 집중 모드</h3>
            <p>
              구간을 편집하면서 도안을 확대하거나 다른 쪽을 볼 수 있어요. 대상 모양의 구간 위치 버튼을
              누르면 편집 중인 구간으로 돌아옵니다. 좁은 화면에서는 편집 패널을 접어도 입력한 내용이
              유지돼요.
            </p>
            <p>
              단수 지정은 같은 영역을 보면서 정해진 단수만큼 뜹니다. 길이 도달은 목표 길이를 선택해서 적고,
              직접 잰 뒤 구간 종료를 누르세요. 평면뜨기라면 첫 단의 면을 지정하면 겉면과 안면이 번갈아
              표시됩니다.
            </p>
            <p>
              구간 반복은 도안의 반복할 줄을 한 번만 선택하고 반복 횟수를 입력하세요. 두 줄을 총 9회 뜨면
              18단입니다. ‘코 수가 달라져요’를 켜고 첫 작업 단과 간격, 한 번에 늘리거나 줄일 전체 코 수를
              정하세요. 예를 들어 1단부터 4단마다 2코씩 늘리면 1단, 5단, 9단, 13단 순서로 표시됩니다. 차트는
              숫자 칸을 빼고 아래에서 위로 읽습니다. 집중 모드에서는 1줄, 3줄, 5줄, 전체를 선택할 수
              있습니다.
            </p>
            <h3>화면 켜짐 유지와 도안 잠금</h3>
            <p>
              전구를 누르면 도안을 보는 동안 화면이 꺼지지 않게 요청해요. 노란색이면 작동 중이에요. 다른
              탭에서 돌아오면 다시 요청합니다.
            </p>
            <p>
              자물쇠를 누르면 확대, 이동, 필기와 편집이 잠겨요. 단 완료와 되돌리기는 그대로 사용할 수
              있어요. 자물쇠를 다시 누르면 잠금이 풀립니다.
            </p>
            <h3>책갈피와 필기</h3>
            <p>
              형광펜은 시작한 줄을 따라 좌우로 긋습니다. 짧게 누르면 한 곳만 칠해져요. −와 ＋로 높이를
              조절하고 숫자를 누르면 1줄로 돌아갑니다.
            </p>
            <p>
              손 도구로 도안을 드래그하고 두 손가락으로 확대하세요. 책갈피 도구를 선택하고 읽던 줄을 누르면
              초록줄이 생깁니다. 책갈피 도구를 다시 선택하면 다른 줄로 옮기거나 지울 수 있어요.
            </p>
            <p>
              체크는 다시 누르면 지워져요. 코 마커로 멈춘 코를, 작업 관리의 참고 고정으로 범례를 표시하세요.
            </p>
            <h3>코 수로 단 찾기</h3>
            <p>
              PDF나 사진에서 시작 코 수와 늘림·줄임을 설정했다면 작업 관리에서 코 수로 단 찾기를 누르세요.
              한 단을 마친 뒤 직접 센 코 수를 입력하면 맞는 위치와 다음에 뜰 원문을 볼 수 있어요. 편물과
              비교한 다음 복원하거나 위치를 변경하세요.
            </p>
            <h3>독립 카운터</h3>
            <p>
              작업 관리의 카운터 탭에서 ＋를 누르고 이름과 단위(단·코·회)를 정하세요. ＋와 −로 따로 세고,
              이름이나 숫자를 누르면 수정하거나 초기화할 수 있어요. 작업 화면에는 하나만 표시하거나 모두
              숨길 수 있어요. 단을 되돌리거나 작업 로그를 복원해도 이 숫자는 유지됩니다.
            </p>
            <h3>작업 로그</h3>
            <p>
              타이머를 시작하면 창을 닫아도 시간이 흐릅니다. 쉴 때는 일시정지를 누르세요. 다른 도안을 열면
              자동으로 일시정지됩니다. 오늘의 요약에서 단수와 시간, 메모를 확인하고 복사할 수 있어요.
            </p>
            <p>
              단수 변경과 되돌림은 자동으로 기록돼요. 글을 덧붙이거나 날짜별 기록을 복사할 수 있어요. 기록을
              눌러 그때의 진행 상태로 돌아가도 필기와 메모는 유지됩니다.
            </p>
            <h3>단 이동</h3>
            <p>
              기본 설정에서는 Space를 누르면 완료할 단과 그 단을 다 떴을 때의 예상 코 수가 표시됩니다.
              바늘에 걸린 코 수와 비교하고 8초 안에 Space를 한 번 더 누르면 완료됩니다. Esc로 취소하거나
              Backspace로 한 단 되돌리세요. 필기는 Ctrl + Z / Y를 사용하세요.
            </p>
            <p className="info">
              이 기기의 브라우저에 자동 저장합니다. 내 도안에서 다른 기기에서 이어 뜨기를 열면 Drive
              폴더별로 화면 설정 동기화와 이 도안 자동 저장을 켤 수 있어요. 다른 기기에서는 같은 폴더의
              [자동] 기록을 열어 주세요. 브라우저 데이터를 지우기 전에 백업하세요. 오프라인 사용은 첫 접속
              후 저장이 끝나야 가능합니다.
            </p>
            <button className="soft" onClick={() => open({ name: 'backup' })}>
              백업 및 복원
            </button>
          </>,
        )
    }
  }
  const expandedText = useRef(false)
  return (
    <div
      className={locked ? 'app locked' : 'app'}
      data-font={font}
      style={fontStyle(font)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (locked || editing) return
        const f = e.dataTransfer.files[0]
        if (f) upload(f)
      }}
    >
      <input
        type="file"
        ref={fileInput}
        hidden
        accept={accept}
        aria-label="도안 파일"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) upload(f)
          e.target.value = ''
        }}
      />
      <input
        type="file"
        ref={backupInput}
        hidden
        accept=".zip,.json"
        aria-label="백업 파일"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) restoreFile(f)
          e.target.value = ''
        }}
      />
      <header>
        <div className="headerGroup" inert={locked}>
          <button className="brand" disabled={!!editing} onClick={libraryOpen}>
            <img src="./icon.svg" alt="" />
            단갈피
          </button>
          <span className="divider" />
          <button className="libraryBtn" disabled={!!editing} onClick={libraryOpen} aria-label="내 도안">
            <FolderOpen />
            <span>내 도안</span>
          </button>
          <ChevronRight className="crumb" />
          <button
            className="bookName"
            disabled={!!editing}
            aria-label="도안 관리"
            aria-haspopup="dialog"
            onClick={() => open({ name: 'pattern' })}
          >
            <b>{b.title}</b>
            {b.kind === 'demo' && <small>예시</small>}
            <ChevronDown />
          </button>
          <div className="grow" />
          {editing ? (
            <span className="editingStatus">구간 편집 중</span>
          ) : (
            <>
              <button
                className={'saveStatus ' + (error ? 'danger' : '')}
                onClick={() => open({ name: !error && sync?.enabled(b.id) ? 'drive' : 'backup' })}
              >
                {sync?.enabled(b.id) ? <Cloud /> : <CheckCircle2 />}
                {error ||
                  (saving
                    ? '저장 중'
                    : sync?.enabled(b.id)
                      ? sync.error
                        ? 'Drive 확인'
                        : sync.pending
                          ? 'Drive 대기 중'
                          : 'Drive 저장됨'
                      : '기기에 저장됨')}
              </button>
              <LogButton b={b} open={() => open({ name: 'log' })} />
            </>
          )}
          <button
            className="swapLayout"
            title={left ? '작업 패널을 오른쪽으로 옮기기' : '작업 패널을 왼쪽으로 옮기기'}
            aria-pressed={left}
            onClick={swapLayout}
          >
            <ArrowLeftRight size={16} />
            좌우 바꾸기
          </button>
        </div>
        <ScreenTools editing={!!editing} locked={locked} toggleLock={toggleLock} notice={notice} />
        {!editing && (
          <div className="headerGroup" inert={locked}>
            <button
              className="ico openSettings"
              title="화면 설정"
              aria-label="화면 설정"
              aria-haspopup="dialog"
              onClick={() => open({ name: 'settings' })}
            >
              <Settings size={20} />
              {sync?.error && <i className="syncWarning" title={sync.error} />}
              <span>화면 설정</span>
            </button>
            <button className="primary add" onClick={add} aria-label="도안 추가">
              <Plus />
              <span>도안 추가</span>
            </button>
          </div>
        )}
      </header>
      {error && (
        <button
          className="saveError"
          disabled={locked || !!editing}
          onClick={() => open({ name: 'backup' })}
        >
          {error}
        </button>
      )}
      <main ref={workspace} className={[left ? 'panelLeft' : '', editing ? 'editing' : ''].join(' ')}>
        {p ? (
          <TextReader {...props} locked={locked} />
        ) : (
          <Reader
            {...props}
            key={b.id}
            locked={locked}
            tool={tool}
            setTool={changeTool}
            follow={follow}
            pinJump={pinJump}
            b={readerBook}
            edit={editing ? editReader : edit}
            editing={editing}
            editingIndex={dialog?.name === 'region' ? dialog.index : b.index}
          />
        )}
        {editing && dialog ? dialogUI(dialog) : <Progress {...panel} />}
      </main>
      {dialog && !editing && dialogUI(dialog)}
      {dialog && document.getElementById('modalFeedback') && (busy || toast) ? (
        createPortal(
          <div className={busy ? 'busy' : 'toast'} role="status">
            {busy || toast}
          </div>,
          document.getElementById('modalFeedback')!,
        )
      ) : busy ? (
        <div className="busy">{busy}</div>
      ) : toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  )
}
start()
  .then((initial) => output.render(<App initial={initial} />))
  .catch(() =>
    output.render(
      <div className="loading">
        이 브라우저의 저장소를 열 수 없어요. 사이트 데이터 저장 권한을 확인하세요.
      </div>,
    ),
  )
