import './visits'
import { acrossProgress, setChartRow } from './chart'
import {
  tr,
  language,
  chooseLanguage,
  getLanguageChoice,
  languages,
  type LanguageChoice,
  logLabel,
} from './i18n.ts'
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  FolderOpen,
  FileText,
  HardDrive,
  ImagePlus,
  MessageSquareText,
  NotebookTabs,
  PanelLeft,
  PanelRight,
  Pencil,
  PlayCircle,
  RefreshCw,
  Ruler,
  Settings,
  Plus,
  Text,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { RegionEditor, TextEditor } from './Editors'
import { ToolDialog } from './KnittingTools'
import { StitchGuide } from './StitchGuide'
import { PatternSizeDialog, SizeLabel } from './PatternSizeDialog'
import { ProjectInfo, gaugeSummary } from './ProjectInfo'
import { KitDialog } from './KitDialog'
import type { KitItem } from './kit'
import { FontPicker } from './FontPicker'
import { fontLabel, getFont, fontStyle } from './fonts'
import './fonts.css'
import { CounterEditor } from './Counters'
import { WorkLog, LogControls } from './WorkLog'
import { photoIds, type PhotoFiles } from './photos'
import { RegionPreview } from './RegionSummary'
import { pauseTimer, resumeEstimate, rowCompleted, rowRewound, type Estimate } from './workTime'
import { clearChartOffsets, sectionChanged, track } from './log'
import { partialRanges } from './repeats'
import {
  countAt,
  current,
  freeReading,
  limit,
  makeBook,
  move,
  movePiece,
  openEnd,
  rowProgress,
  step,
  stitchesAfterStep,
  type Book,
  type Region,
} from './model'
import { advanceLabel, Progress, TextReader, WorkManager } from './Progress'
import { Reader, type Tool } from './Reader'
import { LibraryDialog } from './LibraryDialog'
import { SettingsDialog } from './SettingsDialog'
import { Support } from './Support'
import { NewsDialog, feedbackEnabled } from './Feedback'
import { useNews } from './News'
import { useDriveSync } from './useDriveSync'
import { useDriveSession } from './useDriveSession'
import { SaveStatus } from './SaveStatus'
import { useAppUpdate } from './useAppUpdate'
import { ScreenTools } from './ScreenTools'
import { ScreenHint, useReaderScreen } from './ReaderScreen'
import { inspect, inspectFile } from './render'
import { PhotoSetup } from './PhotoSetup'
import { PhotoScanDialog } from './PhotoScanDialog'
import { needsCopy, setScan } from './photoScan'
import { isPhotoFile, packPages } from './photoPages'
import { demo } from './sample'
import {
  backup,
  checkBook,
  clearJournal,
  digest,
  fileFor,
  find,
  journal,
  library,
  migrate,
  readAdvanceCheck,
  readAppFont,
  readPanelLeft,
  releasePhotos,
  remove,
  restore,
  save,
  saveAdvanceCheck,
  saveAppFont,
  savePanelLeft,
  start,
  watchTimer,
  type AdvanceCheck,
  type Legacy,
} from './storage'
import './style.css'
import './saveStatus.css'
import './header.css'
import { Welcome, Tour } from './Tour'
import { BrowserHint, WorkHints } from './WorkHints'
import { Modal, type Dialog, type Edit } from './ui'
const format = { pdf: 'PDF', image: '사진', text: '글 도안', demo: '예시' }
const accept = '.pdf,.png,.jpg,.jpeg,application/pdf,image/jpeg,image/png'
const readable = (e: unknown) => (e instanceof Error ? e.message : tr('다시 시도하세요.'))
const output = createRoot(document.getElementById('root')!)

