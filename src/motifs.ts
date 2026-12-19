import { validBox } from './links.ts'
import type { SavedPlace } from './model.ts'

// first is the one-based motif row to work at the beginning of this section.
// Progress is derived from the actual number of rows completed, never the
// displayed row label, the source line, or the pass of a partial repeat.
export type Motif = {
  name: string
  rows: number
  first: number
  chart?: SavedPlace
}

export function motifRow(m: Motif, done: number) {
  return 1 + ((done + m.first - 1) % m.rows)
}

export function validMotifs(value?: Motif[], pages = Infinity) {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.every(
        (m) =>
          m &&
          typeof m.name === 'string' &&
          m.name.trim().length > 0 &&
          m.name.length <= 60 &&
          Number.isInteger(m.rows) &&
          m.rows > 0 &&
          m.rows <= 99999 &&
          Number.isInteger(m.first) &&
          m.first > 0 &&
          m.first <= m.rows &&
          (m.chart === undefined ||
            (m.chart &&
              Number.isInteger(m.chart.page) &&
              m.chart.page >= 0 &&
              m.chart.page < pages &&
              validBox(m.chart.rect) &&
              (m.chart.name === undefined ||
                (typeof m.chart.name === 'string' && m.chart.name.length <= 60)))),
      ))
  )
}
