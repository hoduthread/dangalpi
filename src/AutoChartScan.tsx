import { useEffect, useRef, useMemo, useState } from 'react'
import type { GridOption } from './scanGrids'
import type { AutoFit } from './autoChart'
import {
  bounds,
  gridMap,
  cornersOf,
  inView,
  fromView,
  turnPoint,
  validChartCorners,
  validGrid,
} from './chartGeometry'
import { flatChart, uprightChart, useChartSource } from './chartSource'
import { RowInspector } from './ChartInspection'
import { clamp } from './model'
import { ChartViewport } from './ChartViewport'
import { CornerHandles } from './CornerHandles'
import { ChartGrid } from './ChartCorners'
import { Modal } from './ui'
import './sectionSelection.css'
import type { Book, Point, Region } from './model'
import { tr } from './i18n'

export type ChartGuess = Pick<
  Region,
  'rect' | 'rows' | 'chartTurn' | 'chartCorners' | 'chartEdges' | 'chartCurves'
>

type Draft = { trim?: boolean; count?: string; points?: Point[]; result?: AutoFit }
const full = cornersOf([0, 0, 1, 1])
const validPoints = (ps: Point[]) => validGrid(inView(bounds(ps), ps))
function resizeFit(fit: AutoFit, rows: number): AutoFit {
  if (rows === fit.rows) return fit
  const curves = fit.curves?.map((col) =>
    Array.from({ length: rows + 1 }, (_, k) => {
      const t = (k / rows) * fit.rows,
        j = Math.min(fit.rows - 1, Math.floor(t))
      return col[j] + (t - j) * (col[j + 1] - col[j])
    }),
  )
  return { corners: fit.corners, rows, curves, review: true }
}

