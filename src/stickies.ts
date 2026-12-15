import type { Box, Point } from './model.ts'
import { validBox } from './links.ts'

// Positions, sizes and targets all use the original page's coordinate space.
export type Sticky = {
  id: string
  page: number
  rect: Box
  target: Point
  // A manually placed tab can sit closer to the page edge than the open note.
  tab?: Point
  linked: boolean
  folded: boolean
  transparent: boolean
  color: number
  fontSize?: number
  text: string
}
export const stickyColors = ['노랑', '분홍', '민트', '하늘', '라벤더', '흰색'] as const
export const stickyFontSizes = [12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]
export const defaultStickyFontSize = 16
export const maxText = 2000
const fit = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const validPoint = (p: Point) =>
  Array.isArray(p) && p.length === 2 && p.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)

export function validStickies(items: Sticky[], pages: number) {
  if (!Array.isArray(items)) return false
  const ids = new Set<string>()
  for (const n of items) {
    if (
      !n ||
      typeof n.id !== 'string' ||
      !n.id ||
      ids.has(n.id) ||
      !Number.isInteger(n.page) ||
      n.page < 0 ||
      n.page >= pages ||
      !validBox(n.rect) ||
      !validPoint(n.target) ||
      (n.tab !== undefined && !validPoint(n.tab)) ||
      ![n.linked, n.folded, n.transparent].every((v) => typeof v === 'boolean') ||
      !Number.isInteger(n.color) ||
      n.color < 0 ||
      n.color >= stickyColors.length ||
      (n.fontSize !== undefined && !stickyFontSizes.includes(n.fontSize)) ||
      typeof n.text !== 'string' ||
      n.text.length > maxText
    )
      return false
    ids.add(n.id)
  }
  return true
}

export function makeSticky(
  page: number,
  target: Point,
  width: number,
  height: number,
  visible: Box = [0, 0, 1, 1],
): Sticky {
  const [x, y] = target
  const [x0, y0, vw, vh] = visible
  const w = Math.min(vw * 0.86, Math.min(208, Math.max(158, width * 0.45)) / width)
  const h = Math.min(vh * 0.85, 145 / height)
  const gap = 18 / width
  const left = x + gap + w <= x0 + vw ? x + gap : x - gap - w >= x0 ? x - gap - w : x - w / 2
  const dy = 14 / height
  const top = y + dy + h <= y0 + vh ? y + dy : y - h - dy
  return {
    id: crypto.randomUUID(),
    page,
    target,
    rect: [fit(left, x0, x0 + vw - w), fit(top, y0, y0 + vh - h), w, h],
    text: '',
    color: 0,
    folded: false,
    linked: false,
    transparent: false,
  }
}

export const tabSize = 40
export function tabPosition(n: Sticky, width: number, height: number): Point {
  const [x, y] = n.tab ?? (n.linked ? n.target : n.rect)
  const offset = !n.tab && n.linked ? tabSize / 2 : 0
  return [
    fit(x * width - offset, 0, Math.max(0, width - tabSize)),
    fit(y * height - offset, 0, Math.max(0, height - tabSize)),
  ]
}

export type StickyAction = 'move' | 'resize' | 'target' | 'tab'
export function shiftSticky(
  n: Sticky,
  action: StickyAction,
  dx: number,
  dy: number,
  width: number,
  height: number,
): Partial<Sticky> {
  const [x, y, w, h] = n.rect
  if (action === 'tab') {
    const [left, top] = tabPosition(n, width, height)
    const u = fit(left / width + dx, 0, Math.max(0, 1 - tabSize / width))
    const v = fit(top / height + dy, 0, Math.max(0, 1 - tabSize / height))
    // Keep the original link on its stitch. Open toward the inside of the page.
    return { tab: [u, v], rect: [Math.min(u, 1 - w), Math.min(v, 1 - h), w, h] }
  }
  if (action === 'target') return { target: [fit(n.target[0] + dx, 0, 1), fit(n.target[1] + dy, 0, 1)] }
  if (action === 'resize')
    return {
      rect: [
        x,
        y,
        fit(w + dx, Math.min(w, 116 / width), 1 - x),
        fit(h + dy, Math.min(h, 56 / height), 1 - y),
      ],
    }
  return { tab: undefined, rect: [fit(x + dx, 0, 1 - w), fit(y + dy, 0, 1 - h), w, h] }
}

// End the line at the nearest paper edge, without drawing across the writing.
export function stickyLine({ rect: [x, y, w, h], target: [a, b] }: Sticky): Point | null {
  const u = fit(a, x, x + w),
    v = fit(b, y, y + h)
  return a === u && b === v ? null : [u, v]
}
