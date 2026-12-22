import type { Book, Point } from './model.ts'
import { rowPosition, curvedPosition } from './rowEdges.ts'

// Clockwise, in normalized coordinates after EXIF orientation and the user's quarter turns.
export type Scan = { corners: Point[]; turn: number; light: number; sharp: number }
export const originalScan = (): Scan => ({
  corners: [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  turn: 0,
  light: 0,
  sharp: 0,
})
const bound = (v: number, max: number) => Math.min(max, Math.max(0, v))
export function validCorners(points: Point[]) {
  if (
    !Array.isArray(points) ||
    points.length !== 4 ||
    !points.every(
      (p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
    )
  )
    return false
  // Positive cross products keep handles from crossing or collapsing onto an edge.
  return points.every(([x, y], i) => {
    const [u, v] = points[(i + 1) % 4],
      [a, b] = points[(i + 2) % 4]
    return (u - x) * (b - y) - (v - y) * (a - x) >= 0.0064 && Math.hypot(u - x, v - y) >= 0.06
  })
}
export function validScans(scans: Record<number, Scan>, pages: number) {
  return (
    !!scans &&
    typeof scans === 'object' &&
    !Array.isArray(scans) &&
    Object.entries(scans).every(
      ([key, s]) =>
        /^(0|[1-9]\d*)$/.test(key) &&
        Number(key) < pages &&
        !!s &&
        validCorners(s.corners) &&
        [0, 1, 2, 3].includes(s.turn) &&
        [s.light, s.sharp].every((v) => Number.isInteger(v) && v >= 0 && v <= 100),
    )
  )
}
export function rotateScan(scan: Scan): Scan {
  const corners = scan.corners.map(([x, y]): Point => [1 - y, x])
  corners.unshift(corners.pop()!)
  return { ...scan, turn: (scan.turn + 1) % 4, corners }
}
export function sameFrame(a: Scan, b: Scan) {
  return (
    a.turn === b.turn && a.corners.every((p, i) => p.every((v, j) => Math.abs(v - b.corners[i][j]) < 1e-9))
  )
}
export function needsCopy(b: Book, s: Scan) {
  const page = b.page
  const here = (item: { page: number } | undefined) => item?.page === page
  return (
    !sameFrame(b.scans?.[page] ?? originalScan(), s) &&
    !!(
      b.ink[page]?.length ||
      b.stickies?.some(here) ||
      here(b.readingLine) ||
      here(b.pin) ||
      b.otherPins?.some(here) ||
      here(b.reference) ||
      b.otherReferences?.some(here) ||
      b.portals?.some((link) => here(link.from) || here(link.to)) ||
      b.regions.some((r) => here(r) || here(r.links?.partner))
    )
  )
}
export function setScan(b: Book, s: Scan) {
  if (!s.light && !s.sharp && sameFrame(s, originalScan())) {
    if (b.scans) {
      delete b.scans[b.page]
      if (!Object.keys(b.scans).length) delete b.scans
    }
  } else (b.scans ??= {})[b.page] = s
}

// Inverse projective mapping: each destination pixel samples the original once.
// The homogeneous denominator accounts for convergence of opposite page edges.
export function projection(points: Point[], w: number, h: number) {
  const [a, b, c, d] = points
  const dx = b[0] - c[0],
    ex = d[0] - c[0],
    dy = b[1] - c[1],
    ey = d[1] - c[1]
  const sx = a[0] - b[0] + c[0] - d[0],
    sy = a[1] - b[1] + c[1] - d[1]
  const det = dx * ey - ex * dy
  const g = (sx * ey - ex * sy) / det,
    k = (dx * sy - sx * dy) / det
  const edge = (p: Point, q: Point) => Math.hypot((p[0] - q[0]) * w, (p[1] - q[1]) * h)
  const width = Math.max(edge(a, b), edge(d, c)),
    height = Math.max(edge(a, d), edge(b, c))
  const scale = Math.min(1, Math.max(w, h) / Math.max(width, height), Math.sqrt((w * h) / (width * height)))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    g,
    k,
    ax: a[0] * w,
    ay: a[1] * h,
    bx: ((1 + g) * b[0] - a[0]) * w,
    by: ((1 + g) * b[1] - a[1]) * h,
    dx: ((1 + k) * d[0] - a[0]) * w,
    dy: ((1 + k) * d[1] - a[1]) * h,
  }
}

export async function rectify(
  src: ImageData,
  points: Point[],
  signal?: AbortSignal,
  edges?: number[],
  curves?: number[][],
) {
  const { width: w, height: h, data: s } = src
  const m = projection(points, w, h)
  const out = new ImageData(m.width, m.height)
  const stride = w * 4
  for (let y = 0, i = 0; y < m.height; y++) {
    if (y % 256 === 0 && y && m.width * m.height > 2000000) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      signal?.throwIfAborted()
    }
    const row = rowPosition((y + 0.5) / m.height, edges)
    for (let x = 0; x < m.width; x++, i += 4) {
      const u = (x + 0.5) / m.width,
        v = curves ? curvedPosition(u, row, curves) : row,
        z = 1 + m.g * u + m.k * v
      const px = bound((m.ax + m.bx * u + m.dx * v) / z - 0.5, w - 1)
      const py = bound((m.ay + m.by * u + m.dy * v) / z - 0.5, h - 1)
      const ix = Math.floor(px),
        iy = Math.floor(py),
        fx = px - ix,
        fy = py - iy
      const a = iy * stride + ix * 4,
        b = a + (ix < w - 1 ? 4 : 0),
        dy = iy < h - 1 ? stride : 0
      for (let c = 0; c < 3; c++)
        out.data[i + c] =
          (s[a + c] * (1 - fx) + s[b + c] * fx) * (1 - fy) +
          (s[a + dy + c] * (1 - fx) + s[b + dy + c] * fx) * fy
      out.data[i + 3] = 255
    }
  }
  return out
}