export function AutoChartScan({
  book,
  r,
  rising,
  close,
  done,
}: {
  book: Book
  r: Region
  rising: boolean
  close: () => void
  done: (
    result:
      { guess: ChartGuess; review?: boolean; next?: ChartGuess } | { manual: Point[] } | 'miss' | 'skip',
  ) => void
}) {
  const { canvas, view, error } = useChartSource(book, r)
  const turn = book.pageTurns?.[r.page] ?? 0
  const photo = book.kind === 'image'
  const source = useMemo(() => canvas && uprightChart(canvas, turn), [canvas, turn])
  const [options, setOptions] = useState<GridOption[]>()
  const [active, select] = useState(0)
  const [linked, link] = useState(false)
  const [phase, step] = useState<'scan' | 'choose' | 'edit' | 'fitting' | 'confirm'>('scan')
  const [drafts, setDrafts] = useState<Record<number, Draft>>({})
  const draft = drafts[active] ?? {}
  function saveDraft(value: Draft) {
    setDrafts((prev) => ({ ...prev, [active]: value }))
  }
  const option = options?.[active]
  function fitAt(i: number) {
    const o = options?.[i]
    if (!o) return drafts[i]?.result
    return drafts[i]?.result ?? ((drafts[i]?.trim ?? o.lightBottom) && o.trimmed ? o.trimmed : o.fit)
  }
  const review = fitAt(active)
  const [row, setRow] = useState(1)
  const [end, setEnd] = useState<number>()
  const [flat, setFlat] = useState(true)
  const [problem, tell] = useState('')
  function jump(n: number) {
    setRow(n)
    setEnd(undefined)
  }
  function choose(i: number, both = false) {
    select(i)
    link(both)
    jump(1)
    step('edit')
    tell('')
  }
  const pair = options?.length === 2
  const ys = options?.map((o) => bounds(o.fit.corners)) ?? []
  const center = (i: number, k: number) => ys[i][k] + ys[i][k + 2] / 2
  const axis =
    pair && Math.abs(center(0, 1) - center(1, 1)) >= Math.abs(center(0, 0) - center(1, 0)) ? 1 : 0
  const first = pair && center(1, axis) > center(0, axis) ? 1 : 0
  const second = 1 - first
  // Name smaller grids by position when one chart dominates the page.
  const names = ys.map((box, i) => {
    if (!i) return tr('큰 차트')
    if (box[2] * box[3] > ys[0][2] * ys[0][3] * 0.5) return
    const dx = center(i, 0) - center(0, 0),
      dy = center(i, 1) - center(0, 1)
    return Math.abs(dx) > Math.abs(dy)
      ? dx > 0
        ? tr('오른쪽 차트')
        : tr('왼쪽 차트')
      : dy > 0
        ? tr('아래쪽 차트')
        : tr('위쪽 차트')
  })
  const distinct = names.every(Boolean) && new Set(names).size === names.length
  const name = (i: number) =>
    !pair
      ? distinct
        ? names[i]
        : tr('차트 {0}', i + 1)
      : axis
        ? i === first
          ? tr('아래쪽 차트')
          : tr('위쪽 차트')
        : i === first
          ? tr('오른쪽 차트')
          : tr('왼쪽 차트')
  const canLink =
    pair &&
    axis === 1 &&
    ys[second][1] + ys[second][3] <= ys[first][1] + 0.02 &&
    !options?.some((o, i) => o.unknown && !drafts[i]?.result)
  const count = draft.count ?? (option?.unknown && !draft.result ? '' : String(review?.rows ?? ''))
  const rows = Number(count)
  const invalid = !Number.isInteger(rows) || rows < 1 || rows > 500
  const original = cornersOf(bounds(inView(view, cornersOf(r.rect)).map((p) => turnPoint(p, turn))))
  function toPage(points: Point[]) {
    return fromView(
      view,
      points.map((q) => turnPoint(q, -turn)),
    )
  }
  function asGuess(fit: AutoFit) {
    const chartCorners = toPage(fit.corners)
    // A very short secondary grid needs its own crop for zoom and corner validation.
    const rect =
      (options?.length ?? 0) > 1 || !validGrid(fit.corners)
        ? bounds(toPage(gridMap(fit.corners, fit.edges, fit.curves).area(0, 1)))
        : r.rect
    const guess = {
      rect,
      rows: fit.rows,
      chartTurn: turn || undefined,
      chartCorners,
      chartEdges: fit.edges,
      chartCurves: fit.curves,
    }
    return validChartCorners({ ...r, ...guess, mode: 5 }) ? guess : undefined
  }

  const points = draft.points ?? review?.corners ?? original
  const dirty = !!draft.points || rows !== review?.rows
  const current = review ?? { corners: points, rows: 1, review: true }
  const preview = invalid ? current : resizeFit(current, rows)
  const selectedRow = Math.min(preview.rows, row)
  const final = phase === 'confirm'
  const busy = phase === 'fitting'
  function finish(fit: AutoFit) {
    if (!asGuess(fit)) {
      tell(tr('격자가 불분명해요. 단수와 네 모서리를 확인하세요.'))
      step('edit')
      return
    }
    saveDraft({ trim: draft.trim, result: fit })
    if (linked && active === first) return choose(second, true)
    setFlat(true)
    step('confirm')
  }
  function accept() {
    const result = fitAt(linked ? first : active)
    const guess = result && asGuess(result)
    const next = linked ? asGuess(fitAt(second)!) : undefined
    if (!guess || (linked && !next)) return tell(tr('격자가 불분명해요. 단수와 네 모서리를 확인하세요.'))
    done({ guess, next, review: result.review })
  }
  useEffect(() => {
    if (error) {
      done('miss')
      return
    }
    if (!source || (phase !== 'scan' && phase !== 'fitting')) return
    let cancelled = false
    let worker: Worker | undefined
    const pinned = busy ? { rows, prior: review ? resizeFit(review, rows) : undefined } : undefined
    function finishScan(found: GridOption[] = []) {
      if (cancelled) return
      if (busy) {
        finish(found[0]?.fit ?? { corners: points, rows, review: true })
      } else {
        setOptions(found)
        step(found.length > 1 ? 'choose' : 'edit')
      }
    }
    async function scan(crop: HTMLCanvasElement) {
      async function fallback() {
        worker?.terminate()
        try {
          const { scanGrids } = await import('./scanGrids')
          if (!cancelled) finishScan(scanGrids(crop, points, rising, photo, pinned))
        } catch {
          finishScan()
        }
      }
      if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined')
        return fallback()
      try {
        const bitmap = await createImageBitmap(crop)
        if (cancelled) {
          bitmap.close()
          return
        }
        worker = new Worker(new URL('./autoChart.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = (e) => finishScan(e.data)
        worker.onerror = (e) => {
          e.preventDefault()
          void fallback()
        }
        worker.postMessage({ bitmap, points, rising, photo, pinned }, [bitmap])
      } catch {
        await fallback()
      }
    }
    void scan(source).catch(() => finishScan())
    return () => {
      cancelled = true
      worker?.terminate()
    }
  }, [source, error, r.rect, turn, rising, photo, phase])
  if (!source || !options || phase === 'scan') {
    return (
      <div className="editorFields">
        <div className="spread">
          <span role="status">{tr('단수와 격자선을 찾고 있어요…')}</span>
          <button type="button" className="link" onClick={() => done('skip')}>
            {tr('직접 설정')}
          </button>
        </div>
      </div>
    )
  }

  if (phase === 'choose') {
    return (
      <Modal title={tr('어떤 차트를 뜰까요?')} close={close} wide>
        <div className="scanEditor cornerCheck picking">
          <ChartViewport source={source}>
            <ScanPhoto source={source} />
            {options.map(({ fit }, i) => {
              return (
                <svg key={i} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                  <polygon
                    data-grid-choice
                    points={gridMap(fit.corners, fit.edges, fit.curves).area(0, 1).join(' ')}
                    stroke="#197458"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                    fill="#258d6033"
                    style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                    onClick={() => choose(i)}
                  />
                </svg>
              )
            })}
            {options.map(({ fit }, i) => {
              const [x, y] = gridMap(fit.corners, fit.edges, fit.curves).at(0.5, 0.5)
              return (
                <button
                  type="button"
                  key={i}
                  className="gridPin"
                  style={{ left: x * 100 + '%', top: y * 100 + '%' }}
                  aria-label={tr('차트 {0}', i + 1)}
                  onClick={() => choose(i)}
                >
                  {i + 1}
                </button>
              )
            })}
          </ChartViewport>
          <div className="gridOptions">
            {options.map((o, i) => {
              const label =
                name(i) + (o.unknown && !drafts[i]?.result ? '' : ' · ' + tr('{0}단', fitAt(i)!.rows))
              return (
                <button
                  type="button"
                  key={i}
                  onClick={() => choose(i)}
                  aria-pressed={active === i && !linked}
                >
                  <b aria-hidden="true">{i + 1}</b>
                  {label}
                </button>
              )
            })}
            {canLink && (
              <button type="button" aria-pressed={linked} onClick={() => choose(first, true)}>
                {tr('두 차트 이어서 뜨기')}
              </button>
            )}
          </div>
        </div>
      </Modal>
    )
  }
  function focusPoint(i: number) {
    setEnd(i)
    setRow(i < 2 ? preview.rows : 1)
  }
  function adjust(ps: Point[]) {
    saveDraft({ ...draft, points: ps })
    tell('')
  }
  function moveEnd([x, y]: Point) {
    if (end === undefined) return
    const next = points.slice()
    next[end] = [clamp(x, 0, 1), clamp(y, 0, 1)]
    if (validPoints(next)) adjust(next)
  }
  function changeCount(count: string) {
    saveDraft({ ...draft, count })
    jump(1)
    tell('')
  }
  const nextLinked = linked && active === first
  const title = final ? tr('최종 확인') : tr('차트 조정')
  const status = busy
    ? tr('단수와 격자선을 찾고 있어요…')
    : problem ||
      (final
        ? tr('첫 단과 마지막 단을 확인하세요.')
        : invalid && count !== ''
          ? tr('단수를 1~500 사이로 입력하세요.')
          : !option && !review
            ? tr('격자를 찾지 못했어요. 차트 단수를 직접 입력하세요.')
            : draft.points
              ? tr('조정한 끝점에 맞춰 곡선을 다시 그려요.')
              : end !== undefined
                ? tr('확대창을 밀거나 화살표로 끝점을 맞추세요.')
                : tr('숫자 칸은 빼고, 맞지 않는 모서리만 끌어 주세요.'))
  return (
    <Modal title={options.length > 1 ? title + ' · ' + name(active) : title} close={close} wide>
      <div className="scanEditor cornerCheck scanReview" aria-busy={busy}>
        <div className="scanMain">
          {final && (
            <div className="scanViews">
              <button type="button" aria-pressed={!flat} onClick={() => setFlat(false)}>
                {tr('원본 보기')}
              </button>
              <button type="button" aria-pressed={flat} onClick={() => setFlat(true)}>
                {tr('펼쳐 보기')}
              </button>
            </div>
          )}
          {final && flat ? (
            <FlatSheet
              key={active}
              source={source}
              fit={current}
              r={r}
              row={selectedRow}
              fallback={() => setFlat(false)}
            />
          ) : (
            <CornerSheet
              key={active}
              source={source}
              points={points}
              r={r}
              fit={preview}
              row={selectedRow}
              change={final || busy ? undefined : adjust}
              selected={end}
              select={focusPoint}
              guides={!invalid}
            />
          )}
        </div>
        <div className="scanControls" inert={busy}>
          {linked && (
            <p className="info">
              {tr('아래 {0}단 → 위 {1}단 · 두 구간으로 저장해요.', fitAt(first)!.rows, fitAt(second)!.rows)}
            </p>
          )}
          {linked && final && (
            <div className="inspectChoice">
              {[first, second].map((i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={active === i}
                  onClick={() => {
                    select(i)
                    jump(1)
                  }}
                >
                  {name(i)}
                </button>
              ))}
            </div>
          )}
          <div className="spread">
            <strong>
              {final
                ? tr('{0}단', rows)
                : review && !option?.unknown && !draft.count && !draft.result
                  ? tr('{0}단으로 추정', review.rows)
                  : tr('차트 단수')}
            </strong>
            {!final && (
              <div className="scanCount">
                <button
                  type="button"
                  aria-label={tr('단수 줄이기')}
                  disabled={invalid || rows <= 1}
                  onClick={() => changeCount(String(rows - 1))}
                >
                  −
                </button>
                <input
                  type="number"
                  className="gridRowInput"
                  min={1}
                  max={500}
                  value={count}
                  placeholder={tr('단수')}
                  aria-label={tr('차트 단수')}
                  onChange={(e) => changeCount(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={tr('단수 늘리기')}
                  disabled={rows >= 500}
                  onClick={() => changeCount(String(invalid ? 1 : rows + 1))}
                >
                  ＋
                </button>
              </div>
            )}
            {final && <span>{tr(current.curves ? '곡선 맞춤' : '격자 자동 맞춤')}</span>}
          </div>
          {!final && option?.trimmed && !draft.points && !draft.result && (
            <label className="gridTrim">
              <input
                type="checkbox"
                checked={draft.trim ?? !!option.lightBottom}
                onChange={(e) => {
                  saveDraft({ trim: e.target.checked })
                  jump(1)
                }}
              />
              {tr('맨 아래 한 줄 제외')}
            </label>
          )}
          <p role="status">{status}</p>
          {(!invalid || end !== undefined) && (
            <>
              <RowInspector
                key={active}
                canvas={source}
                points={points}
                rows={preview.rows}
                edges={preview.edges}
                curves={preview.curves}
                row={selectedRow}
                jump={jump}
                endpoint={final ? undefined : end}
                moveEnd={moveEnd}
              />
              {!final && (selectedRow === 1 || selectedRow === preview.rows) && (
                <div className="inspectChoice">
                  {(selectedRow === 1 ? [3, 2] : [0, 1]).map((id, i) => (
                    <button type="button" key={id} aria-pressed={end === id} onClick={() => focusPoint(id)}>
                      {tr(i ? '오른쪽 끝' : '왼쪽 끝')}
                    </button>
                  ))}
                </div>
              )}
              {!final && end !== undefined ? (
                <div className="scanNudge">
                  {(
                    [
                      [-1, 0],
                      [0, -1],
                      [0, 1],
                      [1, 0],
                    ] as Point[]
                  ).map(([dx, dy], i) => (
                    <button
                      type="button"
                      key={i}
                      aria-label={tr(['끝점 왼쪽으로', '끝점 위로', '끝점 아래로', '끝점 오른쪽으로'][i])}
                      onClick={() =>
                        moveEnd([points[end][0] + dx / source.width, points[end][1] + dy / source.height])
                      }
                    >
                      {'←↑↓→'[i]}
                    </button>
                  ))}
                </div>
              ) : (
                preview.rows > 1 && (
                  <label className="scanSlider">
                    <input
                      type="range"
                      min="1"
                      max={preview.rows}
                      value={selectedRow}
                      aria-label={tr('확인할 단')}
                      onChange={(e) => jump(Number(e.target.value))}
                    />
                    <b>{tr('{0}단', selectedRow)}</b>
                  </label>
                )
              )}
            </>
          )}
          <div className="scanNav">
            {final ? (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setEnd(undefined)
                  step('edit')
                }}
              >
                {tr('다시 조정')}
              </button>
            ) : (
              <>
                {options.length > 1 && (
                  <button type="button" className="link" onClick={() => step('choose')}>
                    {tr('차트 다시 선택')}
                  </button>
                )}
                {Object.keys(draft).length > 0 && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      saveDraft({})
                      jump(1)
                      tell('')
                    }}
                  >
                    {tr('되돌리기')}
                  </button>
                )}
                {!option && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => done(draft.points ? { manual: toPage(points) } : 'miss')}
                  >
                    {tr('직접 설정')}
                  </button>
                )}
              </>
            )}
          </div>
          <button
            type="button"
            className="primary"
            disabled={invalid || busy}
            onClick={() => {
              if (final) return accept()
              setEnd(undefined)
              if (dirty) step('fitting')
              else finish(current)
            }}
          >
            {tr(
              final
                ? '이대로 확인'
                : nextLinked
                  ? '위쪽 차트 조정'
                  : dirty && !invalid
                    ? '조정 완료'
                    : '차트 펼치기',
            )}
          </button>
        </div>
        {busy && (
          <div role="status" className="scanPending">
            {tr('단수와 격자선을 찾고 있어요…')}
          </div>
        )}
      </div>
    </Modal>
  )
}

