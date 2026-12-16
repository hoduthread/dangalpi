import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  RotateCcw,
  X,
  Check,
  Frame,
  Image,
  Wallpaper,
  AlignLeft,
  Grid2X2,
} from 'lucide-react'
import { tr, language } from './i18n'
import { fonts, fontLabel, getFont, type AppFont } from './fonts'
import { type CalendarBook } from './calendar'
import { Modal, Icon } from './ui'
import { CardActions, type CardFile } from './RecordCard'
import { dateKey, metrics, periods, periodStart, summarize, type Period, type Metric } from './recapData'
import {
  cropGeometry,
  designs,
  paint,
  palettes,
  photoBox,
  usesPhoto,
  type Artwork,
  type Crop,
  type Design,
} from './recapArt'
import './recap.css'

const allMetrics = Object.keys(metrics) as Metric[]
const fontGroups = [...new Set(fonts.map((f) => f.group))]
const center: Crop = { x: 0.5, y: 0.5, zoom: 1 }
const clamp = (v: number) => Math.min(1, Math.max(v, 0))
const icons = { knit: Grid2X2, photo: Image, cover: Wallpaper, print: Frame, minimal: AlignLeft }
const errorText = () => tr('카드를 만들 수 없어요. 다시 시도하세요.')

function Preview({ art, position, busy }: { art: Artwork; position: (next: Crop) => void; busy: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: number; left: number; top: number; crop: Crop } | undefined>(undefined)
  const [exported, setFile] = useState<CardFile & { art: Artwork }>()
  const [error, fail] = useState('')
  const { data, crop, title, fields } = art
  const movable = !!art.photo && usesPhoto(art.style)
  useEffect(() => {
    const canvas = ref.current!
    let active = true,
      url = '',
      timer = 0
    fail('')
    const render = () => {
      if (!active) return
      try {
        paint(canvas, art)
        // Encode only after the finger stops moving. Never offer a stale file.
        timer = window.setTimeout(() => {
          canvas.toBlob((blob) => {
            if (!active) return
            if (!blob) {
              fail(errorText())
              return
            }
            url = URL.createObjectURL(blob)
            const file = new File([blob], 'dangalpi-' + data.period + '-' + dateKey(data.first) + '.png', {
              type: 'image/png',
            })
            setFile({ art, file, url })
          }, 'image/png')
        }, 125)
      } catch {
        fail(errorText())
      }
    }
    const loads = [document.fonts.load('750 56px Pretendard')]
    if (art.titleFont !== 'pretendard')
      loads.push(document.fonts.load('400 48px "' + getFont(art.titleFont).family + '"'))
    void Promise.all(loads).then(render, () => {
      if (active) fail(tr('글꼴을 불러올 수 없어요. 다른 글꼴을 선택해 주세요.'))
    })
    return () => {
      active = false
      clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
  }, [art, data])
  function begin(e: PointerEvent<HTMLCanvasElement>) {
    if (!movable || !e.isPrimary || e.button !== 0) return
    const frame = e.currentTarget.getBoundingClientRect(),
      scale = 1080 / frame.width
    const px = (e.clientX - frame.left) * scale,
      py = (e.clientY - frame.top) * scale
    const { x, y, w, h } = photoBox(art)
    if (px < x || px > x + w || py < y || py > y + h) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, left: e.clientX, top: e.clientY, crop }
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const from = drag.current
    if (!movable || !from || from.id !== e.pointerId) return
    const scale = 1080 / e.currentTarget.getBoundingClientRect().width
    const { dx, dy } = cropGeometry(art)
    position({
      ...crop,
      x: dx ? clamp(from.crop.x - ((e.clientX - from.left) * scale) / dx) : 0.5,
      y: dy ? clamp(from.crop.y - ((e.clientY - from.top) * scale) / dy) : 0.5,
    })
  }
  const alt = [title, data.date, ...fields.map((k) => tr(metrics[k]) + ' ' + data.values[k])].join(' · ')
  return (
    <div className="recapPreview">
      <canvas
        role="img"
        aria-label={alt}
        width={1080}
        height={1350}
        ref={ref}
        className={movable ? 'draggable' : ''}
        onPointerDown={begin}
        onPointerMove={move}
        onLostPointerCapture={() => {
          drag.current = undefined
        }}
        onPointerCancel={() => {
          drag.current = undefined
        }}
        onPointerUp={() => {
          drag.current = undefined
        }}
        tabIndex={movable ? 0 : undefined}
        aria-description={movable ? tr('사진을 끌거나 방향키로 옮기세요.') : undefined}
        onKeyDown={(e) => {
          if (!movable || !e.key.startsWith('Arrow')) return
          e.preventDefault()
          const delta = e.shiftKey ? 0.01 : 0.05
          position({
            ...crop,
            x: clamp(crop.x + (e.key === 'ArrowLeft' ? delta : e.key === 'ArrowRight' ? -delta : 0)),
            y: clamp(crop.y + (e.key === 'ArrowUp' ? delta : e.key === 'ArrowDown' ? -delta : 0)),
          })
        }}
      />
      {error && (
        <small role="alert" className="danger">
          {error}
        </small>
      )}
      <CardActions ready={!busy && exported?.art === art && exported} fail={fail} />
    </div>
  )
}

