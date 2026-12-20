import { size, strandColors, type Swatch } from './profileSwatch'
import { cardCredit, palettes } from './CardExport'
import { getFont, type AppFont } from './fonts'
import { tr } from './i18n'
import { craftLabel, details, type Intro } from './profileData'

export const designs = ['니트 테두리', '뜨개 수첩', '체크 다이어리', '빈티지 실 라벨', '미니멀']
export const colors = [
  ...palettes,
  {
    name: '살구',
    paper: '#fff7e9',
    ink: '#563420',
    accent: '#994722',
    fill: '#ac582c',
    tint: '#f7e3c9',
    stitch: '#de8d54',
  },
  {
    name: '라일락',
    paper: '#faf5ff',
    ink: '#403050',
    accent: '#a33f64',
    fill: '#775594',
    tint: '#ece0f8',
    stitch: '#9b7bb9',
  },
  {
    name: '흑연',
    paper: '#faf9f5',
    ink: '#292c2d',
    accent: '#525051',
    fill: '#393f42',
    tint: '#e6e6e0',
    stitch: '#666b6c',
  },
]
export type ProfileArt = {
  intro: Intro
  font: AppFont
  design: number
  color: number
  photo?: ImageBitmap
  crop: { x: number; y: number; zoom: number }
  tags: string[]
  swatch: Swatch
}
type Ctx = CanvasRenderingContext2D
type Palette = (typeof colors)[number]
function rect(c: Ctx, x: number, y: number, w: number, h: number, color: string, r = 0) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}
function path(c: Ctx, d: string, fill: string, line = 0) {
  if (line) {
    c.lineWidth = line
    c.strokeStyle = fill
    c.stroke(new Path2D(d))
  } else {
    c.fillStyle = fill
    c.fill(new Path2D(d))
  }
}
function frame(c: Ctx, index: number, p: Palette) {
  const { paper, fill, ink, tint, stitch } = p
  rect(c, 0, 0, 1080, 1350, paper)
  c.save()
  if (index === 0) {
    const flower = [
      '...x.x...',
      'x..x.x..x',
      '.xx.x.xx.',
      '...xxx...',
      '..xxxxx..',
      '...xxx...',
      '.xx.x.xx.',
      'x..x.x..x',
      '...x.x...',
    ]
    for (const bottom of [false, true]) {
      c.save()
      if (bottom) {
        c.translate(0, 1350)
        c.scale(1, -1)
      }
      rect(c, 0, 0, 1080, 96, fill)
      for (let i = 0; i < 120; i++)
        for (let j = 0; j < 11; j++) {
          const x = i * 9 + 4.5,
            y = j * 8.4 + 2,
            k = i % 20
          const thread =
            j === 0 || j === 10
              ? '#ea9869'
              : flower[j - 1]?.[k - 1] === 'x' || Math.abs(k - 15) + Math.abs(j - 5) === 3
                ? paper
                : k === 15 && j === 5
                  ? '#ffbb78'
                  : stitch
          path(c, `M${x - 3} ${y}l3 6 3 -6`, thread, 2.9)
        }
      c.restore()
    }
  } else if (index === 1) {
    rect(c, 0, 0, 1080, 1350, fill)
    rect(c, 36, 26, 1012, 1298, paper, 32)
    for (let n = 0; n < 15; n++) {
      const y = 78 + n * 85
      rect(c, 53, y - 4, 31, 28, tint, 14)
      rect(c, 60, y, 20, 20, ink, 10)
      rect(c, 9, y + 3, 63, 13, '#dba065', 7)
    }
    for (let y = 96; y < 1270; y += 44) rect(c, 102, y, 900, 1, tint)
  } else if (index === 2) {
    c.globalAlpha = 0.18
    for (let i = 0; i < 1350; i += 58) {
      rect(c, 0, i, 1080, 29, fill)
      rect(c, i, 0, 29, 1350, fill)
    }
    c.globalAlpha = 1
    rect(c, 47, 55, 986, 1240, paper, 40)
    c.translate(540, 58)
    c.rotate(-0.045)
    c.globalAlpha = 0.78
    rect(c, -135, -24, 270, 52, stitch, 2)
    for (let i = -120; i < 120; i += 22) path(c, `M${i} 26l16 -48`, tint, 5)
  } else if (index === 3) {
    for (const m of [26, 42, 64]) {
      c.beginPath()
      c.roundRect(m, m, 1080 - 2 * m, 1350 - 2 * m, 72)
      c.lineWidth = m === 42 ? 9 : 3
      c.strokeStyle = fill
      c.stroke()
    }
    for (let x = 120; x < 970; x += 28) for (const y of [87, 1263]) rect(c, x, y, 7, 7, fill, 4)
  } else {
    rect(c, 100, 88, 880, 5, ink)
    rect(c, 100, 1258, 880, 5, ink)
  }
  c.restore()
}
// A live swatch on a wooden needle. Every V is one cell of the editor.
function drawSwatch(c: Ctx, work: Swatch, base: string) {
  const threads = strandColors(work, base),
    ground = threads[0]
  c.save()
  c.translate(807, 345)
  c.rotate(-0.061)
  const step = 16,
    row = 13,
    half = (step * size) / 2,
    top = -105
  // Let the loose ends curl clear of the chart.
  const tail = 'M-130 108 C-164 114 -175 58 -148 69 C-126 81 -192 110 -160 135'
  const running = 'M125 -109 C190 -109 138 -54 165 -45 Q194 -37 180 2'
  for (const yarn of [tail, running]) {
    path(c, yarn, ground, 7)
    path(c, yarn, '#ffffff38', 2)
  }
  c.save()
  c.shadowColor = '#39240938'
  c.shadowOffsetY = 5
  c.shadowBlur = 10
  rect(c, -half, top, 2 * half, row * size, ground, 9)
  c.restore()
  rect(c, -half, top, 2 * half, row * size, '#1e111074', 9)
  const wood = c.createLinearGradient(0, -122, 0, -102)
  wood.addColorStop(0, '#8b4620')
  wood.addColorStop(0.36, '#ffdb93')
  wood.addColorStop(1, '#a45529')
  c.fillStyle = wood
  c.fill(new Path2D('M-177 -120 H151 L190 -112 L151 -104 H-177 Z'))
  c.beginPath()
  c.arc(-176, -112, 14, 0, Math.PI * 2)
  c.fill()
  rect(c, -184, -119, 11, 5, '#fff1c2', 4)
  // Rounded, overlapping halves with a darker groove and a fine twisted strand.
  const stitch = new Path2D('M-5 -5 Q-5 1 0 7 Q5 1 5 -5')
  const glint = new Path2D('M-6 -5 Q-6 0 -2 5 M4 -5 Q4 1 0 4')
  const twist = new Path2D('M-8 -1 L-2 -4 M-6 4 L-1 1 M2 -4 L8 -1 M1 1 L6 4')
  for (let y = size - 1; y >= 0; y--)
    for (let x = 0; x < size; x++) {
      const thread = threads[work.cells[y * size + x]]
      c.save()
      c.translate((x - (size - 1) / 2) * step, top + row * (y + 0.5))
      if (!y) {
        path(c, 'M-5 -4 Q-8 -24 0 -25 Q8 -24 5 -4', ground, 7)
        path(c, 'M-6 -8 Q-7 -24 0 -24', '#ffffff52', 2)
      }
      for (const [p, color, width] of [
        [stitch, '#23181355', 10],
        [stitch, thread, 8.3],
        [glint, '#ffffff3a', 2.4],
        [twist, '#44261826', 1.25],
      ] as const) {
        c.strokeStyle = color
        c.lineWidth = width
        c.stroke(p)
      }
      c.restore()
    }
  for (let i = 0; i < size; i++) {
    c.save()
    c.translate(i * step - half + 8, 120)
    path(c, 'M-8 -3 Q-2 4 9 -2', ground, 9)
    path(c, 'M-7 -5 Q0 1 8 -4', '#ffffff50', 2)
    c.restore()
  }
  c.restore()
}
const marks = {
  extra: 'M0 -19L6 -6L19 -5L10 5L12 17L0 11L-12 17L-10 5L-19 -5L-6 -6Z',
  yarn: 'M-17 0 A17 17 0 1 0 17 0 A17 17 0 1 0 -17 0 M-14 8 Q-6 -7 11 -12 M-7 15 Q0 0 16 -5 M1 17 Q6 6 17 3 M-16 -5 L-7 -2 M-10 -13 L0 -8 M12 12 Q19 18 24 12',
  needle: 'M-13 -17 L13 17 M13 -17 L-13 17 M-18 -13 L-9 -20 M9 -20 L18 -13',
  favorite: 'M0 17C-42 -12 -8 -24 0 -9 C8 -24 42 -12 0 17Z',
  technique: 'M-18 0L0 -18L18 0L0 18Z M-6 0L0 -6L6 0L0 6Z',
  current: 'M-6 -16 Q0 -7 6 -16 L20 -8 L13 2 L10 0 L10 16 H-10 V0 L-13 2 L-20 -8Z',
}

