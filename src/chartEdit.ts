import { cornersOf, validChartCorners } from './chartGeometry.ts'
import { cellAt, type Run } from './chartPath.ts'
import { curvedPosition, rowPosition } from './rowEdges.ts'
import { fitsRange, orderBlocks, partialRanges, validRepeat } from './repeats.ts'
import type { Region } from './model.ts'

// y runs down the rectified image, while chart rows are counted from the bottom.
export function patternRow(rows: number, y: number) {
  return Math.max(1, Math.min(rows, rows - Math.floor(y * rows)))
}

// Adjust only the selected boundary. Map the new height through the previous
// fit at every x, so a local change does not flatten the original photograph.
export function adjustChartRule(r: Region, i: number, y: number): Partial<Region> | undefined {
  const n = r.rows
  if (r.path || i <= 0 || i >= n || n > 500 || !Number.isFinite(y)) return
  const v = Math.max((i - 0.75) / n, Math.min((i + 0.75) / n, y))
  const patch: Partial<Region> = { chartCorners: r.chartCorners ?? cornersOf(r.rect) }
  const curves = r.chartCurves
  if (curves) {
    patch.chartCurves = curves.map((col, j) => {
      const next = col.slice()
      next[i] = curvedPosition(j / (curves.length - 1), v, curves)
      return next
    })
  } else {
    const next = r.chartEdges?.slice() ?? Array.from({ length: n + 1 }, (_, j) => j / n)
    next[i] = rowPosition(v, r.chartEdges)
    patch.chartEdges = next
  }
  if (validChartCorners({ ...r, ...patch })) return patch
}

export function chartRepeat(r: Region, from: number, to: number, times: number) {
  const blocks = partialRanges(r)
  const existing = blocks.find((b) => b.from === from && b.to === to)
  if (!existing && !fitsRange(blocks, from, to)) return
  const next = [...blocks.filter((b) => b !== existing), { ...existing, from, to, times }].sort(orderBlocks)
  return validRepeat({
    ...r,
    times: r.repeatRange ? 1 : r.times,
    repeatRange: undefined,
    repeatRanges: next,
  })
    ? next
    : undefined
}

export function motifSpan(runs: Run[], a: number, b: number) {
  const left = Math.min(a, b),
    right = Math.max(a, b)
  const first = cellAt(runs, left),
    last = cellAt(runs, right)
  if (first && last && first.run === last.run) {
    const count = Math.round((last.right - first.left) / (first.right - first.left))
    return { span: [first.left, Math.min(1, last.right)] as [number, number], stitches: Math.max(1, count) }
  }
  // No reliable column boundaries. Keep the user's exact span; ask for a count.
  if (right - left >= 0.002) return { span: [left, right] as [number, number], stitches: 0 }
}
