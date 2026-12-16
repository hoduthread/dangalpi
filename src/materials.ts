import { decimal } from './gauge.ts'

export const units = ['g', 'ball', 'm', 'yd'] as const
export type YarnUnit = (typeof units)[number]
export type Yarn = { name: string; color: string; amount?: number; unit: YarnUnit; kitId?: string }
export type Needle = { size: string; use: string; brand?: string; model?: string; kitId?: string }
export type Materials = { yarns: Yarn[]; needles: Needle[] }

const short = (s: unknown) => typeof s === 'string' && s.length <= 120
const optional = (s: unknown) => s === undefined || short(s)
const validAmount = (n: number) =>
  Number.isFinite(n) && n >= 0 && n <= 999999 && n === Math.round(n * 100) / 100

export function readAmount(raw: string) {
  const value = decimal(raw.normalize('NFKC'))
  return value === undefined || validAmount(value) ? value : NaN
}

export function validMaterials(m: Materials) {
  return (
    !!m &&
    Array.isArray(m.yarns) &&
    Array.isArray(m.needles) &&
    m.yarns.length <= 100 &&
    m.needles.length <= 100 &&
    m.yarns.every(
      (y) =>
        y &&
        short(y.name) &&
        short(y.color) &&
        optional(y.kitId) &&
        units.includes(y.unit) &&
        (y.amount === undefined || validAmount(y.amount)),
    ) &&
    m.needles.every(
      (n) =>
        n && short(n.size) && short(n.use) && optional(n.brand) && optional(n.model) && optional(n.kitId),
    )
  )
}

// Keep the original units. Different yarns need not have the same weight per ball.
export function totals(yarns: Yarn[]) {
  const amounts = new Map<YarnUnit, number>()
  for (const { amount, unit } of yarns) {
    if (amount === undefined || !validAmount(amount)) continue
    amounts.set(unit, (amounts.get(unit) ?? 0) + Math.round(amount * 100))
  }
  return Array.from(amounts, ([unit, n]) => ({ unit, amount: n / 100 }))
}

export function matchesMaterials(m: Materials | undefined, query: string) {
  return (
    !!m &&
    (m.yarns.some((y) => [y.name, y.color].some((s) => s.toLocaleLowerCase().includes(query))) ||
      m.needles.some((n) =>
        [n.size, n.use, n.brand, n.model].some((s) => s?.toLocaleLowerCase().includes(query)),
      ))
  )
}
