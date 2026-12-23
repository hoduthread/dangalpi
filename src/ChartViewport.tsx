import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Minus, Plus } from 'lucide-react'
import { tr } from './i18n'
import { clamp, type Point, type Box } from './model'
import './chartViewport.css'

// The photograph and its normalized overlays stay in the same sized sheet.
// Zoom and scrolling never change the chart coordinates.
export function ChartViewport({
  source,
  focus,
  frameBox,
  children,
}: {
  source: HTMLCanvasElement
  focus?: { point: Point }
  frameBox?: Box
  children: ReactNode
}) {
  const view = useRef<HTMLDivElement>(null)
  const mini = useRef<HTMLCanvasElement>(null)
  const frame = useRef<HTMLSpanElement>(null)
  const aspect = source.height / source.width
  const tall = aspect > 1.6
  // Keep the initial frame stable while the user moves a corner.
  const [crop] = useState(frameBox)
  const [mode, setMode] = useState<'whole' | 'width' | number>(tall && focus && !crop ? 'width' : 'whole')
  const [[w, h], measure] = useState([0, 0])
  const anchor = useRef<Point | undefined>(undefined)
  const drag = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const fit = w ? Math.min(1, h / (w * aspect)) : 1
  const framedScale =
    crop && w ? Math.max(fit, Math.min(8, 0.96 / crop[2], (0.96 * h) / (w * aspect * crop[3]))) : fit
  const scale =
    mode === 'whole'
      ? framedScale
      : mode === 'width'
        ? Math.min(8, 1 / (crop?.[2] ?? 1))
        : Math.max(fit, mode)
  const sheetWidth = Math.floor(w * scale)
  const sheetHeight = Math.floor(sheetWidth * aspect)

  useLayoutEffect(() => {
    const el = view.current!
    // The vertical gutter is reserved in CSS. A horizontal scrollbar must not
    // shrink the fit height, or the smaller sheet can remove its own scrollbar.
    const size = () => measure([Math.max(1, el.clientWidth - 48), Math.max(1, el.offsetHeight - 48)])
    size()
    const observer = new ResizeObserver(size)
    observer.observe(el, { box: 'border-box' })
    return () => observer.disconnect()
  }, [])
  function scrollToPoint([x, y]: Point) {
    const el = view.current!
    el.scrollLeft = 24 + x * sheetWidth - el.clientWidth / 2
    el.scrollTop = 24 + y * sheetHeight - el.clientHeight / 2
  }
  function updateFrame() {
    const el = view.current,
      box = frame.current
    if (!el || !box || !sheetWidth) return
    const l = Math.max(0, (el.scrollLeft - 24) / sheetWidth)
    const t = Math.max(0, (el.scrollTop - 24) / sheetHeight)
    const r = Math.min(1, (el.scrollLeft + el.clientWidth - 24) / sheetWidth)
    const b = Math.min(1, (el.scrollTop + el.clientHeight - 24) / sheetHeight)
    Object.assign(box.style, {
      left: l * 100 + '%',
      top: t * 100 + '%',
      width: (r - l) * 100 + '%',
      height: (b - t) * 100 + '%',
    })
  }
  useLayoutEffect(() => {
    const c = mini.current
    if (c) c.getContext('2d')!.drawImage(source, 0, 0, c.width, c.height)
  }, [source])
  // Keep the same anchor across resizes until the user requests a different row or the full view.
  useLayoutEffect(() => {
    anchor.current = undefined
  }, [focus])
  useLayoutEffect(() => {
    if (!sheetWidth) return
    const center: Point | undefined =
      mode === 'whole' && crop ? [crop[0] + crop[2] / 2, crop[1] + crop[3] / 2] : undefined
    scrollToPoint(center ?? anchor.current ?? focus?.point ?? [0.5, 0.5])
    updateFrame()
  }, [focus, sheetWidth, sheetHeight, w, h, mode])
  function zoom(next: typeof mode) {
    if (next === mode) {
      if (crop && mode === 'whole') scrollToPoint([crop[0] + crop[2] / 2, crop[1] + crop[3] / 2])
      return
    }
    const el = view.current!
    if (next === 'whole' || scale <= fit) anchor.current = undefined
    else
      anchor.current = [
        sheetWidth <= el.clientWidth ? 0.5 : (el.scrollLeft + el.clientWidth / 2 - 24) / sheetWidth,
        sheetHeight <= el.clientHeight ? 0.5 : (el.scrollTop + el.clientHeight / 2 - 24) / sheetHeight,
      ]
    setMode(next)
  }
  function navigate(x: number, y: number) {
    const box = mini.current!.getBoundingClientRect()
    scrollToPoint([clamp((x - box.left) / box.width, 0, 1), clamp((y - box.top) / box.height, 0, 1)])
  }
  return (
    <div className="gridViewport">
      <div className="gridZoom">
        <button type="button" aria-pressed={mode === 'whole'} onClick={() => zoom('whole')}>
          {tr('전체 보기')}
        </button>
        <button type="button" aria-pressed={mode === 'width'} onClick={() => zoom('width')}>
          {tr('너비에 맞추기')}
        </button>
        <div className="grow" />
        <button
          type="button"
          aria-label={tr('차트 축소')}
          disabled={scale <= fit}
          onClick={() => zoom(scale / 1.5 <= fit && !crop ? 'whole' : Math.max(fit, scale / 1.5))}
        >
          <Minus size={16} />
        </button>
        <span>{Math.round(scale * 100)}%</span>
        <button
          type="button"
          aria-label={tr('차트 확대')}
          disabled={scale >= 8}
          onClick={() => zoom(Math.min(8, scale * 1.5))}
        >
          <Plus size={16} />
        </button>
      </div>
      <div className="gridWindow">
        <div
          className="gridScroll"
          ref={view}
          tabIndex={0}
          onScroll={updateFrame}
          onPointerDown={(e) => {
            if (
              e.button !== 0 ||
              e.pointerType === 'touch' ||
              (e.target as HTMLElement).closest('button, [data-grid-choice]')
            )
              return
            const el = e.currentTarget
            if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) return
            el.setPointerCapture(e.pointerId)
            drag.current = { id: e.pointerId, x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (d?.id === e.pointerId) e.currentTarget.scrollTo(d.x - e.clientX, d.y - e.clientY)
          }}
          onLostPointerCapture={() => (drag.current = undefined)}
        >
          <div className="gridPadding">
            <div className="scanSheet" style={{ width: sheetWidth, height: sheetHeight }}>
              {children}
            </div>
          </div>
        </div>
        {tall && (
          <div className="gridMini" aria-hidden="true" hidden={mode === 'whole'}>
            <div style={{ aspectRatio: 1 / aspect, maxWidth: (h + 24) / aspect }}>
              <canvas
                ref={mini}
                width={180}
                height={Math.min(1400, Math.round(180 * aspect))}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  navigate(e.clientX, e.clientY)
                }}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) navigate(e.clientX, e.clientY)
                }}
              />
              <span ref={frame} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
