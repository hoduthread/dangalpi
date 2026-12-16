import { useEffect, useRef, useState } from 'react'
import { Undo2 } from 'lucide-react'
import { CornerHandles } from './CornerHandles'
import { chartView, cornersOf, fromView, gridMap, inView, validGrid } from './chartGeometry'
import { validAcross } from './chart'
import { tr } from './i18n'
import { line, type Book, type Point, type Region } from './model'
import { useCanvas } from './render'
import { Modal } from './ui'

export function ChartGrid({ points, r, guides = true }: { points: Point[]; r: Region; guides?: boolean }) {
  const map = gridMap(points)
  const row = line(r)
  const cols =
    r.across && validAcross(r.across) ? r.across.stitches * (r.across.single ? 1 : r.across.repeats) : 0
  // Limit the number of lines on dense charts and on invalid intermediate form values.
  function rules(n: number, horizontal: boolean) {
    if (!guides || n < 2) return
    const step = n > 100 ? Math.ceil(n / 100) * 5 : 1
    return Array.from({ length: Math.floor((n - 1) / step) }, (_, j) => {
      const i = (j + 1) * step
      const [x1, y1] = horizontal ? map.at(0, i / n) : map.at(i / n, 0)
      const [x2, y2] = horizontal ? map.at(1, i / n) : map.at(i / n, 1)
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
      <path fillRule="evenodd" d={'M0 0H1V1H0Z M' + points.join(' L') + 'Z'} fill="#20292255" />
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
        points={points.join(' ')}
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
}: {
  book: Book
  r: Region
  close: () => void
  apply: (points?: Point[]) => void
}) {
  const { canvas: source, error } = useCanvas(book, r.page, 'crop')
  const target = useRef<HTMLCanvasElement>(null)
  const [guides, toggle] = useState(true)
  const view = chartView(r.rect)
  const [edited, move] = useState(r.chartCorners)
  const points = inView(view, edited ?? cornersOf(r.rect)).map(([x, y]): Point => [
    Math.max(0, Math.min(1, x)),
    Math.max(0, Math.min(1, y)),
  ])
  useEffect(() => {
    const canvas = target.current
    if (!canvas || !source) return
    const [x, y, w, h] = chartView(r.rect)
    const width = source.width * w,
      height = source.height * h
    const scale = 1600 / Math.max(width, height)
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    canvas
      .getContext('2d')!
      .drawImage(
        source,
        x * source.width,
        y * source.height,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height,
      )
  }, [source, r.rect])
  return (
    <Modal title={tr('차트 모서리 맞춤')} close={close} wide>
      <div className="chartFit">
        <small>{tr('숫자 칸을 빼고 네 점을 격자 모서리에 맞추세요. 이 구간에만 적용돼요.')}</small>
        <div className="scanStage">
          {source ? (
            <div className="scanSheet">
              <canvas ref={target} width={1} height={1} />
              <ChartGrid r={r} points={points} guides={guides} />
              <CornerHandles
                canvas={target}
                corners={points}
                valid={validGrid}
                update={(p) => move(fromView(view, p))}
              />
            </div>
          ) : (
            <small>{error || tr('불러오는 중…')}</small>
          )}
        </div>
        <div className="spread">
          <label>
            <input type="checkbox" checked={guides} onChange={(e) => toggle(e.target.checked)} />
            {tr('{0}단 안내선', r.rows)}
          </label>
          <button type="button" className="soft" onClick={() => move(undefined)}>
            <Undo2 size={16} />
            {tr('사각형으로 초기화')}
          </button>
        </div>
        <footer>
          <button type="button" onClick={close}>
            {tr('취소')}
          </button>
          <button type="button" className="primary" disabled={!source} onClick={() => apply(edited)}>
            {tr('적용')}
          </button>
        </footer>
      </div>
    </Modal>
  )
}
