import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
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
import { countFeature } from './visits'
import { fonts, fontLabel, getFont, type AppFont } from './fonts'
import { type CalendarBook } from './calendar'
import { Modal, Icon } from './ui'
import { SaveImage, type CardFile } from './RecordCard'
import {
  dateKey,
  metrics,
  periods,
  periodStart,
  projectActivity,
  summarize,
  summarizeProject,
  type Period,
  type Metric,
} from './recapData'
import type { Estimate } from './workTime'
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

const allMetrics: Metric[] = ['rows', 'ms', 'projects', 'count', 'streak', 'best']
const projectMetrics: Metric[] = ['span', 'ms', 'count', 'rest', 'rows', 'streak']
const dailyMetrics: Metric[] = ['rows', 'ms', 'projects']
type CardDraft = { co?: string; fo?: string; title?: string }
const fontGroups = [...new Set(fonts.map((f) => f.group))]
const center: Crop = { x: 0.5, y: 0.5, zoom: 1 }
const clamp = (v: number) => Math.min(1, Math.max(v, 0))
const icons = { knit: Grid2X2, photo: Image, cover: Wallpaper, print: Frame, minimal: AlignLeft }
const errorText = () => tr('카드를 만들 수 없어요. 다시 시도하세요.')

async function clipboardImage() {
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find((t) => t.startsWith('image/'))
    if (type) return item.getType(type)
  }
}

function RecapActions({ ready }: { ready?: CardFile }) {
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (state !== 'copied') return
    const timer = window.setTimeout(() => setState('idle'), 2200)
    return () => window.clearTimeout(timer)
  }, [state])

  async function copy() {
    if (!ready || state === 'copying') return
    setState('copying')
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': ready.file })])
      countFeature('copy')
      setState('copied')
    } catch {
      setState('failed')
    }
  }
  return (
    <>
      <div className="cardButtons">
        <SaveImage ready={ready} onDownload={() => countFeature('download')} />
        <button className="soft" disabled={!ready || state === 'copying'} onClick={copy}>
          {state === 'copied' ? <Check /> : <Copy />}
          <span aria-live="polite">{state === 'copied' ? tr('복사 완료') : tr('복사하기')}</span>
        </button>
      </div>
      {state === 'failed' && (
        <small role="alert" className="danger">
          {tr('이미지를 복사할 수 없어요. 이미지 저장을 이용해 주세요.')}
        </small>
      )}
    </>
  )
}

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
  const ready = !busy && exported?.art === art ? exported : undefined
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
      <RecapActions key={ready?.url} ready={ready} />
    </div>
  )
}

