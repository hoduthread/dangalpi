import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowRight,
  ChartNoAxesGantt,
  Columns3,
  Hand,
  Minus,
  Plus,
  Repeat2,
  Rows3,
  Scan,
  Target,
  Undo2,
  X,
} from 'lucide-react'
import { flatChart, useChartSource } from './chartSource'
import { chartDirection, validAcross } from './chart'
import { pathRange } from './chartPath'
import { adjustChartRule, chartRepeat, motifSpan, patternRow } from './chartEdit'
import { detectRuns } from './gridRuns'
import { PathPicker } from './PathPicker'
import { partialRanges, validRepeat, type RepeatBlock } from './repeats'
import { occurrences } from './patternTasks'
import { line, type Book, type Region } from './model'
import type { RowPick } from './LineGroups'
import { Modal, Stepper } from './ui'
import { tr } from './i18n'
import './patternChart.css'

type Props = {
  book: Book
  r: Region
  row: number
  select: (n: number) => void
  pick?: RowPick
  change: (patch: Partial<Region>) => void
  range?: (blocks: RepeatBlock[]) => void
  pathMode?: 'fresh' | 'edit'
  enabled: boolean
  children: ReactNode
}

// Leave the reader mounted so switching back restores the original page and zoom.
export function PatternChart(props: Props) {
  const slot = useRef<HTMLDivElement>(null)
  const [workspace, setWorkspace] = useState<HTMLElement | null>(null)
  const [original, setOriginal] = useState(false)
  useLayoutEffect(() => {
    setWorkspace(slot.current?.closest('main')?.querySelector<HTMLElement>('.workspace') ?? null)
  }, [])
  const open = props.enabled && !!workspace && !original
  return (
    <div ref={slot} className="pcSlot">
      {!open && props.children}
      {props.enabled &&
        workspace &&
        (original ? (
          <button type="button" className="soft" onClick={() => setOriginal(false)}>
            <Scan size={16} />
            {tr('펼쳐 보기')}
          </button>
        ) : (
          createPortal(
            <FlatEditor
              {...props}
              key={props.r.page + '-' + props.r.rect.join() + '-' + props.r.rows}
              close={() => setOriginal(true)}
            />,
            workspace,
          )
        ))}
      {original &&
        props.enabled &&
        workspace &&
        createPortal(
          <button
            type="button"
            className="openFlat"
            aria-label={tr('차트 펼치기')}
            onClick={() => setOriginal(false)}
          >
            <Scan size={16} />
            {tr('펼쳐 보기')}
          </button>,
          workspace,
        )}
    </div>
  )
}

type Tool = 'row' | 'pan' | 'repeat' | 'motif' | 'start' | 'edge'
type Hit = { u: number; v: number; n: number }
type Choice =
  | { kind: 'repeat'; from: number; to: number; times: number }
  | { kind: 'motif'; span: [number, number]; stitches: number; times: number }
  | { kind: 'start'; hit: Hit }
const unit = (x: number) => Math.max(0, Math.min(1, x))

