import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Minus, Plus, Target } from 'lucide-react'
import { type Book, type Region, line } from './model'
import { chartDirection } from './chart'
import { cellAt, pathRange, pickPath } from './chartPath'
import { bounds, gridMap, inView } from './chartGeometry'
import { hasPartial } from './repeats'
import { rectify } from './photoScan'
import { detectRuns } from './gridRuns'
import { useChartSource } from './chartSource'
import { tr } from './i18n'
import { Icon, Modal } from './ui'
import './pathPicker.css'

type Props = { book: Book; r: Region; fresh?: boolean }
type Change = (patch: Partial<Region>) => void

export function PathSetup({ book, r, change, fresh }: Props & { change: Change }) {
  const [open, show] = useState(false)
  return (
    <div className="pathSetup">
      <button
        type="button"
        className="soft"
        disabled={!!r.across || !Number.isInteger(r.rows) || r.rows < 1 || r.rows > 500}
        onClick={() => show(true)}
      >
        {r.path ? <Check size={16} /> : <Target size={16} />}
        {tr('격자 따라가기')}
      </button>
      {r.path ? (
        <button type="button" className="link" onClick={() => change({ path: undefined })}>
          {tr('해제')}
        </button>
      ) : (
        <small>
          {r.across
            ? tr('가로 무늬 반복을 끄면 시작 칸을 선택할 수 있어요.')
            : tr('시작 칸부터 격자가 이어진 곳까지만 표시해요.')}
        </small>
      )}
      {open && (
        <PathPicker
          book={book}
          r={r}
          fresh={fresh}
          close={() => show(false)}
          apply={(v) => {
            change({ ...v, face: r.face || 1 })
            show(false)
          }}
        />
      )}
    </div>
  )
}

