import type { PDFPageProxy } from 'pdfjs-dist'
import type { SizeRun } from './sizeHighlights.ts'
import { pdfSizes } from './pdfSizes.ts'

// Some drafting programs plot single-line lettering as individual strokes.
// Recognize only the small alphabet needed for size lists and grouped counts.
// Coordinates are fractions of the stroke bounds, with (0,0) at top left.
const openFour = '◿'

function glyph(path: ArrayLike<number>, [l, b, r, t]: number[]) {
  const ratio = (r - l) / (t - b)
  if (ratio > 1 || path.length > 180 || path[0] !== 0) return '?'
  const points: number[][] = []
  // PDF.js DrawOPS: move/line, cubic, quadratic. Only the endpoints matter.
  for (let i = 0; i < path.length;) {
    const op = path[i++]
    if (op === 4 && i === path.length) break
    if (op === 2) i += 4
    else if (op === 3) i += 2
    else if (op !== 1 && !(op === 0 && i === 1)) return '?'
    points.push([(path[i++] - l) / (r - l || 1), (t - path[i++]) / (t - b)])
  }
  const n = points.length
  if (n < 2) return '?'
  const [x, y] = points[0]
  const [u, v] = points[n - 1]
  const [a, c] = points[1]
  if (n === 2 && y === 0 && v === 1) {
    if (ratio < 0.02) return '|'
    if (ratio > 0.4 && ratio < 0.7) return x < u ? '\\' : '/'
  }
  if (ratio > 0.1 && ratio < 0.28 && v > 0.95) {
    if (y < 0.05 && x > 0.9 && u > 0.9) return '('
    if (y < 0.05 && x < 0.1 && u < 0.1) return ')'
    if (y > 0.1 && y < 0.3 && x < 0.1 && u > 0.9) return '1'
  }
  if (n === 3 && a === 0 && c === 1 && y === 0 && u === 1 && v === 1) {
    if (x === 0 && ratio > 0.35 && ratio < 0.6) return 'L'
    if (x > 0.55 && x < 0.8 && ratio > 0.7) return openFour
  }
  if (ratio < 0.4 || ratio > 0.7) return '?'
  if (
    n === 5 &&
    x === 0 &&
    y === 1 &&
    a === 0 &&
    c === 0 &&
    u === 1 &&
    v === 1 &&
    Math.abs(points[2][0] - 0.5) < 0.1 &&
    points[2][1] === 1 &&
    points[3][1] === 0
  )
    return 'M'
  if (n === 3 && y === 1 && a === 1 && c === 0 && u === 0 && v === 0) return '7'
  if (n < 8) return '?'
  if (y < 0.05 && v < 0.05 && Math.abs(x - u) < 0.05)
    return points.some(([px, py]) => py > 0.4 && py < 0.6 && px > 0.2 && px < 0.8) ? '8' : '0'
  if (y < 0.35 && x < 0.2 && u > 0.95 && v === 1 && points[n - 2][0] < 0.05) return '2'
  if (x > 0.7 && y < 0.25 && u < 0.1 && v > 0.55 && v < 0.75) return '6'
  if (u < 0.2 && v > 0.75 && v < 0.95) {
    if (y < 0.05) return x < 0.2 ? '3' : x > 0.7 ? '5' : '?'
    if (x > 0.9 && y > 0.1 && y < 0.23) return 'S'
    if (x > 0.9 && y > 0.25 && y < 0.45) return '9'
  }
  return '?'
}

export async function strokeLines(page: PDFPageProxy) {
  const { OPS, Util } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const { fnArray, argsArray } = await page.getOperatorList()
  const lines: SizeRun[][] = []
  if (fnArray.length > 100_000) return lines
  let matrix = page.getViewport({ scale: 1 }).transform
  const stack: number[][] = []
  let line: SizeRun[] = []
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i],
      args = argsArray[i]
    if (op === OPS.save || op === OPS.paintFormXObjectBegin) stack.push(matrix)
    if (op === OPS.restore || op === OPS.paintFormXObjectEnd) matrix = stack.pop() ?? matrix
    if (op === OPS.paintFormXObjectBegin && args[0]) matrix = Util.transform(matrix, args[0])
    if (op === OPS.transform) matrix = Util.transform(matrix, args)
    if (op !== OPS.constructPath || args[0] !== OPS.stroke || !args[2]) continue
    const [sx, skewY, skewX, sy, dx, dy] = matrix
    if (skewY || skewX || sx <= 0 || sy >= 0) continue
    const [l, b, r, t] = args[2]
    const x = sx * l + dx,
      y = sy * b + dy,
      width = sx * (r - l),
      h = sy * (b - t)
    if (h < 3 || h > 50 || width > 50) continue
    const text = glyph(args[1][0], args[2])
    const prev = line.at(-1)
    if (prev) {
      const gap = x - prev.x - prev.width
      const aligned = Math.abs(prev.y - y) < h * 0.1 && Math.abs(prev.height - h) < h * 0.1
      if (
        aligned &&
        prev.text === '\\' &&
        text === '/' &&
        Math.abs(x - prev.x) + Math.abs(width - prev.width) < h * 0.1
      ) {
        prev.text = 'X'
        continue
      }
      if (
        prev.text === openFour &&
        text === '|' &&
        Math.abs(prev.height / h - 2 / 3) < 0.1 &&
        Math.abs(prev.y - prev.height - y + h) < h * 0.1 &&
        Math.abs(x - prev.x - (prev.width * 2) / 3) < h * 0.1
      ) {
        Object.assign(prev, { text: '4', y, height: h })
        continue
      }
      if (Math.abs(prev.y - prev.height / 2 - y + h / 2) > h * 0.4 || gap > h * 3 || x < prev.x - h)
        line = []
    }
    if (!line.length) lines.push(line)
    line.push({ text, x, y, width, height: h })
  }
  // Keep grouped numbers and potential letter-size headers, including plain
  // "S M L XL". Join glyphs only after resolving multi-stroke X and 4.
  return lines
    .filter(
      (row) =>
        row.length <= 600 &&
        ((row.some((g) => g.text === '(') && row.some((g) => g.text === ')')) ||
          ['S', 'M', 'L'].every((letter) => row.some((g) => g.text === letter))),
    )
    .map((row) => {
      const runs: SizeRun[] = []
      for (const g of row) {
        const prev = runs.at(-1)
        const gap = prev ? (g.x - prev.x - prev.width) / g.height : Infinity
        if (
          prev &&
          gap > -0.05 &&
          gap < 0.65 &&
          Math.abs(g.y - prev.y) < g.height * 0.1 &&
          /^[0-9XSML]+$/.test(prev.text + g.text)
        ) {
          prev.text += g.text
          prev.width = g.x + g.width - prev.x
        } else runs.push({ ...g, height: g.height * 1.14 })
      }
      return runs
    })
}

export function strokeSizes(lines: SizeRun[][]) {
  const candidates = lines
    .map((line) => line.map((g) => g.text).join(' '))
    .filter((s) => /\bS\b.*\bM\b.*\bL\b/.test(s))
  return pdfSizes(candidates.join('\n'))
}
