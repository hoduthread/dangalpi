import type { Box } from './model.ts'
import { hasSizeList, type SizeChoice } from './patternSize.ts'

// All offsets are into the same normalized string used for positioning.
const number = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:-\d+(?:\.\d+)?)?`
const group = /(?:\([\s\d.,、/-]+\)|\[[\s\d.,、/-]+\])/.source
// Alternating values or a leading value followed by a list in brackets.
const series = new RegExp(String.raw`(?<![\d.,-])${number}(?:\s*${group}(?:\s*${number})?)+`, 'g')
const plainSeries =
  /(?<![\d.,-])\d+(?:\.\d+)?(?:(?:[ \t]+|[ \t]*-[ \t]*(?:\r?\n[ \t]*)?)\d+(?:\.\d+)?){3,}/g
const unit =
  /^(?:코|단|번|회|볼|타래|目|段|回|针|針|行|次|cm\b|mm\b|m\b|g\b|yds?\b|inches\b|["”″]|sts?\b|stitches\b|rows?\b|rounds?\b|times?\b|puntos?\b|veces\b)/i

export function sizeHits(text: string, choice: SizeChoice) {
  const hits: { start: number; value: string }[] = []
  if (!hasSizeList(choice) || choice.highlight === false) return hits
  const { labels, index } = choice
  for (const match of text.matchAll(series)) {
    const values = [...match[0].matchAll(new RegExp(number, 'g'))]
    if (values.length !== labels.length) continue
    const before = text.slice(Math.max(0, match.index! - 20), match.index).trimEnd()
    const after = text.slice(match.index! + match[0].length).trimStart()
    if (/\d\s*[(\[,.-]$/.test(before) || /^[(\[]\s*\d/.test(after)) continue
    // Two numbers alone can easily be a row number and a note.
    if (
      values.length === 2 &&
      !unit.test(after) &&
      !/[kp]$/i.test(before) &&
      !/(?:sizes?|사이즈|サイズ|尺码|尺寸|tallas?)\s*:?$/i.test(before)
    )
      continue
    const selected = values[index]
    hits.push({ start: match.index! + selected.index!, value: selected[0] })
  }
  // A full hyphenated size list following a stitch verb may omit the unit.
  // Only a trailing hyphen can carry a plain list across a line break.
  for (const match of text.matchAll(plainSeries)) {
    const values = [...match[0].matchAll(/\d+(?:\.\d+)?/g)]
    if (values.length !== labels.length) continue
    const before = text.slice(Math.max(0, match.index! - 20), match.index)
    const after = text.slice(match.index! + match[0].length).trimStart()
    const stitches =
      /\b(?:knit|purl|k|p)\s*$/i.test(before) &&
      match[0].split('-').length === labels.length &&
      /^(?:[,;.)]|$)/.test(after)
    if (!unit.test(after) && !stitches) continue
    if (/[\d[(,.-]\s*$/.test(before)) continue
    const selected = values[index]
    hits.push({ start: match.index! + selected.index!, value: selected[0] })
  }
  // Mark the label itself where the complete ordered list is printed.
  if (labels.some((s) => !/^[\p{L}\p{N}][\p{L}\p{N} /-]*$/u.test(s))) return hits
  const names = labels.map((s) => s.replace(/\s+/g, '\\s+'))
  const list = new RegExp(
    '(?<![a-zA-Z0-9])' +
      names.map((s, i) => (i === index ? '(' + s + ')' : s)).join('[\\s()[\\],、/·-]+') +
      '(?![a-zA-Z0-9])',
    'gd',
  )
  for (const match of text.matchAll(list)) {
    const start = match.indices![1][0]
    if (
      labels.every((s) => /^\d+$/.test(s)) &&
      (/^\d+\s*[)\]]/.test(match[0]) ||
        !/(?:sizes?|사이즈|サイズ|尺码|尺寸|tallas?)\s*:?\s*$/i.test(
          text.slice(Math.max(0, match.index! - 24), match.index),
        ))
    )
      continue
    if (!hits.some((hit) => hit.start === start)) hits.push({ start, value: match[1] })
  }
  return hits.sort((a, b) => a.start - b.start)
}

export type SizeRun = { text: string; x: number; y: number; width: number; height: number }

// Some PDFs emit a table as isolated text runs. Only follow a complete header
// in the selected size order, and stop at the first broken or misaligned row.
function tableCells(runs: SizeRun[], choice: SizeChoice): SizeRun[] {
  const { labels, index } = choice
  if (labels.length < 3 || !labels.some((label) => /\p{L}/u.test(label))) return []
  const lines: SizeRun[][] = []
  for (const run of runs) {
    const last = lines.at(-1)
    if (last && Math.abs(last[0].y - run.y) < run.height * 0.4) last.push(run)
    else lines.push([run])
  }
  const center = (cell: SizeRun) => cell.x + cell.width / 2
  const selected: SizeRun[] = []
  for (const [i, line] of lines.entries()) {
    if (line.length < labels.length) continue
    const header = line.slice(-labels.length)
    if (
      !header.every(
        (cell, k) =>
          cell.text.trim() === labels[k] &&
          (!k || cell.x - header[k - 1].x - header[k - 1].width > 3 * cell.height),
      )
    )
      continue
    let baseline = header[0].y
    const values: SizeRun[] = []
    for (let j = i + 1; j < lines.length; j++) {
      const cells = lines[j].slice(-labels.length)
      const dy = cells[0].y - baseline
      if (
        cells.length !== labels.length ||
        dy <= 0 ||
        dy > 2.5 * header[0].height ||
        !cells.every(
          (cell, k) =>
            /^\d+(?:[.,]\d+)?$/.test(cell.text.trim()) &&
            Math.abs(center(cell) - center(header[k])) < header[k].height * 0.7,
        )
      )
        break
      values.push(cells[index])
      baseline = cells[0].y
    }
    if (values.length >= 2) selected.push(header[index], ...values)
  }
  return selected
}

// Use measured advances rather than character counts for mixed Korean and Latin text.
export function markBoxes(runs: SizeRun[], choice: SizeChoice, measure: (s: string) => number): Box[] {
  if (!hasSizeList(choice) || choice.highlight === false) return []
  let text = ''
  const parts: (SizeRun & { start: number })[] = []
  for (const run of runs) {
    const s = run.text.normalize('NFKC').replace(/\0/g, ' ').replace(/[–—−]/g, '-')
    if (!s.trim()) continue
    const prev = parts.at(-1)
    if (prev) {
      const dy = (run.y - prev.y) / prev.height
      const gap = (run.x - prev.x - prev.width) / prev.height
      if (dy < -0.6 || dy > 2.4 || (dy < 0.6 && gap > 3)) text += '|'
      else if (dy > 0.6) text += '\n'
      else if (gap > 0.08 || !/[\d.]$/.test(text) || !/^[\d.]/.test(s)) text += ' '
    }
    parts.push({ ...run, text: s, start: text.length })
    text += s
  }
  const boxes: Box[] = []
  let i = 0
  for (const { start, value } of sizeHits(text, choice)) {
    while (parts[i + 1] && parts[i + 1].start <= start) i++
    for (let j = i; parts[j] && parts[j].start < start + value.length; j++) {
      const run = parts[j]
      const begin = Math.max(0, start - run.start)
      const end = Math.min(run.text.length, start + value.length - run.start)
      const scale = run.width / measure(run.text)
      if (!Number.isFinite(scale) || begin >= end) continue
      const a = measure(run.text.slice(0, begin)) * scale
      const b = measure(run.text.slice(0, end)) * scale
      const pad = run.height * 0.09
      boxes.push([run.x + a - pad, run.y - run.height * 0.91, b - a + pad * 2, run.height * 1.13])
    }
  }
  for (const cell of tableCells(parts, choice)) {
    const pad = cell.height * 0.09
    boxes.push([cell.x - pad, cell.y - cell.height * 0.91, cell.width + pad * 2, cell.height * 1.13])
  }
  return boxes
}