function App({ initial, firstVisit }: { initial: Book; firstVisit: boolean }) {
  const update = useAppUpdate()
  const news = useNews()
  const [choice, setChoice] = useState(getLanguageChoice)
  useEffect(() => {
    document.documentElement.lang = language()
    document.title = tr('단갈피 · 무료 뜨개 도안 리더와 뜨개 계산기')
  }, [choice])
  const [b, set] = useState(initial),
    latest = useRef(b)
  const since = b.workTime?.since
  useLayoutEffect(() => watchTimer(b.id, since), [b.id, since])
  const [estimate, setEstimate] = useState<Estimate>()
  useEffect(() => {
    const leave = () => setEstimate(undefined)
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [])
  const [dialog, show] = useState<Dialog | undefined>(firstVisit ? { name: 'welcome' } : undefined),
    [tool, setTool] = useState<Tool>('pan')
  const [chartPreview, setChartPreview] = useState<Region>()
  const [editorLeft, setEditorLeft] = useState(true)
  const [editView, setEditView] = useState({ page: 0, zoom: 100, contrast: false })
  const [advanceCheck, setAdvanceCheck] = useState(readAdvanceCheck)
  const [font, setFont] = useState(readAppFont)
  const [panelLeft, setPanelLeft] = useState(readPanelLeft)
  const [locked, setLocked] = useState(false)
  const [symbols, showSymbols] = useState(false)
  useEffect(() => showSymbols(false), [b.id, locked])
  const workspace = useRef<HTMLElement>(null)
  const [busy, wait] = useState(''),
    [toast, say] = useState(''),
    [error, fail] = useState(''),
    [saving, pending] = useState(false)
  const [legacy, loadLegacy] = useState<Legacy>()

  const [follow, scroll] = useState(0)
  const timer = useRef(0),
    serial = useRef(0)
  const pdfInput = useRef<HTMLInputElement>(null),
    photoInput = useRef<HTMLInputElement>(null),
    backupInput = useRef<HTMLInputElement>(null)
  const r = current(b),
    p = b.pieces[b.active]
  const editing = dialog?.name === 'region' ? dialog.draft : dialog?.name === 'tasks' ? r : undefined
  const screen = useReaderScreen(!!editing)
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
  const session = useDriveSession(notice)
  const { connection } = session
  const sync = useDriveSync(connection, {
    safe: (book) =>
      !dialog &&
      !busy &&
      !saving &&
      !error &&
      tool === 'pan' &&
      !document.querySelector('dialog[open]') &&
      (latest.current.id !== book.id || latest.current.updated === book.updated),
    received: (before, after) => {
      if (latest.current.id === before.id && latest.current.updated === before.updated) {
        setEstimate(undefined)
        replace(after)
        scroll((i) => i + 1)
        notice(tr('다른 기기의 기록을 이어서 열었어요.'))
      }
    },
    preferences: { font, side: panelLeft ? 'left' : 'right', confirm: advanceCheck },
    expired: session.expire,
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
        notice(tr('기기 공간이 부족해 화면 설정을 저장하지 못했어요.'))
      }
    },
  })
  function toggleLock() {
    if (!locked) {
      workspace.current?.querySelector('.progressPane')?.scrollTo(0, 0)
      changeTool('pan')
    }
    setLocked(!locked)
    notice(
      locked ? tr('도안 잠금을 풀었어요.') : tr('도안을 잠갔어요. 단 완료와 되돌리기는 계속 쓸 수 있어요.'),
    )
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
      notice(tr('저장 공간을 사용할 수 없어 이번에만 배치가 바뀌어요.'))
    }
  }
  function open(d: Dialog) {
    if (d.name === 'region' || d.name === 'tasks') {
      screen.leave()
      if (!editing) {
        const section = d.name === 'region' ? d.draft : r!
        setEditView({ page: section.page, zoom: b.zoom, contrast: b.contrast })
        setEditorLeft(true)
      }
      setTool('pan')
    }
    if (d.name === 'text') expandedText.current = dialog?.name !== 'add'
    show(d)
  }
  function replace(next: Book) {
    latest.current = next
    set(next)
  }
  const edit: Edit = (change) => {
    const before = latest.current
    const copy = structuredClone(before)
    change(copy)
    const entry = (copy.log?.length ?? 0) > (before.log?.length ?? 0) ? copy.log!.at(-1) : undefined
    if (copy.workTime?.pausedEstimate && !(entry && /^\d+단 완료$/.test(entry.action))) {
      if (entry && ['되돌림', '단수 변경', '시점 복원'].includes(entry.action))
        copy.workTime.pausedEstimate.skipPace = true
      setEstimate(undefined)
    } else if (copy.workTime?.elapsed !== undefined || before.workTime?.elapsed !== undefined)
      setEstimate(undefined)
    else if (entry && /^\d+단 완료$/.test(entry.action)) setEstimate(rowCompleted(copy, estimate, entry.at))
    else if (entry && (entry.action === '되돌림' || entry.action === '단수 변경')) {
      const backwards = rowProgress(copy).done < rowProgress(before).done
      setEstimate(backwards ? rowRewound(copy, estimate, entry.at) : undefined)
    } else if (entry?.action === '시점 복원') setEstimate(undefined)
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
      .catch(() => fail(tr('저장 실패 · 기기 공간을 확인하고 백업하세요.')))
      .finally(() => {
        if (key === serial.current) pending(false)
      })
  }
  function resumeAuto() {
    edit((book) => setEstimate(resumeEstimate(book, estimate)))
  }
  // Keep the editor and its draft intact if the combined photo/log transaction fails.
  async function saveRecord(change: (b: Book) => void, photos: PhotoFiles, kit?: KitItem[]) {
    const before = latest.current
    const next = structuredClone(before)
    change(next)
    next.updated = Date.now()
    await save(next, undefined, photos, kit)
    replace(next)
    clearJournal()
    fail('')
    sync?.edited(next)
    const kept = new Set(photoIds(next))
    void releasePhotos(photoIds(before).filter((id) => !kept.has(id))).catch(() => {})
  }
  async function activate(next: Book, file?: Blob, photos?: PhotoFiles, deleted = false) {
    const prev = latest.current
    if (!deleted && prev.id !== next.id && prev.workTime?.since !== undefined) {
      const paused = structuredClone(prev)
      pauseTimer(paused)
      await save(paused)
      sync?.edited(paused)
      replace(paused)
    }
    const updated = { ...next, updated: Date.now() }
    await save(updated, file, photos)
    serial.current++
    clearJournal()
    pending(false)
    fail('')
    setEstimate(undefined)
    replace(updated)
    setTool('pan')
    close()
    scroll(0)
  }
  async function deleteBook(book: Book) {
    const active = book.id === latest.current.id
    const other = active ? (await library()).find((v) => v.id !== book.id) : undefined
    await remove(book.id)
    if (sync?.enabled(book.id)) sync.setBook(book, false)
    if (active) await activate(other || demo(), undefined, undefined, true)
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
  function importSelection(files: File[]) {
    if (!files.length || busy) return
    if (files.length === 1) return void upload(files[0])
    if (!files.every(isPhotoFile)) {
      notice(tr('JPG와 PNG 사진만 함께 묶을 수 있어요.'))
      return
    }
    open({ name: 'photoSetup', files, folder: dialog?.name === 'add' ? dialog.folder : undefined })
  }
  async function upload(f: File, old?: NonNullable<Legacy['pdfs']>[number]) {
    await run(tr('도안을 여는 중…'), async () => {
      // Mobile file providers sometimes omit extensions and MIME metadata.
      const pdf =
        /\.pdf$/i.test(f.name) || f.type === 'application/pdf' || (await f.slice(0, 5).text()) === '%PDF-'
      if (!pdf && !isPhotoFile(f)) throw Error(tr('PDF, JPG, PNG 파일을 선택하세요.'))
      const id = await digest(f)
      if (old && id !== old.hash) throw Error(tr('기존 기록과 파일 내용이 달라요. 같은 원본을 선택하세요.'))
      const prior = await find(id)
      if (prior && !old) {
        await activate(prior)
        notice(tr('저장된 도안을 이어서 열었어요.'))
        return
      }
      const { pages, sizes } = await inspectFile(f, pdf, !old).catch(() => {
        throw Error(tr('파일을 열 수 없어요. 형식이나 암호 보호 여부를 확인하세요.'))
      })
      const next = old
        ? migrate(old)
        : makeBook(
            id,
            f.name.replace(/\.[^.]+$/, '') || tr('새 도안'),
            pdf ? 'pdf' : 'image',
            f.name,
            pages,
          )
      if (!old && dialog?.name === 'add' && dialog.folder) next.folder = dialog.folder
      if (next.pages !== pages) throw Error(tr('원본 쪽 수가 기록과 달라요.'))
      if (pdf && !old) {
        open({ name: 'pdfSetup', draft: next, file: f, sizes })
        return
      }
      await activate(next, f)
    })
  }
  function restoreFile(f: File) {
    run(tr('백업을 읽는 중…'), async () => {
      if (f.name.toLowerCase().endsWith('.json')) {
        const data: Legacy = JSON.parse(await f.text())
        if (
          data.version !== 1 ||
          !Array.isArray(data.projects) ||
          !data.projects.every((v) => typeof v.title === 'string') ||
          (data.pdfs && !data.pdfs.every((v) => typeof v.path === 'string'))
        )
          throw Error(tr('기존 앱의 projects.json 파일을 선택하세요.'))
        loadLegacy(data)
        open({ name: 'legacy' })
        return
      }
      const { book, blob, photos } = await restore(f)
      if (blob && (await inspect(blob, book.kind === 'pdf')) !== book.pages)
        throw Error(tr('백업 안의 원본을 확인하세요.'))
      await activate(book, blob, photos)
      notice(tr('기존 도안을 덮어쓰지 않고 사본으로 복원했어요.'))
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
  // The restored counter must accept shortcuts as soon as it is painted.
  useLayoutEffect(() => {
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
        document.querySelector('dialog[open]') ||
        tool === 'sticky' ||
        modified ||
        e.defaultPrevented ||
        (e.target as HTMLElement)?.isContentEditable ||
        (e.target as HTMLElement)?.closest?.(
          '.paperNote,.stickyTab,.stickyTarget,.stickyBar,.stitchGuide,.symbolButton',
        ) ||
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
      case 'welcome':
        return <Welcome close={close} practice={() => open({ name: 'tour' })} add={add} />
      case 'tour':
        return <Tour close={close} add={add} left={panelLeft} />
      case 'completed': {
        const region = b.regions[d.index]
        return (
          <Modal title={region.title} close={close} wide>
            <p>
              {tr('{0}쪽', region.page + 1)} · {region.done}
              {tr('단 완료')}
            </p>
            <RegionPreview b={b} r={region} />
            <small>{tr('원문을 누르면 확대할 수 있어요.')}</small>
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
      case 'counter':
        return <CounterEditor b={b} edit={edit} id={d.id} close={close} />
      case 'log':
        return (
          <WorkLog
            b={b}
            estimate={estimate}
            resumeAuto={resumeAuto}
            saveRecord={saveRecord}
            edit={edit}
            close={close}
            restored={() => {
              close()
              changeTool('pan')
              scroll((n) => n + 1)
              notice(tr('선택한 시점의 진행 상태로 돌아왔어요.'))
            }}
          />
        )
      case 'advance': {
        const stitches = stitchesAfterStep(b)
        const across = r && acrossProgress(r)
        return popup(
          tr('단 완료 확인'),
          <>
            <div className="advanceSummary">
              <span>{p?.name ?? r?.title ?? b.title}</span>
              <strong>{logLabel(advanceLabel(b) ?? '', true)}</strong>
              {stitches !== null ? (
                <b className="advanceStitches">
                  {tr('완료 후 예상')} {stitches}
                  {tr('코')}
                </b>
              ) : freeReading(b) ? (
                <span>{tr('누적 {0}단 완료', b.freeRows ?? 0)}</span>
              ) : (
                <span>{r && !r.initial ? tr('시작 코 수 미설정') : tr('코 수를 직접 확인하세요.')}</span>
              )}
              {across && <span>{tr('가로 무늬 · {0}/{1}코 완료', across.done, across.total)}</span>}
              {d.keyboard && <span>{tr('8초 안에 스페이스바를 한 번 더 누르세요.')}</span>}
            </div>
            <footer className="advanceChoices">
              <button className="soft" onClick={close}>
                {tr('취소')} {d.keyboard && <kbd aria-hidden="true">Esc</kbd>}
              </button>
              <button
                className="primary"
                data-initial-focus
                onClick={() => {
                  close()
                  applyStep(1)
                }}
              >
                {tr('완료')} {d.keyboard && <kbd aria-hidden="true">Space</kbd>}
              </button>
            </footer>
          </>,
        )
      }
      case 'add':
        return popup(
          tr('도안 추가'),
          <>
            <BrowserHint />
            {d.folder && (
              <small>
                {tr('저장할 폴더 ·')} {d.folder}
              </small>
            )}
            <div className="patternPickers">
              <button
                className="fileDrop"
                aria-label={tr('PDF 열기')}
                onClick={() => pdfInput.current?.click()}
              >
                <FileText size={34} />
                <b>{tr('PDF 열기')}</b>
                <span>{tr('파일 · 다운로드')}</span>
              </button>
              <button
                className="fileDrop"
                aria-label={tr('사진 열기')}
                onClick={() => photoInput.current?.click()}
              >
                <ImagePlus size={34} />
                <b>{tr('사진 열기')}</b>
                <span>{tr('JPG · PNG 여러 장 가능')}</span>
              </button>
            </div>
            <small>{tr('PDF가 안 보이면 Safari나 Chrome에서 단갈피를 열고 파일을 선택하세요.')}</small>
            <button className="menuItem" onClick={() => open({ name: 'text', folder: d.folder })}>
              <Text />
              <b>{tr('글 도안 입력')}</b>
              <ChevronRight />
            </button>
            <p>
              <HardDrive /> {tr('도안과 기록은 기본적으로 이 브라우저에 저장됩니다.')}
            </p>
          </>,
        )
      case 'folder':
      case 'library':
        return (
          <LibraryDialog
            connection={connection}
            sync={sync}
            activate={activate}
            expired={session.expire}
            current={b}
            single={d.name === 'folder'}
            close={close}
            add={(folder) => open({ name: 'add', folder })}
            choose={(item) => run(tr('도안을 여는 중…'), () => activate(item))}
            deleteBook={deleteBook}
            changed={(items) => {
              for (const item of items) {
                if (item.id === latest.current.id)
                  replace({
                    ...latest.current,
                    title: item.title,
                    folder: item.folder,
                    projectState: item.projectState,
                    favorite: item.favorite,
                  })
                sync?.edited(item)
              }
            }}
          />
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
                notice(tr('저장 공간을 사용할 수 없어 이번에만 적용돼요.'))
              }
              open({ name: 'settings' })
            }}
          />
        )
      case 'news':
      case 'feedback':
        return (
          <NewsDialog
            {...news}
            direct={d.name === 'feedback'}
            close={d.name === 'feedback' ? () => open({ name: 'settings' }) : close}
          />
        )
      case 'update': {
        const defer = () => {
          if (update.applying) return
          update.defer()
          close()
        }
        const blocked =
          error ||
          busy ||
          (saving ? tr('저장 중') : sync?.pending ? tr('Drive 동기화를 마친 후 업데이트할 수 있어요.') : '')
        return (
          <Modal title={tr('지금 업데이트할까요?')} close={defer}>
            <p>{tr('이 탭을 새로고침해요. 저장한 도안과 단수는 그대로 남아요.')}</p>
            {connection && !session.remember && (
              <p>{tr('업데이트 후 Google Drive에 다시 연결해 주세요.')}</p>
            )}
            {blocked && <p role="status">{blocked}</p>}
            {update.failed && <p role="alert">{tr('업데이트하지 못했어요. 다시 시도해 주세요.')}</p>}
            <div className="updateActions">
              <button className="soft" disabled={update.applying} onClick={defer}>
                {tr('나중에')}
              </button>
              <button className="primary" disabled={!!blocked || update.applying} onClick={update.apply}>
                {update.applying ? tr('업데이트 중…') : tr('지금 업데이트')}
              </button>
            </div>
          </Modal>
        )
      }
      case 'settings':
        return (
          <SettingsDialog
            initial={d.section}
            close={close}
            book={b}
            connection={connection}
            session={session}
            sync={sync}
            change={session.change}
            library={libraryOpen}
            download={() => run(tr('백업 만드는 중…'), () => backup(b))}
            restore={() => backupInput.current?.click()}
          >
            {update.available && (
              <button
                className="updateReady"
                aria-haspopup="dialog"
                onClick={() => open({ name: 'update' })}
              >
                <RefreshCw size={16} /> {tr('새 버전이 준비됐어요')} <ChevronRight size={16} />
              </button>
            )}
            <label className="spread languageChoice">
              {tr('언어')}
              <select
                value={choice}
                onChange={(event) => {
                  const next = event.currentTarget.value as LanguageChoice
                  chooseLanguage(next)
                  setChoice(next)
                }}
              >
                <option value="auto">{tr('브라우저 언어')}</option>
                {Object.entries(languages).map(([code, name]) => (
                  <option key={code} value={code} lang={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <small>{tr('이 브라우저의 모든 도안에 적용돼요.')}</small>
            <button
              className="fontChoice spread"
              aria-label={tr('화면 글꼴')}
              aria-haspopup="dialog"
              onClick={() => open({ name: 'fonts' })}
            >
              {tr('화면 글꼴')}
              <span>
                {fontLabel(getFont(font))} <ChevronRight size={16} />
              </span>
            </button>

            <div className="panelPosition">
              <span>{tr('작업 패널 위치')}</span>
              <div className="typeChoice" role="group" aria-label={tr('작업 패널 위치')}>
                <button aria-pressed={panelLeft} onClick={() => changePanelSide(true)}>
                  <PanelLeft size={17} /> {tr('왼쪽')}
                </button>
                <button aria-pressed={!panelLeft} onClick={() => changePanelSide(false)}>
                  <PanelRight size={17} /> {tr('오른쪽')}
                </button>
              </div>
            </div>
            <label>
              {tr('단 완료 확인')}
              <select
                value={advanceCheck}
                onChange={(e) => {
                  const mode = e.target.value as AdvanceCheck
                  setAdvanceCheck(mode)
                  sync?.change({ confirm: mode })
                  try {
                    saveAdvanceCheck(mode)
                  } catch {
                    notice(tr('저장 공간을 사용할 수 없어 이번에만 적용돼요.'))
                  }
                }}
              >
                <option value="space">{tr('스페이스바로 넘길 때만 확인')}</option>
                <option value="always">{tr('버튼을 눌러도 항상 확인')}</option>
                <option value="off">{tr('확인 없이 바로 완료')}</option>
              </select>
            </label>

            <button className="settingsHelp" onClick={() => open({ name: 'tour' })}>
              <PlayCircle size={18} /> {tr('예시 도안으로 둘러보기')} <ChevronRight size={16} />
            </button>
            <button className="settingsHelp" onClick={() => open({ name: 'help' })}>
              <CircleHelp size={18} /> {tr('단갈피 사용법')} <ChevronRight size={16} />
            </button>
            {update.enabled && !update.available && (
              <button
                className="settingsHelp"
                disabled={update.checking}
                onClick={() => update.checkNow(notice)}
              >
                <RefreshCw size={18} /> {update.checking ? tr('확인 중…') : tr('업데이트 확인')}{' '}
                <ChevronRight size={16} />
              </button>
            )}
            <Support />
            <div className="settingsLinks">
              {feedbackEnabled && (
                <button
                  type="button"
                  className="link"
                  aria-haspopup="dialog"
                  onClick={() => open({ name: 'feedback' })}
                >
                  {tr('의견 보내기')}
                </button>
              )}
              <a className="link" href="./privacy.html" target="_blank" rel="noopener">
                {tr('개인정보 처리 안내')}
              </a>
            </div>
          </SettingsDialog>
        )
      case 'scan':
        return (
          <PhotoScanDialog
            key={b.id + ':' + b.page}
            book={b}
            close={close}
            busy={!!busy}
            save={(scan) =>
              run(tr('도안을 여는 중…'), async () => {
                if (needsCopy(b, scan)) {
                  const file = await fileFor(b.id)
                  if (!file) throw Error(tr('원본을 찾을 수 없어 사본을 만들지 못했어요.'))
                  const next = makeBook(
                    crypto.randomUUID(),
                    tr('{0} 사본', b.title),
                    'image',
                    b.file,
                    b.pages,
                  )
                  next.folder = b.folder
                  next.page = b.page
                  next.contrast = b.contrast
                  next.scans = structuredClone(b.scans)
                  setScan(next, scan)
                  await activate(next, file)
                  return
                }
                await saveRecord((next) => setScan(next, scan), new Map())
                close()
              })
            }
          />
        )
      case 'photoSetup':
        return (
          <PhotoSetup
            files={d.files}
            busy={!!busy}
            close={() => {
              if (!busy) close()
            }}
            save={(title, pages) =>
              run(tr('도안을 여는 중…'), async () => {
                const { blob, ext } = await packPages(pages)
                const id = await digest(blob)
                const prior = await find(id)
                if (prior) {
                  await activate(prior)
                  notice(tr('저장된 도안을 이어서 열었어요.'))
                  return
                }
                const next = makeBook(id, title, 'image', title + '.' + ext, pages.length)
                if (d.folder) next.folder = d.folder
                await activate(next, blob)
              })
            }
          />
        )
      case 'pdfSetup':
        return (
          <PatternSizeDialog
            key={d.draft.id}
            book={d.draft}
            importing
            sizes={d.sizes}
            busy={!!busy}
            close={() => {
              if (!busy) close()
            }}
            save={(title, sizeChoice) =>
              run(tr('도안을 여는 중…'), async () => {
                const prior = await find(d.draft.id)
                if (prior) {
                  await activate(prior)
                  notice(tr('저장된 도안을 이어서 열었어요.'))
                  return
                }
                await activate({ ...d.draft, title, sizeChoice }, d.file)
              })
            }
          />
        )
      case 'size':
        return (
          <PatternSizeDialog
            book={b}
            close={close}
            save={(_, size) => {
              edit((v) => {
                if (size) v.sizeChoice = size
                else delete v.sizeChoice
              })
              close()
            }}
          />
        )
      case 'tools':
        return (
          <ToolDialog
            kit={() => open({ name: 'kit' })}
            symbols={() => {
              close()
              showSymbols(true)
            }}
            initial={b.gauge}
            close={close}
            save={(gauge) => {
              edit((v) => {
                v.gauge = gauge
              })
              close()
            }}
          />
        )
      case 'kit':
        return (
          <KitDialog
            close={close}
            back={() => open({ name: 'tools' })}
            sync={sync}
            drive={() => open({ name: 'settings', section: 'drive' })}
          />
        )
      case 'projectInfo':
        return (
          <ProjectInfo
            book={b}
            saveProject={(change, kit) => saveRecord(change, new Map(), kit)}
            close={close}
          />
        )
      case 'pattern':
        return popup(
          tr('도안 관리'),
          <>
            <p className="info">
              {b.title} · {tr(format[b.kind])}
            </p>
            <button
              className="menuItem projectEntry"
              aria-label={tr('작품 정보')}
              onClick={() => open({ name: 'projectInfo' })}
            >
              <NotebookTabs />
              <b>
                {tr('작품 정보')}
                <small>{tr('실 · 바늘 · 사이즈 · 게이지')}</small>
              </b>
              <ChevronRight />
            </button>
            {b.kind === 'pdf' && (
              <button className="menuItem" onClick={() => open({ name: 'size' })}>
                <Text />
                {tr('내 사이즈')}
                {b.sizeChoice && <SizeLabel choice={b.sizeChoice} />}
                <ChevronRight />
              </button>
            )}
            {b.gauge && (
              <small className="workGauge">
                {tr('작품 게이지')} · {gaugeSummary(b.gauge)}
              </small>
            )}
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
                {tr('부위 추가')}
              </button>
            )}
            <button className="menuItem" onClick={() => open({ name: 'folder' })}>
              <FolderOpen />
              {tr('폴더 이동')}
              {b.folder && ' · ' + b.folder}
            </button>
            <button className="menuItem" onClick={() => open({ name: 'rename' })}>
              <Pencil />
              {tr('이름 변경')}
            </button>
            <button className="menuItem" onClick={() => open({ name: 'note' })}>
              <BookOpen />
              {tr('메모')}
            </button>
            <button className="menuItem danger" onClick={() => open({ name: 'delete' })}>
              <Trash2 />
              {tr('이 도안 삭제')}
            </button>
          </>,
        )
      case 'rename':
        return popup(
          tr('도안 이름 변경'),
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
            <button className="primary">{tr('저장')}</button>
          </form>,
        )
      case 'delete':
        return popup(
          tr('도안을 삭제할까요?'),
          <>
            <p>
              “{b.title}
              {tr(
                '”의 저장된 사본, 진행 기록, 필기가 이 브라우저에서 삭제됩니다. 기기의 원본 파일은 유지됩니다.',
              )}
            </p>
            <footer>
              <button onClick={close}>{tr('취소')}</button>
              <button
                className="primary"
                onClick={() => run(tr('도안을 정리하는 중…'), () => deleteBook(b))}
              >
                {tr('삭제')}
              </button>
            </footer>
          </>,
        )
      case 'legacy':
        return popup(
          tr('Windows 기록 가져오기'),
          <>
            <p>{tr('가져올 작품을 고르세요. 파일 도안은 원본을 선택하면 내용이 일치하는지 확인합니다.')}</p>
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
                  run(tr('기록 확인 중…'), async () => {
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
                {v.title} {tr('· 글 도안')}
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
                run(tr('도안 저장 중…'), () =>
                  activate({
                    ...makeBook(crypto.randomUUID(), title.trim(), 'text'),
                    folder: d.folder,
                    pieces: [piece],
                  }),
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
            book={b}
            showChart={setChartPreview}
            startNow={index < 0 && b.index === b.regions.length}
            initial={draft}
            showRepeats={d.name === 'region' && d.showRepeats}
            preview={d.name === 'region' ? d.preview : undefined}
            bands={d.name === 'region' ? d.bands : undefined}
            index={index}
            tasks={d.name === 'tasks'}
            completed={index >= 0 && index < b.index}
            close={close}
            save={(value) => {
              edit((v) => {
                if (index < 0) {
                  delete v.readingLine
                  v.regions.push(value)
                } else {
                  const prev = v.regions[index]
                  if (
                    prev.mode !== value.mode ||
                    prev.first !== value.first ||
                    prev.rows !== value.rows ||
                    prev.times !== value.times ||
                    JSON.stringify(partialRanges(prev)) !== JSON.stringify(partialRanges(value)) ||
                    limit(prev) !== limit(value)
                  )
                    sectionChanged(v, index)
                  else if (
                    prev.across?.stitches !== value.across?.stitches ||
                    prev.across?.repeats !== value.across?.repeats
                  )
                    clearChartOffsets(v, index)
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
          tr('메모'),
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
                {r.title} · {tr('{0}단 메모', r.first + r.done)}
                <textarea
                  rows={3}
                  name="note"
                  placeholder={tr('이 단에서 확인할 내용')}
                  defaultValue={r.notes[r.done]}
                />
              </label>
            )}
            <label>
              {p ? tr('부위') : tr('작품')} {tr('메모')}
              <textarea
                rows={5}
                name="memo"
                defaultValue={p ? p.notes : b.note}
                placeholder={tr('사용하는 실, 바늘, 사이즈 등')}
              />
            </label>
            <button className="primary">{tr('저장')}</button>
          </form>,
        )
      case 'measure':
      case 'jump': {
        const measure = d.name === 'measure',
          n = measure ? countAt(p, p.completed_rows) : r ? r.first + r.done : (b.freeRows ?? 0) + 1
        return popup(
          measure ? tr('실측 코 수') : tr('현재 단으로 이동'),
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
                  } else if (r) {
                    setChartRow(current(v)!, x - r.first)
                    v.page = r.page
                  } else if (freeReading(v)) v.freeRows = x - 1
                }),
              )
              close()
              scroll((i) => i + 1)
            }}
          >
            <p>
              {measure
                ? p.setup_done
                  ? tr('지금까지 뜬 코 수를 기준으로 다시 계산합니다.')
                  : tr('먼저 코잡기를 완료하세요.')
                : r
                  ? tr('이 단 직전까지 완료한 것으로 기록합니다. 단별 작업과 예상 코 수도 함께 바뀝니다.')
                  : tr('이 단 직전까지 완료한 것으로 기록해요. 읽는 줄은 그대로예요.')}
            </p>
            <label>
              {measure ? tr('현재 코 수') : tr('뜨고 있는 단')}
              <input
                name="value"
                type="number"
                inputMode="numeric"
                required
                defaultValue={n ?? ''}
                min={measure ? 1 : (r?.first ?? 1)}
                max={measure ? 99999 : !r || openEnd(r) ? 999999 : r.first + limit(r) - 1}
              />
            </label>
            <button className="primary" disabled={measure && !p.setup_done}>
              {tr('적용')}
            </button>
          </form>,
        )
      }
      case 'help':
        return popup(
          tr('단갈피 사용법'),
          <>
            <button className="soft" onClick={() => open({ name: 'tour' })}>
              <PlayCircle size={18} /> {tr('예시 도안으로 둘러보기')}
            </button>
            <h3>{tr('도안 열기')}</h3>
            <p>
              {tr(
                '구간 없이 바로 단을 셀 수 있어요. 손 도구로 읽을 줄을 누르고, 다시 누르면 표시가 사라져요. 줄 표시는 단수와 따로 움직여요.',
              )}
            </p>
            <p>
              {tr(
                '내 도안에서 별을 누르면 최근 작업순 목록 위에 표시돼요. 표지 아래에서 뜨는 중, 잠시 보류, 완성을 고를 수 있어요. 작품 상태를 바꿔도 단수와 작업 기록은 그대로예요.',
              )}
            </p>
            <p>
              {tr(
                '내 도안에서 표지를 눌러 이어 뜨세요. 새 폴더를 만들고 선택 → 폴더 이동으로 여러 도안을 한꺼번에 정리할 수 있어요. 표지를 폴더로 끌어 놓아도 돼요. 터치 화면에서는 표지를 길게 누른 뒤 끌어 보세요. 폴더를 삭제하면 도안은 미분류로 이동해요. 사진은 햇빛 아이콘으로 대비를 높일 수 있습니다.',
              )}
            </p>
            <h3>{tr('사진 스캔 보정')}</h3>
            <p>
              {tr(
                '사진을 연 뒤 햇빛 왼쪽의 스캔 버튼을 눌러요. 네 모서리를 맞추고 밝기와 선명도를 조절하세요. 원본으로 → 적용을 누르면 이 쪽의 보정을 지울 수 있어요.',
              )}
            </p>
            <h3>{tr('화면 설정')}</h3>
            <p>
              {tr(
                '전체화면 버튼을 누르면 브라우저 탭과 주소창은 그대로 두고 도안을 창 너비로 넓혀요. 단갈피 화면은 전체화면 종료 또는 Esc로 되돌려요. Windows에서는 F11로 브라우저 전체화면을 켜고 끌 수 있어요.',
              )}
            </p>
            <p>
              {tr(
                '설정 및 백업 → 화면 설정에서 화면 글꼴과 단 완료 확인 방식을 바꿀 수 있어요. 도안과 작업 패널이 나란히 보이면 작업 패널 위치도 고를 수 있어요. 이 설정은 같은 브라우저의 모든 도안에 적용됩니다. PDF와 사진 속 글자는 그대로예요.',
              )}
            </p>
            <h3>{tr('작업 관리')}</h3>
            <p>
              {tr(
                '구간이나 부위 목록, 메모, 단별 작업, 카운터는 작업 관리에서 열 수 있어요. 첫 구간은 구간 지정으로 만들고, 다음부터는 작업 패널의 ＋ 구간 추가를 누르세요. 완료 구간을 펼치고 이름을 누르면 진행 위치를 바꾸지 않고 원문을 볼 수 있어요.',
              )}
            </p>
            <h3>{tr('구간과 집중 모드')}</h3>
            <p>
              {tr(
                '구간을 편집하면서 도안을 확대하거나 다른 쪽을 볼 수 있어요. 대상 모양의 구간 위치 버튼을 누르면 편집 중인 구간으로 돌아옵니다. 좁은 화면에서는 편집 패널을 접어도 입력한 내용이 유지돼요.',
              )}
            </p>
            <p>
              {tr(
                '글 도안은 ‘한 줄씩 ↓’, 기호 도안은 ‘차트 ↑’를 고르세요. 차트는 숫자 칸을 빼고 격자만 선택한 뒤 차트 단수를 입력하세요. ‘영역 고정’은 같은 곳을 보며 단수만 세고, ‘길이 도달’은 직접 길이를 잰 뒤 구간을 종료해요.',
              )}
            </p>
            <p>
              {tr(
                '뜨개 도구 → 게이지 계산기에서 작품의 게이지를 저장하세요. 길이 도달 구간에 10cm당 단수를 직접 적어도 돼요. 밑단부터 30cm가 목표이고 이미 12cm를 떴다면 시작 길이에 12를 적으세요. 남은 18cm를 기준으로 계산해요.',
              )}
            </p>
            <p>
              {tr(
                '한 번만 뜨면 반복 횟수를 1회로 두세요. 두 줄을 총 9회 뜨면 18단이에요. ‘코 수가 달라져요’에서 1단부터 4단마다 2코씩 늘리면 1, 5, 9, 13단에 늘림이 표시돼요. 집중 모드에서는 1줄, 3줄, 5줄, 전체를 선택할 수 있어요.',
              )}
            </p>
            <p>
              {tr(
                '차트는 첫 단의 면에 따라 방향이 바뀌어요. 가로 무늬 반복을 켜면 초록 테두리는 지금 뜰 무늬, 진한 칸은 다음 코예요. 한 무늬만 그려진 도안은 ‘반복할 한 무늬만’을 선택하세요. 가로 카운트를 마친 뒤 단 완료를 눌러 다음 단으로 이동하세요.',
              )}
            </p>
            <p>
              {tr(
                '단 연결에서 한 무늬의 단수와 반복 횟수를 정하세요. 1단과 5단이 같다면 1과 5를 누르고 원문의 같은 지시문을 한 번 누르세요. 여러 줄은 세로로 드래그하고, 두 열 중 한쪽만 필요하면 사각형으로 그리세요.',
              )}
            </p>
            <h3>{tr('화면 켜짐 유지와 도안 잠금')}</h3>
            <p>
              {tr(
                '전구를 누르면 도안을 보는 동안 화면이 꺼지지 않게 요청해요. 노란색이면 작동 중이에요. 다른 탭에서 돌아오면 다시 요청합니다.',
              )}
            </p>
            <p>
              {tr(
                '자물쇠를 누르면 확대, 이동, 필기와 편집이 잠겨요. 단 완료와 되돌리기는 그대로 사용할 수 있어요. 자물쇠를 다시 누르면 잠금이 풀립니다.',
              )}
            </p>
            <h3>{tr('붙임 메모')}</h3>
            <p>
              {tr('메모를 붙일 곳을 누르세요.')}{' '}
              {tr(
                '메모를 누르면 이동 손잡이와 오른쪽 위 접기(−) 버튼이 나타나요. 오른쪽 아래를 끌면 크기가 바뀌어요. 편집 중이 아닌 메모는 두 번 눌러도 접혀요. 연결선을 켜고 도안을 누르면 그 자리에 연결돼요.',
              )}
            </p>
            <p>
              {tr(
                '편집 도구는 메모 옆에, 휴대폰에서는 도안 아래쪽에 나타나요. 완료를 누르거나 도안의 다른 곳을 누르면 편집이 끝나요. 도구 모음의 눈 아이콘으로 메모를 모두 숨기거나 다시 볼 수 있어요.',
              )}
            </p>
            <p>
              {tr(
                '접힌 메모도 끌어서 옮길 수 있어요. 길게 누르거나 우클릭하면 접힌 채로 배경색을 바꿀 수 있어요.',
              )}
            </p>
            <h3>{tr('책갈피와 필기')}</h3>
            <p>
              {tr(
                '도안을 우클릭하거나 손 도구로 길게 누르면 그 자리에 책갈피, 붙임 메모, 체크박스를 추가할 수 있어요. 손 도구로 체크박스를 누르면 체크하거나 해제해요.',
              )}
            </p>
            <p>
              {tr(
                '형광펜은 시작한 줄을 따라 좌우로 긋습니다. 짧게 누르면 한 곳만 칠해져요. −와 ＋로 높이를 조절하고 숫자를 누르면 1줄로 돌아갑니다.',
              )}
            </p>
            <p>
              {tr(
                '손 도구로 도안을 드래그하고 두 손가락으로 확대하세요. 책갈피 도구를 선택하고 읽던 줄을 누르면 초록줄이 생깁니다. 책갈피 도구를 다시 선택하면 다른 줄로 옮기거나 지울 수 있어요.',
              )}
            </p>
            <p>
              {tr(
                '책갈피 도구에서 ＋ 추가를 누르면 기존 위치를 남긴 채 새 책갈피를 놓을 수 있어요. 도안 상단의 책갈피 아이콘에서 이름을 바꾸거나 저장한 위치로 이동하세요.',
              )}
            </p>
            <p>
              {tr(
                '체크는 다시 누르면 지워져요. 코 마커로 멈춘 코를, 작업 관리의 참고 고정으로 범례를 표시하세요.',
              )}
            </p>
            <p>
              {tr(
                '참고 영역은 여러 개 저장할 수 있어요. 참고 창의 제목을 눌러 바꾸고, 닫아도 목록에 남아요.',
              )}
            </p>
            <h3>{tr('독립 카운터')}</h3>
            <p>
              {tr(
                '작업 관리의 카운터 탭에서 ＋를 누르고 이름과 단위(단·코·회)를 정하세요. ＋와 −로 따로 세고, 이름이나 숫자를 누르면 수정하거나 초기화할 수 있어요. 작업 화면에는 하나만 표시하거나 모두 숨길 수 있어요. 단을 되돌리거나 작업 로그를 복원해도 이 숫자는 유지됩니다.',
              )}
            </p>
            <h3>{tr('작업 로그')}</h3>
            <p>
              {tr(
                '작업 사진은 기록 남기기에서 추가하세요. 사진 탭에서 작품별로 모아 보고 달력에서 날짜별로 확인할 수 있어요.',
              )}
            </p>
            <p>
              {tr(
                '달력에서는 이 브라우저에 저장된 작품의 단수와 작업 시간을 월별로 볼 수 있어요. 날짜를 누르면 그날의 메모가 보이고, 작품을 누르면 상세 기록이 펼쳐져요.',
              )}
            </p>
            <p>
              {tr(
                '도안을 연 뒤 첫 단이나 자동 타이머가 멈춘 동안 뜬 단을 완료하면, 이 도안에서 최근에 뜬 최대 5단의 시간 중 중앙값으로 한 단을 추정해요. 이미 잰 시간은 빼고 더해요. 처음엔 30분, 이후엔 뜨는 속도에 따라 15분~2시간 뒤에 자동으로 멈춰요.',
              )}
            </p>
            <p>
              {tr(
                '자동 추정 중에 단을 되돌리면 직전 단 완료부터 다시 한 단을 완료할 때까지의 시간은 작업 시간에만 더해요. 한 단 뜨는 속도를 계산할 때는 제외해요.',
              )}
            </p>
            <p>
              {tr(
                '상단의 초록색 Ⅱ를 누르면 그때까지의 시간을 기록하고 멈춰요. ▶를 누르면 이어서 재요. 자동 추정 중에 수동 타이머를 새로 시작하려면 시간을 눌러 작업 로그에서 수동 시작을 선택하세요.',
              )}
            </p>
            <p>
              {tr(
                '수동 타이머는 다른 앱을 보거나 화면을 잠가도 계속 흐르고 탭을 닫거나 다른 도안을 열면 멈춰요. 작업 로그에서 종료하면 다음 단을 완료할 때부터 다시 자동으로 추정해요.',
              )}
            </p>
            <p>
              {tr(
                '단수 변경과 되돌림은 자동으로 기록돼요. 글을 덧붙이거나 날짜별 기록을 복사할 수 있어요. 기록을 눌러 그때의 진행 상태로 돌아가도 필기와 메모는 유지됩니다.',
              )}
            </p>
            <h3>{tr('단 이동')}</h3>
            <p>
              {tr(
                '기본 설정에서는 Space를 누르면 완료할 단과 그 단을 다 떴을 때의 예상 코 수가 표시됩니다. 바늘에 걸린 코 수와 비교하고 8초 안에 Space를 한 번 더 누르면 완료됩니다. Esc로 취소하거나 Backspace로 한 단 되돌리세요. 필기는 Ctrl + Z / Y를 사용하세요.',
              )}
            </p>
            <p className="info">
              {tr(
                '도안은 이 브라우저에 자동 저장돼요. 설정 및 백업 → 백업 및 복원에서 파일을 내려받거나 자동 동기화에서 Google Drive를 연결하세요. 도안 자동 저장과 화면 설정 동기화는 따로 켤 수 있어요. 다른 기기에서는 같은 폴더에 연결한 뒤 내 도안에서 이어서 뜨기를 누르세요. 오프라인 사용은 첫 접속 후 저장이 끝나야 가능합니다.',
              )}
            </p>
          </>,
        )
    }
  }
  const expandedText = useRef(false)
  return (
    <div
      className={['app', locked ? 'locked' : '', screen.full ? 'fullReader' : ''].filter(Boolean).join(' ')}
      data-font={font}
      style={fontStyle(font)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (
          locked ||
          editing ||
          dialog?.name === 'pdfSetup' ||
          dialog?.name === 'photoSetup' ||
          dialog?.name === 'scan' ||
          (dialog?.name === 'log' && e.currentTarget.querySelector('dialog[open] .recap')) ||
          dialog?.name === 'update' ||
          dialog?.name === 'tour'
        )
          return
        importSelection(Array.from(e.dataTransfer.files))
      }}
    >
      <input
        type="file"
        ref={pdfInput}
        hidden
        accept="application/pdf"
        aria-label={tr('도안 파일')}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) upload(f)
          e.target.value = ''
        }}
      />
      <input
        type="file"
        ref={photoInput}
        hidden
        multiple
        accept="image/jpeg,image/png"
        aria-label={tr('도안 사진')}
        onChange={(e) => {
          importSelection(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <input
        type="file"
        ref={backupInput}
        hidden
        accept=".zip,.json"
        aria-label={tr('백업 파일')}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) restoreFile(f)
          e.target.value = ''
        }}
      />
      <header className={editing ? 'editingHeader' : undefined}>
        <div className="headerIdentity" inert={locked}>
          <button className="brand" disabled={!!editing} title={tr('내 도안')} onClick={libraryOpen}>
            <img src="./icon.svg" alt="" />
            {tr('단갈피')}
          </button>
          <span className="divider" />
          <button
            className="libraryBtn"
            disabled={!!editing}
            onClick={libraryOpen}
            aria-label={tr('내 도안')}
            title={tr('내 도안')}
          >
            <FolderOpen />
            <span>{tr('내 도안')}</span>
          </button>
          <ChevronRight className="crumb" />
          <div className="bookIdentity">
            <button
              className="bookName"
              disabled={!!editing}
              aria-label={tr('도안 관리')}
              title={b.title + ' · ' + tr('도안 관리')}
              aria-haspopup="dialog"
              onClick={() => open({ name: 'pattern' })}
            >
              <b>{b.title}</b>
              {b.kind === 'demo' && <small>{tr('예시')}</small>}
              <ChevronDown />
            </button>
            {b.sizeChoice && (
              <button
                className="sizeBadge"
                disabled={!!editing}
                title={tr('내 사이즈')}
                aria-haspopup="dialog"
                onClick={() => open({ name: 'size' })}
              >
                <SizeLabel choice={b.sizeChoice} />
              </button>
            )}
          </div>
          {editing ? (
            <span className="editingStatus">{tr('구간 편집 중')}</span>
          ) : (
            <SaveStatus
              library={libraryOpen}
              session={session}
              sync={sync}
              id={b.id}
              error={error}
              saving={saving}
              settings={(section) => open({ name: 'settings', section })}
            />
          )}
        </div>
        <div className="headerActions">
          {!editing && (
            <div className="workShortcuts" inert={locked}>
              <LogControls
                b={b}
                edit={edit}
                estimate={estimate}
                resumeAuto={resumeAuto}
                open={() => open({ name: 'log' })}
              />
              <button
                className="toolsButton"
                title={tr('뜨개 도구')}
                aria-label={tr('뜨개 도구')}
                aria-haspopup="dialog"
                onClick={() => open({ name: 'tools' })}
              >
                <Ruler size={20} />
                <span>{tr('뜨개 도구')}</span>
              </button>
            </div>
          )}
          <div className="viewControls">
            <button
              className="swapLayout"
              disabled={locked}
              aria-label={tr('좌우 바꾸기')}
              title={left ? tr('작업 패널을 오른쪽으로 옮기기') : tr('작업 패널을 왼쪽으로 옮기기')}
              aria-pressed={left}
              onClick={swapLayout}
            >
              <ArrowLeftRight />
            </button>
            <ScreenTools editing={!!editing} locked={locked} toggleLock={toggleLock} notice={notice} />
            {!editing && (
              <button
                type="button"
                className="openNews"
                disabled={locked}
                aria-haspopup="dialog"
                title={tr(feedbackEnabled ? '소식과 의견' : '업데이트 소식')}
                aria-label={tr(feedbackEnabled ? '소식과 의견' : '업데이트 소식')}
                aria-description={news.unread ? tr('읽지 않은 소식이 있어요.') : undefined}
                onClick={() => open({ name: 'news' })}
              >
                <MessageSquareText size={20} />
                {news.unread && <i className="newsDot" aria-hidden="true" />}
              </button>
            )}
            {!editing && (
              <button
                className="openSettings"
                disabled={locked}
                title={tr('설정 및 백업')}
                aria-label={tr('설정 및 백업')}
                aria-haspopup="dialog"
                onClick={() => open({ name: 'settings' })}
              >
                <Settings size={20} />
                {update.available && <i className="updateDot" title={tr('새 버전이 준비됐어요')} />}
                {sync?.error && <i className="syncWarning" title={sync.error} />}
              </button>
            )}
          </div>
          {!editing && (
            <button
              className="primary add"
              disabled={locked}
              onClick={add}
              aria-label={tr('도안 추가')}
              title={tr('도안 추가')}
            >
              <Plus />
              <span>{tr('도안 추가')}</span>
            </button>
          )}
        </div>
      </header>
      {update.announce && !screen.full && !locked && !dialog && !busy && tool === 'pan' && (
        <div className="updateBanner">
          <span role="status">
            <RefreshCw size={16} />
            {tr('새 버전이 준비됐어요')}
          </span>
          <button onClick={update.defer}>{tr('나중에')}</button>
          <button aria-haspopup="dialog" onClick={() => open({ name: 'update' })}>
            {tr('업데이트')}
          </button>
        </div>
      )}
      {error && (
        <button
          className="saveError"
          disabled={locked || !!editing}
          onClick={() => open({ name: 'settings', section: 'backup' })}
        >
          {error}
        </button>
      )}
      <main ref={workspace} className={[left ? 'panelLeft' : '', editing ? 'editing' : ''].join(' ')}>
        {p ? (
          <TextReader {...props} screen={screen} locked={locked} />
        ) : (
          <Reader
            {...props}
            screen={screen}
            key={b.id}
            locked={locked}
            tool={tool}
            setTool={changeTool}
            follow={follow}
            b={readerBook}
            edit={editing ? editReader : edit}
            editing={editing}
            chartPreview={chartPreview}
            editingIndex={dialog?.name === 'region' ? dialog.index : b.index}
            symbols={symbols}
            toggleSymbols={() => showSymbols(!symbols)}
          />
        )}
        {editing && dialog ? (
          dialogUI(dialog)
        ) : (
          <Progress
            {...panel}
            full={screen.full}
            toggleLock={toggleLock}
            intro={
              !locked &&
              b.kind !== 'demo' && (
                <WorkHints
                  key={b.id}
                  b={b}
                  open={open}
                  go={go}
                  synced={sync?.synced(b.id)}
                  syncing={!!sync?.enabled(b.id)}
                />
              )
            }
          />
        )}
      </main>
      {symbols && !locked && !editing && <StitchGuide region={r} close={() => showSymbols(false)} />}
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
      ) : screen.showHint && !dialog ? (
        <ScreenHint />
      ) : null}
    </div>
  )
}
start()
  .then((props) => output.render(<App {...props} />))
  .catch(() =>
    output.render(
      <div className="loading">
        {tr('이 브라우저의 저장소를 열 수 없어요. 사이트 데이터 저장 권한을 확인하세요.')}
      </div>,
    ),
  )
