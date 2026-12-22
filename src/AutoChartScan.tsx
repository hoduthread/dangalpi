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
import { uprightChart, useChartSource } from './chartSource'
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
  const [skip, setSkip] = useState<Record<number, boolean>>({})
  const [counts, setCounts] = useState<Record<number, string | undefined>>({})
  const entered = counts[active]
  function enter(value?: string) {
    setCounts((prev) => ({ ...prev, [active]: value }))
  }
  const option = options?.[active]
  function fitAt(i: number) {
    const o = options?.[i]
    return (skip[i] ?? o?.lightBottom) && o?.trimmed ? o.trimmed : o?.fit
  }
  function displayFit(i: number) {
    const fit = fitAt(i)
    const rows = Number(counts[i])
    if (!fit || !Number.isInteger(rows) || rows < 1 || rows > 500 || rows === fit.rows) return fit
    const curves = fit.curves?.map((col) =>
      Array.from({ length: rows + 1 }, (_, k) => {
        const pos = (k / rows) * fit.rows
        const j = Math.min(fit.rows - 1, Math.floor(pos))
        return col[j] + (pos - j) * (col[j + 1] - col[j])
      }),
    )
    return { ...fit, rows, edges: undefined, curves, review: true }
  }
  const review = fitAt(active)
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
    !options?.some((o, i) => {
      if (counts[i] === undefined) return o.unknown
      const n = Number(counts[i])
      return !Number.isInteger(n) || n < 1 || n > 500
    })
  const manualRows = entered === undefined ? undefined : Number(entered)
  const invalidRows =
    manualRows !== undefined && (!Number.isInteger(manualRows) || manualRows < 1 || manualRows > 500)
  const [adjusted, adjust] = useState<Point[]>()
  const [submitted, submit] = useState(false)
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
  function accept(fit?: AutoFit | null) {
    if (!fit && adjusted && review && !option?.unknown)
      fit = { corners: adjusted, rows: review.rows, review: true }
    if (!fit) return done(adjusted ? { manual: toPage(adjusted) } : 'miss')
    const guess = asGuess(fit)
    const next = linked ? asGuess(displayFit(second)!) : undefined
    if (!guess || (linked && !next)) return done('miss')
    done({ guess, next, review: fit.review })
  }
  useEffect(() => {
    if (error) {
      done('miss')
      return
    }
    if (!source) return
    let cancelled = false
    let worker: Worker | undefined
    const points = submitted ? (adjusted ?? review?.corners ?? original) : original
    const pinned = submitted ? { previousRows: review?.rows, rows: manualRows } : undefined
    function finish(found: GridOption[] = []) {
      if (cancelled) return
      if (submitted)
        accept(
          found[0]?.fit ?? (manualRows ? { rows: manualRows, corners: points, review: true } : undefined),
        )
      else setOptions(found)
    }
    async function scan(crop: HTMLCanvasElement) {
      async function fallback() {
        worker?.terminate()
        try {
          const { scanGrids } = await import('./scanGrids')
          if (!cancelled) finish(scanGrids(crop, points, rising, photo, pinned))
        } catch {
          finish()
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
        worker.onmessage = (e) => finish(e.data)
        worker.onerror = (e) => {
          e.preventDefault()
          void fallback()
        }
        worker.postMessage({ bitmap, points, rising, photo, pinned }, [bitmap])
      } catch {
        await fallback()
      }
    }
    void scan(source).catch(() => finish())
    return () => {
      cancelled = true
      worker?.terminate()
    }
  }, [source, error, r.rect, turn, rising, photo, submitted])
  if (source && options && !submitted) {
    const points = adjusted ?? review?.corners ?? original
    return (
      <Modal title={tr('차트 모서리 확인')} close={close} wide>
        <div className="scanEditor cornerCheck">
          <p>{tr('숫자 칸은 빼고, 맞지 않는 모서리만 끌어 주세요.')}</p>
          {options.length > 1 && (
            <div className="gridOptions">
              {options.map((o, i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={!linked && active === i}
                  onClick={() => {
                    select(i)
                    link(false)
                    adjust(undefined)
                  }}
                >
                  {name(i)}
                  {(!o.unknown || !!counts[i]) && ' · ' + tr('{0}단', displayFit(i)!.rows)}
                </button>
              ))}
              {canLink && (
                <button
                  type="button"
                  aria-pressed={linked}
                  onClick={() => {
                    select(first)
                    link(true)
                    adjust(undefined)
                  }}
                >
                  {tr('두 차트 이어서 뜨기')}
                </button>
              )}
            </div>
          )}
          <CornerSheet
            source={source}
            points={points}
            r={r}
            fit={adjusted || (option?.unknown && !manualRows) ? null : (displayFit(active) ?? null)}
            other={linked ? displayFit(second) : undefined}
            change={adjust}
          />
          {linked && (
            <p className="info">
              {tr(
                '아래 {0}단 → 위 {1}단 · 두 구간으로 저장해요.',
                displayFit(first)!.rows,
                displayFit(second)!.rows,
              )}
            </p>
          )}
          {option?.trimmed && !adjusted && (
            <label className="gridTrim">
              <input
                type="checkbox"
                checked={skip[active] ?? !!option.lightBottom}
                onChange={(e) => {
                  setSkip({ ...skip, [active]: e.target.checked })
                  enter(undefined)
                }}
              />
              {tr('맨 아래 한 줄 제외')}
            </label>
          )}
          <div className="spread">
            <strong role="status">
              {manualRows && !invalidRows
                ? tr('{0}단', manualRows)
                : adjusted
                  ? tr('펼칠 때 단수를 다시 확인해요.')
                  : review && !option?.unknown
                    ? tr('{0}단으로 추정', review.rows)
                    : option?.unknown
                      ? tr('차트 단수를 입력하세요.')
                      : tr('펼친 후 단수를 입력하세요.')}
            </strong>
            {photo && !linked && options.length > 0 && (
              <input
                className="gridRowInput"
                aria-label={tr('차트 단수')}
                type="number"
                min="1"
                max="500"
                placeholder={tr('단수')}
                value={entered ?? (option?.unknown ? '' : (review?.rows ?? ''))}
                onChange={(e) => enter(e.target.value)}
              />
            )}
            {adjusted && (
              <button type="button" className="link" onClick={() => adjust(undefined)}>
                {tr('되돌리기')}
              </button>
            )}
          </div>
          <button
            type="button"
            className="primary"
            disabled={invalidRows || !!(option?.unknown && entered === undefined && !adjusted)}
            onClick={() => (adjusted || manualRows !== undefined ? submit(true) : accept(review))}
          >
            {tr('차트 펼치기')}
          </button>
        </div>
      </Modal>
    )
  }
  return (
    <div className="editorFields">
      <div className="spread">
        <span role="status">{tr('단수와 격자선을 찾고 있어요…')}</span>
        <button className="link" onClick={() => (adjusted ? accept() : done('skip'))}>
          {tr('직접 설정')}
        </button>
      </div>
    </div>
  )
}

function CornerSheet({
  source,
  points,
  r,
  fit,
  other,
  change,
}: {
  source: HTMLCanvasElement
  points: Point[]
  r: Region
  other?: AutoFit
  fit: AutoFit | null
  change: (points: Point[]) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    canvas.current!.getContext('2d')!.drawImage(source, 0, 0)
  }, [source])
  return (
    <ChartViewport source={source}>
      <canvas ref={canvas} width={source.width} height={source.height} />
      <ChartGrid
        points={points}
        r={{ ...r, rows: fit?.rows ?? 1, chartEdges: fit?.edges, chartCurves: fit?.curves }}
        guides={!!fit}
      />
      {other && (
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          <polygon
            points={gridMap(other.corners, other.edges, other.curves).area(0, 1).join(' ')}
            fill="#22ad7822"
            stroke="#137561"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      <CornerHandles
        canvas={canvas}
        corners={points}
        valid={(p) => validGrid(inView(bounds(p), p))}
        update={change}
      />
    </ChartViewport>
  )
}
