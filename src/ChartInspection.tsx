import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { gridMap } from './chartGeometry'
import { tr } from './i18n'
import { clamp, type Point } from './model'
import { lensPosition, lensSize } from './selectionLens'

export function SelectionLens({
  turn,
  canvas,
  point,
  width,
  at,
  origin,
  crosshair,
}: {
  turn: number
  canvas: HTMLCanvasElement
  point: Point
  width: number
  at: Point
  origin: Point
  crosshair: boolean
}) {
  const target = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const ctx = target.current!.getContext('2d')!
    const size = (lensSize * canvas.width) / (width * 3)
    ctx.fillStyle = '#eeeae2'
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    ctx.drawImage(
      canvas,
      point[0] * canvas.width - size / 2,
      point[1] * canvas.height - size / 2,
      size,
      size,
      0,
      0,
      ctx.canvas.width,
      ctx.canvas.height,
    )
  }, [canvas, point, width])
  // The canvas rotates with the page. The selection is already in screen coordinates.
  const dx = Math.sign(origin[0] - at[0]) * 50
  const dy = Math.sign(origin[1] - at[1]) * 50
  const guide = crosshair ? 'M-50 0H50 M0 -50V50' : `M${dx} 0H0V${dy}`
  return createPortal(
    <div
      className="selectionLens"
      aria-hidden="true"
      style={{
        width: lensSize,
        height: lensSize,
        ...lensPosition(origin, at, window.innerWidth, window.innerHeight),
      }}
    >
      <canvas
        style={{ transform: 'rotate(' + turn * 90 + 'deg)' }}
        ref={target}
        width={lensSize * 2}
        height={lensSize * 2}
      />
      <svg viewBox="-50 -50 100 100" fill="none" strokeLinejoin="round">
        <path d={guide} stroke="white" strokeOpacity=".85" strokeWidth="3.5" />
        <path d={guide} stroke="#dc5024" strokeWidth="1.75" />
        <circle r={crosshair ? 1.8 : 2.5} fill="#dc5024" stroke="white" />
      </svg>
    </div>,
    document.body,
  )
}

// Keep the printed grid and the projected highlight in the same coordinate system.
// Drag the magnified sample to inspect each branch of a split row.
export function RowInspector({
  canvas,
  points,
  edges,
  curves,
  rows,
  row,
  jump,
  nudge,
  endpoint,
  moveEnd,
}: {
  canvas: HTMLCanvasElement
  points: Point[]
  edges?: number[]
  curves?: number[][]
  rows: number
  row: number
  jump: (row: number) => void
  endpoint?: number
  moveEnd?: (p: Point) => void
  nudge?: (index: number, offset: number) => void
}) {
  const [u, pan] = useState(0.5)
  const target = useRef<HTMLCanvasElement>(null)
  // A dialog starts hidden. Measure again when it opens or changes width.
  const [width, measure] = useState(0)
  useLayoutEffect(() => {
    const el = target.current!
    const observer = new ResizeObserver(() => measure(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const choices = [...new Set([1, Math.ceil(rows / 2), rows])]
  const i = rows - row
  const anchor = useRef<{ x: number; u: number; y: number; start?: Point } | undefined>(undefined)
  const scale = useRef(1)
  const pixelStep = useRef(1)
  const point = endpoint === undefined ? undefined : points[endpoint]
  useLayoutEffect(() => {
    const el = target.current!,
      ctx = el.getContext('2d')!
    const map = gridMap(points, edges, curves)
    const [cx, cy] = point ?? map.at(u, (i + 0.5) / rows)
    const pitch = Math.abs(map.at(u, i / rows)[1] - map.at(u, (i + 1) / rows)[1]) * canvas.height
    const zoom = clamp((point ? 96 : 52) / Math.max(1, pitch), 0.06, 24)
    pixelStep.current = 2 / zoom
    el.width = Math.max(2, width * 2)
    el.height = 160
    const x = cx * canvas.width - el.width / (2 * zoom),
      y = cy * canvas.height - el.height / (2 * zoom)
    scale.current = 2 / (zoom * canvas.width * Math.max(0.01, map.at(1, 0.5)[0] - map.at(0, 0.5)[0]))
    ctx.fillStyle = '#f5f3ed'
    ctx.fillRect(0, 0, el.width, 160)
    ctx.drawImage(canvas, x, y, el.width / zoom, 160 / zoom, 0, 0, el.width, 160)
    ctx.beginPath()
    for (const [a, b] of map.area(i / rows, (i + 1) / rows))
      ctx.lineTo((a * canvas.width - x) * zoom, (b * canvas.height - y) * zoom)
    ctx.closePath()
    ctx.fillStyle = '#ff985238'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = '#d55226'
    ctx.stroke()
    if (point) {
      const x = el.width / 2,
        y = el.height / 2
      ctx.beginPath()
      for (const sign of [-1, 1]) {
        ctx.moveTo(x + sign * 5, y)
        ctx.lineTo(x + sign * 61, y)
        ctx.moveTo(x, y + sign * 5)
        ctx.lineTo(x, y + sign * 61)
      }
      ctx.lineWidth = 5
      ctx.strokeStyle = '#fff'
      ctx.stroke()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#b33013'
      ctx.stroke()
    }
  }, [canvas, points, edges, curves, i, rows, u, point, width])
  const index = row === 1 ? rows : row === rows ? 0 : i
  return (
    <div className="rowInspector">
      <div className="inspectChoice">
        {choices.map((n) => (
          <button key={n} type="button" aria-pressed={row === n} onClick={() => jump(n)}>
            {tr(n === 1 ? '첫 단' : n === rows ? '마지막 단' : '중간 단')} · {n}
          </button>
        ))}
      </div>
      <div className="inspectWindow" style={nudge ? undefined : { gridTemplateColumns: '1fr' }}>
        <canvas
          ref={target}
          aria-label={tr('가로로 밀어 단 확인')}
          title={tr('가로로 밀어 단 확인')}
          tabIndex={0}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            anchor.current = { x: e.clientX, y: e.clientY, u, start: point }
          }}
          onLostPointerCapture={() => (anchor.current = undefined)}
          onPointerMove={(e) => {
            const a = anchor.current
            if (a?.start && moveEnd)
              return moveEnd([
                a.start[0] + ((a.x - e.clientX) * pixelStep.current) / canvas.width,
                a.start[1] + ((a.y - e.clientY) * pixelStep.current) / canvas.height,
              ])
            if (a) pan(clamp(a.u + (a.x - e.clientX) * scale.current, 0, 1))
          }}
          onKeyDown={(e) => {
            if (point && moveEnd && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
              e.preventDefault()
              moveEnd([
                point[0] + (Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')) / canvas.width,
                point[1] + (Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')) / canvas.height,
              ])
              return
            }
            if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
              e.preventDefault()
              pan(clamp(u + (e.key === 'ArrowLeft' ? -0.1 : 0.1), 0, 1))
            }
          }}
        />
        {nudge && (
          <div>
            <button type="button" aria-label={tr('경계 위로 조금')} onClick={() => nudge(index, -0.08)}>
              <ArrowUp size={18} />
            </button>
            <button type="button" aria-label={tr('경계 아래로 조금')} onClick={() => nudge(index, 0.08)}>
              <ArrowDown size={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