type Props = {
  books: CalendarBook[]
  estimate?: Estimate
  excluded: string[]
  initialScope: string
  at: number
  close: () => void
}
export function Recap({ books, estimate, excluded, initialScope, at, close }: Props) {
  const [now] = useState(Date.now)
  const [date, select] = useState(Math.min(at, now))
  const [scope, choose] = useState(initialScope)
  const [period, change] = useState<Period>('month')
  const [byProject, setByProject] = useState(false)
  const [projectId, selectProject] = useState('')
  const [drafts, setDrafts] = useState<Record<string, CardDraft>>({})
  const [projectShown, showProject] = useState<Metric[]>(['span', 'ms', 'count', 'rest'])
  const [style, design] = useState<Design>('knit')
  const [color, colorize] = useState(0)
  const [name, rename] = useState('')
  const [font, setFont] = useState<AppFont | ''>('')
  const [titleOnly, setTitleOnly] = useState(false)
  const [shown, toggle] = useState<Metric[]>(['rows', 'ms', 'projects', 'count'])
  const [graphs, showGraphs] = useState({ calendar: true, bars: true, stitches: true })
  const [crop, position] = useState(center)
  const [shade, setShade] = useState(62)
  const [photo, pick] = useState<ImageBitmap>()
  const [busy, wait] = useState(false)
  const [dragging, setDragging] = useState(false)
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
  const project = books.find((b) => b.id === (projectId || scope)) ?? books[0]
  const draft = drafts[project.id] ?? {}
  const updateDraft = (patch: CardDraft) => setDrafts({ ...drafts, [project.id]: { ...draft, ...patch } })
  const activity = useMemo(
    () =>
      byProject ? projectActivity(project, now, project === books[0] ? estimate : undefined) : undefined,
    [byProject, project, books, now, estimate],
  )
  const co = draft.co ?? activity?.first ?? ''
  const fo = draft.fo ?? (project.projectState === 'finished' ? activity?.last : '') ?? ''
  const cardName = byProject ? (draft.title ?? '') : name
  const data = useMemo(
    () =>
      activity
        ? summarizeProject(activity, co, fo)
        : summarize(
            books.filter((b) => (scope ? b.id === scope : !excluded.includes(b.id))),
            date,
            period,
            now,
          ),
    [activity, co, fo, books, scope, excluded, date, period, now],
  )
  const daily = !byProject && period === 'day'
  const options = byProject ? projectMetrics : daily ? dailyMetrics : allMetrics
  const selected = byProject ? projectShown : shown
  const fields = useMemo(() => {
    const list = options.filter((k) => selected.includes(k))
    return list.length ? list : ['rows' as const]
  }, [selected, options])
  const graphKey = byProject ? 'stitches' : period === 'month' ? 'calendar' : 'bars'
  const canChart = byProject
    ? !!data?.count && data.active.length > 1
    : !daily && (period === 'month' || fields.includes('rows'))
  const chart = canChart && graphs[graphKey]
  const art = useMemo(
    (): Artwork | undefined =>
      data && {
        data,
        fields,
        chart,
        style,
        color,
        photo,
        crop,
        shade,
        title: cardName.trim() || data.title,
        titleFont: font || (style === 'print' && language() === 'ko' ? 'oksooni' : 'pretendard'),
        bodyFont: font && !titleOnly ? font : 'pretendard',
      },
    [data, fields, chart, style, color, photo, crop, shade, cardName, font, titleOnly],
  )
  const visible = usesPhoto(style) && !!photo
  const photoStyle = visible ? style : 'photo'
  const ask = (next: Design) => {
    pending.current = next
    input.current?.click()
  }
  const load = useCallback(async (source: Blob | 'clipboard', next: Design) => {
    const token = ++sequence.current
    wait(true)
    fail('')
    try {
      let file: Blob | undefined
      if (source === 'clipboard') {
        try {
          file = await clipboardImage()
        } catch {
          if (token === sequence.current)
            fail(tr('클립보드를 열 수 없어요. 직접 붙여넣거나 이미지 불러오기를 이용해 주세요.'))
          return
        }
        if (token !== sequence.current) return
        if (!file) {
          fail(tr('클립보드에 이미지가 없어요. 먼저 이미지를 복사해 주세요.'))
          return
        }
      } else file = source
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      if (token !== sequence.current) {
        bitmap.close()
        return
      }
      pick(bitmap)
      position(center)
      setShade(62)
      design(next)
    } catch {
      if (token === sequence.current) fail(tr('사진을 열 수 없어요.'))
    } finally {
      if (token === sequence.current) wait(false)
    }
  }, [])
  // The dialog close button may still have focus when the user pastes.
  // Read only the image supplied by the paste event, never clipboard text.
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      if (e.defaultPrevented || !e.clipboardData) return
      if (
        e.target instanceof HTMLElement &&
        e.target.matches('input, textarea, [contenteditable]') &&
        e.clipboardData.types.includes('text/plain')
      )
        return
      const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'))
      if (!file) return
      e.preventDefault()
      if (!busy) void load(file, photoStyle)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [busy, load, photoStyle])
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
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          e.stopPropagation()
          e.dataTransfer.dropEffect = busy ? 'none' : 'copy'
          setDragging(!busy)
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
            setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setDragging(false)
          if (busy || !e.dataTransfer.files.length) return
          const file =
            Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/')) ??
            e.dataTransfer.files[0]
          void load(file, photoStyle)
        }}
      >
        {dragging && (
          <div className="recapDrop">
            <ImagePlus />
            {tr('여기에 이미지를 놓으세요.')}
          </div>
        )}
        {art ? (
          <Preview art={art} position={position} busy={busy} />
        ) : (
          <div className="recapPreview recapMissing" role="status">
            <CalendarDays />
            {tr(
              !co
                ? '첫 코를 잡은 날을 선택하세요.'
                : 'CO부터 FO까지 날짜를 확인하세요. 오늘 이후는 선택할 수 없어요.',
            )}
          </div>
        )}
        <div className="recapOptions">
          <div className="recapPeriods manageNav" role="group" aria-label={tr('결산 기간')}>
            {(Object.keys(periods) as Period[]).map((p) => (
              <button
                key={p}
                aria-pressed={!byProject && p === period}
                onClick={() => {
                  setByProject(false)
                  change(p)
                }}
              >
                {tr(periods[p])}
              </button>
            ))}
            <button aria-pressed={byProject} onClick={() => setByProject(true)}>
              {tr('작품별')}
            </button>
          </div>
          {data && data.period !== 'project' && (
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
          )}
          {data?.period === 'season' && (
            <small className="recapSeason">{[data.title, data.through].filter(Boolean).join(' · ')}</small>
          )}
          <select
            value={byProject ? project.id : scope}
            aria-label={tr('결산할 작품')}
            onChange={(e) => (byProject ? selectProject(e.target.value) : choose(e.target.value))}
          >
            {!byProject && (
              <option value="">{hidden ? tr('전체 작품 · {0}개 제외', hidden) : tr('전체 작품')}</option>
            )}
            {books.map((b) => (
              <option value={b.id} key={b.id}>
                {b.folder ? b.folder + ' / ' : ''}
                {b.title}
              </option>
            ))}
          </select>
          {activity && (
            <div className="recapProject">
              <div className="recapDates">
                <label>
                  {tr('CO · 첫 코')}
                  <input
                    type="date"
                    value={co}
                    min="1000-01-01"
                    max={dateKey(now)}
                    onChange={(e) => updateDraft({ co: e.target.value })}
                  />
                </label>
                <label>
                  {tr('FO · 완성일')}
                  <input
                    type="date"
                    value={fo}
                    min={co || '1000-01-01'}
                    max={dateKey(now)}
                    onChange={(e) => updateDraft({ fo: e.target.value })}
                  />
                </label>
              </div>
              <div className="recapDateActions">
                {fo ? (
                  <button className="link" onClick={() => updateDraft({ fo: '' })}>
                    {tr('완성일 지우기')}
                  </button>
                ) : (
                  activity.last &&
                  activity.last >= co && (
                    <button className="link" onClick={() => updateDraft({ fo: activity.last })}>
                      {tr('마지막 작업일로 완성')}
                    </button>
                  )
                )}
                {(draft.co !== undefined || draft.fo !== undefined) && (
                  <button className="link" onClick={() => updateDraft({ co: undefined, fo: undefined })}>
                    <RotateCcw />
                    {tr('날짜 초기화')}
                  </button>
                )}
              </div>
              <small>
                {tr('기록으로 추정한 날짜는 이 카드에서만 바뀌어요. 완성일을 비우면 오늘까지 집계해요.')}
              </small>
              <small>{tr('이 작품의 단 완료나 타이머 등 작업 기록이 없는 날을 쉰 날로 세요.')}</small>
            </div>
          )}
          {data && !data.count && <small role="status">{tr('이 기간에 작업 기록이 없어요.')}</small>}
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
                  if (f) void load(f, pending.current)
                }}
              />
              <div className="recapImports">
                <button className="soft" disabled={busy} onClick={() => ask(photoStyle)}>
                  <ImagePlus />
                  {tr(busy ? '불러오는 중…' : photo ? '이미지 변경' : '이미지 불러오기')}
                </button>
                <button
                  className="soft"
                  disabled={busy}
                  onClick={() => void load('clipboard', photoStyle)}
                  aria-keyshortcuts="Control+V Meta+V"
                  title={tr('붙여넣기') + ' (Ctrl+V / ⌘V)'}
                >
                  <ClipboardPaste />
                  {tr('붙여넣기')}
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
                value={cardName}
                placeholder={data?.title}
                onChange={(e) =>
                  byProject ? updateDraft({ title: e.target.value }) : rename(e.target.value)
                }
              />
            </label>
            {byProject && (
              <button
                className="link recapUseTitle"
                onClick={() => updateDraft({ title: Array.from(project.title).slice(0, 28).join('') })}
              >
                {tr('작품명 사용')}
              </button>
            )}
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
                    (byProject ? showProject : toggle)([
                      ...selected.filter((n) => !options.includes(n)),
                      ...fields.filter((n) => n !== k),
                      ...(!fields.includes(k) ? [k] : []),
                    ])
                  }
                >
                  {fields.includes(k) && <Check />}
                  {tr(metrics[k])}
                </button>
              ))}
              {canChart && (
                <button aria-pressed={chart} onClick={() => showGraphs({ ...graphs, [graphKey]: !chart })}>
                  {chart && <Check />}
                  {tr(byProject ? '하루 한 코' : month ? '작업 달력' : '단수 그래프')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
