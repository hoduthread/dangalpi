import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, Grid2X2, Layers, Minus, Plus, SlidersHorizontal, Trash2 } from 'lucide-react'
import { tr } from './i18n'
import type { Book, Region, SavedPlace } from './model'
import { motifRow, validMotifs, type Motif } from './motifs.ts'
import { places, placeName } from './places'
import { useCanvas } from './render'
import { usePdfStrip } from './PdfDetail'
import { Icon, NumberField } from './ui'
import './motifs.css'

type Props = { book: Book; r: Region }
const keyOf = (place: SavedPlace) => [place.page, ...place.rect].join('/')

export function MotifSetup({
  book,
  r,
  change,
  done,
}: Props & {
  change: (next: Partial<Region>) => void
  done: number
}) {
  const motifs = r.motifs ?? []
  const [open, expand] = useState(motifs.length > 0)
  const invalid = !validMotifs(motifs)
  const refs = places(book, 'reference')
  const add = useRef<HTMLButtonElement>(null)
  const focusNew = useRef(false)
  useLayoutEffect(() => {
    if (!focusNew.current) return
    focusNew.current = false
    const last = add.current?.previousElementSibling
    last?.scrollIntoView({ block: 'nearest' })
    last?.querySelector('input')?.select()
  }, [motifs.length])
  const update = (next: Motif[]) => change({ motifs: next.length ? next : undefined })
  function append() {
    let n = 1
    while (motifs.some((m) => m.name === tr('무늬 {0}', n))) n++
    focusNew.current = true
    update([...motifs, { name: tr('무늬 {0}', n), rows: 0, first: 1 }])
  }
  return (
    <div className="motifSetup">
      <button
        type="button"
        className="motifToggle"
        aria-expanded={open}
        disabled={invalid}
        onClick={(e) => {
          const el = e.currentTarget
          expand(!open)
          if (!open) requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest' }))
        }}
      >
        <Layers size={17} />
        <span>{tr('무늬 함께 보기')}</span>
        <small>{motifs.length ? tr('무늬 {0}개', motifs.length) : tr('예: 6단과 8단 반복')}</small>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="motifFields">
          <small>
            {tr('한 단을 완료하면 각 무늬도 한 단씩 넘어가요. 구간 단수와 코 수는 그대로예요.')}
          </small>
          {motifs.map((m, i) => {
            const patch = (part: Partial<Motif>) =>
              update(motifs.map((item, j) => (j === i ? { ...item, ...part } : item)))
            const options = refs.slice()
            // Save the selected crop, so reordering or removing a reference cannot silently switch charts.
            if (m.chart && !options.some((o) => keyOf(o) === keyOf(m.chart!))) options.push(m.chart)
            return (
              <div className="motifField" key={i}>
                <div className="row">
                  <input
                    aria-label={tr('무늬 이름')}
                    maxLength={60}
                    value={m.name}
                    placeholder={tr('무늬 이름')}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                  <Icon
                    label={tr('무늬 삭제')}
                    icon={Trash2}
                    onClick={() => update(motifs.filter((_, j) => j !== i))}
                  />
                </div>
                <div className="fields">
                  <NumberField label={tr('무늬 단수')} n={m.rows} change={(rows) => patch({ rows })} />
                  <NumberField
                    label={tr('시작 위치')}
                    n={m.first}
                    max={m.rows || 99999}
                    change={(first) => patch({ first })}
                  />
                </div>
                {options.length > 0 && (
                  <label>
                    {tr('무늬 차트')}
                    <select
                      value={m.chart ? keyOf(m.chart) : ''}
                      onChange={(e) => {
                        const source = options.find((o) => keyOf(o) === e.target.value)
                        patch({
                          chart: source
                            ? { page: source.page, rect: source.rect, name: placeName(source, 'reference') }
                            : undefined,
                        })
                      }}
                    >
                      <option value="">{tr('단수만 보기')}</option>
                      {options.map((o, j) => (
                        <option key={j} value={keyOf(o)}>
                          {placeName(o, 'reference')} · {tr('{0}쪽', o.page + 1)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {validMotifs([m]) && (
                  <div className="motifSample">
                    {tr('구간 {0}단 → 무늬 {1}단', r.first + done, motifRow(m, done))}
                    <b>{tr('다음 {0}단', motifRow(m, done + 1))}</b>
                  </div>
                )}
              </div>
            )
          })}
          <button ref={add} type="button" className="soft" onClick={append}>
            <Plus size={16} />
            {tr('무늬 추가')}
          </button>
          <small>{tr('시작 위치는 구간 첫 단에서 뜰 무늬의 단 번호예요. 처음부터 뜨면 1로 두세요.')}</small>
          <small>
            {tr(
              '차트도 보려면 작업 관리 → 참고 고정으로 한 무늬의 격자만 저장하세요. 아래에서 위로 읽어요.',
            )}
          </small>
        </div>
      )}
    </div>
  )
}

// Paint a three-row strip, retaining the horizontal scroll position while
// knitting. Different motifs can scroll independently.
function MotifStrip({
  book,
  chart,
  rows,
  row,
  name,
}: {
  book: Book
  chart: SavedPlace
  rows: number
  row: number
  name?: string
}) {
  const isPdf = book.kind === 'pdf'
  const source = useCanvas(book, isPdf ? -1 : chart.page, 'crop')
  const strip = useRef<HTMLCanvasElement>(null)
  const [scale, zoom] = useState(1)
  const [x, y, w, h] = chart.rect
  const count = Math.min(3, rows)
  const at = rows - row
  const top = Math.max(0, Math.min(at - 1, rows - count))
  const pdf = usePdfStrip(isPdf ? book.id : undefined, chart, rows, top, count)
  const { canvas, error } = isPdf ? (pdf ?? { canvas: undefined, error: undefined }) : source
  const lastAspect = useRef<number>(0)
  const aspect = canvas
    ? isPdf
      ? canvas.width / canvas.height
      : (canvas.width * w) / (canvas.height * h * (count / rows))
    : lastAspect.current
  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    if (!canvas) {
      el.width = 1
      return
    }
    lastAspect.current = aspect
    if (isPdf) {
      el.width = canvas.width
      el.height = canvas.height
      el.getContext('2d')?.drawImage(canvas, 0, 0)
      return
    }
    const width = w * canvas.width
    const height = (h * canvas.height) / rows
    const ratio = Math.min(1, 3000 / width, 360 / (height * count))
    el.width = Math.max(1, Math.round(width * ratio))
    el.height = Math.max(1, Math.round(height * count * ratio))
    el.getContext('2d')?.drawImage(
      canvas,
      x * canvas.width,
      y * canvas.height + height * top,
      width,
      height * count,
      0,
      0,
      el.width,
      el.height,
    )
  }, [canvas, rows, count, top, x, y, w, h, isPdf, aspect])
  useLayoutEffect(() => {
    const crop = strip.current?.parentElement
    const viewport = crop?.parentElement
    if (!crop || !viewport) return
    const centerRow = () => {
      viewport.scrollTop = ((at - top + 0.5) * crop.clientHeight) / count - viewport.clientHeight / 2
    }
    centerRow()
    const observer = new ResizeObserver(centerRow)
    observer.observe(crop)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [at, top, count, canvas, scale])
  if (error || !aspect) return <small>{error || tr('불러오는 중…')}</small>
  return (
    <div className="motifView">
      <div className="motifScroll">
        <div
          className="motifCrop"
          style={{
            width: scale * 100 + '%',
            minWidth: Math.min(3200, aspect * count * 13) * scale + 'px',
            maxWidth: aspect * count * 24 * scale + 'px',
            aspectRatio: String(aspect),
          }}
        >
          <canvas ref={strip} aria-label={tr('무늬 차트')} />
          <div
            className="motifGuide"
            style={{ height: 100 / count + '%', top: ((at - top) * 100) / count + '%' }}
          />
        </div>
      </div>
      <div className="row">
        {name && <b title={name}>{name}</b>}
        <small>
          {tr('{0}쪽', chart.page + 1)} · {tr('{0}단', row)}
        </small>
        <Icon
          label={tr('무늬 축소')}
          icon={Minus}
          disabled={scale <= 1}
          onClick={() => zoom(scale - 0.5)}
        />
        <button type="button" onClick={() => zoom(1)}>
          {scale * 100}%
        </button>
        <Icon label={tr('무늬 확대')} icon={Plus} disabled={scale >= 4} onClick={() => zoom(scale + 0.5)} />
      </div>
    </div>
  )
}

export function MotifProgress({ book, r, locked, edit }: Props & { locked: boolean; edit?: () => void }) {
  const [visible, setVisible] = useState<number>()
  const motifs = r.motifs ?? []
  const charts = motifs.flatMap((m, i) => (m.chart ? [{ ...m, chart: m.chart, i }] : []))
  const all = visible === -1 && charts.length > 1
  return (
    <div className="motifProgress" role="group" aria-label={tr('무늬 함께 보기')} inert={locked}>
      <div className="motifList">
        {charts.length > 1 && (
          <button className="motifChip" aria-pressed={all} onClick={() => setVisible(all ? undefined : -1)}>
            <Layers size={14} />
            {tr('모든 차트')}
          </button>
        )}
        {motifs.map((m, i) => {
          const row = motifRow(m, r.done)
          const content = (
            <>
              {m.chart && <Grid2X2 size={14} />}
              <span>{m.name}</span>
              <b>{tr('{0}단', row)}</b>
              <small>/ {m.rows}</small>
            </>
          )
          return m.chart ? (
            <button
              key={i}
              className="motifChip"
              aria-pressed={visible === i}
              disabled={locked}
              title={m.name}
              onClick={() => setVisible(i === visible ? undefined : i)}
            >
              {content}
            </button>
          ) : (
            <div key={i} className="motifChip" title={m.name}>
              {content}
            </div>
          )
        })}
        {edit && !locked && <Icon icon={SlidersHorizontal} label={tr('무늬 설정')} onClick={edit} />}
      </div>
      {visible !== undefined && (
        <div className={all ? 'chartStack' : ''}>
          {charts
            .filter((m) => all || visible === m.i)
            .map((m) => (
              <div key={m.i}>
                <MotifStrip
                  name={all ? m.name : undefined}
                  book={book}
                  chart={m.chart}
                  rows={m.rows}
                  row={motifRow(m, r.done)}
                />
              </div>
            ))}
        </div>
      )}
    </div>
  )
}