function FlatEditor({
  book,
  r,
  row,
  select,
  pick,
  change,
  range,
  pathMode,
  children,
  close,
}: Props & { close: () => void }) {
  const { canvas, view, error } = useChartSource(book, r, !!r.chartCorners)
  const target = useRef<HTMLCanvasElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [failed, fail] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [tool, choose] = useState<Tool>('row')
  const [choice, setChoice] = useState<Choice>()
  const [first, start] = useState<Hit>()
  const [hover, preview] = useState<Hit>()
  const [hint, tell] = useState('')
  const [undo, remember] = useState<{ before: Partial<Region>; after: Partial<Region> }>()
  const drag = useRef<
    { id: number; second: boolean; hit: Hit; x: number; y: number; left: number; top: number } | undefined
  >(undefined)
  const { chartCorners, chartCurves, chartEdges, rows } = r
  const blocks = partialRanges(r)
  const valid = validRepeat(r)
  const active = valid && line(r) !== rows - row ? { ...r, done: occurrences(r, row).start - 1 } : r
  const dir = chartDirection(active)
  const path = valid && active.path ? pathRange(active, dir === 'rtl') : undefined
  const readingRow = valid ? rows - line(r) : 1
  const fresh = pathMode === 'fresh'
  const canStartAnywhere =
    fresh && !r.done && !blocks.length && !r.counters.length && !Object.keys(r.notes).length
  const edge = first && tool === 'edge' ? Math.max(1, Math.min(rows - 1, Math.round(first.v * rows))) : 0
  const edgeY = hover ? Math.min(edge + 0.75, Math.max(edge - 0.75, hover.v * rows)) / rows : edge / rows
  const span = r.across?.span
  const ranges = blocks.length ? blocks : r.times > 1 ? [{ from: 1, to: rows, times: r.times }] : []
  const current = tool === 'start' && !canStartAnywhere ? readingRow : (pick?.first ?? row)
  const draggingRows = first && hover && (tool === 'row' || tool === 'repeat') && first.n !== hover.n
  const hintText =
    hint ||
    (draggingRows
      ? tr('{0}단', Math.min(first.n, hover.n) + '–' + Math.max(first.n, hover.n))
      : tool === 'edge'
        ? tr('옮길 단 경계선을 끌어 맞추세요.')
        : tool === 'start'
          ? tr(canStartAnywhere ? '시작할 칸을 누르세요.' : '표시된 단에서 시작 칸을 선택하세요.')
          : tool === 'motif'
            ? tr('한 무늬의 첫 칸과 끝 칸을 선택하세요.')
            : tool === 'pan'
              ? tr('손 도구로 도안을 끌어 옮기세요.')
              : tool === 'repeat' || pick
                ? (first?.n ?? pick?.first)
                  ? tr('{0}단부터 어디까지 뜰까요?', first?.n ?? pick?.first ?? row)
                  : tr('반복할 첫 단을 선택하세요')
                : tr('단을 눌러 코 증감을 바꾸거나, 부분 반복으로 여러 단을 선택하세요.'))
  function mode(v: Tool) {
    choose(v)
    start(undefined)
    preview(undefined)
    tell('')
    drag.current = undefined
  }
  useEffect(() => {
    mode('row')
    setChoice(undefined)
  }, [!!pick, !!r.path, !!r.across])
  useLayoutEffect(() => {
    const desk = scroll.current?.parentElement?.parentElement
    if (!desk) return
    const siblings = Array.from(desk.children).filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement && !el.inert && !el.classList.contains('flatEditor'),
    )
    siblings.forEach((el) => (el.inert = true))
    return () => siblings.forEach((el) => (el.inert = false))
  }, [])
  useEffect(() => {
    const dest = target.current
    if (!canvas || !dest) {
      setReady(false)
      return
    }
    const controller = new AbortController()
    setReady(false)
    fail(false)
    const frame = requestAnimationFrame(() => {
      flatChart(canvas, view, controller.signal, chartCorners, chartEdges, chartCurves)
        .then((image) => {
          if (controller.signal.aborted) return
          dest.width = image.width
          dest.height = image.height
          dest.getContext('2d', { willReadFrequently: true })!.putImageData(image, 0, 0)
          setReady(true)
        })
        .catch(() => {
          if (!controller.signal.aborted) fail(true)
        })
    })
    return () => {
      controller.abort()
      cancelAnimationFrame(frame)
    }
  }, [canvas, chartCorners, chartEdges, chartCurves])
  useLayoutEffect(() => {
    if (!ready) return
    const el = scroll.current!,
      sheet = target.current!
    function revealRow() {
      const y = (1 - (current - 0.5) / rows) * sheet.clientHeight
      if (y < el.scrollTop + 10 || y > el.scrollTop + el.clientHeight - 10)
        el.scrollTop = y - el.clientHeight / 2
    }
    revealRow()
    const observer = new ResizeObserver(revealRow)
    observer.observe(el)
    return () => observer.disconnect()
  }, [ready, current, zoom, rows])
  const zoomAnchor = useRef(0.5)
  useLayoutEffect(() => {
    if (ready) {
      const el = scroll.current!
      el.scrollLeft = zoomAnchor.current * el.scrollWidth - el.clientWidth / 2
    }
  }, [zoom, ready])
  function magnify(z: number) {
    const el = scroll.current!
    zoomAnchor.current = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth
    setZoom(z)
  }
  function hit(e: PointerEvent<SVGSVGElement>): Hit {
    const rect = e.currentTarget.getBoundingClientRect()
    const u = unit((e.clientX - rect.left) / rect.width),
      v = unit((e.clientY - rect.top) / rect.height)
    return { u, v, n: patternRow(rows, v) }
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    if (!ready || !e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const h = hit(e)
    drag.current = {
      second: !!first,
      hit: h,
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      left: scroll.current!.scrollLeft,
      top: scroll.current!.scrollTop,
    }
    if (!first) start(h)
    tell('')
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    if (tool === 'pan') {
      scroll.current!.scrollTo(d.left + d.x - e.clientX, d.top + d.y - e.clientY)
    } else preview(hit(e))
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    drag.current = undefined
    const a = first ?? d.hit,
      b = hit(e),
      moved = Math.hypot(d.x - e.clientX, d.y - e.clientY) > 5
    start(undefined)
    preview(undefined)
    if (tool === 'pan') return
    if (tool === 'edge') {
      if (moved) {
        const patch = adjustChartRule(r, Math.max(1, Math.min(rows - 1, Math.round(a.v * rows))), b.v)
        if (patch) {
          remember({ before: { chartEdges, chartCurves, chartCorners }, after: patch })
          change(patch)
        }
      }
      return
    }
    if (tool === 'start') {
      if (!canStartAnywhere && b.n !== readingRow) {
        tell(tr('표시된 단에서 시작 칸을 선택하세요.'))
        return
      }
      setChoice({ kind: 'start', hit: b })
      return
    }
    if (tool === 'motif') {
      if (!d.second && !moved) {
        start(a)
        return
      }
      const c = target.current!
      const runs = detectRuns(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), rows)
      const motif = motifSpan(runs?.[rows - a.n] ?? [], a.u, b.u)
      if (motif) setChoice({ kind: 'motif', ...motif, times: r.across?.repeats ?? 2 })
      else tell(tr('한 무늬의 첫 칸과 끝 칸을 선택하세요.'))
      return
    }
    if (tool === 'repeat' && !d.second && !moved) {
      start(a)
      return
    }
    if (range && (tool === 'repeat' || (moved && a.n !== b.n))) {
      const from = Math.min(a.n, b.n),
        to = Math.max(a.n, b.n)
      const existing = blocks.find((q) => q.from === from && q.to === to)
      setChoice({ kind: 'repeat', from, to, times: existing?.times ?? 2 })
      return
    }
    select(b.n)
  }
  const next = choice?.kind === 'repeat' ? chartRepeat(r, choice.from, choice.to, choice.times) : undefined
  const across =
    choice?.kind === 'motif'
      ? { single: true, span: choice.span, stitches: choice.stitches, repeats: choice.times }
      : undefined
  const cancel = () => {
    mode('row')
    setChoice(undefined)
  }
  function confirm() {
    if (choice?.kind === 'repeat' && range && next) {
      if (!pick) select(choice.from)
      range(next)
    } else if (across && validAcross(across)) change({ across, face: r.face || 1, cursor: 0 })
    cancel()
  }
  function toolButton(v: Exclude<Tool, 'row'>, icon: ReactNode, label: string, disabled = false) {
    const short = {
      pan: tr('이동'),
      repeat: tr('단 반복'),
      motif: tr('가로 반복'),
      start: tr('시작 칸'),
      edge: tr('단 경계'),
    }
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={tool === v}
        disabled={disabled}
        onClick={() => mode(tool === v ? 'row' : v)}
      >
        {icon}
        <span>{label}</span>
        <small>{short[v]}</small>
      </button>
    )
  }
  const band = (a: number, b: number, left = 0, right = 1) => {
    const y = 100 * (1 - Math.max(a, b) / rows),
      end = 100 * (1 - (Math.min(a, b) - 1) / rows)
    return [
      [left * 100, y],
      [right * 100, y],
      [right * 100, end],
      [left * 100, end],
    ].join(' ')
  }
  return (
    <section className="flatEditor" aria-label={tr('차트 펼치기')}>
      <div className="flatHead">
        <button type="button" onClick={close}>
          <Scan size={16} />
          {tr('원본 보기')}
        </button>
        <div className="flatZoom">
          <button
            type="button"
            aria-label={tr('차트 축소')}
            disabled={zoom <= 0.25}
            onClick={() => magnify(zoom / 2)}
          >
            <Minus size={16} />
          </button>
          <button type="button" onClick={() => magnify(1)}>
            {zoom * 100}%
          </button>
          <button
            type="button"
            aria-label={tr('차트 확대')}
            disabled={zoom >= 16}
            onClick={() => magnify(zoom * 2)}
          >
            <Plus size={16} />
          </button>
        </div>
        <small>
          {tr('{0}단', 1)} ↑ {rows}
        </small>
      </div>
      <div className="pcScroll" ref={scroll}>
        <div
          className="pcSheet"
          style={{ width: zoom * 100 + '%', visibility: ready ? 'visible' : 'hidden' }}
        >
          <canvas ref={target} role="img" aria-label={tr('차트 ↑')} />
          {ready && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
              data-tool={tool}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => {
                drag.current = undefined
                start(undefined)
                preview(undefined)
              }}
            >
              {ranges.map((q, i) => (
                <polygon key={i} points={band(q.from, q.to)} data-tone={i % 2} />
              ))}
              {span && <polygon className="pcMotif" points={band(1, rows, ...span)} />}
              {tool === 'edge' ? (
                <>
                  {Array.from({ length: rows - 1 }, (_, i) => (
                    <line key={i} x1="0" x2="100" y1={(100 * (i + 1)) / rows} y2={(100 * (i + 1)) / rows} />
                  ))}
                  {!!edge && <line className="pcRule" x1="0" x2="100" y1={100 * edgeY} y2={100 * edgeY} />}
                </>
              ) : (
                <>
                  {current > 0 && (
                    <polygon
                      className="pcActive"
                      points={band(current, current, path?.left, path?.right)}
                    />
                  )}
                  {choice?.kind === 'repeat' && <polygon points={band(choice.from, choice.to)} />}
                  {choice?.kind === 'motif' && (
                    <polygon className="pcMotif" points={band(1, rows, ...choice.span)} />
                  )}
                  {first &&
                    tool !== 'pan' &&
                    (tool === 'motif' ? (
                      <polygon className="pcMotif" points={band(1, rows, first.u, hover?.u ?? first.u)} />
                    ) : (
                      <polygon points={band(first.n, hover?.n ?? first.n)} />
                    ))}
                </>
              )}
            </svg>
          )}
        </div>
      </div>
      <div className="flatHint" role="status">
        {error ||
          (failed
            ? tr('이 쪽을 표시할 수 없어요. 원본 파일을 확인하세요.')
            : !ready
              ? tr('불러오는 중…')
              : hintText)}
      </div>
      <div className="flatTools">
        {toolButton('pan', <Hand size={17} />, tr('이동'))}
        {toolButton('repeat', <Repeat2 size={17} />, tr('부분 반복 설정'), !range)}
        {toolButton('motif', <Columns3 size={17} />, tr('가로 반복'), !!pick || !!r.path)}
        {toolButton(
          'start',
          <Target size={17} />,
          tr('시작 칸 선택'),
          !!pick || !!r.across || !pathMode || rows > 500 || !valid,
        )}
        {toolButton(
          'edge',
          <Rows3 size={17} />,
          tr('단 경계 조정'),
          !!pick || !!r.path || rows < 2 || rows > 500,
        )}
        {tool === 'edge' &&
          undo &&
          undo.after.chartCorners === chartCorners &&
          undo.after.chartEdges === chartEdges &&
          undo.after.chartCurves === chartCurves && (
            <button
              type="button"
              aria-label={tr('되돌리기')}
              onClick={() => {
                change(undo.before)
                remember(undefined)
              }}
            >
              <Undo2 size={17} />
            </button>
          )}
        {tool !== 'row' && (
          <button type="button" aria-label={tr('도구 닫기')} onClick={() => mode('row')}>
            <X size={17} />
          </button>
        )}
      </div>
      <div className="flatFoot">
        <button
          type="button"
          className="flatDirection"
          aria-label={tr('차트 방향 반전')}
          title={tr('방향 반전')}
          disabled={!!pick}
          onClick={() => change(dir ? { reverseChart: !r.reverseChart } : { face: 1 })}
        >
          {dir === 'ltr' ? (
            <ArrowRight size={20} />
          ) : dir ? (
            <ArrowLeft size={20} />
          ) : (
            <ChartNoAxesGantt size={18} />
          )}
        </button>
        {children}
      </div>
      {choice?.kind === 'start' && (
        <PathPicker
          book={book}
          r={r}
          fresh={fresh}
          x={choice.hit.u}
          startRow={rows - choice.hit.n}
          close={cancel}
          apply={(patch) => {
            change({ ...patch, face: r.face || 1 })
            cancel()
          }}
        />
      )}
      {choice && choice.kind !== 'start' && (
        <Modal title={tr(choice.kind === 'repeat' ? '부분 반복 설정' : '가로 무늬 반복')} close={cancel}>
          <div className="flatChoice">
            {choice.kind === 'repeat' ? (
              <strong>
                {tr('{0}단', choice.from === choice.to ? choice.from : choice.from + '–' + choice.to)}
              </strong>
            ) : (
              <>
                <small>{tr('같은 칸으로 돌아와 반복해요.')}</small>
                <div className="spread">
                  {tr('한 무늬 코 수')}
                  <Stepper
                    label={tr('한 무늬 코 수')}
                    value={choice.stitches}
                    change={(stitches) => setChoice({ ...choice, stitches })}
                  />
                </div>
              </>
            )}
            <div className="spread">
              {tr('반복 횟수')}
              <Stepper
                label={tr('반복 횟수')}
                min={choice.kind === 'repeat' ? 2 : 1}
                value={choice.times}
                change={(times) => setChoice({ ...choice, times })}
              />
            </div>
            {choice.kind === 'repeat' && !next && (
              <small role="alert">{tr('반복 범위와 횟수를 확인하세요.')}</small>
            )}
            {across && (
              <small>
                {validAcross(across)
                  ? tr(
                      '{0}코 × {1}회 = 한 단 {2}코',
                      across.stitches,
                      across.repeats,
                      across.stitches * across.repeats,
                    )
                  : tr('한 단 안의 반복 횟수를 확인하세요.')}
              </small>
            )}
            <button
              type="button"
              className="primary"
              disabled={across ? !validAcross(across) : !next}
              onClick={confirm}
            >
              {tr('적용')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
