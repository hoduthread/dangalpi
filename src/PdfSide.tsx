import { ChevronDown, ChevronLeft, ChevronRight, Crop, Minus, Plus, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { tr } from './i18n'
import { box, clamp, type Box, type Point } from './model'
import { Icon } from './ui'
import { PdfLinks, usePdfLinkGesture } from './PdfLinkLayer'
import { pdfPoint, type PdfTarget } from './pdfLinks'
import { turnBox } from './chartGeometry'
import type { Sheet } from './render'

type Props = Pick<Sheet, 'links' | 'pdfView'> & {
  page: number
  turn: number
  count: number
  ratio?: number
  locked: boolean
  go: (page: number) => void
  choose: () => void
  close: () => void
  pin?: (area: Box) => void
  children: ReactNode
}

function point(e: PointerEvent<HTMLDivElement>): Point {
  const r = e.currentTarget.getBoundingClientRect()
  return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]
}

export function PdfSide({
  page,
  count,
  ratio,
  locked,
  go,
  choose,
  close,
  pin,
  children,
  turn,
  links,
  pdfView,
}: Props) {
  const view = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const [jump, setJump] = useState<PdfTarget>()
  const [zoom, setZoom] = useState(100)
  const center = useRef<Point | undefined>(undefined)
  const [cropping, setCropping] = useState(false)
  const [selection, select] = useState<Box>()
  const gesture = usePdfLinkGesture()
  const drag = useRef<{ id: number; start: Point; offset: Point; at: Point; moved?: boolean } | undefined>(
    undefined,
  )
  const pointers = useRef(new Map<number, Point>()).current
  const pinch = useRef(0)
  function cancel() {
    drag.current = undefined
    pointers.clear()
    select(undefined)
    setCropping(false)
  }
  const canPin = !!pin && !!ratio && !locked
  useLayoutEffect(() => {
    if (!canPin) cancel()
  }, [canPin])
  useLayoutEffect(() => {
    cancel()
    view.current!.scrollTo(0, 0)
  }, [page])
  useLayoutEffect(() => {
    if (!jump || !paper.current || !pdfView) return
    if (jump.page === page) {
      const [x, y] = pdfPoint(pdfView, jump, turn)
      view.current!.scrollTo(x * paper.current.clientWidth - 16, y * paper.current.clientHeight - 16)
    }
    setJump(undefined)
  }, [jump, page, pdfView, turn])
  function resize(value: number) {
    const next = clamp(Math.round(value), 100, 600)
    if (next === zoom) return
    const v = view.current!
    center.current = [(v.scrollLeft + v.clientWidth / 2) / zoom, (v.scrollTop + v.clientHeight / 2) / zoom]
    setZoom(next)
  }
  useLayoutEffect(() => {
    if (!center.current) return
    const v = view.current!
    const [x, y] = center.current
    v.scrollTo(x * zoom - v.clientWidth / 2, y * zoom - v.clientHeight / 2)
    center.current = undefined
  }, [zoom])
  useEffect(() => {
    if (locked) return
    const el = view.current!
    function wheel(e: WheelEvent) {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      resize(zoom - Math.sign(e.deltaY) * 25)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [locked, zoom])

  function distance() {
    const [a, b] = pointers.values()
    return Math.hypot(a[0] - b[0], a[1] - b[1])
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || pointers.size >= 2) return
    const v = view.current!
    gesture.capture(e)
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    if (pointers.size === 2) {
      // A second finger switches to zoom without saving a partial crop.
      drag.current = undefined
      select(undefined)
      pinch.current = Math.max(1, distance()) / zoom
      return
    }
    drag.current = {
      id: e.pointerId,
      at: [e.clientX, e.clientY],
      start: point(e),
      offset: [e.clientX + v.scrollLeft, e.clientY + v.scrollTop],
    }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    if (pointers.size === 2) return resize(distance() / pinch.current)
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (Math.hypot(e.clientX - d.at[0], e.clientY - d.at[1]) >= 5) d.moved = true
    if (cropping) select(box(d.start, point(e)))
    else view.current!.scrollTo(d.offset[0] - e.clientX, d.offset[1] - e.clientY)
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    pointers.delete(e.pointerId)
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = undefined
    select(undefined)
    gesture.finish(e, !d.moved && e.type === 'pointerup')
    if (!cropping || !canPin || e.type !== 'pointerup') return
    const area = box(d.start, point(e))
    const r = e.currentTarget.getBoundingClientRect()
    if (area[2] * r.width >= 8 && area[3] * r.height >= 6) pin(area)
  }

  return (
    <aside className="pdfSide" aria-label={tr('다른 쪽 함께 보기')} inert={locked}>
      <div className="sideBar">
        <div>
          <Icon
            label={tr('이전 참고 쪽')}
            icon={ChevronLeft}
            disabled={!page}
            onClick={() => go(page - 1)}
          />
          <button
            className="pagePick"
            aria-haspopup="dialog"
            aria-label={tr('함께 볼 쪽 선택')}
            title={tr('함께 볼 쪽 선택')}
            aria-description={tr('{0}쪽', page + 1)}
            onClick={choose}
          >
            {page + 1} <span>/ {count}</span>
            <ChevronDown size={15} />
          </button>
          <Icon
            label={tr('다음 참고 쪽')}
            icon={ChevronRight}
            disabled={page + 1 >= count}
            onClick={() => go(page + 1)}
          />
        </div>
        <div>
          <Icon
            label={tr('참고 쪽 축소')}
            icon={Minus}
            disabled={zoom === 100}
            onClick={() => resize(zoom - 25)}
          />
          <button className="sideFit" title={tr('너비에 맞추기')} onClick={() => resize(100)}>
            {zoom}%
          </button>
          <Icon
            label={tr('참고 쪽 확대')}
            icon={Plus}
            disabled={zoom === 600}
            onClick={() => resize(zoom + 25)}
          />
        </div>
        <div>
          {pin && (
            <button
              className="ico sideCrop"
              aria-label={tr('영역 잘라 참고 고정')}
              title={tr('영역 잘라 참고 고정')}
              aria-pressed={cropping}
              disabled={!canPin}
              onClick={() => (cropping ? cancel() : setCropping(true))}
            >
              <Crop size={19} />
              <span>{tr('참고 고정')}</span>
            </button>
          )}
          <Icon label={tr('함께 보기 닫기')} icon={X} onClick={close} />
        </div>
      </div>
      {cropping && (
        <div className="sideHint" role="status">
          {tr('참고할 영역을 드래그하세요')}
        </div>
      )}
      <div className="refScroll" ref={view}>
        {ratio ? (
          <div
            className="sidePaper"
            ref={paper}
            data-cropping={cropping}
            style={{ width: zoom + '%', aspectRatio: String(1 / ratio) }}
            onPointerDown={start}
            onClickCapture={gesture.guard}
            onPointerMove={move}
            onPointerUp={end}
            onLostPointerCapture={end}
          >
            {children}
            {!!links?.length && !cropping && !locked && (
              <PdfLinks
                key={page}
                links={turn ? links.map((link) => ({ ...link, rect: turnBox(link.rect, turn) })) : links}
                go={(target) => {
                  setJump(target)
                  go(target.page)
                }}
              />
            )}
            {selection && (
              <span
                className="selection"
                style={{
                  left: selection[0] * 100 + '%',
                  top: selection[1] * 100 + '%',
                  width: selection[2] * 100 + '%',
                  height: selection[3] * 100 + '%',
                }}
              />
            )}
          </div>
        ) : (
          children
        )}
      </div>
    </aside>
  )
}
