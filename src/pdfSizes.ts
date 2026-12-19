import { validSize } from './patternSize.ts'

export type SizeList = { page: number; labels: string[] }

const heading =
  /^(?:[・◆●▸★#*]\s*)?(?:사이즈|サイズ|尺码|尺寸|tallas?\b|sizes?\b|s\s*i\s*z\s*i\s*n\s*g\b)\s*:?\s*/i
const alpha = /^(?:X{1,5}[SL]|[SML]|SM|ML|[1-9]\d?X[SL]?)$/
const age =
  /^(?:newborn|baby|toddler|child|teen|adult|\d{1,2}(?:-\d{1,2})?\s*(?:mo|mos|months?|yrs?|years?))$/i
const between = /^[\s()[\],、/·-]+/

function readList(value: string, titled: boolean) {
  if (/^[,、/·-]|[,、/·-]$/.test(value)) return
  const labels: string[] = []
  const brackets: string[] = []
  let rest = value
  while (rest) {
    const gap = rest.match(between)?.[0] ?? ''
    if (!gap && labels.length) return
    for (const c of gap) {
      if (c === '(' || c === '[') brackets.push(c)
      if (c === ')' && brackets.pop() !== '(') return
      if (c === ']' && brackets.pop() !== '[') return
    }
    rest = rest.slice(gap.length)
    if (!rest) break
    const label = rest.match(
      /^(?:(?:child\/)?adult\s+[a-z0-9]+|\d{1,2}(?:-\d{1,2})?\s*(?:months?|mos?|yrs?|years?)\b|[a-z0-9]+)/i,
    )?.[0]
    if (!label) return
    const code = label.replace(/^(?:child\/)?adult\s+/i, '')
    if (!alpha.test(code) && !(titled && (age.test(label) || /^\d{1,3}$/.test(label)))) return
    labels.push(label)
    if (labels.length > 40) return
    rest = rest.slice(label.length)
  }
  if (brackets.length || labels.length < (titled ? 2 : 3)) return
  if (!validSize({ labels, index: 0 })) return
  return labels
}

// Only consider complete size lists. Never number a suffix after a wrapped
// or unrecognized prefix, or turn measurements and repeat counts into sizes.
export function pdfSizes(text: string): string[] | undefined {
  const lines = text
    .normalize('NFKC')
    .replace(/\0/g, '')
    .replace(/[–—−]/g, '-')
    .split(/\r?\n/)
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
  const explicit: string[][] = []
  const plain: string[][] = []
  for (let i = 0; i < lines.length; i++) {
    const titled = heading.test(lines[i])
    let value = lines[i].replace(heading, '')
    if (titled && !value && lines[i + 1] && !heading.test(lines[i + 1])) value = lines[++i]
    if (!value || value.length > 600) continue
    if (!titled && i && /[,(、[]$/.test(lines[i - 1])) continue
    // A list split across lines can include both child and adult sizes.
    const start = i
    while (
      i - start < 5 &&
      lines[i + 1] &&
      !heading.test(lines[i + 1]) &&
      (/[,(、[]$/.test(value) ||
        /^[,、]/.test(lines[i + 1]) ||
        (value.match(/[([]/g)?.length ?? 0) > (value.match(/[)\]]/g)?.length ?? 0))
    ) {
      value += ' ' + lines[++i]
    }
    // A sample annotation is not another size. Keep all unknown suffixes
    // manual rather than silently accepting a truncated list.
    const sample = value.match(
      /\s*[/|·,;]\s*(?:샘플\s*사이즈|착용\s*사이즈|sample\s*size|size\s*shown|着用サイズ|サンプルサイズ|样衣尺码|talla\s+de\s+muestra)\s*[:\-]?\s*([a-z0-9]+)\s*\.?$/i,
    )
    if (sample) value = value.slice(0, sample.index)
    const list = readList(
      value
        .split(/\.\s|。/)[0]
        .replace(/\.$/, '')
        .trim(),
      titled,
    )
    if (list && (!sample || list.includes(sample[1]))) (titled ? explicit : plain).push(list)
  }
  const options = explicit.length ? explicit : plain
  const [first] = options
  if (!first) return
  return options.every((group) => group.join('|') === first.join('|')) ? first : undefined
}
