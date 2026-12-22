import { tr, language } from './i18n.ts'
import { useEffect, useRef, useState } from 'react'
import {
  current,
  face,
  finalStitches,
  repeatLabel,
  limit,
  openEnd,
  status,
  upcoming,
  type Book,
  type Region,
} from './model'
import { useCanvas } from './render'
import { gridBounds } from './chartGeometry'
import { hasPartial, repeatStep } from './repeats'
import './RegionSummary.css'

const stamp = () =>
  new Intl.DateTimeFormat(language(), {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const finished = (r: Region, n: number) => (n ? tr('{0}단까지 완료', r.first + n - 1) : tr('구간 시작 전'))
const atEnd = (r: Region) => !openEnd(r) && r.done === limit(r)
export function nextLabel(r: Region) {
  if (atEnd(r)) return tr('구간 끝')
  const { row, delta } = status(r)
  const step = repeatStep(r, r.done)
  return [
    tr('다음') + ' ' + tr('{0}단', row),
    face(r).split(' ')[0],
    hasPartial(r) && tr('원문 {0}단', step.source),
    step.path.length > 1
      ? repeatLabel(step)
      : step.times > 1 && !openEnd(r) && step.pass > 0 && step.pass + '/' + step.times + tr('회차'),
    delta !== 0 && Math.abs(delta) + tr('코') + ' ' + (delta > 0 ? tr('늘림') : tr('줄임')),
  ]
    .filter(Boolean)
    .join(' · ')
}

export function Resume({ b }: { b: Book }) {
  const last = b.log?.findLast((e) => e.point && !e.text && !e.action.startsWith('작업 종료'))
  const r = current(b) ?? b.regions.at(-1)
  if (!r) return null
  const future = current(b) ? upcoming(r) : []
  const end = finalStitches(r)
  const step = repeatStep(r, r.done)
  const lastRepeat = !openEnd(r) && step.finalBlock && step.times > 1 && step.pass === step.times
  const count = r.initial && status(r).before
  return (
    <div className="resumeBox">
      <div className="spread">
        <b>
          {finished(r, r.done)}
          {count > 0 && ' ' + tr('· 예상') + ' ' + count + tr('코')}
        </b>
        {last && (
          <small>
            {tr('최근 진행 ·')} {stamp().format(last.at)}
          </small>
        )}
      </div>
      {current(b) && <span>{nextLabel(r)}</span>}
      {future.slice(0, 2).map((task, i) => (
        <small key={i}>
          {task.away}
          {tr('단 뒤 ·')} {task.label} ({tr('{0}단', task.row)})
        </small>
      ))}
      {current(b) && r.notes[r.done + 1] && (
        <small>
          {tr('다음 단 메모 ·')} {r.notes[r.done + 1]}
        </small>
      )}
      {current(b) && lastRepeat && (
        <small>
          {tr('마지막 반복이에요')}
          {end && end > 0 ? ' ' + tr('· 완성 예상') + ' ' + end + tr('코') : ''}
        </small>
      )}
    </div>
  )
}

export function RegionPreview({ b, r }: { b: Book; r: Region }) {
  const { canvas, error } = useCanvas(b, r.page, 'crop')
  const ref = useRef<HTMLCanvasElement>(null)
  const [zoomed, zoom] = useState(false)
  useEffect(() => {
    if (!canvas || !ref.current) return
    const target = ref.current
    const [x, y, w, h] = gridBounds(r)
    target.width = Math.max(1, Math.round(w * canvas.width))
    target.height = Math.max(1, Math.round(h * canvas.height))
    target
      .getContext('2d')!
      .drawImage(
        canvas,
        x * canvas.width,
        y * canvas.height,
        w * canvas.width,
        h * canvas.height,
        0,
        0,
        target.width,
        target.height,
      )
  }, [canvas, r])
  return canvas ? (
    <div className="wholeRegion">
      <button
        type="button"
        aria-label={tr('원문 확대')}
        aria-pressed={zoomed}
        onClick={() => zoom(!zoomed)}
      >
        <canvas ref={ref} aria-label={tr('도안 원문 미리보기')} />
      </button>
    </div>
  ) : (
    <small>{error || tr('원문을 불러오는 중…')}</small>
  )
}
