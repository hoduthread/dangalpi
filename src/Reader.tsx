import { flushSync } from 'react-dom'
import { usePdfLayout, useReaderPages } from './PdfLayout'
import { PdfSide } from './PdfSide'
import { Toolbox } from './Toolbox'
import { CreatePortal, PortalList, PortalPins, opposite, pointBox, type Destination } from './Portals'
import { AcrossBand } from './ChartTools'
import { SelectionLens } from './ChartInspection'
import { countFeature } from './visits'
import { ScreenButton, type ReaderScreen } from './ReaderScreen'
import { ChartOverlay, ChartPin, ChartOutline } from './ChartOverlay'
import { ChartRulers, RulerOptions, useChartColumns } from './ChartRulers'
import {
  fitted,
  gridBounds,
  gridContains,
  gridMap,
  gridPin,
  cornersOf,
  turnPoint,
  turnBox,
} from './chartGeometry'
import { pathRange, cellAt } from './chartPath'
import { writtenMode } from './groupBands'
import { acrossProgress, chartDirection } from './chart'
import { tr, language } from './i18n.ts'
import { inPassage } from './links'
import {
  BookmarkCheck,
  BookOpen,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  BookmarkMinus,
  CircleCheck,
  Columns2,
  Eraser,
  Ellipsis,
  Focus,
  Eye,
  EyeOff,
  Hand,
  Highlighter,
  FileText,
  Minus,
  Orbit,
  CornerUpLeft,
  PanelRightOpen,
  PenLine,
  PencilRuler,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Crop,
  Square,
  SquareCheck,
  StickyNote,
  SunMedium,
  ScanLine,
  Target,
  Undo2,
  Trash2,
  X,
} from 'lucide-react'
import {
  useCallback,
  useImperativeHandle,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react'
import { originalScan, sameFrame, type Scan } from './photoScan'
import { ContextMenu, type MenuAnchor, type MenuAction } from './ContextMenu'
import {
  band,
  box,
  clamp,
  crop,
  current,
  freeReading,
  toggleReadingLine,
  inside,
  line,
  locate,
  markedRow,
  markerPoints,
  readingBand,
  region,
  removeBookmark,
  sizes,
  type Book,
  type Box,
  type Point,
  type PortalEnd,
  type Region,
  type Stroke,
} from './model'
import { detect, nearbyRow, useCanvas } from './render'
import { PdfDetail } from './PdfDetail'
import { PdfLinks, usePdfLinkGesture } from './PdfLinkLayer'
import { pdfPoint, type PdfTarget } from './pdfLinks'
import { Icon, Modal, type Base } from './ui'
import { PageNote, StickyBar, updateSticky } from './StickyNotes'
import { makeSticky } from './stickies'
import { PageBrowser } from './PageBrowser'
import { PlacesDialog } from './PlacesDialog'
import { activatePlace, addReference, placeBookmark, placeName, places, type PlaceKind } from './places'
const tools = {
  pan: ['이동', Hand],
  bookmark: ['책갈피', BookmarkPlus],
  stitch: ['코 마커', Columns2],
  sticky: ['붙임 메모', StickyNote],
  highlight: ['형광펜', Highlighter],
  pen: ['펜', PenLine],
  check: ['체크', CircleCheck],
  eraser: ['지우개', Eraser],
} as const
type ToolbarTool = keyof typeof tools
export type Tool = ToolbarTool | 'select' | 'rotateSelection' | 'reference' | 'portal'
type Action = Tool | 'column'
type Props = Base & {
  chartSelection?: boolean
  addSection?: () => void
  highlighted?: () => void
  readerPicker?: RefObject<((target: 'split' | 'pages' | 'rotate') => void) | null>
  screen?: ReaderScreen
  symbols?: boolean
  toggleSymbols?: () => void
  practiceStep?: number
  locked: boolean
  tool: Tool
  setTool: (t: Tool) => void
  follow: number
  editing?: Region
  chartPreview?: Region
  sourceRowPicker?: RefObject<((row: number, y?: number) => void) | null>
  editingIndex: number
}
const palette = ['#d04f35', '#2f6399', '#26846a', '#8359a5', '#252823']
const highlights = ['#ffc43a', '#ff7e88', '#50cbbd', '#82b6fd', '#cf9dff']
function rect([x, y, w, h]: Box) {
  return { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' }
}
function dist([x, y]: Point, [a, b]: Point, [c, d]: Point, ratio: number) {
  const dx = c - a,
    dy = (d - b) * ratio,
    px = x - a,
    py = (y - b) * ratio
  const t = clamp((px * dx + py * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return Math.hypot(px - t * dx, py - t * dy)
}
function erase(items: Stroke[], p: Point, radius: number, ratio: number, clip: Box) {
  const remaining = items.filter((s) => {
    if (s.tool === 'highlight') {
      const [x, y, w, h] = box(s.pts[0], s.pts.at(-1)!)
      // In focus mode, only the visible part of a highlight can be touched.
      const left = Math.max(x, clip[0]),
        right = Math.min(x + w, clip[0] + clip[2])
      const top = Math.max(y, clip[1]),
        bottom = Math.min(y + h, clip[1] + clip[3])
      if (right <= left || bottom <= top) return true
      const dx = p[0] - clamp(p[0], left, right)
      const dy = p[1] - clamp(p[1], top, bottom)
      return Math.hypot(dx, dy * ratio) > radius
    }
    // Checks store a radius, pen strokes store the full line width.
    const reach = radius + (s.tool === 'check' ? s.width : s.width / 2)
    return !s.pts.some((v, i) => dist(p, v, s.pts[i + 1] || v, ratio) <= reach)
  })
  return remaining.length === items.length ? items : remaining
}
function Marks({
  items,
  ratio,
  clip = [0, 0, 1, 1],
  toggle,
}: {
  items: Stroke[]
  ratio: number
  clip?: Box
  toggle?: (i: number) => void
}) {
  return (
    <svg className="marks" viewBox={'0 0 1000 ' + 1000 * ratio} preserveAspectRatio="none">
      {items.map(({ tool, color, width, pts, checked }, i) => {
        const [x, y] = pts[0],
          w = width * 1000
        if (tool === 'check' && checked !== undefined) {
          const interactive = !!toggle && inside(pts[0], clip)
          return (
            <g
              key={i}
              className="paperCheckbox"
              transform={`translate(${x * 1000} ${y * 1000 * ratio}) scale(${w})`}
              role="checkbox"
              aria-label={tr('체크박스')}
              aria-checked={checked}
              aria-disabled={!interactive}
              tabIndex={interactive ? 0 : undefined}
              onKeyDown={(e) => {
                if (!interactive || (e.key !== ' ' && e.key !== 'Enter')) return
                e.preventDefault()
                e.stopPropagation()
                if (!e.repeat) toggle(i)
              }}
            >
              <rect
                x="-0.92"
                y="-0.92"
                width="1.84"
                height="1.84"
                rx=".32"
                stroke={color}
                strokeWidth=".16"
                fill={checked ? color : 'white'}
              />
              {checked && (
                <path
                  d="M-.51 0l.35.36.68-.76"
                  fill="none"
                  stroke="white"
                  strokeWidth=".22"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </g>
          )
        }
        if (tool === 'check')
          return (
            <g key={i} transform={`translate(${x * 1000} ${y * 1000 * ratio}) scale(${w})`}>
              <circle r="1" fill={color} stroke="white" strokeWidth=".08" />
              <path d="M-.5 0l.35.35.64-.72" stroke="white" strokeWidth=".22" fill="none" />
            </g>
          )
        if (tool === 'highlight') {
          const [a, b, c, d] = box(pts[0], pts.at(-1)!)
          return (
            <rect
              key={i}
              x={a * 1000}
              y={b * 1000 * ratio}
              width={c * 1000}
              height={d * 1000 * ratio}
              fill={color}
              opacity=".42"
            />
          )
        }
        return pts.length === 1 ? (
          <circle key={i} cx={x * 1000} cy={y * 1000 * ratio} r={w / 2} fill={color} />
        ) : (
          <polyline
            key={i}
            points={pts.map(([a, b]) => a * 1000 + ',' + b * ratio * 1000).join(' ')}
            strokeWidth={w}
            stroke={color}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )
      })}
    </svg>
  )
}
function Surface({
  image,
  sizeMarks,
  book,
  page,
  turn,
}: {
  image: HTMLCanvasElement
  sizeMarks?: Box[]
  turn?: number
  book: Book
  page: number
}) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    host.current?.replaceChildren(image)
  }, [image])
  return (
    <>
      <div className="image" ref={host} />
      {book.kind === 'pdf' && <PdfDetail id={book.id} page={page} image={image} turn={turn} />}
      {sizeMarks?.map((area, i) => (
        <span className="sizeMark" key={i} aria-hidden="true" style={rect(area)} />
      ))}
    </>
  )
}
// Fit the unrotated surface inside a turned viewport without re-rendering
// the PDF or changing the coordinate system used by marks and size labels.
function excerptStyle(canvas: HTMLCanvasElement, [x, y, w, h]: Box, turn: number) {
  const aspect = canvas.width / canvas.height
  const width = turn % 2 ? aspect / h : 1 / w
  const height = turn % 2 ? 1 / (w * aspect) : 1 / h
  const u = x + w / 2,
    v = y + h / 2
  return {
    ...rect([0.5 - u * width, 0.5 - v * height, width, height]),
    transformOrigin: u * 100 + '% ' + v * 100 + '%',
    transform: 'rotate(' + turn * 90 + 'deg)',
  }
}
function Reference({
  b,
  edit,
  linked,
  paper,
}: Base & {
  linked?: { page: number; rect: Box }
  paper?: RefObject<HTMLDivElement | null>
}) {
  const ref = linked ?? b.reference!
  const choices = linked ? [] : places(b, 'reference')
  const { canvas, error, sizeMarks } = useCanvas(b, ref.page)
  const [zoom, set] = useState(1)
  const [folded, setFolded] = useState(false)
  const bookmark = useRef<{ top: number; foldedTop: number; page: number; height: number } | undefined>(
    undefined,
  )
  function toggleFold() {
    const view = paper?.current
    if (!view) return
    const top = view.scrollTop
    const height = view.scrollHeight
    flushSync(() => setFolded(!folded))
    // A taller viewport clamps scrollTop at the bottom of the page. Restore
    // only that automatic shift, leaving deliberate page changes and pans alone.
    if (!folded) {
      bookmark.current = { top, foldedTop: view.scrollTop, page: b.page, height }
    } else {
      const saved = bookmark.current
      if (saved && saved.page === b.page && saved.foldedTop === top && saved.height === view.scrollHeight)
        view.scrollTop = saved.top
      bookmark.current = undefined
    }
  }
  const [, , w, h] = ref.rect
  const turn = (!linked ? b.reference?.turn : undefined) ?? b.pageTurns?.[ref.page] ?? 0
  const raw = canvas ? (canvas.width * w) / (canvas.height * h) : 1
  const aspect = turn % 2 ? 1 / raw : raw
  return (
    <aside className={linked ? 'linkedRef' : 'reference'} data-folded={folded || undefined}>
      <div className="spread">
        {linked ? (
          <b>B · {tr('{0}쪽', ref.page + 1)}</b>
        ) : (
          <div className="placeSelect">
            <b>{b.reference?.name || tr('참고 ·') + ' ' + tr('{0}쪽', ref.page + 1)}</b>
            {choices.length > 1 && (
              <>
                <ChevronDown size={16} />
                <select
                  aria-label={tr('참고 자료 전환')}
                  value={0}
                  onChange={(e) => {
                    const index = Number(e.target.value)
                    edit((d) => activatePlace(d, 'reference', index))
                  }}
                >
                  {choices.map((area, index) => (
                    <option key={index} value={index}>
                      {placeName(area, 'reference')} · {tr('{0}쪽', area.page + 1)}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        )}
        <div className="row">
          {!linked && (
            <Icon
              className="foldReference"
              label={tr(folded ? '참고 창 펼치기' : '참고 창 접기')}
              aria-expanded={!folded}
              icon={folded ? ChevronUp : ChevronDown}
              onClick={toggleFold}
            />
          )}
          {!linked && (
            <Icon
              label={tr('참고 영역 회전')}
              icon={RotateCw}
              onClick={() =>
                edit((d) => {
                  d.reference!.turn = (turn + 1) % 4
                })
              }
            />
          )}
          <Icon label={tr('참고 축소')} icon={Minus} onClick={() => set(Math.max(1, zoom - 0.5))} />
          <button onClick={() => set(1)}>{zoom * 100}%</button>
          <Icon label={tr('참고 확대')} icon={Plus} onClick={() => set(Math.min(6, zoom + 0.5))} />
          {!linked && (
            <Icon
              label={tr('참고 창 닫기')}
              icon={X}
              onClick={() => edit((d) => (d.reference!.expanded = false))}
            />
          )}
        </div>
      </div>
      {canvas ? (
        <div className="refScroll">
          <div
            style={{
              position: 'relative',
              overflow: 'hidden',
              width: 100 * zoom + '%',
              // Fit the chart to the available height, with a width floor for narrow excerpts.
              maxWidth: linked
                ? undefined
                : `max(var(--referenceMin, 50%) * ${zoom}, var(--referenceHeight) * ${zoom * aspect})`,
              marginInline: 'auto',
              aspectRatio: String(aspect),
            }}
          >
            <div style={{ position: 'absolute', ...excerptStyle(canvas, ref.rect, turn) }}>
              <Surface image={canvas} sizeMarks={sizeMarks} book={b} page={ref.page} turn={turn} />
              <Marks items={b.ink[ref.page] || []} ratio={canvas.height / canvas.width} />
            </div>
          </div>
        </div>
      ) : (
        error || tr('불러오는 중…')
      )}
    </aside>
  )
}
type Drag = {
  id: number
  action: Action
  start: Point
  pts: Point[]
  at: Point
  scroll: Point
  items: Stroke[]
  markerRow?: Point
  verticalMarker?: boolean
  moved?: boolean
}
export function Reader(props: Props) {
  const full = !!props.screen?.full
  const [showTools, toolsOpen] = useState(false)
  useEffect(() => {
    if (!full) toolsOpen(false)
    else if (props.tool !== 'pan') toolsOpen(true)
  }, [full, props.tool])
  const { b, edit, open, notice, tool, setTool, follow, editing, editingIndex } = props
  const strip = b.focus ? crop(b) : undefined
  const focus = !!strip
  const scroll = useRef<HTMLDivElement>(null)
  const layout = usePdfLayout(b, focus || !!props.practiceStep)
  const { continuous, spread, first, last: lastPage, side } = layout
  const pages = useReaderPages(b, layout, scroll)
  const { canvas, error, sideSheet } = pages
  const pdfGesture = usePdfLinkGesture()
  const pdfJump = useRef<PdfTarget | undefined>(undefined)
  const [browsing, setBrowsing] = useState(false)
  const [more, setMore] = useState(false)
  const shortLabels = ['en', 'es'].includes(language())
  const [rotating, setRotating] = useState(false)
  const sideTurn = side === undefined ? 0 : (b.pageTurns?.[side] ?? 0)
  const pageTurn = b.pageTurns?.[b.page] ?? 0
  function rotatePage(by: number) {
    setRotating(false)
    setTool('pan')
    edit((d) => {
      d.focus = false
      const turns = (d.pageTurns ??= {})
      const value = (pageTurn + by + 4) % 4
      if (value) turns[b.page] = value
      else delete turns[b.page]
      if (!Object.keys(turns).length) delete d.pageTurns
    })
  }
  useImperativeHandle(props.readerPicker, () => (target: 'split' | 'pages' | 'rotate') => {
    if (target === 'split') layout.chooseSide()
    else if (target === 'rotate') setRotating(true)
    else setBrowsing(true)
  })
  const [portalDialog, showPortal] = useState<'list' | PortalEnd>()
  const portalTap = useRef<Point | undefined>(undefined)
  const [arrival, arrive] = useState<Destination>()
  const canPortal = b.pages > 1 && !editing && !props.practiceStep
  const [managing, setManaging] = useState<false | 'list' | 'removePin'>(false)
  const [addingPin, setAddingPin] = useState(false)
  const [pinJump, jumpPin] = useState(0)
  const [showWithPartner, setShowWithPartner] = useState(false)
  useEffect(() => {
    if (tool !== 'bookmark') setAddingPin(false)
  }, [tool])
  const [color, setColor] = useState(0),
    [weight, setWeight] = useState(1)
  const eraserRadius = [5, 10, 18][weight]
  const eraserCursor = useRef<HTMLDivElement>(null)
  const [markerHeight, setMarkerHeight] = useState(1)
  const [preview, setPreview] = useState<Stroke[]>(),
    [selection, setSelection] = useState<Box>()
  const [space, setSpace] = useState({ w: 880, h: 700 })
  const [firstCorner, setFirstCorner] = useState<{ point: Point; nearTop: boolean }>()
  const [lens, setLens] = useState<{
    point: Point
    at: Point
    origin: Point
    sheet: number
    idle?: boolean
  }>()
  const page = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>()),
    drag = useRef<Drag | null>(null),
    pinch = useRef(0)
  // Never redo an erased stroke in a different page coordinate system.
  const histories = useRef(new Map<number, { undo: Stroke[][]; redo: Stroke[][]; frame: Scan }>())
  const frame = b.scans?.[b.page] ?? originalScan()
  const previous = histories.current.get(b.page)
  if (!previous || !sameFrame(previous.frame, frame))
    histories.current.set(b.page, { undo: [], redo: [], frame })
  const hist = histories.current.get(b.page)!,
    inks = b.ink[b.page] || []
  const r = current(b),
    here = r?.page === b.page ? r : undefined
  const visibleRow = editing ? (props.chartPreview?.page === b.page ? props.chartPreview : undefined) : here
  const across = !editing && here ? acrossProgress(here) : null
  const partner = !editing ? here?.links?.partner : undefined
  const [hidePartner, setHidePartner] = useState(false)
  useEffect(() => {
    setHidePartner(false)
    setShowWithPartner(false)
  }, [b.id, b.index])
  const guide = !editing && b.pin?.page === b.page ? b.pin : undefined
  const projectedPin = gridPin(here, guide)
  const reading = !editing && freeReading(b) && b.readingLine?.page === b.page ? b.readingLine : undefined
  const [stickyId, setStickyId] = useState<string>()
  const [connecting, connect] = useState(false)
  const stickyMode = tool === 'sticky' && !editing && !focus
  const selectedNote =
    stickyMode && !b.hideStickies
      ? b.stickies?.find((n) => n.page === b.page && n.id === stickyId)
      : undefined
  const pageNotes =
    !editing && !focus && !b.hideStickies && (stickyMode || tool === 'pan') ? b.stickies : undefined
  function closeNote() {
    connect(false)
    setStickyId(undefined)
    setTool('pan')
  }
  function selectNote(id: string) {
    setStickyId(id)
    connect(false)
    setTool('sticky')
    if (b.stickies?.at(-1)?.id !== id)
      edit((d) => {
        const list = d.stickies!
        const pos = list.findIndex((n) => n.id === id)
        if (pos >= 0) list.push(...list.splice(pos, 1))
      })
  }
  useEffect(() => {
    if (!stickyMode || !selectedNote) {
      setStickyId(undefined)
      connect(false)
    }
  }, [stickyMode, selectedNote?.id])
  const zoomKey = focus ? 'focusZoom' : 'zoom'
  const percent = b[zoomKey] ?? 100
  const maxZoom = b.kind === 'pdf' ? 2400 : 400
  const zoomStep = (up: boolean) => {
    const value = percent - Number(!up)
    return b.kind !== 'pdf' || value < 300 ? 10 : value < 600 ? 50 : value < 1200 ? 100 : 200
  }
  const ratio = pages.ratio(b.page)
  const mobile = window.matchMedia('(max-width:660px)').matches
  const mobileSplit = mobile && side !== undefined
  const focusChart = focus && !editing && here?.mode === 5 ? here : undefined
  const rulers = focusChart && !focusChart.hideChartGrid
  const columns = useChartColumns(focusChart, canvas)
  const gutter = rulers ? (mobile ? 56 : 68) : full ? (mobile ? 12 : 24) : mobile ? 18 : editing ? 24 : 50
  const focusTurn = fitted(here) ? (here.chartTurn ?? pageTurn) : pageTurn
  const turn = focus ? focusTurn : pageTurn
  const sideways = turn % 2 === 1
  const focusGutter = rulers || (full && !sideways) ? gutter : mobile ? 16 : 102
  const base = focus
    ? sideways
      ? Math.min(
          (space.w - focusGutter) / (strip[3] * ratio),
          Math.max((space.h - 55) / strip[2], (space.w * 0.75) / (strip[3] * ratio)),
        )
      : Math.min(
          (space.w - focusGutter) / strip[2],
          Math.max((space.h - 55) / (strip[3] * ratio), (space.w * 0.75) / strip[2]),
        )
    : spread
      ? (space.w - gutter - 12) / 2
      : full
        ? space.w - gutter
        : Math.min(space.w - (mobile ? 18 : editing ? 24 : 50), 790)
  // Fit each sheet to the same display width, including mixed orientations.
  const displayWidth = (Math.max(80, base) * percent) / 100
  const width = sideways && !focus ? displayWidth / ratio : displayWidth,
    height = width * ratio
  const pagePoint = (event: PointerEvent): Point => {
    const p = page.current!.getBoundingClientRect()
    const x = (event.clientX - p.x) / p.width,
      y = (event.clientY - p.y) / p.height
    return turnPoint(tool === 'eraser' ? [x, y] : [clamp(x, 0, 1), clamp(y, 0, 1)], -turn)
  }
  const [menu, setMenu] = useState<MenuAnchor & { point: Point }>()
  const dismissMenu = useCallback(() => setMenu(undefined), [])
  const hold = useRef<number | undefined>(undefined)
  const noteFromFocus = useRef<Point | undefined>(undefined)
  const canMenu = !editing && !props.practiceStep && !props.locked && !!canvas
  useEffect(() => {
    dismissMenu()
    return () => window.clearTimeout(hold.current)
  }, [b.page, tool, focus, canMenu, percent, dismissMenu])
  function showMenu(x: number, y: number) {
    if (!canMenu || !page.current || pointers.current.size > 1) return
    const paper = page.current.getBoundingClientRect()
    const point: Point = [
      clamp((x - paper.x) / paper.width, 0, 1),
      clamp((y - paper.y) / paper.height, 0, 1),
    ]
    hideEraser()
    clearDrag()
    setMenu({ x, y, point: turnPoint(point, -turn), trigger: page.current })
  }
  const zoomAnchor = useRef<Point | undefined>(undefined)
  // Anchors use page coordinates because the same zoom percentage fits a different
  // number of pixels after widening the reader or rotating the tablet.
  function position() {
    const el = page.current,
      view = scroll.current
    if (!el || !view) return
    const p = el.getBoundingClientRect(),
      v = view.getBoundingClientRect()
    return {
      page: b.page,
      layout: layout.mode,
      turn,
      regionCount: b.regions.length,
      focus,
      full,
      left: view.scrollLeft,
      top: view.scrollTop,
      w: v.width,
      h: v.height,
      width: p.width,
      height: p.height,
      x: (v.left + v.width / 2 - p.left) / p.width,
      y: (v.top + v.height / 2 - p.top) / p.height,
    }
  }
  const beforeFocus = useRef<ReturnType<typeof position>>(undefined)
  const beforeAdd = useRef<ReturnType<typeof position>>(undefined)
  const anchor = useRef<ReturnType<typeof position>>(undefined)
  // Pan and zoom belong to this reader, not to a synced book on another device.
  type PortalView = NonNullable<ReturnType<typeof position>> & { zoom: number }
  const portalViews = useRef(new Map<string, PortalView>())
  const portalMove = useRef<Destination | undefined>(undefined)
  const currentLink = arrival && b.portals?.find((l) => l.id === arrival.link.id)
  const arrived =
    arrival && currentLink && currentLink[arrival.end].page === b.page
      ? { link: currentLink, end: arrival.end }
      : undefined
  useEffect(() => {
    if (arrival && !arrived) arrive(undefined)
  }, [arrival, b.page, currentLink])
  function travel(to: Destination, fromMarker = true) {
    const { link, end } = to
    const origin = opposite(end)
    const source = position()
    if (
      source &&
      source.page === link[origin].page &&
      (fromMarker || source.page !== link[end].page) &&
      !focus
    )
      portalViews.current.set(link.id + origin, { ...source, zoom: percent })
    const target = link[end]
    const prev = portalViews.current.get(link.id + end)
    window.clearTimeout(scrollTimer.current)
    passivePage.current = null
    zoomAnchor.current = undefined
    portalMove.current = to
    arrive(to)
    showPortal(undefined)
    setTool('pan')
    edit((d) => {
      d.focus = false
      d.page = target.page
      d.zoom =
        prev?.zoom ?? (target.rect[2] > 0.01 ? clamp(Math.round(90 / target.rect[2]), 100, 300) : 100)
    })
  }
  function startPortal() {
    showPortal(undefined)
    if (focus)
      edit((d) => {
        d.focus = false
      })
    setTool('portal')
  }
  function connectPortal(p: Point) {
    setTool('pan')
    showPortal({ page: b.page, rect: pointBox(p) })
  }
  function remember() {
    const view = scroll.current
    if (view && Math.abs(view.clientWidth - space.w) < 1 && Math.abs(view.clientHeight - space.h) < 1)
      anchor.current = position()
  }
  // In a multi-page view, touching either sheet should work on the very
  // first gesture. Capture precedes the page's bubbling pointer handlers.
  const passivePage = useRef<number | null>(null)
  const settled = useRef(0)
  const scrollTimer = useRef<number>(undefined)
  function activate(n: number) {
    if (n === b.page || props.locked || pointers.current.size) return
    passivePage.current = n
    window.clearTimeout(scrollTimer.current)
    edit((d) => {
      d.page = n
    })
  }
  function onScroll(afterPan = false) {
    remember()
    const view = scroll.current!
    if (rotating || !continuous || (!afterPan && view.scrollTop === settled.current)) return
    window.clearTimeout(scrollTimer.current)
    scrollTimer.current = window.setTimeout(() => {
      if (pointers.current.size || selectedNote || menu || !view.isConnected) return
      const children = view.firstElementChild!.children
      const bottom = view.scrollTop + view.clientHeight
      const y =
        view.scrollTop < 1
          ? 0
          : bottom >= view.scrollHeight - 1
            ? bottom
            : view.scrollTop + view.clientHeight * 0.4
      let lo = 0,
        hi = children.length - 1
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2)
        if ((children[mid] as HTMLElement).offsetTop <= y) lo = mid
        else hi = mid - 1
      }
      activate(lo)
    }, 100)
  }
  useEffect(
    () => () => window.clearTimeout(scrollTimer.current),
    [layout.mode, b.page, props.locked, selectedNote?.id, menu, rotating],
  )
  function selectPreview(area: Box) {
    if (!canvas) return
    const [x, y, w, h] = area
    const preview = document.createElement('canvas')
    const scale = Math.min(1, 900 / (w * canvas.width), 540 / (h * canvas.height))
    preview.width = Math.max(1, Math.round(w * canvas.width * scale))
    preview.height = Math.max(1, Math.round(h * canvas.height * scale))
    preview
      .getContext('2d')!
      .drawImage(
        canvas,
        x * canvas.width,
        y * canvas.height,
        w * canvas.width,
        h * canvas.height,
        0,
        0,
        preview.width,
        preview.height,
      )
    return preview.toDataURL()
  }
  function zoom(val: number) {
    const next = clamp(Math.round(val), 50, maxZoom)
    if (next === percent) return
    const view = scroll.current,
      el = page.current
    if (view && el) {
      const a = view.getBoundingClientRect(),
        p = el.getBoundingClientRect()
      zoomAnchor.current = [(a.x + a.width / 2 - p.x) / p.width, (a.y + a.height / 2 - p.y) / p.height]
    }
    edit((d) => (d[zoomKey] = next))
  }
  function pageTo(n: number) {
    window.clearTimeout(scrollTimer.current)
    if (selectedNote) closeNote()
    edit((d) => {
      d.page = n
      d.focus = false
    })
  }
  useLayoutEffect(() => {
    const el = scroll.current!
    const observer = new ResizeObserver(([e]) =>
      setSpace({ w: e.contentRect.width, h: e.contentRect.height }),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const [locateEdit, locateAgain] = useState(0)
  function followPdfLink(target: PdfTarget) {
    passivePage.current = null
    pdfJump.current = target
    pageTo(target.page)
    locateAgain((n) => n + 1)
  }
  const last = useRef(''),
    lastJump = useRef(0),
    lastFollow = useRef(0)
  const previousSheet = useRef<{
    page: number
    top: number
    mode: string
    index: number
    focusedRow?: Region
  }>(undefined)
  useLayoutEffect(() => {
    if (!page.current) return
    const view = scroll.current!
    const previous = previousSheet.current
    const top = page.current.parentElement!.offsetTop
    const finished = !r && previous?.page === b.page && previous.index + 1 === b.index
    previousSheet.current = {
      page: b.page,
      top,
      mode: layout.mode,
      index: b.index,
      focusedRow: focus ? here : undefined,
    }
    const passive = passivePage.current === b.page
    if (continuous && !passive) {
      // Preserve the anchor when a preceding sheet finishes rendering with
      // different dimensions, even for mixed landscape/portrait documents.
      if (previous?.mode === 'scroll' && previous.page === b.page) {
        // Lazy rendering can run before the pending scroll-to-start event.
        // Keep the reader at the top and let the first page become active.
        if (canvas && view.scrollTop === 0 && settled.current > 0) onScroll()
        else view.scrollTop += top - previous.top
      } else view.scrollTop = Math.max(0, top - 10)
    }
    settled.current = view.scrollTop
    if (!canvas) return
    let p = page.current.getBoundingClientRect()
    const v = view.getBoundingClientRect()
    const key = [
      layout.mode,
      first,
      b.page,
      r?.page,
      r?.done,
      r?.cursor,
      across?.x,
      b.index,
      follow,
      focus,
      turn,
      b.window,
      editing ? editing.rect.join(',') : '',
      editing && visibleRow ? band(visibleRow).join(',') : '',
      visibleRow?.path ? JSON.stringify(pathRange(visibleRow, chartDirection(visibleRow) === 'rtl')) : '',
      editing ? space.w : '',
      // The chart survey can shrink the phone viewport without changing rows.
      editing || (mobile && !full && here?.mode === 5) ? space.h : '',
      locateEdit,
    ].join('/')
    const center = (x: number, y: number) => {
      view.scrollLeft += p.x + x * p.width - v.x - v.width / 2
      view.scrollTop += p.y + y * p.height - v.y - v.height / 2
    }
    const saved = anchor.current
    const originalView = !editing ? beforeAdd.current : undefined
    // Closing the editor changes the panel width. Restore after the PDF sheets
    // have been sized to the reader again, including all preceding pages.
    if (originalView) {
      if (Math.abs(view.clientWidth - space.w) > 1) return
      beforeAdd.current = undefined
    }
    const resized =
      saved &&
      saved.page === b.page &&
      saved.focus === focus &&
      (saved.full !== full ||
        (full &&
          !props.locked &&
          (Math.abs(saved.w - v.width) > 1 ||
            Math.abs(saved.h - v.height) > 1 ||
            Math.abs(saved.width - p.width) > 1)))
    const restoringFocus = !editing && !focus && beforeFocus.current?.page === b.page
    if (!editing && !focus && beforeFocus.current) {
      const original = beforeFocus.current
      beforeFocus.current = undefined
      if (original.page === b.page) {
        if (
          original.turn === turn &&
          original.width === p.width &&
          original.w === v.width &&
          original.h === v.height
        )
          view.scrollTo(original.left, original.top)
        else center(...turnPoint([original.x, original.y], turn - original.turn))
        // Row visibility below must use the restored original position, not the focused strip.
        p = page.current.getBoundingClientRect()
      }
    }
    const destination = portalMove.current
    portalMove.current = undefined
    const jump = pdfJump.current
    pdfJump.current = undefined
    if (jump?.page === b.page && pages.pdfView && !editing && !focus) {
      const [x, y] = pdfPoint(pages.pdfView, jump, turn)
      view.scrollLeft += p.left + x * p.width - v.left - 16
      view.scrollTop += p.top + y * p.height - v.top - 16
      last.current = key
      lastFollow.current = follow
    } else if (destination && destination.link[destination.end].page === b.page && !editing && !focus) {
      const { link, end } = destination
      const prior = portalViews.current.get(link.id + end)
      if (prior) center(...turnPoint([prior.x, prior.y], turn - prior.turn))
      else {
        const [x, y, w, h] = link[end].rect
        center(...turnPoint([x + w / 2, y + h / 2], turn))
      }
      last.current = key
      lastFollow.current = follow
    } else if (passive) {
      passivePage.current = null
      last.current = key
    } else if (guide && lastJump.current !== pinJump) {
      lastJump.current = pinJump
      last.current = key
      center(...turnPoint([guide.x, guide.rect[1] + guide.rect[3] / 2], turn))
    } else if (
      originalView &&
      originalView.page === b.page &&
      originalView.layout === layout.mode &&
      (b.regions.length === originalView.regionCount || b.index < originalView.regionCount)
    ) {
      // Cancelling or queuing a later section leaves the reader where selection began.
      // Starting a new active section still follows its first row.
      last.current = key
      lastFollow.current = follow
      view.scrollTo(originalView.left, originalView.top)
    } else if (finished && !editing) {
      // Losing the last row is not a page jump. Keep the pan (or restored original)
      // even when a bookmark is present. A reloaded focus view has no original.
      last.current = key
      if (previous.focusedRow && !restoringFocus) {
        const [x, y, w, h] = band(previous.focusedRow)
        center(...turnPoint([x + w / 2, y + h / 2], turn))
      }
    } else if (zoomAnchor.current) {
      center(...zoomAnchor.current)
      zoomAnchor.current = undefined
    } else if (
      saved &&
      saved.layout !== layout.mode &&
      saved.page === b.page &&
      !focus &&
      !saved.focus &&
      !editing
    ) {
      last.current = key
      center(clamp(saved.x, 0, 1), clamp(saved.y, 0, 1))
      const splitChange = saved.layout === 'split' || layout.mode === 'split'
      if (saved.top === 0 && (saved.page === 0 || (splitChange && !continuous))) view.scrollTop = 0
    } else if (resized && !editing && key === last.current) {
      const target = here ? band(here) : (reading?.rect ?? guide?.rect)
      let centerY = saved.y
      let keepTop = !focus && saved.top === 0
      if (!focus && target) {
        const [, top, , h] = turnBox(target, turn)
        const y = top + h / 2
        const fromCenter = ((y - saved.y) * saved.height) / saved.h
        // A visible guide can move offscreen when the page grows to the width of a tablet.
        // Preserve the same relative height, without pulling back someone reading elsewhere.
        if (Math.abs(fromCenter) <= 0.5) {
          centerY = y - (clamp(fromCenter, -0.39, 0.39) * v.height) / p.height
          keepTop = false
        }
      }
      center(saved.x, centerY)
      if (keepTop) view.scrollTop = 0
    } else if (key !== last.current) {
      const isFirst = !last.current
      last.current = key
      if (editing && editing.page === b.page) {
        // Keep both ends of a short chart visible. At high zoom follow the active row.
        const outline = turnBox(gridBounds(visibleRow ?? editing), turn)
        const fits = outline[3] * p.height + 32 <= v.height
        const [x, y, w, h] = visibleRow && !fits ? turnBox(band(visibleRow), turn) : outline
        center(x + w / 2, y + (fits ? h / 2 : Math.min(h / 2, (v.height * 0.38) / p.height)))
      } else if (focus) {
        const [x, y, w, h] = turnBox(here ? band(here) : strip, turn)
        const pos = p.y + (y + h / 2) * p.height - v.y
        if (isFirst || pos < 35 || pos > v.height - (mobile ? 115 : 66) || lastFollow.current !== follow)
          center(x + w / 2, y + h / 2)
      } else if (
        here &&
        (!isFirst || b.kind !== 'demo' || here.done !== 11 || band(here)[1] * height > space.h - 40)
      ) {
        const [x, y, w, h] = turnBox(band(here), turn)
        const pos = p.y + (y + h / 2) * p.height - v.y
        const left = p.x + x * p.width - v.x
        if (
          lastFollow.current !== follow ||
          isFirst ||
          ((here.links || here.chartTurn || turn) && (left < 0 || left + w * p.width > v.width))
        )
          center(x + w / 2, y + h / 2)
        else if (pos < 55 || pos > v.height - (mobile ? 88 : 55)) view.scrollTop += pos - v.height / 2
      } else if (reading) {
        const [x, y, w, h] = turnBox(reading.rect, turn)
        if (
          isFirst ||
          lastFollow.current !== follow ||
          p.y + y * p.height < v.y ||
          p.y + (y + h) * p.height > v.bottom
        )
          center(x + w / 2, y + h / 2)
      } else if (guide && !here) center(...turnPoint([guide.x, guide.rect[1]], turn))
      else if (continuous) view.scrollTo(0, Math.max(0, top - 10))
      else if (spread) view.scrollTo(b.page === first ? 0 : p.x - v.x + view.scrollLeft - 12, 0)
      else view.scrollTo(0, 0)
      if (here?.path && !editing) {
        const rtl = chartDirection(here) === 'rtl'
        const range = pathRange(here, rtl)
        if (range) {
          const cell = gridMap(
            here.chartCorners ?? cornersOf(here.rect),
            here.chartEdges,
            here.chartCurves,
          ).at(rtl ? range.right : range.left, (line(here) + 0.5) / here.rows)
          const pos = page.current.getBoundingClientRect().x + turnPoint(cell, turn)[0] * p.width - v.x
          if (pos < 55 || pos > v.width - 18) view.scrollLeft += pos - v.width * (rtl ? 0.8 : 0.2)
        }
      }
      if (here && across && !across.finished) {
        // Follow the next stitch only when it would be hidden at the current zoom.
        const [x, , w] = here.rect
        const origin = page.current.getBoundingClientRect().x
        const col = across.x + across.cell / 2
        const centerX = fitted(here)
          ? turnPoint(
              gridMap(here.chartCorners, here.chartEdges, here.chartCurves).at(
                col,
                (line(here) + 0.5) / here.rows,
              ),
              turn,
            )[0]
          : x + w * col
        const next = origin + centerX * p.width - v.x
        if (next < (mobile ? 8 : 60) || next > v.width - 12) view.scrollLeft += next - v.width / 2
      }
      lastFollow.current = follow
    }
    settled.current = view.scrollTop
    remember()
  }, [
    layout.mode,
    first,
    pages.sheets,
    turn,
    full,
    canvas,
    width,
    height,
    focus,
    r?.done,
    r?.cursor,
    across?.x,
    b.window,
    b.index,
    b.page,
    follow,
    pinJump,
    arrival,
    editing,
    visibleRow,
    space.w,
    space.h,
    locateEdit,
  ])
  function createNote(p: Point) {
    const paper = page.current!.getBoundingClientRect(),
      frame = scroll.current!.getBoundingClientRect()
    const x = Math.max(0, (frame.left - paper.left) / paper.width)
    const y = Math.max(0, (frame.top - paper.top) / paper.height)
    const right = Math.min(1, (frame.right - paper.left) / paper.width)
    const bottom = Math.min(1, (frame.bottom - paper.top - (mobile && full ? 62 : 0)) / paper.height)
    if (right <= x || bottom <= y) return
    const note = makeSticky(b.page, p, width, height, turnBox([x, y, right - x, bottom - y], -turn))
    edit((v) => {
      if (v.hideStickies) v.hideStickies = false
      ;(v.stickies ??= []).push(note)
    })
    setStickyId(note.id)
    connect(false)
    setTool('sticky')
  }
  // Place the editor only once the full page has its normal zoom and scroll position.
  useLayoutEffect(() => {
    if (focus || !page.current || !canvas || !noteFromFocus.current) return
    const point = noteFromFocus.current
    noteFromFocus.current = undefined
    createNote(point)
  }, [focus, canvas])
  function clearDrag() {
    window.clearTimeout(hold.current)
    drag.current = null
    setSelection(undefined)
    setLens(undefined)
    setPreview(undefined)
  }
  useEffect(() => {
    clearDrag()
    setFirstCorner(undefined)
    pointers.current.clear()
  }, [b.id, b.page, tool, props.locked])
  function commit(items: Stroke[]) {
    hist.undo.push(inks)
    if (hist.undo.length > 60) hist.undo.shift()
    hist.redo = []
    edit((d) => (d.ink[d.page] = items))
  }
  function undo(redo = false) {
    const items = (redo ? hist.redo : hist.undo).pop()
    if (!items) return
    ;(redo ? hist.undo : hist.redo).push(inks)
    edit((d) => (d.ink[d.page] = items))
  }
  useEffect(() => {
    if (props.locked) return
    function keys(e: KeyboardEvent) {
      if (
        document.querySelector('dialog[open]') ||
        /INPUT|SELECT|TEXTAREA/.test((e.target as Element)?.tagName)
      )
        return
      if (editing) {
        if (e.key === 'Escape' && tool === 'select') {
          clearDrag()
          setTool('pan')
        }
        return
      }
      if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        if (!e.repeat) undo(e.shiftKey || e.key.toLowerCase() === 'y')
      }
      if (e.key === 'Escape' && !full) {
        clearDrag()
        if (stickyMode) {
          if (connecting) connect(false)
          else closeNote()
          return
        }
        setTool('pan')
        edit((d) => (d.focus = false))
      }
    }
    const el = scroll.current!
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        zoom(percent - Math.sign(e.deltaY) * zoomStep(e.deltaY < 0))
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', keys)
    return () => {
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', keys)
    }
  })
  function distance() {
    const [a, b] = [...pointers.current.values()]
    return Math.hypot(a[0] - b[0], a[1] - b[1])
  }
  function showEraser(e: PointerEvent) {
    const cursor = eraserCursor.current
    if (!cursor || pointers.current.size > 1 || (e.pointerType === 'touch' && !drag.current)) return
    const point = turn ? pagePoint(e) : undefined
    const x = point ? point[0] * width : e.clientX
    const y = point ? point[1] * height : e.clientY
    cursor.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`
    cursor.hidden = false
  }
  function hideEraser() {
    if (eraserCursor.current) eraserCursor.current.hidden = true
  }
  function aim(sheet: DOMRect, point: Point, origin: Point, n = b.page, idle = false) {
    // Project page coordinates back to the screen, including rotated pages in spreads.
    const rotation = n === b.page ? turn : (b.pageTurns?.[n] ?? 0)
    const screenPoint = (p: Point): Point => {
      const [x, y] = turnPoint(p, rotation)
      return [sheet.x + x * sheet.width, sheet.y + y * sheet.height]
    }
    setLens({ point, at: screenPoint(point), origin: screenPoint(origin), sheet: n, idle })
  }
  function hoverSection(e: PointerEvent, n: number) {
    if (
      tool !== 'select' ||
      props.locked ||
      e.pointerType === 'touch' ||
      e.buttons ||
      pointers.current.size
    )
      return
    const sheet = e.currentTarget.getBoundingClientRect()
    const rotation = n === b.page ? turn : (b.pageTurns?.[n] ?? 0)
    const point = turnPoint(
      [(e.clientX - sheet.x) / sheet.width, (e.clientY - sheet.y) / sheet.height],
      -rotation,
    )
    aim(sheet, point, n === b.page ? (firstCorner?.point ?? point) : point, n, true)
  }
  // Before the first pointer movement (also on touch), start in the visible
  // part of the page. Scrolling or zooming must resample under a stationary cursor.
  function refreshSectionLens() {
    if (tool !== 'select' || props.locked || pointers.current.size || !page.current || !canvas) return
    const view = scroll.current!.getBoundingClientRect()
    const sheet = page.current.getBoundingClientRect()
    const left = Math.max(view.left, sheet.left),
      right = Math.min(view.right, sheet.right)
    const top = Math.max(view.top, sheet.top),
      bottom = Math.min(view.bottom, sheet.bottom)
    if (left >= right || top >= bottom) return
    const [x, y] = lens?.at ?? [(left + right) / 2, (top + bottom) / 2]
    const point = turnPoint(
      [
        (clamp(x, left, right) - sheet.left) / sheet.width,
        (clamp(y, top, bottom) - sheet.top) / sheet.height,
      ],
      -turn,
    )
    aim(sheet, point, firstCorner?.point ?? point, b.page, true)
  }
  useEffect(refreshSectionLens, [tool, props.locked, canvas, b.page, width, height, turn, space.w, space.h])
  function start(e: PointerEvent) {
    portalTap.current = undefined
    if (props.locked || !canvas || !page.current) return
    if (e.button === 2 || (e.button === 0 && e.ctrlKey && /Mac/.test(navigator.platform))) return
    if (menu) {
      dismissMenu()
      return
    }
    pdfGesture.capture(e)
    const at: Point = [e.clientX, e.clientY]
    pointers.current.set(e.pointerId, at)
    if (pointers.current.size > 1) {
      hideEraser()
      clearDrag()
      pinch.current = distance() / percent
      return
    }
    const p = pagePoint(e),
      view = scroll.current!
    let action: Action = e.button > 0 ? 'pan' : tool
    if (action === 'select') aim(e.currentTarget.getBoundingClientRect(), p, firstCorner?.point ?? p)
    if (action === 'rotateSelection') aim(e.currentTarget.getBoundingClientRect(), p, p)
    const vertical = !!((here?.chartTurn ?? 0) % 2)
    const axis = vertical ? 1 : 0
    if (
      action === 'stitch' &&
      guide &&
      b.stitch &&
      Math.abs(
        p[axis] -
          (projectedPin
            ? projectedPin.map.at(projectedPin.u, projectedPin.map.inverse(p)[1])[axis]
            : guide.x),
      ) *
        (vertical ? height : width) <
        10 &&
      Math.abs(p[1 - axis] - guide.rect[1 - axis]) * (vertical ? width : height) > 18
    )
      action = 'column'
    const inChart = fitted(here) && gridContains(here, p)
    const verticalMarker = action === 'highlight' && (inChart ? vertical : sideways)
    const markerBand = verticalMarker && inChart ? band(here, locate(here, p[1], p[0])) : undefined
    drag.current = {
      id: e.pointerId,
      action,
      start: p,
      pts: [p],
      at,
      scroll: [view.scrollLeft, view.scrollTop],
      items: inks,
      verticalMarker,
      markerRow: markerBand
        ? [markerBand[0], markerBand[0] + markerBand[2]]
        : action === 'highlight'
          ? verticalMarker
            ? nearbyRow(canvas, p, true)
            : (markedRow(b, p) ?? nearbyRow(canvas, p))
          : undefined,
    }
    if (canMenu && action === 'pan' && e.pointerType === 'touch') {
      const pending = drag.current
      hold.current = window.setTimeout(() => {
        if (drag.current === pending && !pending.moved) showMenu(at[0], at[1])
      }, 520)
    }
    if (action === 'eraser') showEraser(e)
    if (['pen', 'check', 'eraser', 'highlight'].includes(action)) paint(drag.current, p)
  }
  function checkAt(p: Point) {
    return inks.findLastIndex((v) => {
      if (v.tool !== 'check') return false
      const [x, y] = v.pts[0]
      const dx = Math.abs(p[0] - x),
        dy = Math.abs(p[1] - y) * ratio
      return (v.checked === undefined ? Math.hypot(dx, dy) : Math.max(dx, dy)) < v.width + 4 / width
    })
  }
  function toggleBox(index: number) {
    return inks.map((s, i) => (i === index ? { ...s, checked: !s.checked } : s))
  }
  function checkItems(p: Point, box = false): Stroke[] {
    const index = checkAt(p)
    if (index >= 0)
      return inks[index].checked === undefined ? inks.filter((_, i) => i !== index) : toggleBox(index)
    return [
      ...inks,
      {
        tool: 'check',
        pts: [p],
        color: palette[color],
        width: box ? clamp(0.014, 11 / width, 18 / width) : [0.008, 0.014, 0.021][weight],
        ...(box ? { checked: false } : {}),
      },
    ]
  }
  function paint(d: Drag, p: Point) {
    if (d.markerRow) {
      d.items = [
        ...inks,
        {
          tool: 'highlight',
          color: highlights[color],
          width: 1,
          pts: d.verticalMarker
            ? markerPoints(d.start[1], p[1], d.markerRow, markerHeight, 1 / ratio, [
                clip[1],
                clip[0],
                clip[3],
                clip[2],
              ]).map(([x, y]): Point => [y, x])
            : markerPoints(d.start[0], p[0], d.markerRow, markerHeight, ratio, clip),
        },
      ]
    } else if (d.action === 'eraser') {
      const last = d.pts.at(-1)!
      const n = Math.max(1, Math.ceil(Math.hypot((p[0] - last[0]) * width, (p[1] - last[1]) * height) / 7))
      for (let i = 1; i <= n; i++)
        d.items = erase(
          d.items,
          [last[0] + ((p[0] - last[0]) * i) / n, last[1] + ((p[1] - last[1]) * i) / n],
          eraserRadius / width,
          ratio,
          clip,
        )
      d.pts.push(p)
    } else if (d.action === 'check') {
      d.items = checkItems(d.start)
    } else {
      if (p !== d.start) d.pts.push(p)
      const stroke: Stroke = {
        tool: d.action as Stroke['tool'],
        color: palette[color],
        width: [0.0018, 0.0035, 0.006][weight],
        pts: [...d.pts],
      }
      d.items = [...inks, stroke]
    }
    setPreview(d.items)
  }
  function motion(e: PointerEvent) {
    showEraser(e)
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, [e.clientX, e.clientY])
    if (pointers.current.size === 2 && pinch.current) {
      const val = clamp(Math.round(distance() / pinch.current / 2) * 2, 50, maxZoom)
      zoom(val)
      return
    }
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const p = pagePoint(e)
    // Let users scroll to find a line without placing a bookmark on release.
    if (Math.hypot(e.clientX - d.at[0], e.clientY - d.at[1]) >= 5) {
      d.moved = true
      if (d.action === 'bookmark' || d.action === 'sticky' || d.action === 'portal') d.action = 'pan'
    }
    if (d.action === 'pan')
      scroll.current!.scrollTo(d.scroll[0] + d.at[0] - e.clientX, d.scroll[1] + d.at[1] - e.clientY)
    else if (d.action === 'select') aim(e.currentTarget.getBoundingClientRect(), p, firstCorner?.point ?? p)
    else if (d.action === 'reference' || d.action === 'rotateSelection') {
      setSelection(box(d.start, p))
      if (d.action === 'rotateSelection') aim(e.currentTarget.getBoundingClientRect(), p, d.start)
    } else if (['pen', 'highlight', 'eraser'].includes(d.action)) paint(d, p)
  }
  function end(e: PointerEvent) {
    if (e.pointerType === 'touch') hideEraser()
    pointers.current.delete(e.pointerId)
    const d = drag.current
    if (!d || d.id !== e.pointerId || !canvas) {
      refreshSectionLens()
      return
    }
    if (continuous && d.action === 'pan' && d.moved) onScroll(true)
    const p = pagePoint(e),
      tap = !d.moved && Math.hypot(e.clientX - d.at[0], e.clientY - d.at[1]) < 5
    if (d.markerRow) paint(d, p)
    clearDrag()
    if (pdfGesture.finish(e, tap)) return
    if (d.action === 'select')
      aim(e.currentTarget.getBoundingClientRect(), p, firstCorner?.point ?? p, b.page, true)
    if (d.action === 'select' || d.action === 'reference' || d.action === 'rotateSelection') {
      // A section uses two releases. Moving a pressed pointer only refines the current point.
      const origin = d.action === 'select' ? firstCorner?.point : d.start
      if (!origin) {
        const nearTop = e.clientY - scroll.current!.getBoundingClientRect().top < 86
        setFirstCorner({ point: p, nearTop })
        return
      }
      const area = box(origin, p)
      if (area[2] * width < 8 || area[3] * height < 6) {
        notice(
          d.action === 'select'
            ? tr('첫 점에서 대각선으로 더 멀리 찍어 주세요.')
            : tr('원하는 범위를 사각형으로 드래그하세요.'),
        )
        return
      }
      if (d.action === 'reference' || d.action === 'rotateSelection') {
        const rotate = d.action === 'rotateSelection'
        if (mobileSplit) layout.closeSide()
        edit((v) => {
          addReference(v, {
            page: v.page,
            rect: area,
            expanded: true,
            turn: rotate ? (pageTurn + 1) % 4 : undefined,
          })
          if (!rotate) v.page = current(v)?.page ?? v.page
        })
        setShowWithPartner(true)
        setTool('pan')
        return
      }
      setFirstCorner(undefined)
      if (!editing && (continuous || spread || side !== undefined)) beforeAdd.current = position()
      const bands = detect(canvas, area)
      const draft = editing
        ? {
            ...editing,
            page: b.page,
            rect: area,
            bands: [],
            sourceBands: undefined,
            chartCorners: undefined,
            chartEdges: undefined,
            chartCurves: undefined,
            chartTurn: undefined,
            chartColumns: undefined,
            path: undefined,
          }
        : {
            ...region(b.page, area, tr('구간') + ' ' + (b.regions.length + 1), Math.max(1, bands.length)),
            bands,
          }
      open({
        name: 'region',
        index: editing ? editingIndex : -1,
        selectionSize: [area[2] * width, area[3] * height],
        rising: (origin[0] - p[0]) * (origin[1] - p[1]) < 0 !== !!(pageTurn % 2),
        draft,
        bands,
        preview: selectPreview(area),
      })
      setTool('pan')
    } else if (['check', 'pen', 'eraser', 'highlight'].includes(d.action)) {
      if (d.items !== inks) {
        commit(d.items)
        if (d.action === 'highlight' && b.kind !== 'demo') {
          props.highlighted?.()
          countFeature('highlight')
        }
      }
    } else if (d.action === 'sticky' && tap && stickyMode) {
      if (b.hideStickies) return
      if (selectedNote) {
        if (connecting) {
          if (inside(p, selectedNote.rect)) {
            notice(tr('메모 바깥의 연결할 곳을 누르세요.'))
            return
          }
          updateSticky(edit, selectedNote.id, { target: p, linked: true })
          connect(false)
        } else closeNote()
      } else createNote(p)
    } else if (d.action === 'column' && guide) {
      edit((v) => {
        if (projectedPin && (here?.chartTurn || here?.chartCurves))
          v.pin!.chartU = clamp(projectedPin.map.inverse(p)[0], 0, 1)
        v.pin!.x = projectedPin
          ? projectedPin.map.at(clamp(projectedPin.map.inverse(p)[0], 0, 1), projectedPin.mid)[0]
          : p[0]
      })
    } else if (d.action === 'pan') {
      if (editing && visibleRow && tool === 'pan' && tap && e.button === 0 && gridContains(visibleRow, p)) {
        const index = locate(visibleRow, p[1], p[0])
        props.sourceRowPicker?.current?.(visibleRow.mode === 5 ? visibleRow.rows - index : index + 1, p[1])
        return
      }
      if (!editing && tool === 'pan' && tap && e.button === 0) {
        const index = checkAt(p)
        if (index >= 0 && inks[index].checked !== undefined) {
          commit(toggleBox(index))
          return
        }
        if (here?.path && gridContains(here, p)) {
          const [x, y] = gridMap(
            here.chartCorners ?? cornersOf(here.rect),
            here.chartEdges,
            here.chartCurves,
          ).inverse(p)
          const row = line(here)
          if (Math.floor(y * here.rows) === row && cellAt(here.path.runs[row], x)) {
            props.open({ name: 'path', x })
            return
          }
        }
        if (here?.mode === 4 && inside(p, here.rect))
          edit((v) => (v.regions[v.index].cursor = locate(here, p[1])))
        else if (freeReading(b)) {
          const bounds = nearbyRow(canvas, p, sideways)
          edit((v) => toggleReadingLine(v, p, bounds))
        }
      }
    } else if (d.action === 'portal' && tap && canPortal) {
      // A touch generates a click after pointerup. Opening the picker now
      // would send that click to whichever thumbnail is under the finger.
      portalTap.current = p
    } else if ((d.action === 'bookmark' && tap) || d.action === 'stitch') {
      bookmarkAt(p, d.action === 'stitch', d.action === 'bookmark' && addingPin)
      if (d.action === 'bookmark') setTool('pan')
    }
  }
  function bookmarkAt(p: Point, stitch: boolean, add: boolean) {
    if (!canvas) return
    const inGrid = here && gridContains(here, p)
    const pair =
      !inGrid &&
      !sideways &&
      detect(canvas, [0, 0, 1, 1]).find(([a, z]) => p[1] >= a && p[1] <= z && z - a < 0.05)
    const i = here ? locate(here, p[1], p[0]) : 0
    const target: Box =
      sideways && !inGrid
        ? [clamp(p[0] - 0.008, 0, 0.984), 0, 0.016, 1]
        : inGrid
          ? band(here, i)
          : pair
            ? [0, pair[0], 1, pair[1] - pair[0]]
            : [0, clamp(p[1] - 0.008, 0, 0.984), 1, 0.016]
    edit((v) => {
      const map =
        inGrid && fitted(here) ? gridMap(here.chartCorners, here.chartEdges, here.chartCurves) : null
      const x = map && here ? map.at(clamp(map.inverse(p)[0], 0, 1), (i + 0.5) / here.rows)[0] : p[0]
      const chartU =
        map && (here?.chartTurn || here?.chartCurves) ? clamp(map.inverse(p)[0], 0, 1) : undefined
      placeBookmark(v, { page: v.page, x, rect: target, chartU }, add)
      if (inGrid && here.mode === 4) v.regions[v.index].cursor = i
      v.stitch = stitch
    })
    if (!stitch && b.kind !== 'demo') countFeature('bookmark')
  }
  const drawing = ['highlight', 'pen', 'check', 'eraser'].includes(tool)
  const selecting = tool === 'select' || tool === 'rotateSelection' || tool === 'reference'
  const hints: Partial<Record<Tool, string>> = {
    portal: tr('포탈을 놓을 출발 위치를 누르세요'),
    sticky: !selectedNote
      ? b.hideStickies
        ? tr('붙임 메모가 숨겨져 있어요.')
        : tr('메모를 붙일 곳을 누르세요.')
      : undefined,
    bookmark: addingPin
      ? tr('새 책갈피를 놓을 줄을 누르세요')
      : b.pin
        ? tr('옮길 줄을 누르세요')
        : tr('책갈피를 놓을 줄을 누르세요'),
    stitch: tr('멈춘 코를 누르세요'),
    select: firstCorner
      ? tr('대각선 반대쪽을 찍으세요')
      : props.chartSelection
        ? tr('차트를 넉넉히 감싸도록 두 점을 찍어 주세요.')
        : tr('읽을 구간의 첫 모서리를 찍으세요'),
    rotateSelection: tr('돌려 볼 영역을 드래그하세요'),
    reference: tr('참고할 영역을 드래그하세요'),
  }
  const choose = (t: ToolbarTool) => {
    if (t === 'sticky' && focus) edit((d) => (d.focus = false))
    if (t === 'stitch' && b.stitch) {
      edit((d) => (d.stitch = false))
      setTool('pan')
      return
    }
    if (t === 'stitch') edit((d) => (d.stitch = true))
    setTool(t === tool ? 'pan' : t)
  }
  function addPlace(kind: PlaceKind) {
    setManaging(false)
    if (focus)
      edit((d) => {
        d.focus = false
      })
    setAddingPin(kind === 'pin')
    setTool(kind === 'pin' ? 'bookmark' : 'reference')
  }
  function clearBookmark() {
    if (b.pin?.name) setManaging('removePin')
    else edit(removeBookmark)
    setTool('pan')
  }
  function paperMenu(anchor: MenuAnchor & { point: Point }) {
    const p = anchor.point
    const index = checkAt(p)
    const mark = inks[index]
    const onPin = guide && (projectedPin ? projectedPin.contains(p) : inside(p, guide.rect))
    type Choice = 'pin' | 'removePin' | 'note' | 'box' | 'check' | 'removeCheck' | 'portal'
    const actions: MenuAction<Choice>[] = [
      onPin ? ['removePin', '책갈피 지우기', BookmarkMinus] : ['pin', '책갈피 추가', BookmarkPlus],
      ['note', focus ? '원문에 메모 추가' : '붙임 메모 추가', StickyNote],
    ]
    if (canPortal && !focus) actions.push(['portal', '포탈 추가', Orbit])
    if (!mark) {
      actions.push(['box', '체크박스 추가', Square], ['check', '체크 표시', CircleCheck])
    } else if (mark.checked !== undefined) {
      actions.push(
        ['check', mark.checked ? '체크 해제' : '체크하기', SquareCheck],
        ['removeCheck', '체크박스 삭제', Trash2, true],
      )
    } else actions.push(['removeCheck', '체크 지우기', Trash2, true])
    function pick(action: Choice) {
      dismissMenu()
      if (action === 'removePin') return clearBookmark()
      if (action === 'portal') return connectPortal(p)
      if (action === 'pin') {
        bookmarkAt(p, false, true)
        setTool('pan')
      } else if (action === 'note') {
        if (focus) {
          noteFromFocus.current = p
          zoomAnchor.current = turnPoint(p, pageTurn)
          edit((d) => {
            d.focus = false
          })
        } else createNote(p)
      } else {
        if (action === 'removeCheck') commit(inks.filter((_, i) => i !== index))
        else commit(checkItems(p, action === 'box'))
        if (action === 'box') setTool('pan')
      }
    }
    return (
      <ContextMenu
        anchor={anchor}
        title={tr('도안에 표시하기')}
        actions={actions}
        pick={pick}
        dismiss={dismissMenu}
      />
    )
  }
  const zoomButtons = (
    <div className="row zoom">
      <Icon
        label={tr('축소')}
        icon={Minus}
        disabled={percent <= 50}
        onClick={() => zoom(percent - zoomStep(false))}
      />
      <button title={tr('너비에 맞추기')} onClick={() => zoom(100)}>
        {percent}%
      </button>
      <Icon
        label={tr('확대')}
        icon={Plus}
        disabled={percent >= maxZoom}
        onClick={() => zoom(percent + zoomStep(true))}
      />
    </div>
  )
  const extraButtons = (
    <div className="row readerExtras">
      {b.kind === 'image' && !editing && (
        <Icon
          className="scanButton"
          icon={ScanLine}
          label={tr('사진 스캔 보정')}
          aria-haspopup="dialog"
          aria-pressed={!!b.scans?.[b.page]}
          onClick={() => {
            setTool('pan')
            open({ name: 'scan' })
          }}
        />
      )}
      {b.kind === 'image' && (
        <Icon
          icon={SunMedium}
          label={tr('사진 대비 보정')}
          aria-pressed={b.contrast}
          onClick={() => edit((d) => (d.contrast = !d.contrast))}
        />
      )}
      {!editing && (b.pin || b.reference) && (
        <Icon
          label={tr(b.pin ? '책갈피 관리' : '참고 자료 관리')}
          title={tr('책갈피와 참고 자료')}
          aria-haspopup="dialog"
          icon={BookmarkCheck}
          onClick={() => {
            setTool('pan')
            setManaging('list')
          }}
          aria-pressed={!!guide}
        />
      )}
      {partner && (
        <Icon
          label={tr('참고 창')}
          icon={PanelRightOpen}
          aria-pressed={!hidePartner}
          onClick={() => setHidePartner(!hidePartner)}
        />
      )}
      {!editing && !partner && b.reference && (
        <Icon
          label={tr('참고 창')}
          icon={PanelRightOpen}
          aria-pressed={!mobileSplit && b.reference.expanded}
          onClick={() => {
            if (mobileSplit) layout.closeSide()
            edit((d) => (d.reference!.expanded = mobileSplit || !d.reference!.expanded))
          }}
        />
      )}
    </div>
  )
  const portalButton = canPortal && (
    <Icon
      key="portal"
      data-tool="portal"
      label={tr('포탈')}
      icon={Orbit}
      aria-pressed={tool === 'portal'}
      onClick={() => {
        if (tool === 'portal') setTool('pan')
        else if (b.portals?.length) {
          setTool('pan')
          showPortal('list')
        } else startPortal()
      }}
    />
  )
  const symbolButton = props.toggleSymbols && !props.practiceStep && (
    <Icon
      key="symbols"
      icon={BookOpen}
      className="symbolButton"
      label={tr('기호 사전')}
      aria-haspopup="dialog"
      aria-expanded={props.symbols}
      onClick={props.toggleSymbols}
    />
  )
  const visibilityButton = !!b.stickies?.length && !focus && (stickyMode || tool === 'pan') && (
    <Icon
      key="visibility"
      label={b.hideStickies ? tr('붙임 메모 모두 보기') : tr('붙임 메모 모두 숨기기')}
      icon={b.hideStickies ? Eye : EyeOff}
      onClick={() => {
        edit((d) => (d.hideStickies = !b.hideStickies))
        if (!b.hideStickies && stickyMode) closeNote()
      }}
    />
  )
  const historyButtons = (hist.undo.length > 0 || hist.redo.length > 0) && (
    <>
      <Icon
        label={tr('필기 취소')}
        className="split"
        icon={Undo2}
        onClick={() => undo()}
        disabled={!hist.undo.length}
      />
      <Icon
        label={tr('필기 다시 실행')}
        icon={Redo2}
        onClick={() => undo(true)}
        disabled={!hist.redo.length}
      />
    </>
  )
  const toolButton = (t: ToolbarTool) => (
    <Icon
      key={t}
      data-tool={t}
      data-caption={
        t === 'sticky' ? tr('메모') : t === 'highlight' && shortLabels ? tr('표시') : tr(tools[t][0])
      }
      disabled={!!props.practiceStep && !['pan', 'highlight', 'sticky'].includes(t)}
      icon={tools[t][1]}
      label={tr(tools[t][0])}
      className={t === 'highlight' ? 'split' : ''}
      aria-pressed={tool === t || (t === 'stitch' && b.stitch)}
      onClick={() => choose(t)}
    />
  )
  // Leave the chart itself clear when the margin is narrower than the row badge.
  function rowTag(region: Region, pageWidth: number) {
    if (editing || region.mode !== 5 || region.across) return null
    const [left, , width] = region.rect
    const margin = chartDirection(region) === 'rtl' ? 1 - left - width : left
    const label = region.first + region.done
    if (margin * pageWidth < (mobile ? 13 : 18) + String(label).length * (mobile ? 5.5 : 8)) return null
    return (
      <span className="activeRowTag" aria-hidden>
        {label}
      </span>
    )
  }
  const clip: Box = strip ?? [0, 0, 1, 1]
  return (
    <section
      className={side === undefined ? 'workspace' : 'workspace splitWorkspace'}
      onPointerDownCapture={(e) => {
        if (menu && (e.target as Element).closest('.paperNote,.stickyTab,.stickyTarget')) dismissMenu()
      }}
    >
      {menu && canMenu && paperMenu(menu)}
      {more && (
        <Modal title={tr('도구 모음')} close={() => setMore(false)}>
          <div
            className="readerMenu"
            onClick={(e) => {
              if ((e.target as Element).closest('button')) setMore(false)
            }}
          >
            <h3>{tr('다른 쪽 참고하기')}</h3>
            <div>
              {toolButton('bookmark')}
              {portalButton}
              <Icon icon={Crop} label={tr('참고 고정')} onClick={() => addPlace('reference')} />
              {symbolButton}
            </div>
            <h3>{tr('도안에 표시하기')}</h3>
            <div>
              {(['highlight', 'pen', 'sticky', 'check', 'eraser', 'stitch'] as const).map(toolButton)}
              {visibilityButton}
              {historyButtons}
            </div>
            <h3>{tr('작업 관리')}</h3>
            <div>
              <Icon icon={PencilRuler} label={tr('작업 관리')} onClick={() => open({ name: 'manage' })} />
              <Icon icon={BookOpen} label={tr('기능 찾기')} onClick={() => open({ name: 'help' })} />
            </div>
          </div>
        </Modal>
      )}
      {rotating && (
        <Modal title={tr('페이지 회전')} close={() => setRotating(false)}>
          <div className="turnOptions">
            <b>
              {tr('{0}쪽', b.page + 1)} · {pageTurn * 90}°
            </b>
            <small>{tr('현재 쪽만 왼쪽이나 오른쪽으로 90° 돌려요. 방향은 쪽마다 저장돼요.')}</small>
            <div>
              <button className="soft" aria-label={tr('왼쪽으로 90° 회전')} onClick={() => rotatePage(-1)}>
                <RotateCcw size={20} />
                {tr('왼쪽으로')} 90°
              </button>
              <button className="soft" aria-label={tr('오른쪽으로 90° 회전')} onClick={() => rotatePage(1)}>
                <RotateCw size={20} />
                {tr('오른쪽으로')} 90°
              </button>
            </div>
            {!!pageTurn && (
              <button className="link" onClick={() => rotatePage(-pageTurn)}>
                {tr('원래 방향으로')}
              </button>
            )}
            <button
              className="soft"
              onClick={() => {
                setRotating(false)
                if (focus)
                  edit((d) => {
                    d.focus = false
                  })
                setTool('rotateSelection')
              }}
            >
              <Crop size={18} />
              {tr('선택 영역만 회전')}
            </button>
            <small>
              {tr(
                '돌려 볼 부분을 드래그하면 참고 창에 90° 돌려서 보여 줘요. 참고 창에서 방향을 바꿀 수 있어요.',
              )}
            </small>
          </div>
        </Modal>
      )}
      {browsing && <PageBrowser book={b} close={() => setBrowsing(false)} go={pageTo} />}
      {layout.sidePicker}
      {portalDialog === 'list' ? (
        <PortalList
          {...props}
          add={startPortal}
          close={() => showPortal(undefined)}
          jump={(to) => travel(to, false)}
        />
      ) : (
        portalDialog && <CreatePortal {...props} from={portalDialog} close={() => showPortal(undefined)} />
      )}
      {managing && (
        <PlacesDialog
          {...props}
          removePin={managing === 'removePin'}
          close={() => setManaging(false)}
          add={addPlace}
          select={(kind, index) => {
            edit((next) => activatePlace(next, kind, index))
            if (kind === 'pin') jumpPin((n) => n + 1)
            else {
              if (mobileSplit) layout.closeSide()
              setShowWithPartner(true)
            }
            setManaging(false)
          }}
        />
      )}
      <div className="readerBar spread" inert={props.locked}>
        <div className="row" inert={!!props.practiceStep}>
          <Icon
            label={tr('이전 쪽')}
            icon={ChevronLeft}
            disabled={first === 0}
            onClick={() => pageTo(Math.max(0, first - (spread ? 2 : 1)))}
          />
          <button
            className="pagePick"
            aria-label={tr('쪽 선택')}
            aria-description={tr('{0}쪽', b.page + 1) + ' / ' + b.pages}
            aria-haspopup="dialog"
            title={tr('페이지 미리보기')}
            onClick={() => setBrowsing(true)}
          >
            {first === lastPage ? b.page + 1 : `${first + 1}–${lastPage + 1}`} <span>/ {b.pages}</span>
            <ChevronDown size={16} />
          </button>
          <Icon
            label={tr('다음 쪽')}
            icon={ChevronRight}
            disabled={lastPage === b.pages - 1}
            onClick={() => pageTo(lastPage + 1)}
          />
          {!props.practiceStep && (editing || full) && layout.enabled && !focus && layout.picker()}
        </div>
        {zoomButtons}
        <div className="row readerActions">
          {extraButtons}
          {!props.practiceStep && !editing && !full && (
            <>
              {layout.picker(
                <>
                  {zoomButtons}
                  {extraButtons}
                  {props.screen && <ScreenButton screen={props.screen} />}
                </>,
              )}
              <button
                className="rotatePage"
                aria-label={tr('페이지 회전')}
                title={tr('페이지 회전')}
                aria-haspopup="dialog"
                aria-pressed={!!pageTurn}
                onClick={() => setRotating(true)}
              >
                <RotateCw size={17} />
                <span>{tr('회전')}</span>
              </button>
            </>
          )}
          {editing ? (
            <button
              className="focusBtn"
              aria-label={tr('편집 구간으로 이동')}
              title={tr('편집 구간으로 이동')}
              onClick={() => {
                pageTo(editing.page)
                locateAgain((n) => n + 1)
              }}
            >
              <Target />
              <span>{tr('구간 위치')}</span>
            </button>
          ) : (
            <button
              className="focusBtn"
              aria-pressed={focus}
              title={focus ? tr('원문 보기') : tr('집중 모드')}
              disabled={!!props.practiceStep && props.practiceStep !== 3}
              aria-label={focus ? tr('원문 보기') : tr('집중 모드')}
              onClick={() => {
                const page = r?.page ?? reading?.page ?? guide?.page ?? b.readingLine?.page ?? b.pin?.page
                if (page === undefined) {
                  notice(
                    freeReading(b)
                      ? tr('도안에서 읽을 줄을 먼저 눌러 주세요.')
                      : tr('먼저 구간을 지정하거나 책갈피 도구로 읽을 줄을 표시하세요.'),
                  )
                  return
                }
                const view = scroll.current
                if (!focus && view) {
                  beforeFocus.current = position()
                }
                edit((d) => {
                  d.focus = !focus
                  d.page = page
                })
                setTool('pan')
              }}
            >
              {focus ? <FileText /> : <Focus />}
              <span>{focus ? tr('원문 보기') : tr('집중')}</span>
            </button>
          )}
          {full && (
            <Icon
              icon={PencilRuler}
              className="toolsToggle"
              label={tr(showTools ? '도구 모음 접기' : '도구 모음 펼치기')}
              aria-expanded={showTools}
              onClick={() => {
                if (showTools) {
                  closeNote()
                  if (props.symbols) props.toggleSymbols?.()
                }
                toolsOpen(!showTools)
              }}
            />
          )}
          {!editing && props.screen && <ScreenButton screen={props.screen} />}
        </div>
      </div>
      <div
        className="desk"
        data-rulers={rulers || undefined}
        inert={props.locked}
        data-written={
          !!editing && tool === 'pan' && visibleRow && writtenMode(visibleRow.mode)
            ? visibleRow.page
            : undefined
        }
        data-turned={turn || undefined}
      >
        <div
          className="paperScroll"
          ref={scroll}
          onScroll={() => {
            onScroll()
            refreshSectionLens()
          }}
          onClick={(e) => {
            if (selectedNote && !connecting && !(e.target as Element).closest('.page')) closeNote()
          }}
        >
          <div
            className={'centering ' + (focus ? 'focused' : 'pdf-' + layout.mode)}
            style={{
              minWidth:
                spread && first !== lastPage
                  ? displayWidth * 2 + 12 + gutter
                  : (sideways ? height * clip[3] : width * clip[2]) + gutter,
            }}
          >
            {layout.pages.map((n) => {
              const active = n === b.page
              const { canvas, sizeMarks, error, links } = pages.sheet(n)
              const ratio = pages.ratio(n)
              const turn = focus ? focusTurn : (b.pageTurns?.[n] ?? 0)
              const sideways = turn % 2 === 1
              const width = sideways && !focus ? displayWidth / ratio : displayWidth
              const height = width * ratio
              const dimensions = sideways
                ? { width: height * clip[3], height: width * clip[2] }
                : { width: width * clip[2], height: height * clip[3] }
              if (!canvas && (!active || !continuous))
                return (
                  <div key={n} className="crop" data-sheet={n} style={dimensions}>
                    <div className="sheetStatus">{error ?? tr('{0}쪽', n + 1)}</div>
                  </div>
                )
              const visibleRow = editing
                ? props.chartPreview?.page === n
                  ? props.chartPreview
                  : undefined
                : r?.page === n
                  ? r
                  : undefined
              const guide = !editing && b.pin?.page === n ? b.pin : undefined
              const projectedPin = gridPin(visibleRow, guide)
              const reading =
                !editing && freeReading(b) && b.readingLine?.page === n ? b.readingLine : undefined
              return (
                <div
                  key={n}
                  className="crop"
                  data-sheet={n}
                  aria-current={active ? 'page' : undefined}
                  style={dimensions}
                >
                  <div
                    className={'page ' + (tool === 'reference' ? 'select' : tool)}
                    ref={active ? page : undefined}
                    onPointerDownCapture={() => {
                      if (!active && canvas && !menu && !connecting) flushSync(() => activate(n))
                    }}
                    style={
                      turn
                        ? {
                            width,
                            height,
                            transform: 'rotate(' + turn * 90 + 'deg)',
                            transformOrigin:
                              (clip[0] + clip[2] / 2) * 100 + '% ' + (clip[1] + clip[3] / 2) * 100 + '%',
                            left: dimensions.width / 2 - (clip[0] + clip[2] / 2) * width,
                            top: dimensions.height / 2 - (clip[1] + clip[3] / 2) * height,
                          }
                        : { width, height, top: -clip[1] * height, left: -clip[0] * width }
                    }
                    tabIndex={-1}
                    onContextMenu={(e) => {
                      if (
                        !active ||
                        e.defaultPrevented ||
                        (e.target as Element).closest('.paperNote,.stickyTab,.stickyTarget')
                      )
                        return
                      e.preventDefault()
                      if (
                        ('pointerType' in e.nativeEvent && e.nativeEvent.pointerType === 'touch') ||
                        drag.current?.moved
                      )
                        return
                      showMenu(e.clientX, e.clientY)
                    }}
                    onPointerEnter={(e) => {
                      showEraser(e)
                      if (canvas) hoverSection(e, n)
                    }}
                    onPointerLeave={hideEraser}
                    onPointerDown={(e) => {
                      if (active || pointers.current.size) start(e)
                    }}
                    onPointerMove={(e) => {
                      if (canvas) hoverSection(e, n)
                      motion(e)
                    }}
                    onPointerUp={end}
                    onClickCapture={pdfGesture.guard}
                    onLostPointerCapture={(e) => {
                      if (drag.current?.id === e.pointerId && drag.current.action === 'select') {
                        pointers.current.delete(e.pointerId)
                        clearDrag()
                        refreshSectionLens()
                      }
                    }}
                    onClick={() => {
                      const point = portalTap.current
                      portalTap.current = undefined
                      if (point && canPortal && tool === 'portal' && active) connectPortal(point)
                    }}
                    onPointerCancel={(e) => {
                      hideEraser()
                      pointers.current.delete(e.pointerId)
                      clearDrag()
                      refreshSectionLens()
                    }}
                  >
                    {canvas ? (
                      <>
                        <Surface image={canvas} sizeMarks={sizeMarks} book={b} page={n} turn={turn} />
                        {!!links?.length && tool === 'pan' && !editing && !props.locked && !menu && !connecting && (
                          <PdfLinks links={links} go={followPdfLink} />
                        )}
                        <Marks
                          ratio={ratio}
                          items={(active && preview) || b.ink[n] || []}
                          clip={clip}
                          toggle={
                            active && canMenu && tool === 'pan' && !preview
                              ? (index) => commit(toggleBox(index))
                              : undefined
                          }
                        />
                        {editing?.page === n && !fitted(visibleRow) && (
                          <div
                            className="editingBand"
                            data-preview={!!visibleRow}
                            style={rect(editing.rect)}
                          />
                        )}
                        {reading && (
                          <div
                            className="rowBand readingLine"
                            data-testid="reading-line"
                            style={rect(reading.rect)}
                          />
                        )}
                        {visibleRow && (fitted(visibleRow) || visibleRow.path) ? (
                          <ChartOverlay
                            r={{
                              ...visibleRow,
                              chartCorners: visibleRow.chartCorners ?? cornersOf(visibleRow.rect),
                            }}
                            width={width}
                            height={height}
                            editing={!!editing}
                          />
                        ) : (
                          visibleRow && (
                            <div
                              className="rowBand"
                              data-dense={
                                (visibleRow.mode === 5 &&
                                  (height * visibleRow.rect[3]) / visibleRow.rows < 8) ||
                                undefined
                              }
                              data-direction={chartDirection(visibleRow) ?? undefined}
                              style={rect(readingBand(visibleRow))}
                              data-testid="active-row"
                            >
                              {rowTag(visibleRow, width)}
                              {visibleRow.across && <AcrossBand r={visibleRow} />}
                            </div>
                          )
                        )}
                        {!editing &&
                          !focus &&
                          b.otherPins?.map(
                            (pin, index) =>
                              pin.page === n && (
                                <i
                                  className="savedPin"
                                  key={index}
                                  aria-hidden="true"
                                  style={{ top: (pin.rect[1] + pin.rect[3] / 2) * 100 + '%' }}
                                />
                              ),
                          )}
                        {projectedPin ? (
                          <ChartPin pin={projectedPin} width={width} height={height} stitch={b.stitch} />
                        ) : (
                          guide && (
                            <>
                              <div className="pin" style={rect(guide.rect)}>
                                {!b.stitch && (
                                  <i
                                    style={{
                                      left: (100 * (guide.x - guide.rect[0])) / guide.rect[2] + '%',
                                    }}
                                  />
                                )}
                              </div>
                              {b.stitch && (
                                <div
                                  className="column"
                                  style={{ left: 100 * guide.x + '%', top: 100 * guide.rect[1] + '%' }}
                                >
                                  <i />
                                </div>
                              )}
                            </>
                          )
                        )}
                        {pageNotes
                          ?.filter((note) => note.page === n)
                          .map((note) => (
                            <PageNote
                              key={note.id}
                              turn={turn}
                              note={note}
                              edit={edit}
                              width={width}
                              height={height}
                              interactive={!props.locked && !connecting}
                              active={selectedNote?.id === note.id}
                              select={selectNote}
                              close={closeNote}
                            />
                          ))}
                        {active && selection && <div className="selection" style={rect(selection)} />}
                        {active &&
                          tool === 'select' &&
                          firstCorner &&
                          lens?.sheet === n &&
                          firstCorner.point[0] !== lens.point[0] &&
                          firstCorner.point[1] !== lens.point[1] && (
                            <div
                              className="selection sectionPreview"
                              aria-hidden="true"
                              style={rect(box(firstCorner.point, lens.point))}
                            />
                          )}
                        {active && tool === 'select' && firstCorner && (
                          <div
                            className="sectionPoint"
                            aria-hidden="true"
                            style={{
                              left: firstCorner.point[0] * 100 + '%',
                              top: firstCorner.point[1] * 100 + '%',
                            }}
                          />
                        )}
                        {tool === 'select' && lens?.sheet === n && (
                          <div className="sectionGuide" aria-hidden="true">
                            <i style={{ left: lens.point[0] * 100 + '%' }} />
                            <i style={{ top: lens.point[1] * 100 + '%' }} />
                            <SelectionLens turn={turn} canvas={canvas} width={width} crosshair {...lens} />
                          </div>
                        )}
                        {canPortal && !focus && tool === 'pan' && !!b.portals?.length && (
                          <PortalPins links={b.portals} page={n} arrival={arrived} jump={travel} />
                        )}
                        {active && tool === 'eraser' && (
                          <div
                            ref={eraserCursor}
                            className="eraserCursor"
                            aria-hidden="true"
                            hidden
                            style={{ width: eraserRadius * 2, height: eraserRadius * 2 }}
                          />
                        )}
                        {tool === 'select' &&
                          b.regions
                            .filter((v) => v.page === n)
                            .map((v, i) =>
                              fitted(v) ? (
                                <ChartOutline key={i} points={v.chartCorners} />
                              ) : (
                                <div className="outline" key={i} style={rect(v.rect)} />
                              ),
                            )}
                      </>
                    ) : (
                      <div className="sheetStatus">{error ?? tr('{0}쪽', n + 1)}</div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        {rulers && canvas && (
          <ChartRulers r={focusChart} columns={columns} turn={turn} scroll={scroll} page={page} />
        )}
        {lens && canvas && tool === 'rotateSelection' && (
          <SelectionLens turn={turn} canvas={canvas} width={width} crosshair={false} {...lens} />
        )}
        {canPortal && !focus && tool === 'pan' && arrived && (
          <button
            className="portalBack"
            title={arrived.link.name}
            aria-label={tr('{0}쪽으로 돌아가기', arrived.link[opposite(arrived.end)].page + 1)}
            onClick={() => travel({ link: arrived.link, end: opposite(arrived.end) })}
          >
            <CornerUpLeft size={16} />
            {tr('{0}쪽', arrived.link[opposite(arrived.end)].page + 1)}
          </button>
        )}
        {!canvas && !continuous && <div className="loading">{error || tr('도안을 여는 중…')}</div>}
        {selectedNote && canvas && (
          <StickyBar
            key={selectedNote.id}
            edit={edit}
            note={selectedNote}
            view={scroll}
            close={closeNote}
            connecting={connecting}
            connect={connect}
          />
        )}
        {!editing && (!full || showTools) && (
          <Toolbox inert={!!props.practiceStep && props.practiceStep !== 4}>
            {(Object.keys(tools) as ToolbarTool[]).map(toolButton)}
            {portalButton}
            {symbolButton}
            {visibilityButton}
            {historyButtons}
            {!props.practiceStep && !full && (
              <>
                {props.addSection && b.regions.length > 0 && (
                  <Icon
                    className="barAdd"
                    data-caption={shortLabels ? tr('구간') : tr('구간 추가')}
                    label={tr('구간 추가')}
                    icon={Crop}
                    onClick={props.addSection}
                  />
                )}
                <Icon
                  className="barMore"
                  icon={Ellipsis}
                  label={tr('더보기')}
                  aria-haspopup="dialog"
                  onClick={() => setMore(true)}
                />
              </>
            )}
          </Toolbox>
        )}
        {drawing && (
          <div className="palette row">
            {tool !== 'eraser' &&
              (tool === 'highlight' ? highlights : palette).map((c, i) => (
                <button
                  key={c}
                  aria-label={tr('색상') + ' ' + (i + 1)}
                  style={{ background: c }}
                  aria-pressed={i === color}
                  onClick={() => setColor(i)}
                />
              ))}
            {tool === 'highlight' ? (
              <div className="markerHeight row" role="group" aria-label={tr('형광펜 높이')}>
                <span>{tr('높이')}</span>
                <Icon
                  icon={Minus}
                  size={16}
                  label={tr('형광펜 높이 줄이기')}
                  disabled={markerHeight <= 0.5}
                  onClick={() => setMarkerHeight((h) => h - 0.25)}
                />
                <button
                  title={tr('기본 높이 1줄로 되돌리기')}
                  aria-label={tr('형광펜 높이 초기화')}
                  onClick={() => setMarkerHeight(1)}
                >
                  <output>
                    {markerHeight}
                    {tr('줄')}
                  </output>
                </button>
                <Icon
                  icon={Plus}
                  size={16}
                  label={tr('형광펜 높이 늘리기')}
                  disabled={markerHeight >= 3}
                  onClick={() => setMarkerHeight((h) => h + 0.25)}
                />
              </div>
            ) : (
              <select aria-label={tr('굵기')} value={weight} onChange={(e) => setWeight(+e.target.value)}>
                {[tr('가늘게'), tr('보통'), tr('굵게')].map((t, i) => (
                  <option value={i} key={i}>
                    {t}
                  </option>
                ))}
              </select>
            )}
            <Icon label={tr('필기 끝')} icon={X} onClick={() => setTool('pan')} />
          </div>
        )}
        {hints[tool] && !(selecting && lens && !lens.idle) && (
          <div
            data-selecting={selecting || undefined}
            data-section={tool === 'select' ? (firstCorner?.nearTop ? 'lower' : 'top') : undefined}
            className={stickyMode ? 'floatHint row noteHint' : 'floatHint row'}
          >
            {tool === 'select' ? <span aria-live="polite">{hints[tool]}</span> : hints[tool]}
            {tool === 'select' && firstCorner && (
              <Icon label={tr('첫 점 다시 찍기')} icon={Undo2} onClick={() => setFirstCorner(undefined)} />
            )}
            {tool === 'bookmark' && b.pin && !addingPin && (
              <button
                className="addBookmark"
                aria-label={tr('책갈피 추가')}
                onClick={() => addPlace('pin')}
              >
                <Plus size={16} />
                {tr('추가')}
              </button>
            )}
            {tool === 'bookmark' && b.pin && !addingPin && (
              <button className="clearBookmark" aria-label={tr('책갈피 지우기')} onClick={clearBookmark}>
                {tr('지우기')}
              </button>
            )}
            <Icon label={tr('도구 닫기')} icon={X} onClick={() => setTool('pan')} />
          </div>
        )}
        {focus && !drawing && (
          <div className="windows row">
            {sizes.map((s, i) => (
              <button key={s} aria-pressed={i === b.window} onClick={() => edit((d) => (d.window = i))}>
                {tr(s)}
              </button>
            ))}
            {focusChart && <RulerOptions r={focusChart} columns={columns} edit={edit} />}
          </div>
        )}
        {!editing &&
          !stickyMode &&
          tool !== 'reference' &&
          tool !== 'rotateSelection' &&
          tool !== 'bookmark' &&
          tool !== 'portal' &&
          !mobileSplit &&
          (!partner || showWithPartner) &&
          b.reference?.expanded && (
            <Reference key={[b.reference.page, ...b.reference.rect].join('/')} {...props} paper={scroll} />
          )}
      </div>
      {side !== undefined && (
        <PdfSide
          page={side}
          turn={sideTurn}
          pdfView={sideSheet.pdfView}
          links={!editing && tool === 'pan' ? sideSheet.links : undefined}
          count={b.pages}
          locked={props.locked}
          ratio={
            sideSheet.canvas &&
            (sideTurn % 2
              ? sideSheet.canvas.width / sideSheet.canvas.height
              : sideSheet.canvas.height / sideSheet.canvas.width)
          }
          go={layout.setSide}
          choose={layout.chooseSide}
          close={layout.closeSide}
          pin={
            editing
              ? undefined
              : (area) => {
                  edit((d) =>
                    addReference(d, { page: side, rect: turnBox(area, -sideTurn), expanded: true }),
                  )
                  setShowWithPartner(true)
                  setTool('pan')
                  layout.closeSide()
                }
          }
        >
          {sideSheet.canvas ? (
            <div
              style={{ position: 'absolute', ...excerptStyle(sideSheet.canvas, [0, 0, 1, 1], sideTurn) }}
            >
              <Surface
                image={sideSheet.canvas}
                sizeMarks={sideSheet.sizeMarks}
                book={b}
                page={side}
                turn={sideTurn}
              />
              <Marks items={b.ink[side] || []} ratio={sideSheet.canvas.height / sideSheet.canvas.width} />
            </div>
          ) : (
            sideSheet.error || tr('불러오는 중…')
          )}
        </PdfSide>
      )}
      {partner && here && !hidePartner && (
        <Reference
          {...props}
          linked={{
            page: partner.page,
            rect: inPassage(partner.rect, partner.rows[line(here)]),
          }}
        />
      )}
    </section>
  )
}
