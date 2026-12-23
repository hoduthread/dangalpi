import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { tr } from './i18n'
import { clamp, type Point } from './model'
import './photoScan.css'
const labels = ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래']
const percent = (n: number) => n * 100 + '%'

export function CornerHandles({
  canvas,
  corners,
  valid,
  update,
  label,
  keyStep,
  select,
  selected,
}: {
  label?: string
  select?: (index: number) => void
  selected?: number
  keyStep?: number
  canvas: RefObject<HTMLCanvasElement | null>
  corners: Point[]
  valid: (points: Point[]) => boolean
  update: (points: Point[]) => void
}) {
  const [active, focus] = useState<number>()
  const lensBox = useRef<HTMLDivElement>(null)
  const loupe = useRef<HTMLCanvasElement>(null)
  const drag = useRef<
    { pointer: number; index: number; x: number; y: number; box: DOMRect; start: Point } | undefined
  >(undefined)
  useLayoutEffect(() => {
    if (active === undefined || !loupe.current) return
    const c = canvas.current!,
      ctx = loupe.current.getContext('2d')!
    const [x, y] = corners[active]
    ctx.fillStyle = '#696660'
    ctx.fillRect(0, 0, 176, 176)
    const size = Math.min(88, (36 * c.width) / Math.max(1, c.getBoundingClientRect().width))
    ctx.drawImage(c, x * c.width - size / 2, y * c.height - size / 2, size, size, 0, 0, 176, 176)
    const view = c.closest<HTMLElement>('.gridScroll')
    const lens = lensBox.current
    if (!view || !lens) return
    const place = () => {
      const sheet = c.getBoundingClientRect()
      const rect = view.getBoundingClientRect()
      const right = sheet.left + x * sheet.width > rect.left + view.clientWidth / 2
      lens.style.right = 'auto'
      lens.style.left =
        rect.left - sheet.left + (right ? 10 : view.clientWidth - lens.offsetWidth - 10) + 'px'
      lens.style.top = rect.top - sheet.top + 10 + 'px'
    }
    place()
    view.addEventListener('scroll', place)
    return () => view.removeEventListener('scroll', place)
  }, [corners, active, canvas])
  function change(i: number, x: number, y: number) {
    const next = corners.slice()
    next[i] = [clamp(x, 0, 1), clamp(y, 0, 1)]
    if (valid(next)) update(next)
  }
  function start(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (drag.current || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      pointer: e.pointerId,
      index,
      x: e.clientX,
      y: e.clientY,
      box: canvas.current!.getBoundingClientRect(),
      start: corners[index],
    }
    select?.(index)
    focus(index)
  }
  return (
    <>
      {corners.map(([x, y], i) => (
        <button
          key={i}
          type="button"
          className="scanHandle"
          aria-pressed={select ? selected === i : undefined}
          onClick={() => select?.(i)}
          aria-label={label ?? tr(labels[i])}
          style={{ left: percent(x), top: percent(y) }}
          onPointerDown={(e) => start(e, i)}
          onPointerMove={(e) => {
            const d = drag.current
            if (d?.pointer !== e.pointerId) return
            change(
              d.index,
              d.start[0] + (e.clientX - d.x) / d.box.width,
              d.start[1] + (e.clientY - d.y) / d.box.height,
            )
          }}
          onLostPointerCapture={(e) => {
            if (drag.current?.pointer === e.pointerId) {
              drag.current = undefined
              focus(undefined)
            }
          }}
          onKeyDown={(e) => {
            const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'),
              dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
            if (dx || dy) {
              e.preventDefault()
              select?.(i)
              const step = (keyStep ?? 0.01) * (e.shiftKey ? 0.2 : 1)
              change(i, x + step * dx, y + step * dy)
            }
          }}
        />
      ))}
      {active !== undefined && (
        <div
          ref={lensBox}
          className="scanLoupe"
          style={corners[active][0] > 0.5 ? { left: 0 } : { right: 0 }}
        >
          <canvas ref={loupe} width={176} height={176} />
        </div>
      )}
    </>
  )
}
