import { decimal } from './gauge.ts'
import type { Needle, Yarn, YarnUnit } from './materials.ts'

export const needleKinds = ['조립식', '줄바늘', '대바늘', '코바늘', '기타'] as const
export type KitKind = 'yarn' | 'needle'
export type KitItem = {
  id: string
  kind: KitKind
  brand: string
  name: string
  note?: string
  color?: string
  unit?: YarnUnit
  weight?: string
  length?: string
  fiber?: string
  stock?: string
  cost?: string
  store?: string
  photo?: boolean
  type?: (typeof needleKinds)[number]
  sizes: string[]
  cable?: string
  material?: string
}

export function newItem(kind: KitKind): KitItem {
  return {
    kind,
    id: crypto.randomUUID(),
    brand: '',
    name: '',
    sizes: [],
    type: kind === 'needle' ? '조립식' : undefined,
  }
}

// Suggestions, not a manufacturer's set. Store exact owned sizes, including custom ones.
export const tipSizes = [
  2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 9, 10, 12, 15,
].map((n) => n + ' mm')
export function metricSize(raw: string) {
  const value = decimal(raw.normalize('NFKC').trim().replace(/mm$/i, ''))
  return value && value > 0 && value <= 100 && Math.round(value * 100) / 100 === value
    ? value + ' mm'
    : undefined
}
export function orderSizes(sizes: string[]) {
  return [...new Set(sizes)].sort((a, b) => parseFloat(a) - parseFloat(b))
}
export const kitName = (item: KitItem) => [item.brand.trim(), item.name.trim()].filter(Boolean).join(' ')

export function fromYarn(y: Yarn): KitItem {
  return { ...newItem('yarn'), name: y.name, color: y.color, unit: y.unit }
}
export function fromNeedle(n: Needle): KitItem {
  return {
    ...newItem('needle'),
    type: '기타',
    brand: n.brand ?? '',
    name: n.model ?? '',
    sizes: n.size ? [n.size] : [],
  }
}
export function yarnForBook(item: KitItem): Yarn {
  return { kitId: item.id, name: kitName(item), color: item.color ?? '', unit: item.unit ?? 'g' }
}
export function needleForBook(item: KitItem, size: string): Needle {
  return { kitId: item.id, brand: item.brand, model: item.name || undefined, size, use: '' }
}