export function PathPicker({
  book,
  r,
  x,
  close,
  apply,
  fresh,
}: Props & { x?: number; close: () => void; apply: Change }) {
  const { canvas, view, error } = useChartSource(book, r, !!r.chartCorners)
  const target = useRef<HTMLCanvasElement>(null)
  const [runs, setRuns] = useState(r.path?.runs)
  const [failed, fail] = useState(false)
  const [ready, setReady] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [manual, draw] = useState(false)
  const [edge, setEdge] = useState<number>()
  const current = line(r)
  const [row, setRow] = useState(current)
  const [pos, setPos] = useState(x ?? r.path?.picks[r.done]?.x)
  const [rtl, direction] = useState(chartDirection({ ...r, face: r.face || 1 }) === 'rtl')
  const [hint, tell] = useState('')
  const crop = !!fresh && !r.done && !hasPartial(r) && !r.counters.length && !Object.keys(r.notes).length
  const cell = runs && pos !== undefined ? cellAt(runs[row], pos) : undefined
  const prev = r.path && pathRange(r, rtl)
  const center = cell ? (cell.left + cell.right) / 2 : undefined
  useEffect(() => {
    if (!canvas) return
    const controller = new AbortController()
    async function prepare(source: HTMLCanvasElement) {
      const ctx = source.getContext('2d')!
      const image = r.chartCorners
        ? await rectify(
            ctx.getImageData(0, 0, source.width, source.height),
            inView(view, r.chartCorners),
            controller.signal,
            r.chartEdges,
            r.chartCurves,
          )
        : ctx.getImageData(0, 0, source.width, source.height)
      if (controller.signal.aborted) return
      const el = target.current!
      el.width = image.width
      el.height = image.height
      el.getContext('2d')!.putImageData(image, 0, 0)
      if (!r.path) setRuns(detectRuns(image, r.rows) ?? Array.from({ length: r.rows }, () => []))
      setReady(true)
    }
    void prepare(canvas).catch(() => {
      if (!controller.signal.aborted) fail(true)
    })
    return () => controller.abort()
  }, [canvas, r])
  useLayoutEffect(() => {
    if (!ready) return
    const el = target.current!,
      view = el.parentElement!.parentElement!
    const mid = center ?? (prev ? (prev.left + prev.right) / 2 : 0.5)
    view.scrollTop = ((row + 0.5) * el.clientHeight) / r.rows - view.clientHeight / 2
    view.scrollLeft = mid * el.clientWidth - view.clientWidth / 2
  }, [ready, zoom])
  function choose(u: number, i: number) {
    if (!runs) return
    if (!crop && i !== current) {
      tell(tr('표시된 단에서 시작 칸을 선택하세요.'))
      return
    }
    if (manual) {
      if (edge === undefined || i !== row) {
        setEdge(u)
        setRow(i)
        setPos(undefined)
        return
      }
      if (Math.abs(u - edge) < 0.002) return
      const run = { left: Math.min(edge, u), right: Math.max(edge, u), cells: 1 }
      setRuns(
        runs.map((list, j) =>
          j === i
            ? [...list.filter((s) => s.right < run.left || s.left > run.right), run].sort(
                (a, b) => a.left - b.left,
              )
            : list,
        ),
      )
      direction(u < edge)
      setPos((edge + u) / 2)
      setEdge(undefined)
      draw(false)
    } else {
      if (!cellAt(runs[i], u)) {
        tell(tr('격자가 없는 곳이에요. 직접 범위를 지정할 수도 있어요.'))
        return
      }
      setRow(i)
      setPos(u)
    }
    tell('')
  }
  function save() {
    if (!runs || center === undefined) return
    const flip = rtl !== (chartDirection({ ...r, path: undefined, face: r.face || 1 }) === 'rtl')
    const patch: Partial<Region> = {}
    if (row !== current && crop) {
      // Exclude rows below the chosen start without logging them as knitted.
      const fraction = (row + 1) / r.rows
      const [x, y, w, h] = r.rect
      patch.rows = row + 1
      if (r.chartCurves) {
        patch.chartCurves = r.chartCurves.map((col) => col.slice(0, row + 2))
      } else if (r.chartCorners) {
        patch.chartCorners = gridMap(r.chartCorners, r.chartEdges).area(0, fraction)
        const edges = r.chartEdges
        if (edges) patch.chartEdges = edges.slice(0, row + 2).map((v) => v / edges[row + 1])
        patch.rect = bounds(patch.chartCorners)
      } else patch.rect = [x, y, w, h * fraction]
      patch.bands = []
    }
    patch.path = pickPath(
      { runs: runs.slice(0, patch.rows ?? r.rows), picks: r.path?.picks ?? {} },
      r.done,
      { x: center, flip },
    )
    apply(patch)
  }
  const failedText = error || (failed ? tr('이 쪽을 표시할 수 없어요. 원본 파일을 확인하세요.') : '')
  const onRow = runs?.[row]
  return (
    <Modal title={tr('시작 칸 선택')} close={close} wide>
      <div className="pathPicker">
        <div className="spread">
          <strong>{tr('차트 {0}단', r.rows - row)}</strong>
          <div className="row">
            <Icon label={tr('축소')} icon={Minus} disabled={zoom <= 1} onClick={() => setZoom(zoom / 2)} />
            <button onClick={() => setZoom(1)}>{zoom * 100}%</button>
            <Icon label={tr('확대')} icon={Plus} disabled={zoom >= 16} onClick={() => setZoom(zoom * 2)} />
          </div>
        </div>
        <div className="pathViewport">
          <div
            className="pathSheet"
            style={{ width: zoom * 100 + '%' }}
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              choose(
                Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)),
                Math.min(
                  r.rows - 1,
                  Math.max(0, Math.floor(((e.clientY - box.top) * r.rows) / box.height)),
                ),
              )
            }}
          >
            <canvas ref={target} aria-label={tr('격자 따라가기')} />
            {ready && (
              <svg viewBox={'0 0 1 ' + r.rows} preserveAspectRatio="none" aria-hidden="true">
                {runs?.map((list, i) =>
                  list.map((s, k) => (
                    <rect
                      key={i + '-' + k}
                      x={s.left}
                      y={i}
                      width={s.right - s.left}
                      height={1}
                      className={i === row ? 'pathHere' : 'pathOther'}
                    />
                  )),
                )}
                {!onRow?.length && <rect x={0} y={row} width={1} height={1} className="pathHere" />}
                {cell && (
                  <>
                    <rect
                      className="pathChosen"
                      x={rtl ? cell.run.left : cell.left}
                      y={row}
                      width={rtl ? cell.right - cell.run.left : cell.run.right - cell.left}
                      height={1}
                    />
                    <rect
                      className="pathCell"
                      x={cell.left}
                      y={row}
                      width={cell.right - cell.left}
                      height={1}
                    />
                  </>
                )}
                {edge !== undefined && (
                  <line
                    x1={edge}
                    x2={edge}
                    y1={row}
                    y2={row + 1}
                    stroke="#cc4d27"
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="3"
                  />
                )}
              </svg>
            )}
          </div>
        </div>
        <small role="status">
          {failedText ||
            (!ready
              ? tr('불러오는 중…')
              : manual
                ? tr(
                    edge === undefined
                      ? '표시할 범위의 시작점을 누르세요.'
                      : '같은 단에서 끝점을 누르세요.',
                  )
                : hint ||
                  (row !== current
                    ? tr('아래 {0}단을 제외하고 여기서 시작해요.', r.rows - row - 1)
                    : !onRow?.length
                      ? tr('격자가 없는 곳이에요. 직접 범위를 지정할 수도 있어요.')
                      : crop
                        ? tr('시작할 칸을 누르고 읽을 방향을 고르세요.')
                        : tr('표시된 단에서 시작 칸을 선택하세요.')))}
        </small>
        <div className="pathDirections">
          <button aria-pressed={rtl} onClick={() => direction(true)}>
            <ArrowLeft size={17} />
            {tr('왼쪽으로')}
          </button>
          <button aria-pressed={!rtl} onClick={() => direction(false)}>
            {tr('오른쪽으로')}
            <ArrowRight size={17} />
          </button>
        </div>
        <footer>
          <button
            className="link"
            disabled={!ready}
            aria-pressed={manual}
            onClick={() => {
              draw(!manual)
              setEdge(undefined)
              tell('')
            }}
          >
            {tr(manual ? '범위 지정 취소' : '직접 범위 지정')}
          </button>
          <button className="soft" onClick={close}>
            {tr('취소')}
          </button>
          <button className="primary" disabled={!ready || !cell || manual} onClick={save}>
            {tr('적용')}
          </button>
        </footer>
        {r.path && (
          <button className="link" onClick={() => apply({ path: undefined })}>
            {tr('격자 따라가기 해제')}
          </button>
        )}
      </div>
    </Modal>
  )
}