// Estimate paper from a bright percentile, so dark grid lines don't lift nearby ink.
// Interpolate between tiles and sharpen luminance only, retaining colourwork cues.
export async function tone(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  light: number,
  sharp: number,
  signal?: AbortSignal,
) {
  const side = Math.max(16, Math.round(Math.max(w, h) / 28))
  const cols = Math.ceil(w / side),
    rows = Math.ceil(h / side)
  const paper = new Float32Array(cols * rows),
    hist = new Uint32Array(256)
  const luma = (i: number) => (data[i] + 2 * data[i + 1] + data[i + 2]) >> 2
  if (light)
    for (let y = 0; y < h; y += side)
      for (let x = 0; x < w; x += side) {
        const right = Math.min(w, x + side),
          bottom = Math.min(h, y + side)
        hist.fill(0)
        for (let j = y; j < bottom; j++) for (let i = x; i < right; i++) hist[luma((j * w + i) * 4)]++
        let n = (right - x) * (bottom - y) * 0.85,
          level = 0
        while (level < 255 && (n -= hist[level]) > 0) level++
        paper[(y / side) * cols + x / side] = Math.max(110, level)
      }
  const prev = new Uint8Array(w)
  for (let y = 0, i = 0; y < h; y++) {
    if (y && y % 256 === 0 && w * h > 2000000) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      signal?.throwIfAborted()
    }
    const gy = bound((y + 0.5) / side - 0.5, rows - 1),
      row = Math.floor(gy),
      fy = gy - row
    const top = row * cols,
      bot = Math.min(rows - 1, row + 1) * cols
    let left = 0
    for (let x = 0; x < w; x++, i += 4) {
      const lum = luma(i)
      const gx = bound((x + 0.5) / side - 0.5, cols - 1),
        a = Math.floor(gx),
        b = Math.min(cols - 1, a + 1),
        fx = gx - a
      const bg = light
        ? ((1 - fx) * paper[top + a] + fx * paper[top + b]) * (1 - fy) +
          ((1 - fx) * paper[bot + a] + fx * paper[bot + b]) * fy
        : 255
      const mean =
        ((x ? left : lum) +
          (y ? prev[x] : lum) +
          (x < w - 1 ? luma(i + 4) : lum) +
          (y < h - 1 ? luma(i + w * 4) : lum)) /
        4
      const edge = (lum - mean) * sharp * 0.014
      const gain = light ? (260 / bg - 1) * light * 0.01 : 0
      const lift = lum * gain + edge - (bg - lum) * 0.003 * sharp
      for (let c = 0; c < 3; c++) data[i + c] += lift
      prev[x] = left = lum
    }
  }
}

export function drawSource(canvas: HTMLCanvasElement, im: HTMLImageElement, turn: number, limit: number) {
  const ratio = Math.min(1, limit / Math.max(im.naturalWidth, im.naturalHeight))
  const w = Math.max(1, Math.round(im.naturalWidth * ratio)),
    h = Math.max(1, Math.round(im.naturalHeight * ratio))
  canvas.width = turn % 2 ? h : w
  canvas.height = turn % 2 ? w : h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((turn * Math.PI) / 2)
  ctx.drawImage(im, -w / 2, -h / 2, w, h)
  ctx.restore()
}
export async function applyScan(canvas: HTMLCanvasElement, scan: Scan, signal?: AbortSignal) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const output = sameFrame({ ...scan, turn: 0 }, originalScan())
    ? img
    : await rectify(img, scan.corners, signal)
  signal?.throwIfAborted()
  if (scan.light || scan.sharp)
    await tone(output.data, output.width, output.height, scan.light, scan.sharp, signal)
  if (canvas.width !== output.width || canvas.height !== output.height) {
    canvas.width = output.width
    canvas.height = output.height
  }
  ctx.putImageData(output, 0, 0)
}
