import { Grid3X3 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cornersOf, gridMap, turnPoint, chartView } from './chartGeometry'
import { flatChart } from './chartSource'
import { detectColumns } from './gridRuns'
import { current, line, type Region, type Point } from './model'
import { Modal, type Edit } from './ui'
import { tr } from './i18n'
import './chartRulers.css'

// Analyse the original chart once, never the zoomed crop or the annotated page.
// A motif may be printed once even if the knitter works it many times.
export function useChartColumns(r?: Region, source?: HTMLCanvasElement) {
  const a = r?.across
  const known = r?.chartColumns ?? (a && !a.span ? a.stitches * (a.single ? 1 : a.repeats) : undefined)
  const key =
    r && !known && !r.hideChartGrid
      ? JSON.stringify([r.rect, r.rows, r.chartCorners, r.chartEdges, r.chartCurves])
      : undefined
  const [estimate, set] = useState<{ key: string; source: HTMLCanvasElement; count?: number }>()
  useEffect(() => {
    if (!source || !key || !r || r.rows > 500) {
      set(undefined)
      return
    }
    const controller = new AbortController()
    async function measure(source: HTMLCanvasElement, key: string, r: Region) {
      const view = r.chartCorners ? chartView(r.rect) : r.rect
      const [x, y, w, h] = view
      const width = w * source.width,
        height = h * source.height
      const scale = Math.min(1, 3000 / Math.max(width, height), Math.sqrt(2000000 / (width * height)))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(width * scale))
      c.height = Math.max(1, Math.round(height * scale))
      c.getContext('2d')!.drawImage(
        source,
        x * source.width,
        y * source.height,
        width,
        height,
        0,
        0,
        c.width,
        c.height,
      )
      const image = await flatChart(c, view, controller.signal, r.chartCorners, r.chartEdges, r.chartCurves)
      if (!controller.signal.aborted) set({ key, source, count: detectColumns(image, r.rows) })
    }
    void measure(source, key, r).catch(() => {
      // An unreadable source still supports row rulers and manual columns.
      if (!controller.signal.aborted) set({ key, source })
    })
    return () => controller.abort()
  }, [key, source])
  return (
    known ?? (estimate && estimate.key === key && estimate.source === source ? estimate.count : undefined)
  )
}

type Options = { r: Region; columns?: number; edit: Edit }
export function RulerOptions(props: Options) {
  const [open, show] = useState(false)
  const { r, columns } = props
  const label = tr('차트 눈금')
  return (
    <>
      <button
        className="rulerOptions"
        type="button"
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => show(true)}
      >
        <Grid3X3 size={16} />
        {!r.hideChartGrid && (columns ?? '?')}
      </button>
      {open && createPortal(<GridDialog {...props} close={() => show(false)} />, document.body)}
    </>
  )
}

function GridDialog({ r, columns, edit, close }: Options & { close: () => void }) {
  const [visible, display] = useState(!r.hideChartGrid)
  const [value, change] = useState(String(r.chartColumns ?? ''))
  return (
    <Modal title={tr('차트 눈금')} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          edit((b) => {
            const region = current(b)!
            region.chartColumns = value ? Number(value) : undefined
            region.hideChartGrid = !visible || undefined
          })
          close()
        }}
      >
        <label className="row">
          <input type="checkbox" checked={visible} onChange={(e) => display(e.target.checked)} />
          {tr('눈금과 격자 표시')}
        </label>
        <label>
          {tr('차트 가로 칸 수')}
          <input
            type="number"
            min={1}
            max={99999}
            inputMode="numeric"
            disabled={!visible}
            placeholder={!r.chartColumns && columns ? String(columns) : tr('직접 입력')}
            value={value}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <small>{tr('차트에 그려진 가로 칸 수를 입력하세요. 비워 두면 자동으로 찾아요.')}</small>
        <button className="primary">{tr('적용')}</button>
      </form>
    </Modal>
  )
}

type ElementRef = RefObject<HTMLDivElement | null>
type Frame = { left: number; right: number; top: number; bottom: number; page: DOMRectReadOnly }

// Read each ruler where its line crosses the visible edge. On a photograph
// opposite labels may be at different heights, even on the same row.
function crossing(points: Point[], edge: number, axis: 0 | 1) {
  const other = axis === 0 ? 1 : 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    const t = (edge - a[axis]) / (b[axis] - a[axis])
    if (t >= 0 && t <= 1) return a[other] + t * (b[other] - a[other])
  }
  const first = points[0],
    last = points[points.length - 1]
  return (Math.abs(first[axis] - edge) < Math.abs(last[axis] - edge) ? first : last)[other]
}

function scaleMarks(count: number, first: number, length: number, active?: number, short = false) {
  const pitch = length / count
  const step = Math.ceil(6 / pitch) * 5
  const labels = new Set<number>()
  if (active !== undefined) labels.add(active)
  labels.add(first)
  labels.add(first + count - 1)
  const rules = []
  for (let i = Math.ceil(first / step) * step; i < first + count; i += step) {
    labels.add(i)
    if (i < first + count - 1) rules.push(1 - (i - first + 1) / count)
  }
  if (pitch >= 36) {
    for (let i = first; i < first + count; i++) labels.add(i)
  } else if (short && active !== undefined && pitch >= 17) {
    for (let n = Math.max(first, active - 2); n <= Math.min(first + count - 1, active + 2); n++)
      labels.add(n)
  }
  return { rules, labels: Array.from(labels, (n) => ({ n, center: 1 - (n - first + 0.5) / count })) }
}

