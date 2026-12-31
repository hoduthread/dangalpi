import { canAskAboutChart, countFeature } from './visits'
import { ChartFeedback, chartArea } from './ChartFeedback'
import { HelpDialog } from './HelpDialog'
import { FeatureTip, useFeatureTips } from './FeatureTip'
import { unavailable, type Feature } from './features'
import { acrossProgress, setChartRow } from './chart'
import { pathRun } from './chartPath'
import { PathPicker } from './PathPicker'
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
  AlignLeft,
  Grid3X3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Ellipsis,
  Search,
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
import { RegionEditor, StitchCountEditor, TextEditor } from './Editors'
import { ToolDialog } from './KnittingTools'
import { StitchGuide } from './StitchGuide'
import { PatternSizeDialog, SizeLabel } from './PatternSizeDialog'
import { ProjectInfo, gaugeSummary } from './ProjectInfo'
import { KitDialog } from './KitDialog'
import type { KitItem } from './kit'
import { FontPicker } from './FontPicker'
import { fontLabel, getFont, fontStyle, extraFont } from './fonts'
import { downloadFont, hasLoadedFont } from './fontDownloads'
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
  validateRegion,
  rowProgress,
  step,
  stitchesAfterStep,
  withinRow,
  partCounts,
  type Book,
  type Region,
} from './model'
import { advanceLabel, Progress, TextReader, WorkManager } from './Progress'
import { trimStitchChecks } from './stitchChecks'
import { StitchReminderEditor } from './StitchCheck'
import { RecentRows } from './RecentRows'
import { repeatPress } from './rowHistory'
import { Reader, type Tool } from './Reader'
import { LibraryDialog } from './LibraryDialog'
import { SettingsDialog } from './SettingsDialog'
import { Support } from './Support'
import { NewsDialog } from './Feedback'
import { feedbackEnabled } from './feedbackConfig'
import { useNews } from './News'
import { useDriveSync } from './useDriveSync'
import { useDriveSession } from './useDriveSession'
import { SaveStatus } from './SaveStatus'
import { useAppUpdate } from './useAppUpdate'
import { ScreenTools } from './ScreenTools'
import { ScreenHint, useReaderScreen } from './ReaderScreen'
import { inspect, inspectFile } from './render'
import { PhotoSetup } from './PhotoSetup'
import { PdfBundle, bundle } from './PdfBundle'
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
import './readerLayout.css'
import './stitchCheck.css'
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
  const tips = useFeatureTips(b)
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
  const sourceRowPicker = useRef<((row: number) => void) | null>(null)
  const readerPicker = useRef<((target: 'split' | 'pages' | 'rotate') => void) | null>(null)
  const [selectionGoal, setSelectionGoal] = useState<Feature | 'chartSelection'>()
  useEffect(() => {
    if (tool !== 'select') setSelectionGoal(undefined)
  }, [tool, b.id])
  const [feedbackArea, offerFeedback] = useState<string>()
  const [editorLeft, setEditorLeft] = useState(true)
  const [editView, setEditView] = useState({ page: 0, zoom: 100, contrast: false })
  const [advanceCheck, setAdvanceCheck] = useState(readAdvanceCheck)
  const [font, setFont] = useState(readAppFont)
  const [panelLeft, setPanelLeft] = useState(readPanelLeft)
  const [expandedHeader, expandHeader] = useState(false)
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
  // A saved choice may arrive from Drive, or be restored on an offline reload.
  useEffect(() => {
    const selected = extraFont(font)
    if (!selected) return
    let active = true
    const restore = () => {
      if (hasLoadedFont(selected)) return
      void downloadFont(selected).catch(() => {
        if (active) notice(tr('글꼴을 받지 못했어요. 연결을 확인하고 다시 선택하세요.'))
      })
    }
    restore()
    window.addEventListener('online', restore)
    return () => {
      active = false
      window.removeEventListener('online', restore)
    }
  }, [font, notice])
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
    expandHeader(false)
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
    expandHeader(false)
    if (d.name === 'region' && d.index < 0 && selectionGoal) {
      const goal = selectionGoal
      setSelectionGoal(undefined)
      d = {
        ...d,
        showRepeats: goal === 'partial',
        guide: goal === 'chartSelection' ? undefined : goal,
        draft:
          goal === 'length'
            ? { ...d.draft, mode: 3 }
            : goal === 'grid' || goal === 'chartSelection'
              ? { ...d.draft, mode: 5, face: 1, bands: [], rows: 1 }
              : d.draft,
      }
    }
    if (d.name === 'tour') countFeature('tour')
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
    trimStitchChecks(copy)
    const entry = (copy.log?.length ?? 0) > (before.log?.length ?? 0) ? copy.log!.at(-1) : undefined
    if (entry && /^\d+단 완료$/.test(entry.action)) setEstimate(rowCompleted(copy, estimate, entry.at))
    else if (copy.workTime?.pausedEstimate) {
      if (entry && ['되돌림', '단수 변경', '시점 복원'].includes(entry.action))
        copy.workTime.pausedEstimate.skipPace = true
      setEstimate(undefined)
    } else if (copy.workTime?.elapsed !== undefined || before.workTime?.elapsed !== undefined)
      setEstimate(undefined)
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
        if (copy.kind !== 'demo') {
          if (entry && /^\d+단 완료$/.test(entry.action)) {
            countFeature('row')
            if (before.index === copy.index && !locked && !screen.full && canAskAboutChart())
              offerFeedback(chartArea(copy))
          }
          if (!before.focus && copy.focus) countFeature('focus')
          if ((copy.stickies?.length ?? 0) > (before.stickies?.length ?? 0)) countFeature('sticky')
          if (copy.regions.length > before.regions.length) {
            countFeature(copy.regions.at(-1)?.mode === 5 ? 'chart' : 'region')
          }
        }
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
    if (files.every((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name))) {
      open({ name: 'pdfBundle', files, folder: dialog?.name === 'add' ? dialog.folder : undefined })
      return
    }
    if (!files.every(isPhotoFile)) {
      notice(tr('JPG와 PNG 사진만 함께 묶을 수 있어요.'))
      return
    }
    open({ name: 'photoSetup', files, folder: dialog?.name === 'add' ? dialog.folder : undefined })
  }
  async function upload(input: File | File[], old?: NonNullable<Legacy['pdfs']>[number]) {
    await run(tr('도안을 여는 중…'), async () => {
      const f = Array.isArray(input)
        ? await bundle(input).catch(() => {
            throw Error(tr('PDF를 묶지 못했어요. 암호 보호 여부를 확인하거나 각각 열어 주세요.'))
          })
        : input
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
      if (!old && (dialog?.name === 'add' || dialog?.name === 'pdfBundle') && dialog.folder)
        next.folder = dialog.folder
      if (next.pages !== pages) throw Error(tr('원본 쪽 수가 기록과 달라요.'))
      if (pdf && !old) {
        open({ name: 'pdfSetup', draft: next, file: f, sizes })
        return
      }
      await activate(next, f)
      if (!old) countFeature('image')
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
    open({ name: 'sectionKind' })
  }
  function beginSelection(goal?: Feature | 'chartSelection') {
    setSelectionGoal(goal)
    close()
    setTool('select')
    edit((v) => {
      v.focus = false
    })
  }
  function launch(action: Feature) {
    if (locked || editing || unavailable(b, action)) return
    close()
    showSymbols(false)
    switch (action) {
      case 'backup':
      case 'screen':
        return open({ name: 'settings', section: action })
      case 'shape':
        if (r) return open({ name: 'tasks' })
        return beginSelection(action)
      case 'stitchCount':
        return open({ name: r?.parts ? 'tasks' : 'stitchCount' })
      case 'recentRows':
      case 'size':
      case 'library':
      case 'add':
      case 'log':
      case 'kit':
      case 'manage':
        return open({ name: action })
      case 'symbols':
        return showSymbols(true)
      case 'repeat':
      case 'partial':
      case 'group':
      case 'length':
      case 'grid':
        return beginSelection(action)
      case 'section':
        return select()
      case 'split':
      case 'rotate':
      case 'pages':
        if (b.focus)
          edit((v) => {
            v.focus = false
          })
        setTool('pan')
        return readerPicker.current?.(action)
      default:
        if (b.focus || (action === 'sticky' && b.hideStickies))
          edit((v) => {
            v.focus = false
            if (action === 'sticky') v.hideStickies = false
          })
        setTool(action)
    }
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
      if (r?.path && !pathRun(r)) {
        if (locked) notice(tr('도안 잠금을 풀고 시작 칸을 선택하세요.'))
        else open({ name: 'path' })
        return
      }
      const label = advanceLabel(latest.current)
      if (!label) return
      const rapid = advanceCheck !== 'off' ? repeatPress(latest.current, label) : undefined
      if (rapid) tips.rapid()
      if (rapid === 'ignore') return
      if (r && partCounts(r).some((p) => p.after < 0)) {
        notice(tr('부위별 코 수를 확인하세요.'))
        return
      }
      if (
        rapid ||
        advanceCheck === 'always' ||
        (keyboard && advanceCheck === 'space') ||
        (r && withinRow(r).some((t) => t.count < t.goal))
      ) {
        open({ name: 'advance', keyboard, recentRow: rapid?.row })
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
          '.paperNote,.stickyTab,.stickyTarget,.stickyBar,.stitchGuide,.symbolButton,.chartFeedback',
        ) ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as Element)?.tagName)
      )
        return
      if (e.key === '/' && !locked && !e.repeat) {
        e.preventDefault()
        open({ name: 'help' })
        return
      }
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
      case 'path':
        return (
          r?.path && (
            <PathPicker
              book={b}
              r={r}
              x={d.x}
              close={close}
              apply={(patch) => {
                edit((v) => Object.assign(current(v)!, patch))
                close()
              }}
            />
          )
        )
      case 'sectionKind':
        return popup(
          tr('어떤 구간을 읽을까요?'),
          <div className="sectionKinds">
            <button type="button" aria-label={tr('서술형')} onClick={() => beginSelection()}>
              <AlignLeft size={24} />
              <span>
                <b>{tr('서술형')}</b>
                <small>{tr('글로 된 설명을 위에서 아래로 읽어요.')}</small>
              </span>
              <ChevronRight size={18} />
            </button>
            <button
              type="button"
              aria-label={tr('차트형')}
              onClick={() => beginSelection('chartSelection')}
            >
              <Grid3X3 size={24} />
              <span>
                <b>{tr('차트형')}</b>
                <small>{tr('차트를 넉넉히 감싸도록 두 점을 찍어 주세요.')}</small>
              </span>
              <ChevronRight size={18} />
            </button>
          </div>,
        )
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
      case 'recentRows': {
        const canUndo = p ? !!step(p) : !!(b.index || r?.done || (freeReading(b) && b.freeRows))
        return popup(
          tr('최근 단 기록'),
          <RecentRows
            b={b}
            undo={
              canUndo
                ? () => {
                    close()
                    advance(-1)
                  }
                : undefined
            }
            jump={!locked && (r || freeReading(b)) ? () => open({ name: 'jump' }) : undefined}
          />,
        )
      }
      case 'advance': {
        const stitches = stitchesAfterStep(b)
        const across = r && acrossProgress(r)
        return popup(
          tr('단 완료 확인'),
          <>
            <div className="advanceSummary">
              {d.recentRow && (
                <b className="rapidRow">
                  {tr('방금 {0}단을 완료했어요. 다음 단도 완료할까요?', d.recentRow)}
                </b>
              )}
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
              {r &&
                withinRow(r)
                  .filter((t) => t.count < t.goal)
                  .map((t) => (
                    <b key={t.i}>
                      {t.label} · {tr('반복 {0}/{1}회예요. 이대로 단을 완료할까요?', t.count, t.goal)}
                    </b>
                  ))}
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
                <span>{tr('파일 · 여러 PDF 묶기')}</span>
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
            initialCloud={d.name === 'library' && !!d.cloud}
            drive={() => open({ name: 'settings', section: 'drive' })}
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
            rotate={locked || editing || unavailable(b, 'rotate') ? undefined : () => launch('rotate')}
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
            library={() => open({ name: 'library', cloud: true })}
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
                aria-label={tr('단 완료 확인')}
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
                <option value="space">{tr('스페이스바와 빠른 연속 입력 시 확인')}</option>
                <option value="always">{tr('버튼을 눌러도 항상 확인')}</option>
                <option value="off">{tr('확인 없이 바로 완료')}</option>
              </select>
              {advanceCheck !== 'off' && (
                <small>
                  {tr('1초 안에 다시 누르면 한 번만 세고, 10초 안에 누르면 한 번 더 확인해요.')}
                </small>
              )}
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
                  next.pageTurns = structuredClone(b.pageTurns)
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
      case 'pdfBundle':
        return (
          <PdfBundle files={d.files} busy={!!busy} close={close} save={(files) => void upload(files)} />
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
                countFeature('image')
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
                countFeature('pdf')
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
                run(tr('도안 저장 중…'), async () => {
                  await activate({
                    ...makeBook(crypto.randomUUID(), title.trim(), 'text'),
                    folder: d.folder,
                    pieces: [piece],
                  })
                  countFeature('text')
                })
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
            sourceRowPicker={sourceRowPicker}
            startNow={index < 0 && b.index === b.regions.length}
            initial={draft}
            selectionSize={d.name === 'region' ? d.selectionSize : undefined}
            rising={d.name === 'region' ? d.rising : undefined}
            showRepeats={d.name === 'region' && d.showRepeats}
            guide={d.name === 'region' ? d.guide : undefined}
            preview={d.name === 'region' ? d.preview : undefined}
            bands={d.name === 'region' ? d.bands : undefined}
            index={index}
            tasks={d.name === 'tasks'}
            completed={index >= 0 && index < b.index}
            close={close}
            save={(value, following) => {
              edit((v) => {
                const savedIndex = index < 0 ? v.regions.length : index
                if (index < 0) {
                  delete v.readingLine
                  v.regions.push(value)
                  if (following) v.regions.push(following)
                } else {
                  const prev = v.regions[index]
                  if (
                    prev.mode !== value.mode ||
                    prev.first !== value.first ||
                    prev.times !== value.times ||
                    JSON.stringify(partialRanges(prev)) !== JSON.stringify(partialRanges(value)) ||
                    // A length section's line cycle doesn't affect row checkpoints.
                    (value.mode !== 3 && (prev.rows !== value.rows || limit(prev) !== limit(value)))
                  )
                    sectionChanged(v, index)
                  else if (
                    prev.across?.span?.join() !== value.across?.span?.join() ||
                    prev.across?.single !== value.across?.single ||
                    prev.across?.stitches !== value.across?.stitches ||
                    prev.across?.repeats !== value.across?.repeats
                  )
                    clearChartOffsets(v, index)
                  const schedules = (s: typeof value) =>
                    s.counters.map((t) => (t.within ? [t.start, t.interval, t.times, t.within] : null))
                  if (JSON.stringify(schedules(prev)) !== JSON.stringify(schedules(value))) {
                    for (const entry of v.log ?? []) {
                      const point = entry.point
                      if (point && 'rows' in point && point.index === index) delete point.counts
                    }
                  }
                  v.regions[index] = value
                }
                if (v.index === savedIndex) v.page = value.page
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
      case 'stitchCount':
        return <StitchCountEditor book={b} edit={edit} close={close} />
      case 'stitchReminder':
        return <StitchReminderEditor book={b} edit={edit} close={close} />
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
              if (!measure && r?.parts && openEnd(r)) {
                const issue = validateRegion({ ...r, done: x - r.first })
                if (issue) {
                  notice(issue)
                  return
                }
              }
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
        return <HelpDialog book={b} launch={launch} close={close} practice={() => open({ name: 'tour' })} />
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
          dialog?.name === 'pdfBundle' ||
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
        multiple
        aria-label={tr('도안 파일')}
        onChange={(e) => {
          importSelection(Array.from(e.target.files ?? []))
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
      <header
        className={editing ? 'editingHeader' : 'readerHeader'}
        data-expanded={(expandedHeader && !locked) || undefined}
        onKeyDown={(e) => {
          if (e.key === 'Escape') expandHeader(false)
        }}
      >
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
          {!editing && (
            <button
              className="openHelp"
              aria-keyshortcuts="/"
              disabled={locked}
              aria-label={tr('도움말')}
              title={tr('기능 찾기')}
              aria-haspopup="dialog"
              onClick={() => open({ name: 'help' })}
            >
              <Search size={19} />
              <span className="searchLong">{tr('기능 찾기')}</span>
              <span className="searchShort">{tr('찾기')}</span>
              <kbd aria-hidden="true">/</kbd>
            </button>
          )}
        </div>
        <div className="headerActions">
          {!editing && (
            <button
              className="headerMore"
              disabled={locked}
              aria-label={tr(expandedHeader ? '닫기' : '상단 메뉴')}
              aria-expanded={expandedHeader && !locked}
              onClick={() => expandHeader(!expandedHeader)}
            >
              <Ellipsis size={21} />
              {!expandedHeader && (news.unread || sync?.error || update.available) && (
                <i className="newsDot" aria-hidden="true" />
              )}
            </button>
          )}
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
      <main
        ref={workspace}
        className={[
          left ? 'panelLeft' : '',
          editing ? 'editing' : '',
          !p && !editing && !screen.full ? 'readerMain' : '',
        ].join(' ')}
      >
        {p ? (
          <TextReader {...props} screen={screen} locked={locked} />
        ) : (
          <Reader
            {...props}
            screen={screen}
            key={b.id}
            locked={locked}
            tool={tool}
            chartSelection={
              selectionGoal === 'chartSelection' || selectionGoal === 'grid' || editing?.mode === 5
            }
            addSection={select}
            setTool={changeTool}
            readerPicker={readerPicker}
            highlighted={tips.highlighted}
            follow={follow}
            b={readerBook}
            edit={editing ? editReader : edit}
            editing={editing}
            chartPreview={chartPreview}
            sourceRowPicker={sourceRowPicker}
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
            feedback={
              feedbackArea &&
              feedbackArea === chartArea(b) &&
              !locked &&
              !dialog &&
              !busy &&
              !symbols &&
              tool === 'pan' && <ChartFeedback key={feedbackArea} area={feedbackArea} />
            }
            intro={
              !locked && (
                <>
                  {tips.tip && !symbols && !screen.full && (tool === 'pan' || tool === 'highlight') && (
                    <FeatureTip key={tips.tip} tip={tips.tip} hide={tips.hide} launch={launch} />
                  )}
                  {b.kind !== 'demo' && (
                    <WorkHints
                      key={b.id}
                      b={b}
                      open={open}
                      go={go}
                      synced={sync?.synced(b.id)}
                      syncing={!!sync?.enabled(b.id)}
                    />
                  )}
                </>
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