type Props = {
  books: CalendarBook[]
  excluded: string[]
  initialScope: string
  at: number
  close: () => void
}
export function Recap({ books, excluded, initialScope, at, close }: Props) {
  const [now] = useState(Date.now)
  const [date, select] = useState(Math.min(at, now))
  const [scope, choose] = useState(initialScope)
  const [period, change] = useState<Period>('month')
  const [style, design] = useState<Design>('knit')
  const [color, colorize] = useState(0)
  const [name, rename] = useState('')
  const [font, setFont] = useState<AppFont | ''>('')
  const [titleOnly, setTitleOnly] = useState(false)
  const [shown, toggle] = useState<Metric[]>(['rows', 'ms', 'projects', 'count'])
  const [graphs, showGraphs] = useState({ calendar: true, bars: true })
  const [crop, position] = useState(center)
  const [shade, setShade] = useState(62)
  const [photo, pick] = useState<ImageBitmap>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const pending = useRef<Design>('photo')
  const sequence = useRef(0)
  useEffect(
    () => () => {
      sequence.current++
    },
    [],
  )
  useEffect(() => () => photo?.close(), [photo])
  const hidden = books.filter((b) => excluded.includes(b.id)).length
  const data = useMemo(
    () =>
      summarize(
        books.filter((b) => (scope ? b.id === scope : !excluded.includes(b.id))),
        date,
        period,
        now,
      ),
    [books, scope, excluded, date, period, now],
  )
  const daily = period === 'day'
  const options = allMetrics.filter((k) => !daily || k === 'rows' || k === 'ms' || k === 'projects')
  const fields = useMemo(() => {
    const list = allMetrics.filter(
      (k) => shown.includes(k) && (!daily || k === 'rows' || k === 'ms' || k === 'projects'),
    )
    return list.length ? list : ['rows' as const]
  }, [shown, daily])
  const graphKey = period === 'month' ? 'calendar' : 'bars'
  const chart = !daily && graphs[graphKey] && (period === 'month' || fields.includes('rows'))
  const art = useMemo(
    (): Artwork => ({
      data,
      fields,
      chart,
      style,
      color,
      photo,
      crop,
      shade,
      title: name.trim() || data.title,
      titleFont: font || (style === 'print' && language() === 'ko' ? 'oksooni' : 'pretendard'),
      bodyFont: font && !titleOnly ? font : 'pretendard',
    }),
    [data, fields, chart, style, color, photo, crop, shade, name, font, titleOnly],
  )
  const visible = usesPhoto(style) && !!photo
  const ask = (next: Design) => {
    pending.current = next
    input.current?.click()
  }
  async function load(file: File) {
    const token = ++sequence.current
    wait(true)
    fail('')
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      if (token !== sequence.current) {
        bitmap.close()
        return
      }
      pick(bitmap)
      position(center)
      setShade(62)
      design(pending.current)
    } catch {
      if (token === sequence.current) fail(tr('사진을 열 수 없어요.'))
    } finally {
      if (token === sequence.current) wait(false)
    }
  }
  function move(delta: number) {
    const next = periodStart(date, period, delta)
    if (next <= now && new Date(next).getFullYear() >= 1000) select(next)
  }
  const dateValue = dateKey(date)
  const month = period === 'month'
  const pickMonth = month || period === 'season'
  const next = periodStart(date, period, 1)
  return (
    <Modal title={tr('뜨개 결산')} close={close} wide>
      <div
        className="recap"
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          const file = e.dataTransfer.files[0]
          if (!file || busy) return
          pending.current = visible ? style : 'photo'
          void load(file)
        }}
      >
        <Preview art={art} position={position} busy={busy} />
        <div className="recapOptions">
          <div className="recapPeriods manageNav" role="group" aria-label={tr('결산 기간')}>
            {(Object.keys(periods) as Period[]).map((p) => (
              <button key={p} aria-pressed={p === period} onClick={() => change(p)}>
                {tr(periods[p])}
              </button>
            ))}
          </div>
          <div className="recapDate">
            <Icon
              icon={ChevronLeft}
              label={tr('이전 기간')}
              disabled={new Date(data.first).getFullYear() <= 1000}
              onClick={() => move(-1)}
            />
            <label>
              <CalendarDays size={16} />
              <b aria-live="polite">{data.date}</b>
              <input
                type={pickMonth ? 'month' : 'date'}
                aria-label={tr('기록 날짜')}
                value={pickMonth ? dateValue.slice(0, 7) : dateValue}
                min={pickMonth ? '1000-01' : '1000-01-01'}
                max={pickMonth ? dateKey(now).slice(0, 7) : dateKey(now)}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker?.()
                  } catch {
                    /* Native picker still available. */
                  }
                }}
                onChange={(e) => {
                  const raw = e.target.value
                  if (!raw || !e.target.validity.valid) return
                  const next = new Date(raw + (pickMonth ? '-01' : '') + 'T00:00:00').getTime()
                  if (Number.isFinite(next) && next <= now) select(next)
                }}
              />
            </label>
            <Icon
              icon={ChevronRight}
              label={tr('다음 기간')}
              disabled={next > now}
              onClick={() => move(1)}
            />
            {next <= now && (
              <button className="link" onClick={() => select(now)}>
                {tr('오늘')}
              </button>
            )}
          </div>
          {period === 'season' && (
            <small className="recapSeason">{[data.title, data.through].filter(Boolean).join(' · ')}</small>
          )}
          <select value={scope} aria-label={tr('결산할 작품')} onChange={(e) => choose(e.target.value)}>
            <option value="">{hidden ? tr('전체 작품 · {0}개 제외', hidden) : tr('전체 작품')}</option>
            {books.map((b) => (
              <option value={b.id} key={b.id}>
                {b.folder ? b.folder + ' / ' : ''}
                {b.title}
              </option>
            ))}
          </select>
          {!data.count && <small role="status">{tr('이 기간에 작업 기록이 없어요.')}</small>}
          <div className="recapSection">
            <div className="recapStyles" role="group" aria-label={tr('카드 디자인')}>
              {(Object.keys(designs) as Design[]).map((key) => {
                const Shape = icons[key]
                return (
                  <button
                    key={key}
                    aria-label={tr(designs[key])}
                    aria-pressed={style === key}
                    disabled={busy}
                    onClick={() => (usesPhoto(key) && !photo ? ask(key) : design(key))}
                  >
                    <Shape />
                    <span>{tr(designs[key])}</span>
                    {key === 'print' && language() === 'ko' && <span className="printShort">즉석사진</span>}
                  </button>
                )
              })}
            </div>
            <div className="recapTools">
              {style !== 'cover' && (
                <div className="recapColors" role="group" aria-label={tr('색상')}>
                  {palettes.map(({ name, fill }, i) => (
                    <button
                      key={i}
                      style={{ backgroundColor: fill }}
                      aria-label={tr(name)}
                      aria-pressed={color === i}
                      onClick={() => colorize(i)}
                    >
                      {color === i && <Check />}
                    </button>
                  ))}
                </div>
              )}
              <input
                hidden
                type="file"
                accept="image/jpeg,image/png,image/webp"
                ref={input}
                aria-label={tr('카드용 사진 선택')}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void load(f)
                }}
              />
              <button className="link" disabled={busy} onClick={() => ask(visible ? style : 'photo')}>
                <ImagePlus />
                {tr(busy ? '불러오는 중…' : photo ? '사진 변경' : '사진 불러오기')}
              </button>
              {photo && (
                <Icon
                  icon={X}
                  label={tr('사진 제거')}
                  disabled={busy}
                  onClick={() => {
                    pick(undefined)
                    if (visible) design('knit')
                    fail('')
                  }}
                />
              )}
            </div>
            {error && (
              <small className="danger" role="alert">
                {error}
              </small>
            )}
            {visible && (
              <div className="recapPhoto">
                <div className="spread">
                  <small>{tr('사진을 끌거나 방향키로 옮기세요.')}</small>
                  <Icon
                    icon={RotateCcw}
                    label={tr('사진 위치 초기화')}
                    onClick={() => {
                      position(center)
                      setShade(62)
                    }}
                  />
                </div>
                <label>
                  {tr('확대')}
                  <input
                    type="range"
                    min="100"
                    max="350"
                    step="1"
                    value={Math.round(crop.zoom * 100)}
                    onChange={(e) => position({ ...crop, zoom: +e.target.value / 100 })}
                  />
                  <span>{Math.round(crop.zoom * 100)}%</span>
                </label>
                {style === 'cover' && (
                  <label>
                    {tr('배경 가림')}
                    <input
                      type="range"
                      min="50"
                      max="90"
                      value={shade}
                      onChange={(e) => setShade(+e.target.value)}
                    />
                    <span>{shade}%</span>
                  </label>
                )}
              </div>
            )}
            <small>{tr('사진은 이 창에서만 써요. 작업 기록이나 Drive에 저장하지 않아요.')}</small>
          </div>
          <div className="recapSection">
            <label>
              {tr('카드 제목')}
              <input
                maxLength={28}
                value={name}
                placeholder={data.title}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <div className="recapFont">
              <div className="spread">
                <label htmlFor="recapFont">{tr('카드 글꼴')}</label>
                {font && (
                  <label className="recapTitleOnly">
                    <input
                      type="checkbox"
                      checked={titleOnly}
                      onChange={(e) => setTitleOnly(e.target.checked)}
                    />
                    {tr('제목에만 적용')}
                  </label>
                )}
              </div>
              <select
                id="recapFont"
                value={font}
                onChange={(e) => setFont(e.target.value ? getFont(e.target.value).id : '')}
              >
                <option value="">{tr('디자인 기본값')}</option>
                {fontGroups.map((group) => (
                  <optgroup key={group} label={tr(group)}>
                    {fonts
                      .filter((f) => f.group === group)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {fontLabel(f)}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <b>{tr('표시할 항목')}</b>
            <div className="recapMetrics" role="group" aria-label={tr('표시할 항목')}>
              {options.map((k) => (
                <button
                  key={k}
                  aria-pressed={fields.includes(k)}
                  disabled={fields.length === 1 && fields.includes(k)}
                  onClick={() =>
                    toggle([
                      ...shown.filter((n) => !options.includes(n)),
                      ...fields.filter((n) => n !== k),
                      ...(!fields.includes(k) ? [k] : []),
                    ])
                  }
                >
                  {fields.includes(k) && <Check />}
                  {tr(metrics[k])}
                </button>
              ))}
              {!daily && (month || fields.includes('rows')) && (
                <button aria-pressed={chart} onClick={() => showGraphs({ ...graphs, [graphKey]: !chart })}>
                  {chart && <Check />}
                  {tr(month ? '작업 달력' : '단수 그래프')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
