// One entry per stitch, top to bottom just as displayed on the card.
// 0 follows the card colour until the user chooses a different ground yarn.
export const size = 17
export const motifs = ['눈꽃', '엘크', '하트', '튤립', '직접 그리기']
export const yarns = (base: string) => [base, '#fff5da', '#f9bd58', '#eb7161', '#86c6e8']
export type Swatch = { cells: number[]; colors: Record<number, string> }
function chart(rows: string[]) {
  const pad = (size - rows.length) / 2
  return Array.from(
    { length: size * size },
    (_, i) => Number(rows[Math.floor(i / size) - pad]?.[i % size]) || 0,
  )
}
export const patterns = [
  chart([
    '........1........',
    '.2....1.1.1....2.',
    '..1....111....1..',
    '...1....1....1...',
    '....11..1..11....',
    '....111.1.111....',
    '.1...1111111...1.',
    '..1...11.11...1..',
    '1111111.2.1111111',
    '..1...11.11...1..',
    '.1...1111111...1.',
    '....111.1.111....',
    '....11..1..11....',
    '...1....1....1...',
    '..1....111....1..',
    '.2....1.1.1....2.',
    '........1........',
  ]),
  chart([
    '....2....2.......',
    '.2..2..2.2....1..',
    '..222..222...111.',
    '....22.22.....1..',
    '.....222.........',
    '...1.111..1......',
    '....111111.......',
    '..111.111........',
    '.31111111........',
    '......11111111.1.',
    '......1111111111.',
    '......111111111..',
    '.....11111..111..',
    '....11.11...1.1..',
    '....1..1...1...1.',
    '...1...1...1...1.',
    '...11..11..11..11',
  ]),
  chart([
    '...1111...1111...',
    '..133331.133331..',
    '.133333313333331.',
    '.133113333333331.',
    '.133133333333331.',
    '.133333333333331.',
    '..1333333333331..',
    '...13333333331...',
    '....133333331....',
    '.....1333331.....',
    '......13331......',
    '.......131.......',
    '........1........',
  ]),
  chart([
    '....3...3...3....',
    '....33.333.33....',
    '....333333333....',
    '.2..333333333..2.',
    '....333333333....',
    '.....3333333.....',
    '......33333......',
    '........1........',
    '..11....1.....1..',
    '...111..1...111..',
    '...1111.1..1111..',
    '....11111.1111...',
    '......111111.....',
    '........11.......',
    '........1........',
  ]),
  chart([]),
]
export const initialSwatch: Swatch = { cells: patterns[0], colors: {} }
export function strandColors(swatch: Swatch, base: string) {
  return yarns(base).map((color, i) => swatch.colors[i] ?? color)
}

// Interpolate between pointer samples so a quick swipe cannot skip a stitch.
export function stitchLine(cells: number[], from: number, to: number, yarn: number) {
  const x = from % size,
    y = Math.floor(from / size)
  const dx = (to % size) - x,
    dy = Math.floor(to / size) - y
  const steps = Math.max(1, Math.abs(dx), Math.abs(dy))
  for (let i = 0; i <= steps; i++) {
    cells[Math.round(y + (dy * i) / steps) * size + Math.round(x + (dx * i) / steps)] = yarn
  }
}
