import { useLayoutEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { bounds, cornersOf, gridMap, turnPoint } from './chartGeometry'
import { partialRanges } from './repeats'
import type { Region } from './model'
import { tr } from './i18n'

// Keep the photographed page continuous. Both hit testing and the overlay use
// the same inverse projection as the reader, including rotated/curved grids.
export function PatternChart({
  r,
  canvas,
  row,
  select,
  first,
  picking,
}: {
  r: Region
  canvas: HTMLCanvasElement
  row: number
  select: (n: number) => void
  first?: number
  picking: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const turn = r.chartTurn ?? 0
  const points = (r.chartCorners ?? cornersOf(r.rect)).map((p) => turnPoint(p, turn))
  const grid = gridMap(points, r.chartEdges, r.chartCurves)
  const [x, y, w, h] = bounds(grid.area(0, 1))
  const width = turn % 2 ? canvas.height : canvas.width
  const height = turn % 2 ? canvas.width : canvas.height
  useLayoutEffect(() => {
    const dest = ref.current!
    const scale = Math.min(1, 2000 / (w * width), 3000 / (h * height))
    dest.width = Math.max(1, Math.round(w * width * scale))
    dest.height = Math.max(1, Math.round(h * height * scale))
    const ctx = dest.getContext('2d')!
    const [a, b] = turnPoint([0, 0], turn)
    ctx.scale(dest.width / (w * width), dest.height / (h * height))
    ctx.translate((a - x) * width, (b - y) * height)
    ctx.rotate((turn * Math.PI) / 2)
    ctx.drawImage(canvas, 0, 0)
  }, [canvas, turn, x, y, w, h, width, height])
  const zone = (from: number, to: number) =>
    grid
      .area(1 - to / r.rows, 1 - (from - 1) / r.rows)
      .map(([a, b]) => [((a - x) / w) * 100, ((b - y) / h) * 100].join(','))
      .join(' ')
  const target = picking ? first : row
  const blocks = partialRanges(r)
  return (
    <>
      <div className="pcScroll">
        <div className="pcSheet" style={{ width: zoom * 100 + '%' }}>
          <canvas ref={ref} role="img" aria-label={tr('차트 ↑')} />
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              const [u, v] = grid.inverse([
                x + (w * (e.clientX - box.left)) / box.width,
                y + (h * (e.clientY - box.top)) / box.height,
              ])
              if (u >= 0 && u <= 1 && v >= 0 && v <= 1) select(Math.max(1, r.rows - Math.floor(v * r.rows)))
            }}
          >
            {(blocks.length ? blocks : r.times > 1 ? [{ from: 1, to: r.rows }] : []).map((q, i) => (
              <polygon key={q.from} points={zone(q.from, q.to)} data-tone={i % 2} />
            ))}
            {target && <polygon points={zone(target, target)} className="pcActive" />}
          </svg>
        </div>
      </div>
      <div className="pcNav">
        <button
          type="button"
          aria-label={tr('축소')}
          disabled={zoom === 1}
          onClick={() => setZoom(zoom - 1)}
        >
          <Minus size={15} />
        </button>
        <span>{zoom * 100}%</span>
        <button
          type="button"
          aria-label={tr('확대')}
          disabled={zoom >= 5}
          onClick={() => setZoom(zoom + 1)}
        >
          <Plus size={15} />
        </button>
        <span className="grow" />
        <span>
          {tr('{0}단', 1)} ↑ {tr('{0}단', r.rows)}
        </span>
      </div>
    </>
  )
}
