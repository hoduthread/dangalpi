import { tr } from './i18n'
import { fontStyle, type AppFont } from './fonts'
import { metrics, type Metric, type Summary } from './recapData'
import { cardCredit, swatch } from './RecordCard'

export const designs = {
  knit: '기본형',
  photo: '포토형',
  cover: '배경형',
  print: '폴라로이드형',
  minimal: '미니멀형',
} as const
export type Design = keyof typeof designs
export const palettes = [
  {
    name: '솔잎',
    paper: '#fcf7e9',
    ink: '#203f37',
    accent: '#b74425',
    fill: '#376858',
    tint: '#e4ebdb',
    stitch: '#538373',
  },
  {
    name: '산딸기',
    paper: '#fff2ed',
    ink: '#55303b',
    accent: '#b33d49',
    fill: '#94455d',
    tint: '#f4ddd9',
    stitch: '#be7185',
  },
  {
    name: '바다',
    paper: '#eff6fc',
    ink: '#183f59',
    accent: '#295ab5',
    fill: '#346686',
    tint: '#d9e6f3',
    stitch: '#598bac',
  },
]
export const usesPhoto = (style: Design) => style === 'photo' || style === 'cover' || style === 'print'
export type Crop = { x: number; y: number; zoom: number }
export type Artwork = {
  data: Summary
  fields: Metric[]
  chart: boolean
  title: string
  titleFont: AppFont
  bodyFont: AppFont
  style: Design
  color: number
  photo?: ImageBitmap
  crop: Crop
  shade: number
}
export function photoBox({ style, chart }: Artwork) {
  if (style === 'cover') return { x: 0, y: 0, w: 1080, h: 1350 }
  const inset = style === 'print' ? 74 : 0
  return { x: inset, y: inset, w: 1080 - 2 * inset, h: (chart ? 420 : 680) - inset }
}
export function cropGeometry(art: Artwork) {
  const { w, h } = photoBox(art)
  const image = art.photo!
  const k = Math.max(w / image.width, h / image.height) * art.crop.zoom
  return { dx: Math.max(0, image.width * k - w), dy: Math.max(0, image.height * k - h) }
}

// The same cropped pixels determine both the automatic scrim and the exported image.
function drawPhoto(ctx: CanvasRenderingContext2D, art: Artwork) {
  const { x, y, w, h } = photoBox(art),
    { dx, dy } = cropGeometry(art)
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(art.photo!, x - dx * art.crop.x, y - dy * art.crop.y, w + dx, h + dy)
  ctx.restore()
}
function bright(canvas: HTMLCanvasElement) {
  const sample = document.createElement('canvas')
  sample.width = sample.height = 16
  const ctx = sample.getContext('2d')!
  ctx.drawImage(canvas, 0, 0, 16, 16)
  const pixels = ctx.getImageData(0, 0, 16, 16).data
  let sum = 0
  for (let i = 0; i < pixels.length; i += 4)
    sum += pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722
  return sum / 256 > 155
}

function yarn(c: CanvasRenderingContext2D, x: number, y: number, ink: string, paper: string) {
  c.save()
  c.translate(x, y)
  c.lineCap = 'round'
  c.lineWidth = 7
  c.strokeStyle = ink
  c.stroke(new Path2D('M 28 49 C 120 36 80 104 19 77 S -80 51 -120 77 M 0 -4 L 22 -99 M 4 -4 L 68 -80'))
  c.fillStyle = ink
  for (const [a, b, r] of [
    [22, -99, 10],
    [68, -80, 10],
    [0, 0, 65],
  ]) {
    c.beginPath()
    c.arc(a, b, r, 0, 2 * Math.PI)
    c.fill()
  }
  c.clip()
  c.strokeStyle = paper
  c.lineWidth = 5
  for (let i = -2; i <= 2; i++) {
    c.beginPath()
    c.moveTo(-86, -33 + i * 16)
    c.quadraticCurveTo(0, -58 + i * 16, 80, 39 + i * 16)
    c.stroke()
  }
  for (let i = 0; i < 4; i++) {
    c.beginPath()
    c.moveTo(-56 + i * 22, 80)
    c.quadraticCurveTo(-50 + i * 22, 26, 0 + i * 16, -11 + i * 10)
    c.stroke()
  }
  c.restore()
}

