import { useEffect } from 'react'
import type { AutoFit } from './autoChart'
import { bounds, cornersOf, inView, fromView, turnPoint, validChartCorners } from './chartGeometry'
import { uprightChart, useChartSource } from './chartSource'
import type { Book, Region } from './model'
import { tr } from './i18n'

export type ChartGuess = Pick<Region, 'rows' | 'chartTurn' | 'chartCorners' | 'chartEdges' | 'chartCurves'>

export function AutoChartScan({
  book,
  r,
  rising,
  done,
}: {
  book: Book
  r: Region
  rising: boolean
  done: (result: { guess: ChartGuess; review?: boolean } | 'miss' | 'skip') => void
}) {
  const { canvas, view, error } = useChartSource(book, r)
  const turn = book.pageTurns?.[r.page] ?? 0
  const photo = book.kind === 'image'
  useEffect(() => {
    if (error) {
      done('miss')
      return
    }
    if (!canvas) return
    let cancelled = false
    let worker: Worker | undefined
    const points = cornersOf(bounds(inView(view, cornersOf(r.rect)).map((p) => turnPoint(p, turn))))
    function finish(fit?: AutoFit | null) {
      if (cancelled) return
      if (!fit) return done('miss')
      const guess = {
        rows: fit.rows,
        chartTurn: turn || undefined,
        chartCorners: fromView(
          view,
          fit.corners.map((q) => turnPoint(q, -turn)),
        ),
        chartEdges: fit.edges,
        chartCurves: fit.curves,
      }
      if (!validChartCorners({ ...r, ...guess, mode: 5 })) return done('miss')
      done({ guess, review: fit.review })
    }
    async function scan(source: HTMLCanvasElement) {
      const crop = uprightChart(source, turn)
      async function fallback() {
        worker?.terminate()
        try {
          const { autoChart } = await import('./autoChart')
          if (!cancelled) finish(autoChart(crop, points, rising, photo))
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
        worker.postMessage({ bitmap, points, rising, photo }, [bitmap])
      } catch {
        await fallback()
      }
    }
    void scan(canvas).catch(() => finish())
    return () => {
      cancelled = true
      worker?.terminate()
    }
  }, [canvas, error, r.rect, turn, rising, photo])
  return (
    <div className="editorFields">
      <div className="spread">
        <span role="status">{tr('단수와 격자선을 찾고 있어요…')}</span>
        <button className="link" onClick={() => done('skip')}>
          {tr('직접 설정')}
        </button>
      </div>
    </div>
  )
}