export function ChartRulers({
  r,
  columns,
  turn,
  scroll,
  page,
}: {
  r: Region
  columns?: number
  turn: number
  scroll: ElementRef
  page: ElementRef
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [frame, update] = useState<Frame>()
  const side = Math.max(23, String(r.first + r.rows - 1).length * 7 + 7)
  const cap = 19
  useLayoutEffect(() => {
    const view = scroll.current!,
      sheet = page.current!,
      layer = svg.current!
    const desk = layer.parentElement!
    function measure() {
      const root = layer.getBoundingClientRect()
      const box = sheet.parentElement!.getBoundingClientRect()
      const area = view.getBoundingClientRect()
      const p = sheet.getBoundingClientRect()
      update({
        page: new DOMRectReadOnly(p.left - root.left, p.top - root.top, p.width, p.height),
        left: Math.max(box.left, area.left + side) - root.left,
        top: Math.max(box.top, area.top + cap) - root.top,
        right: Math.min(box.right, area.left + view.clientWidth - side) - root.left,
        bottom: Math.min(box.bottom, area.top + view.clientHeight - cap) - root.top,
      })
    }
    measure()
    const resize = new ResizeObserver(measure)
    for (const el of [view, sheet, sheet.parentElement!, desk]) resize.observe(el)
    view.addEventListener('scroll', measure)
    return () => {
      resize.disconnect()
      view.removeEventListener('scroll', measure)
    }
  }, [page, scroll, r.page, side, r.done, r.rect.join(), turn])

  return (
    <svg className="chartRulers" ref={svg} aria-hidden="true">
      {frame && frame.right > frame.left && frame.bottom > frame.top && (
        <Rulers frame={frame} r={r} columns={columns} turn={turn} side={side} cap={cap} />
      )}
    </svg>
  )
}

function Rulers({
  frame,
  r,
  columns,
  turn,
  side,
  cap,
}: {
  frame: Frame
  r: Region
  columns?: number
  turn: number
  side: number
  cap: number
}) {
  const { left, right, top, bottom, page } = frame
  const width = right - left,
    height = bottom - top
  const points = (r.chartCorners ?? cornersOf(r.rect)).map((p): Point => {
    const [x, y] = turnPoint(p, turn)
    return [page.left + x * page.width, page.top + y * page.height]
  })
  const map = gridMap(points, r.chartEdges, r.chartCurves)
  const active = r.first + r.rows - 1 - line(r)
  const sideways = (turn - (r.chartTurn ?? 0)) % 2 !== 0
  const length = (i: number) => Math.hypot(points[0][0] - points[i][0], points[0][1] - points[i][1])
  const short = (sideways ? width : height) <= (length(3) * 5.1) / r.rows
  const rows = scaleMarks(r.rows, r.first, length(3), active, short)
  const cols = columns && scaleMarks(columns, 1, length(1))
  const column = (u: number) => [map.at(u, 0), map.at(u, 1)]
  const rowLabels = rows.labels.map(({ n, center }) => ({
    n,
    points: map.rule(center),
    current: n === active,
  }))
  const colLabels = cols
    ? cols.labels.map(({ n, center }) => ({ n, points: column(center), current: false }))
    : []

  function ruler(edge: number, axis: 0 | 1, offset: number) {
    const labels = (axis === 0) !== sideways ? rowLabels : colLabels
    const occupied: number[] = []
    return labels.map(({ n, points, current }) => {
      const pos = crossing(points, edge, axis)
      const half = axis === 0 ? 7 : String(n).length * 3.6
      if (
        pos < (axis === 0 ? top : left) - 0.5 ||
        pos > (axis === 0 ? bottom : right) + 0.5 ||
        occupied.some((v) => Math.abs(v - pos) < half * 2 + 3)
      )
        return null
      occupied.push(pos)
      return (
        <text
          key={n}
          className={current ? 'now' : n % 5 ? undefined : 'major'}
          x={axis === 0 ? edge + offset : pos}
          y={axis === 0 ? pos : edge + offset}
        >
          {n}
        </text>
      )
    })
  }
  return (
    <>
      <svg x={left} y={top} width={width} height={height} overflow="hidden">
        <g transform={`translate(${-left} ${-top})`}>
          {rows.rules.map((v) => (
            <polyline key={v} points={map.rule(v).join(' ')} />
          ))}
          {cols && cols.rules.map((u) => <polyline key={u} points={column(u).join(' ')} />)}
        </g>
      </svg>
      <path
        fillRule="evenodd"
        d={`M${left - side} ${top - cap}h${width + 2 * side}v${height + 2 * cap}h${-width - 2 * side}Z M${left} ${top}h${width}v${height}h${-width}Z`}
      />
      <g data-edge="top">{ruler(top, 1, -cap / 2)}</g>
      <g data-edge="bottom">{ruler(bottom, 1, cap / 2)}</g>
      <g data-edge="left">{ruler(left, 0, -side / 2)}</g>
      <g data-edge="right">{ruler(right, 0, side / 2)}</g>
      {!columns && !sideways && width > 250 && (
        <text x={(left + right) / 2} y={bottom + cap / 2}>
          {tr('코 눈금을 보려면 가로 칸 수를 입력하세요.')}
        </text>
      )}
    </>
  )
}