export function paint(canvas: HTMLCanvasElement, art: Artwork) {
  const { data, fields, chart, title, style, color, photo } = art
  const c = canvas.getContext('2d')!
  const cover = style === 'cover',
    print = style === 'print',
    strip = style === 'photo' || print
  const palette = palettes[color]
  let { ink, accent, fill, tint, paper } = palette
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  box(0, 0, 1080, 1350, 0, print ? palette.tint : paper)
  if (print) box(36, 36, 1008, 1278, 3, '#fffcf6')
  if (photo && usesPhoto(style)) drawPhoto(c, art)
  if (cover) {
    const light = bright(canvas)
    ink = light ? '#151916' : '#ffffff'
    paper = light ? '#ffffff' : '#101413'
    fill = accent = ink
    tint = ink + '32'
    c.globalAlpha = art.shade / 100
    box(0, 0, 1080, 1350, 0, light ? 'white' : 'black')
    // Give small labels a little extra contrast on patterned fabrics.
    c.globalAlpha = 0.23
    box(44, chart ? 296 : 315, 992, 924, 32, light ? 'white' : 'black')
    c.globalAlpha = 1
  }
  const text = (
    str: string,
    x: number,
    y: number,
    size: number,
    max: number,
    weight = 650,
    color = ink,
    align: CanvasTextAlign = 'center',
    face = art.bodyFont,
  ) => {
    c.fillStyle = color
    c.textAlign = align
    c.textBaseline = 'middle'
    const font =
      face === 'pretendard'
        ? weight + ' SIZEpx Pretendard, sans-serif'
        : '400 SIZEpx ' + fontStyle(face).fontFamily
    do {
      c.font = font.replace('SIZE', String(size))
      size -= 2
    } while (size > 27 && c.measureText(str).width > max)
    c.fillText(str, x, y, max)
  }
  const rule = (y: number) => {
    c.fillStyle = ink + '35'
    c.fillRect(78, y, 924, 2)
  }
  const top = strip ? (chart ? 420 : 680) : 0
  if (style === 'knit') {
    c.save()
    c.setLineDash([12, 13])
    c.strokeStyle = fill + '90'
    c.lineWidth = 3
    c.beginPath()
    c.roundRect(27, 27, 1026, 1296, 36)
    c.stroke()
    c.restore()
    yarn(c, 890, 174, accent, paper)
  }
  if (strip) {
    text(title, 540, top + 86, 72, 908, 790, ink, 'center', art.titleFont)
    text(data.date, 540, top + 157, 38, 908, 560, accent)
  } else {
    text(data.date, 80, 116, 42, style === 'knit' ? 675 : 908, 630, accent, 'left')
    text(title, 76, 220, 86, style === 'knit' ? 692 : 928, 810, ink, 'left', art.titleFont)
  }
  const graphTop = strip ? 632 : 323
  const graphBottom = strip ? 913 : 813
  if (chart && data.period === 'project') {
    // One stitch per local day from CO to FO, left to right, then top to bottom.
    const height = graphBottom - graphTop - 82
    // Balance the rows before sizing the stitches so the last line isn't a lone stitch.
    const lines = Math.max(1, Math.round(Math.sqrt((data.active.length * height) / 920)))
    const cols = Math.ceil(data.active.length / lines)
    const step = Math.min(920 / cols, height / lines, strip ? 82 : 114)
    const stitch = (x: number, y: number, size: number, worked: boolean) => {
      c.save()
      c.translate(x, y)
      c.scale(size, size)
      c.fillStyle = worked ? fill : tint
      c.strokeStyle = ink + '70'
      c.lineWidth = 0.032
      for (const side of [-1, 1]) {
        c.beginPath()
        c.ellipse(side * 0.182, 0, 0.118, 0.4, side * 0.42, 0, Math.PI * 2)
        c.fill()
        if (!worked) c.stroke()
      }
      c.restore()
    }
    data.active.forEach((worked, i) => {
      const row = Math.floor(i / cols)
      const rowLength = Math.min(cols, data.active.length - row * cols)
      const x = 540 + ((i % cols) + 0.5 - rowLength / 2) * step
      const y = graphTop + height / 2 + (row + 0.5 - lines / 2) * step
      stitch(x, y, step, worked)
    })
    const y = graphBottom - 28
    text(tr('하루 한 코'), 80, y, 34, 295, 700, accent, 'left')
    stitch(443, y, 40, true)
    text(tr('작업한 날'), 479, y, 31, 210, 560, ink, 'left')
    stitch(758, y, 40, false)
    text(tr('쉰 날'), 794, y, 31, 212, 560, ink, 'left')
  } else if (chart && data.period === 'month') {
    const lines = Math.ceil((data.series.length + data.offset) / 7)
    const gap = (graphBottom - graphTop) / (lines + 1)
    const step = 918 / 7
    data.weekLabels.forEach((label, i) =>
      text(label, 81 + step * (i + 0.5), graphTop + gap * 0.46, strip ? 26 : 32, step, 600, accent),
    )
    data.active.forEach((worked, i) => {
      const index = i + data.offset
      const x = 81 + ((index % 7) + 0.5) * step,
        y = graphTop + (1.5 + Math.floor(index / 7)) * gap
      if (worked)
        box(x - step * 0.45, y - gap * 0.438, step * 0.9, gap * 0.876, Math.min(15, gap * 0.24), fill)
      else if (!cover)
        box(x - step * 0.45, y - gap * 0.438, step * 0.9, gap * 0.876, Math.min(15, gap * 0.24), tint)
      text(String(i + 1), x, y, strip ? 27 : 35, 102, worked ? 780 : 510, worked ? paper : ink)
    })
  } else if (chart && data.period !== 'day' && data.period !== 'project') {
    const { series } = data
    const step = 920 / series.length
    const max = Math.max(...series, 1)
    const base = graphBottom - 51
    const height = base - graphTop - 92
    text(tr('뜬 단수'), 80, graphTop + 18, 32, 450, 630, ink, 'left')
    if (data.through) text(data.through, 1000, graphTop + 18, 30, 450, 550, ink, 'right')
    const barWidth = Math.min(146, step * 0.64)
    series.forEach((n, i) => {
      const x = 80 + (i + 0.5) * step,
        bar = Math.max(5, (height * n) / max)
      const color = n === max ? accent : fill
      box(x - barWidth / 2, base - bar, barWidth, bar, Math.min(12, bar / 2), n ? color : tint)
      if (n) text(String(n), x, base - bar - 26, 32, step - 4, 700, color)
      text(data.barLabels[i], x, base + 32, 31, step - 2, 560)
    })
  } else if (style === 'knit') {
    c.save()
    c.beginPath()
    c.roundRect(78, 327, 924, 460, 32)
    c.clip()
    c.translate(0, -98)
    swatch(c, [fill, paper, '#f6a070', palette.stitch, '#ffc966'])
    c.restore()
  }
  const start = strip ? 935 : chart || style === 'knit' ? 861 : 355
  const end = 1210
  rule(start - 12)
  const cols = fields.length === 1 ? 1 : fields.length <= 4 ? 2 : 3
  const lines = Math.ceil(fields.length / cols)
  const h = (end - start) / lines
  fields.forEach((field, i) => {
    const line = Math.floor(i / cols),
      n = Math.min(cols, fields.length - line * cols)
    const width = 920 / n
    const x = 80 + ((i % cols) + 0.5) * width,
      y = start + line * h
    const size = Math.min(h * 0.405, cols === 3 ? 67 : cols === 2 ? 96 : 132)
    const center = y + h * 0.5
    text(tr(metrics[field]), x, center - size * 0.61, Math.min(h * 0.227, 37), width - 24, 560, accent)
    text(data.values[field] ?? '—', x, center + size * 0.31, size, width - 30, 760)
    if (i % cols !== 0) box(x - width * 0.5, y + h * 0.2, 2, h * 0.6, 0, ink + '28')
    if (line > 0 && i % cols === 0) rule(y)
  })
  rule(end + 7)
  text(cardCredit, 540, 1263, 34, 600, 620, accent, 'center', 'pretendard')
}