export function renderProfile(c: Ctx, art: ProfileArt) {
  const { intro: d, color, design, photo, crop, tags } = art,
    p = colors[color]
  const { ink, fill, tint, accent } = p
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.textBaseline = 'middle'
  frame(c, design, p)
  const face = getFont(art.font).family
  const cardFont = (size: number) =>
    art.font !== 'pretendard'
      ? '400 ' + size + 'px "' + face + '", Pretendard,sans-serif'
      : '730 ' + size + 'px Pretendard,sans-serif'
  function label(
    str: string,
    x: number,
    y: number,
    size: number,
    width: number,
    shade = ink,
    center = false,
    custom = false,
  ) {
    c.font = custom ? cardFont(size) : '730 ' + size + 'px Pretendard,sans-serif'
    c.textAlign = center ? 'center' : 'left'
    c.fillStyle = shade
    c.fillText(str, x, y, width)
  }
  function dashed(y: number) {
    c.save()
    c.setLineDash([8, 10])
    path(c, 'M111 ' + y + 'H969', tint, 5)
    c.restore()
  }
  c.letterSpacing = '6px'
  label('KNITTING PROFILE', 540, 163, 32, 595, fill, true)
  c.letterSpacing = '0px'
  for (const x of [272, 808]) {
    c.save()
    c.translate(x, 163)
    c.scale(0.75, 0.75)
    path(c, marks.favorite, accent)
    c.restore()
  }
  const rows = (Object.keys(details) as (keyof typeof details)[]).filter((k) => d[k].trim())
  const badges = d.crafts.map(craftLabel)
  const name = d.name.trim()
  const year = d.year.trim()
  const handle = d.handle.trim().replace(/^@+/, '')
  const headerHeight = (name ? 102 : 0) + (handle ? 55 : 0) + (year ? 55 : 0) + (badges.length ? 80 : 0)
  const compact = rows.length <= 1 || !headerHeight
  const bottom = tags.length ? 1094 : 1194
  const bio = d.bio.trim()
  const rowEnd = bottom - (bio ? 135 : 0)
  const rowHeight = Math.min(110, (rowEnd - 527) / Math.max(1, rows.length))
  const rowTop = rowEnd - rowHeight * rows.length
  const reserved = headerHeight ? headerHeight + 56 : 0
  const cy = compact ? (rowTop + 200 - reserved) / 2 : (rowTop + 180) / 2
  const scale = compact ? Math.min(2.25, (cy - 204) / 158) : 1
  c.save()
  c.translate(compact ? 540 : 807, cy)
  c.scale(scale, scale)
  c.translate(-807, -345)
  if (photo) {
    rect(c, 665, 203, 284, 284, tint, 74)
    c.beginPath()
    c.roundRect(674, 212, 266, 266, 66)
    c.clip()
    const s = (266 / Math.min(photo.width, photo.height)) * crop.zoom
    const w = photo.width * s,
      h = photo.height * s
    c.imageSmoothingQuality = 'high'
    c.drawImage(photo, 674 - (w - 266) * crop.x, 212 - (h - 266) * crop.y, w, h)
  } else drawSwatch(c, art.swatch, p.fill)
  c.restore()
  const hx = compact ? 540 : 116,
    hw = compact ? 828 : 470
  let y = compact ? rowTop - headerHeight - 32 : (rowTop + 200 - headerHeight) / 2
  if (name) {
    label(name, hx, y + 49, 88, hw, ink, compact, true)
    y += 102
  }
  if (handle) {
    label('@' + handle, hx, y + 26, 40, hw, fill, compact)
    y += 55
  }
  if (year) {
    label(tr('{0}년부터', year), hx, y + 26, 39, hw, accent, compact)
    y += 55
  }
  if (badges.length) {
    // Measure each translation at its actual weight, including fallback CJK fonts.
    // Adjust pill padding instead of horizontally squeezing text with fillText(maxWidth).
    let size = 40
    c.font = cardFont(size)
    while (
      size > 24 &&
      badges.reduce((sum, text) => sum + c.measureText(text).width + 32, 0) + 14 * (badges.length - 1) > hw
    ) {
      c.font = cardFont(--size)
    }
    const widths = badges.map((text) => c.measureText(text).width)
    const gap = 14
    const content = widths.reduce((total, w) => total + w, 0) + gap * (badges.length - 1)
    const padding = Math.min(52, (hw - content) / badges.length)
    let x = compact ? hx - (content + padding * badges.length) / 2 : hx
    c.textAlign = 'center'
    badges.forEach((text, i) => {
      const w = widths[i] + padding
      rect(c, x, y + 12, w, 64, tint, 32)
      c.fillStyle = ink
      c.fillText(text, x + w / 2, y + 44)
      x += w + gap
    })
  }
  if (rows.length) dashed(rowTop)
  rows.forEach((k, i) => {
    const y = rowTop + (i + 0.5) * rowHeight
    c.save()
    c.translate(143, y)
    path(c, marks[k], fill, 3.7)
    c.restore()
    label(tr(details[k]), 190, y + 1, 35, 246, fill)
    label(d[k].trim(), 464, y + 1, 46, 505, ink, false, true)
    if (i < rows.length - 1) dashed(y + rowHeight / 2)
  })
  if (bio) {
    rect(c, 102, bottom - 124, 876, 118, tint, 26)
    const tokens = Array.from(bio)
    const parts =
      tokens.length > 22
        ? [
            tokens.slice(0, Math.ceil(tokens.length / 2)).join(''),
            tokens.slice(Math.ceil(tokens.length / 2)).join(''),
          ]
        : [bio]
    parts.forEach((s, i) =>
      label(
        s.trim(),
        540,
        bottom - 64 + (i - (parts.length - 1) * 0.5) * 48,
        parts.length > 1 ? 38 : 46,
        804,
        ink,
        true,
        true,
      ),
    )
  }
  if (tags.length) {
    const w = Math.min(274, 832 / tags.length)
    tags.forEach((k, i) => {
      const x = 540 + (i - (tags.length - 1) / 2) * (w + 16)
      rect(c, x - w / 2, 1120, w, 69, fill, 36)
      label('#' + tr(k), x, 1155, 32, w - 38, p.paper, true, true)
    })
  }
  label(cardCredit, 540, 1219, 26, 570, fill, true)
}
