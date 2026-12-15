import type { Region } from './model.ts'

// Keep the actual swatch dimensions. Rounding the rate to 10 cm first can
// introduce an extra row when the target is an exact multiple of the swatch.
export type Gauge = { widthCm: number; heightCm: number; stitches?: number; rows?: number }
export function decimal(text: string) {
  const raw = text.trim().replace(',', '.')
  if (!raw) return undefined
  return /^(?:\d+\.?\d*|\.\d+)$/.test(raw) ? Number(raw) : NaN
}
export const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0
export function validGauge(g: Gauge) {
  return (
    !!g &&
    positive(g.widthCm) &&
    positive(g.heightCm) &&
    (g.stitches !== undefined || g.rows !== undefined) &&
    (g.stitches === undefined || (positive(g.stitches) && positive((g.stitches / g.widthCm) * 10))) &&
    (g.rows === undefined || (positive(g.rows) && positive((g.rows / g.heightCm) * 10)))
  )
}
export function countFor(cm: number, perCm: number) {
  const count = cm * perCm
  if (!positive(count) || count > Number.MAX_SAFE_INTEGER) return undefined
  // Round up to reach the requested size, tolerating floating point noise.
  const nearest = Math.round(count)
  return nearest > 0 && Math.abs(count - nearest) <= Number.EPSILON * count * 4 ? nearest : Math.ceil(count)
}
export function lengthEstimate(r: Region, g?: Gauge) {
  if (r.mode !== 3 || r.rowGauge === null) return
  const rate = r.rowGauge === undefined ? g?.rows && g.rows / g.heightCm : r.rowGauge / 10
  const start = r.startCm ?? 0
  if (!positive(rate) || !Number.isFinite(start) || start < 0) return
  const cm = start + r.done / rate
  if (!Number.isFinite(cm)) return
  const total = r.targetCm === undefined ? undefined : countFor(r.targetCm - start, rate)
  return { cm, total, left: total === undefined ? undefined : Math.max(0, total - r.done) }
}
