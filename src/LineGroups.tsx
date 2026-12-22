import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, CornerDownRight } from 'lucide-react'
import { tr } from './i18n'
import { canJoin, lineRows, sourceLines, toggleBoundary } from './groupBands'
import type { Book, Point, Region } from './model'
import { useCanvas } from './render'
import './lineGroups.css'
import { FeatureTip } from './FeatureTip'

type Props = { book: Book; r: Region; change: (patch: Partial<Region>) => void }

export function LineGroups({
  book,
  r,
  change,
  fresh,
  showGroups,
}: Props & { fresh?: boolean; showGroups?: boolean }) {
  const lines = sourceLines(r)
  const [open, expand] = useState(
    () => !!showGroups || (!!r.bands.length && window.matchMedia('(min-width: 886px)').matches),
  )
  if (lines.length < 2) return null
  return (
    <div className="lineGroups">
      {fresh && !showGroups && !r.sourceBands && (
        <FeatureTip
          tip="group"
          launch={() => {
            expand(true)
            requestAnimationFrame(() =>
              document.querySelector('.regionEditor .lineHeading')?.scrollIntoView({ block: 'start' }),
            )
          }}
        />
      )}
      <button
        className="lineHeading"
        type="button"
        aria-expanded={open}
        onClick={(event) => {
          const header = event.currentTarget
          expand(!open)
          if (!open) requestAnimationFrame(() => header.scrollIntoView({ block: 'start' }))
        }}
      >
        {tr('한 단으로 묶기')}
        <b aria-live="polite">{tr('{0}줄 → {1}단', lines.length, r.rows)}</b>
        <ChevronDown size={16} />
      </button>
      {open && <PrintedLines book={book} r={r} change={change} lines={lines} />}
    </div>
  )
}

function PrintedLines({ book, r, change, lines }: Props & { lines: Point[] }) {
  const { canvas, error } = useCanvas(book, r.page, 'crop')
  const list = useRef<HTMLDivElement>(null)
  const numbers = lineRows(r, lines)
  const [x, , width] = r.rect
  useEffect(() => {
    if (!canvas || !list.current) return
    const w = width * canvas.width
    list.current.querySelectorAll('canvas').forEach((strip, i) => {
      const [a, b] = lines[i]
      const h = (b - a) * canvas.height
      const scale = Math.min(1, 900 / w, 100 / h)
      strip.width = Math.max(1, Math.round(w * scale))
      strip.height = Math.max(1, Math.round(h * scale))
      strip
        .getContext('2d')
        ?.drawImage(canvas, x * canvas.width, a * canvas.height, w, h, 0, 0, strip.width, strip.height)
    })
  }, [canvas, lines, x, width])
  if (!canvas) return <small>{error || tr('불러오는 중…')}</small>
  return (
    <>
      <small>{tr('한 단이 여러 줄이면 줄 사이를 눌러 묶으세요.')}</small>
      <div className="printedLines" ref={list}>
        {numbers.map((n, i) => {
          const continued = numbers[i - 1] === n
          const joined = numbers[i + 1] === n
          const locked = !joined && !canJoin(r, n)
          const label = joined
            ? tr('{0}번째 줄 뒤에서 나누기', i + 1)
            : tr('{0}번째 줄과 다음 줄 합치기', i + 1)
          return (
            <div key={i} className="printedLine" data-grouped={continued || joined || undefined}>
              <div className="lineStrip">
                <b>{continued ? <CornerDownRight size={16} aria-hidden /> : tr('{0}단', n)}</b>
                <canvas aria-label={tr('원문 {0}번째 줄', i + 1)} role="img" />
              </div>
              {i < lines.length - 1 && (
                <button
                  type="button"
                  disabled={locked}
                  className="lineBoundary"
                  aria-label={locked ? tr('부분 반복 경계') : label}
                  data-joined={joined || undefined}
                  onClick={() => {
                    const patch = toggleBoundary(r, i)
                    if (patch) change(patch)
                  }}
                >
                  <span>
                    {locked ? (
                      tr('부분 반복 경계')
                    ) : joined ? (
                      <>
                        <ChevronsUpDown size={16} />
                        {tr('나누기')}
                      </>
                    ) : (
                      <>
                        <ChevronsDownUp size={16} />
                        {tr('합치기')}
                      </>
                    )}
                  </span>
                </button>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