function ScanPhoto({
  source,
  canvas,
}: {
  source: HTMLCanvasElement
  canvas?: React.RefObject<HTMLCanvasElement | null>
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const target = canvas ?? ref
  useEffect(() => {
    target.current!.getContext('2d')!.drawImage(source, 0, 0)
  }, [source, target])
  return <canvas ref={target} width={source.width} height={source.height} />
}

function FlatSheet({
  source,
  fit,
  r,
  row,
  fallback,
}: {
  source: HTMLCanvasElement
  fit: AutoFit
  r: Region
  row: number
  fallback: () => void
}) {
  const [sheet, setSheet] = useState<HTMLCanvasElement>()
  useEffect(() => {
    const ac = new AbortController()
    flatChart(source, [0, 0, 1, 1], ac.signal, fit.corners, fit.edges, fit.curves)
      .then((pixels) => {
        if (ac.signal.aborted) return
        const c = document.createElement('canvas')
        c.width = pixels.width
        c.height = pixels.height
        c.getContext('2d')!.putImageData(pixels, 0, 0)
        setSheet(c)
      })
      .catch(() => {
        if (!ac.signal.aborted) fallback()
      })
    return () => ac.abort()
  }, [source, fit])
  const focus = useMemo(() => ({ point: [0.5, 1 - (row - 0.5) / fit.rows] as Point }), [row, fit.rows])
  if (!sheet)
    return (
      <div className="gridWindow" role="status">
        {tr('불러오는 중…')}
      </div>
    )
  return (
    <ChartViewport source={sheet} focus={focus}>
      <ScanPhoto source={sheet} />
      <ChartGrid
        points={full}
        r={{ ...r, rows: fit.rows, chartEdges: undefined, chartCurves: undefined }}
        inspectRow={row}
      />
    </ChartViewport>
  )
}

function CornerSheet({
  source,
  points,
  r,
  fit,
  row,
  change,
  selected,
  select,
  guides,
}: {
  source: HTMLCanvasElement
  points: Point[]
  r: Region
  fit: AutoFit
  row: number
  change?: (ps: Point[]) => void
  selected?: number
  select: (i: number) => void
  guides: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  // Navigate on row changes, never while a handle is being dragged.
  const focus = useMemo(
    () => ({ point: gridMap(points, fit.edges, fit.curves).at(0.5, 1 - (row - 0.5) / fit.rows) }),
    [row, fit.rows],
  )
  return (
    <ChartViewport
      source={source}
      focus={focus}
      frameBox={bounds(gridMap(points, fit.edges, fit.curves).area(0, 1))}
    >
      <ScanPhoto source={source} canvas={canvas} />
      <ChartGrid
        points={points}
        r={{ ...r, rows: fit.rows, chartEdges: fit.edges, chartCurves: fit.curves }}
        inspectRow={row}
        guides={guides}
      />
      {change && (
        <CornerHandles
          canvas={canvas}
          corners={points}
          valid={validPoints}
          update={change}
          selected={selected}
          select={select}
        />
      )}
    </ChartViewport>
  )
}
