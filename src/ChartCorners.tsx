import { useEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw, RotateCw, Undo2 } from 'lucide-react'
import { ChartViewport } from './ChartViewport'
import { CornerHandles } from './CornerHandles'
import { RowInspector } from './ChartInspection'
import { cornersOf, fromView, gridMap, inView, turnPoint, validGrid, curvesInView } from './chartGeometry'
import { validAcross } from './chart'
import { tr } from './i18n'
import { line, type Book, type Point, type Region } from './model'
import { uprightChart, useChartSource } from './chartSource'
import { fitGrid } from './chartFit'
import { fitCurves } from './chartCurves'
import { adjustEdge, canFitRows, validCurves } from './rowEdges'
import { Modal } from './ui'

export function ChartGrid({
  points,
  r,
  guides = true,
  inspectRow,
}: {
  points: Point[]
  r: Region
  guides?: boolean
  inspectRow?: number
}) {
  const map = gridMap(points, r.chartEdges, r.chartCurves)
  const outline = r.chartCurves ? map.area(0, 1) : points
  const row = inspectRow === undefined ? line(r) : r.rows - inspectRow
  const cols =
    r.across && validAcross(r.across) ? r.across.stitches * (r.across.single ? 1 : r.across.repeats) : 0
  // Limit the number of lines on dense charts and on invalid intermediate form values.
  function rules(n: number, horizontal: boolean) {
    if (!guides || n < 2) return
    const step = n > 100 ? Math.ceil(n / 100) * 5 : 1
    return Array.from({ length: Math.floor((n - 1) / step) }, (_, j) => {
      const i = (j + 1) * step
      if (horizontal && r.chartCurves)
        return (
          <polyline
            key={i}
            points={map.rule(i / n).join(' ')}
            stroke="#087d70"
            fill="none"
            strokeOpacity={i % 5 === 0 ? 0.82 : 0.45}
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
        )
      const span = r.across?.span
      const u = span ? span[0] + (i / n) * (span[1] - span[0]) : i / n
      const [x1, y1] = horizontal ? map.at(0, i / n) : map.at(u, 0)
      const [x2, y2] = horizontal ? map.at(1, i / n) : map.at(u, 1)
      return (
        <line
          key={i}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke="#087d70"
          strokeOpacity={i % 5 === 0 ? 0.82 : 0.45}
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      )
    })
  }
  return (
    <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true" className="chartGrid">
      <path fillRule="evenodd" d={'M0 0H1V1H0Z M' + outline.join(' L') + 'Z'} fill="#20292255" />
      {rules(r.rows, true)}
      {rules(cols, false)}
      {guides && r.rows > 0 && (
        <polygon
          points={map.area(row / r.rows, (row + 1) / r.rows).join(' ')}
          fill="#ff965449"
          stroke="#cf502d"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      )}
      <polygon
        points={outline.join(' ')}
        stroke="#137561"
        fill="none"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function ChartCorners({
  book,
  r,
  close,
  apply,
  initialFit,
}: {
  book: Book
  r: Region
  close: () => void
  initialFit: 'auto' | 'manual' | 'curve'
  apply: (points?: Point[], edges?: number[], turn?: number, curves?: number[][]) => void
}) {
  const { canvas: original, view, error } = useChartSource(book, r)
  const [turn, setTurn] = useState(r.chartTurn ?? 0)
  const source = useMemo(() => original && uprightChart(original, turn), [original, turn])
  const target = useRef<HTMLCanvasElement>(null)
  const [guides, toggle] = useState(true)
  const [edges, setEdges] = useState(r.chartEdges)
  const [curves, setCurves] = useState(r.chartCurves)
  const [anchors, setAnchors] = useState<number[]>([])
  const [middle, showMiddle] = useState(false)
  const [index, select] = useState(Math.floor(r.rows / 2))
  const [status, tell] = useState('')
  const pending = useRef(initialFit)
  const [edited, move] = useState(r.chartCorners)
  const points = inView(view, edited ?? cornersOf(r.rect))
    .map((p) => turnPoint(p, turn))
    .map(([x, y]): Point => [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))])
  function toPage(ps: Point[]) {
    return fromView(
      view,
      ps.map((p) => turnPoint(p, -turn)),
    )
  }
  function rotate(by: number) {
    const raw = edited ?? cornersOf(r.rect)
    move(raw.map((_, i) => raw[(i + 4 - by) % 4]))
    setTurn((turn + by + 4) % 4)
    setCurves(undefined)
    setEdges(undefined)
    setAnchors([])
    showMiddle(false)
    tell(tr('집중 모드에서 이 구간만 돌아가요. 단수를 다시 확인하세요.'))
  }
  useEffect(() => {
    const canvas = target.current
    if (!canvas || !source) return
    canvas.width = source.width
    canvas.height = source.height
    canvas.getContext('2d')!.drawImage(source, 0, 0)
    const action = pending.current
    pending.current = 'manual'
    if (action === 'auto') snap()
    // Reopen a saved fit without discarding hand-adjusted boundaries.
    if (action === 'curve' && !r.chartCurves) follow()
  }, [source])
  const map = gridMap(points, edges, curves)
  const position = index / r.rows
  const eligible = Number.isInteger(r.rows) && r.rows <= 500
  const [inspection, inspect] = useState({ row: 1 })
  // Move only on an explicit navigation request, never while dragging a handle.
  const focus = useMemo(
    () => ({
      point: map.at(0.5, middle ? position : 1 - (inspection.row - 0.5) / Math.max(1, r.rows)),
    }),
    [inspection, middle, index, turn, r.rows],
  )
  function reset() {
    setCurves(undefined)
    setTurn(0)
    move(undefined)
    setEdges(undefined)
    setAnchors([])
    showMiddle(false)
    tell('')
  }
  function snap() {
    if (!source) return
    const result = fitGrid(source, points, r.rows, book.kind === 'image')
    if (!result || !validGrid(result.corners)) {
      tell(tr('격자가 불분명해요. 단수와 네 모서리를 확인하세요.'))
      return
    }
    move(toPage(result.corners))
    setCurves(undefined)
    setEdges(result.edges)
    setAnchors([])
    toggle(true)
    showMiddle(false)
    tell(tr('{0}단에 맞췄어요. 첫 단과 마지막 단을 확인하세요.', r.rows))
  }
  function follow() {
    if (!source) return
    const data = source.getContext('2d')!.getImageData(0, 0, source.width, source.height)
    const result = fitCurves(data, points, r.rows)
    if (!result || !curvesInView(points, result)) {
      tell(tr('격자가 불분명해요. 단수와 네 모서리를 확인하세요.'))
      return
    }
    if (!edited) move(cornersOf(r.rect))
    setCurves(result)
    setEdges(undefined)
    setAnchors([])
    toggle(true)
    showMiddle(false)
    tell(tr('곡선을 따라 맞췄어요. 첫 단과 중간 단, 마지막 단을 확인하세요.'))
  }
  function adjust(p: Point, boundary = index) {
    if (curves) {
      const offset = map.inverse(p)[1] - boundary / r.rows
      shiftCurve(boundary, offset)
      return
    }
    const original = edges ?? Array.from({ length: r.rows + 1 }, (_, i) => i / r.rows)
    const v = gridMap(points).inverse(p)[1]
    setEdges(adjustEdge(original, boundary, v, anchors))
    if (!edited) move(cornersOf(r.rect))
    if (!anchors.includes(boundary)) setAnchors([...anchors, boundary])
    tell('')
  }
  function shiftCurve(boundary: number, offset: number) {
    if (!curves) return
    const next = curves.map((col) => {
      const v = col[boundary] + offset
      const target = Math.max(
        (col[boundary - 1] ?? -0.2) + 0.2 / r.rows,
        Math.min((col[boundary + 1] ?? 1.2) - 0.2 / r.rows, v),
      )
      return col.map((y, i) => (i === boundary ? target : y))
    })
    if (!validCurves(next, r.rows) || !curvesInView(points, next)) return
    setCurves(next)
    tell('')
  }
  function nudge(boundary: number, offset: number) {
    if (curves) {
      shiftCurve(boundary, offset / r.rows)
      return
    }
    const base = gridMap(points)
    if (boundary > 0 && boundary < r.rows) {
      select(boundary)
      adjust(base.at(0.5, (edges?.[boundary] ?? boundary / r.rows) + offset / r.rows), boundary)
      return
    }
    const next = base.area(
      boundary === 0 ? offset / r.rows : 0,
      boundary === r.rows ? 1 + offset / r.rows : 1,
    )
    if (validGrid(next)) {
      move(toPage(next))
      tell('')
    }
  }
  return (
    <Modal title={initialFit === 'curve' ? tr('곡선 맞춤') : tr('차트 모서리 맞춤')} close={close} wide>
      <div className="chartFit">
        <div className="chartFitHead">
          <small>{tr('숫자 칸을 빼고 네 점을 격자 모서리에 맞추세요. 이 구간에만 적용돼요.')}</small>
          <button
            type="button"
            disabled={!source}
            className="soft"
            aria-label={tr('왼쪽으로 90° 회전')}
            title={tr('왼쪽으로 90° 회전')}
            onClick={() => rotate(-1)}
          >
            <RotateCcw size={18} />
          </button>
          <button
            type="button"
            disabled={!source}
            className="soft"
            aria-label={tr('오른쪽으로 90° 회전')}
            title={tr('오른쪽으로 90° 회전')}
            onClick={() => rotate(1)}
          >
            <RotateCw size={18} />
          </button>
        </div>
        {source ? (
          <ChartViewport key={turn} source={source} focus={focus}>
            <canvas ref={target} width={1} height={1} />
            <ChartGrid
              r={{ ...r, chartEdges: edges, chartCurves: curves }}
              points={points}
              guides={guides}
              inspectRow={eligible && r.rows >= 2 ? inspection.row : undefined}
            />
            <CornerHandles
              canvas={target}
              corners={points}
              valid={validGrid}
              update={(p) => {
                setCurves(undefined)
                move(toPage(p))
                tell('')
              }}
            />
            {middle && (
              <>
                <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
                  <polyline
                    points={map.rule(position).join(' ')}
                    fill="none"
                    stroke="#116bd6"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <CornerHandles
                  canvas={target}
                  label={tr('{0}단 위 경계', r.rows - index)}
                  corners={[map.at(0.5, position)]}
                  valid={() => true}
                  keyStep={0.08 / r.rows}
                  update={([p]) => adjust(p)}
                />
              </>
            )}
          </ChartViewport>
        ) : (
          <small>{error || tr('불러오는 중…')}</small>
        )}
        {source && eligible && r.rows >= 2 && (
          <RowInspector
            canvas={source}
            points={points}
            edges={edges}
            curves={curves}
            rows={r.rows}
            row={inspection.row}
            jump={(row) => {
              showMiddle(false)
              inspect({ row })
            }}
            nudge={nudge}
          />
        )}
        {eligible && r.rows >= 2 && (
          <div className="fitActions">
            {canFitRows(r.rows) && (
              <button className="soft" type="button" disabled={!source} onClick={snap}>
                {tr('격자 자동 맞춤')}
              </button>
            )}
            {canFitRows(r.rows) && (
              <button
                className="soft"
                type="button"
                disabled={!source}
                aria-pressed={!!curves}
                onClick={follow}
              >
                {tr('곡선 맞춤')}
              </button>
            )}
            <button
              type="button"
              className="soft"
              aria-pressed={middle}
              disabled={!source}
              onClick={() => {
                showMiddle(!middle)
                tell('')
              }}
            >
              {tr('중간 보정점')}
            </button>
            {middle && (
              <select
                aria-label={tr('보정할 경계')}
                value={index}
                onChange={(e) => select(Number(e.target.value))}
              >
                {Array.from({ length: r.rows - 1 }, (_, i) => (
                  <option value={r.rows - i - 1} key={i}>
                    {tr('{0}단 위 경계', i + 1)}
                    {anchors.includes(r.rows - i - 1) ? ' ✓' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {middle && <small>{tr('파란 점을 위아래로 움직이세요. 다른 경계도 이어서 맞출 수 있어요.')}</small>}
        {status && <small role="status">{status}</small>}
        {r.path && (edited !== r.chartCorners || edges !== r.chartEdges || curves !== r.chartCurves) && (
          <small>{tr('다시 맞추면 시작 칸을 다시 선택해야 해요.')}</small>
        )}
        <div className="spread">
          <label>
            <input type="checkbox" checked={guides} onChange={(e) => toggle(e.target.checked)} />
            {tr('{0}단 안내선', r.rows)}
          </label>
          <button type="button" className="soft" onClick={reset}>
            <Undo2 size={16} />
            {tr('사각형으로 초기화')}
          </button>
        </div>
        <footer>
          <button type="button" onClick={close}>
            {tr('취소')}
          </button>
          <button
            type="button"
            className="primary"
            disabled={!source}
            onClick={() => apply(edited, edges, turn || undefined, curves)}
          >
            {tr('적용')}
          </button>
        </footer>
      </div>
    </Modal>
  )
}
