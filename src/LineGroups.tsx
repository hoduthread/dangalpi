import { useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Minus,
  Plus,
  Repeat2,
  Scissors,
} from 'lucide-react'
import { tr } from './i18n'
import { canJoin, lineRows, sourceLines, splitLine, toggleBoundary } from './groupBands'
import { finalStitches, type Book, type Point, type Region } from './model'
import { editRowTask, occurrences, rowTasks } from './patternTasks'
import { partialRanges, validRepeat, type RepeatBlock } from './repeats'
import { PatternChart } from './PatternChart'
import { PdfRowTools } from './PdfRowTools'
import './lineGroups.css'

export type RowPick = {
  first?: number
  choose: (n: number) => void
  blocked?: (n: number) => boolean
  editor?: React.ReactNode
  summary?: string
  preview?: RepeatBlock
}
type Props = {
  book: Book
  r: Region
  change: (patch: Partial<Region>) => void
  range?: (blocks: RepeatBlock[]) => void
  chartPath?: 'fresh' | 'edit'
  beginRepeat?: (n: number) => void
  pick?: RowPick
  showGroups?: boolean
  current: number
  setCurrent: (n: number) => void
  sourceRowPicker?: React.RefObject<((row: number, y?: number) => void) | null>
}

const sign = (n: number) => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0')
const size = 16
export function LineGroups({
  book,
  r,
  change,
  pick,
  beginRepeat,
  range,
  chartPath,
  showGroups,
  current,
  setCurrent,
  sourceRowPicker,
}: Props) {
  const [piece, setPiece] = useState(0)
  const [detail, expand] = useState(false)
  const scopePanel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (detail) scopePanel.current?.scrollIntoView({ block: 'nearest' })
  }, [detail, current])
  const [printed, setPrinted] = useState(-1)
  const [grouping, toggle] = useState(!!showGroups)
  const [offset, go] = useState(() => Math.max(0, Math.floor((current - 1) / size)))
  const list = useRef<HTMLDivElement>(null)
  const chart = r.mode === 5
  const row = Math.min(r.rows, Math.max(chart ? 0 : 1, current))
  const part = r.parts?.length ? Math.min(piece, r.parts.length - 1) : undefined
  const page = Math.min(offset, Math.max(0, Math.ceil(r.rows / size) - 1))
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = 0
  }, [page])
  useLayoutEffect(() => {
    if (!sourceRowPicker || !validRepeat(r)) return
    sourceRowPicker.current = (n, y) => {
      let index = -1
      if (y !== undefined && lines.length) {
        index = lines.findIndex(([, end], i) => i === lines.length - 1 || y < (end + lines[i + 1][0]) / 2)
        n = numbers[index]
      }
      if (n < 1 || n > r.rows || pick?.blocked?.(n)) return
      select(n)
      setPrinted(index)
      if (!grouping) return
      requestAnimationFrame(() => {
        const el = list.current?.querySelector<HTMLElement>('[data-row="' + n + '"]')
        if (el && list.current) {
          const view = list.current
          const top = el.getBoundingClientRect().top - view.getBoundingClientRect().top
          if (top < 0 || top + el.offsetHeight > view.clientHeight) view.scrollTop += top
        }
      })
    }
    return () => {
      sourceRowPicker.current = null
    }
  })
  if (!Number.isInteger(r.rows) || r.rows < 1 || r.rows > 99999) return null
  const [, y, , h] = r.rect
  const lines: Point[] =
    !chart && !r.links && r.rows === 1 && !r.bands.length ? [[y, y + h]] : sourceLines(r)
  const groups = !!lines.length
  const numbers = lineRows(r, lines)
  const open = !chart && grouping && !pick
  const firstLine = numbers.indexOf(row)
  const focus = numbers[printed] === row ? printed : firstLine
  const ranges = partialRanges(r)
  const valid = validRepeat(r)
  const final = valid ? finalStitches(r) : null
  const active = rowTasks(r, row, part)
  const sum = (n: number) => rowTasks(r, n, part).reduce((v, t) => v + t.delta, 0)
  const move = (n: number) => {
    if (n !== row) setPrinted(-1)
    setCurrent(n)
    go(Math.max(0, Math.floor((n - 1) / size)))
    expand(false)
  }
  const select = (n: number) => {
    if (pick?.blocked?.(n)) return
    move(n)
    pick?.choose(n)
  }
  const step = (dir: number) => {
    if (groups && !pick) {
      move(numbers[focus + dir])
      setPrinted(focus + dir)
    } else move(row + dir)
  }
  const patch = (next: Partial<Region> | undefined, n: number) => {
    if (!next) return
    move(n)
    change(next)
  }
  const scope = active[0]?.pattern?.scope
  const scopes = r.mode === 3 ? ([undefined, 'first'] as const) : ([undefined, 'first', 'last'] as const)
  function adjust(n: number) {
    const val = sum(n)
    const tasks = rowTasks(r, n, part)
    const update = (d: number) => {
      move(n)
      change({ counters: editRowTask(r, n, part, val + d, tasks[0]?.pattern?.scope) })
    }
    return (
      <div className="sourceStep">
        <button type="button" aria-label={tr('{0}단 1코 줄임', n)} onClick={() => update(-1)}>
          <Minus size={14} />
        </button>
        <button
          type="button"
          className="sourceValue"
          aria-label={tr('원문 {0}단', n) + ' · ' + tr('{0}코', sign(val))}
          aria-expanded={row === n && detail}
          data-sign={Math.sign(val)}
          onClick={() => {
            setCurrent(n)
            expand(row === n ? !detail : true)
          }}
        >
          {sign(val)}
          {tasks.some((t) => t.pattern?.scope) && <i />}
        </button>
        <button type="button" aria-label={tr('{0}단 1코 늘림', n)} onClick={() => update(1)}>
          <Plus size={14} />
        </button>
      </div>
    )
  }
  const start = page * size + 1,
    end = Math.min(r.rows, start + size - 1)
  const entries = !open
    ? []
    : groups
      ? numbers.map((n, i) => ({ n, i })).filter(({ n }) => n >= start && n <= end)
      : Array.from({ length: end - start + 1 }, (_, j) => ({ n: start + j, i: start + j - 1 }))
  const extraTasks = r.counters.some((t) => !t.pattern && t.delta !== 0)
  const flatOnly = chart && !pick && !r.parts && final === null && !extraTasks
  const extra = detail && !pick && valid && row > 0 && (
    <div className="sourceScope" ref={scopePanel}>
      <b>
        {tr('원문 {0}단', row)} · {sign(sum(row))}
        {tr('코')}
      </b>
      {sum(row) !== 0 &&
        (r.mode === 3 || occurrences(r, row).times > 1) &&
        scopes.map((v, index) => (
          <button
            type="button"
            key={index}
            aria-pressed={scope === v}
            onClick={() => change({ counters: editRowTask(r, row, part, sum(row), v) })}
          >
            {tr(['매회', '첫 회만', '마지막만'][index])}
          </button>
        ))}
      <button type="button" onClick={() => expand(false)}>
        {tr('닫기')}
      </button>
    </div>
  )
  const prompt =
    pick?.summary ??
    (pick?.first ? tr('{0}단부터 어디까지 뜰까요?', pick.first) : tr('반복할 첫 단을 선택하세요'))
  return (
    <section className={flatOnly ? 'lineGroups flatOnly' : 'lineGroups'} aria-label={tr('도안에서 편집')}>
      <div className="sourceHeader">
        {pick ? (
          <strong role="status">{prompt}</strong>
        ) : (
          <>
            <b>{tr('코 증감')}</b>
            {r.parts && (
              <select
                aria-label={tr('부위별 코 수')}
                value={part}
                onChange={(e) => setPiece(+e.target.value)}
              >
                {r.parts.map((p, i) => (
                  <option key={i} value={i}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            {final !== null && (
              <strong aria-live="polite">
                {r.initial} → {final}
                {tr('코')}
              </strong>
            )}
          </>
        )}
      </div>
      {!pick && extraTasks && <small>{tr('아래 값은 기존 단별 작업에 더해져요.')}</small>}
      {!chart && !pick && (
        <button className="lineHeading" type="button" aria-expanded={open} onClick={() => toggle(!open)}>
          <Scissors size={15} />
          {groups ? tr('줄 합치기 · 나누기') : tr('원문 단 번호')}
          <b aria-live="polite">
            {groups ? tr('{0}줄 → {1}단', lines.length, r.rows) : tr('{0}단', r.rows)}
          </b>
          <ChevronDown size={15} />
        </button>
      )}
      {chart && (
        <PatternChart
          book={book}
          r={r}
          row={row || 1}
          select={select}
          pick={pick}
          change={change}
          range={range}
          pathMode={chartPath}
          enabled={!!sourceRowPicker}
        >
          <div className="chartRowEdit">
            <button
              type="button"
              aria-label={tr('미리보기 이전 단')}
              disabled={row <= 1}
              onClick={() => move(row - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="pcNumber">
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max={r.rows}
                aria-label={tr('원문 단 번호')}
                value={current === 0 ? '' : row}
                onChange={(e) => move(Math.min(r.rows, Math.max(0, Math.floor(+e.target.value))))}
                onBlur={() => {
                  if (!current) move(1)
                }}
              />
              <span>{tr('단')}</span>
            </span>
            <button
              type="button"
              aria-label={tr('미리보기 다음 단')}
              disabled={row >= r.rows}
              onClick={() => move(row + 1)}
            >
              <ChevronRight size={16} />
            </button>
            {pick ? (
              <button
                type="button"
                className="chartPick"
                disabled={!row || pick.blocked?.(row)}
                onClick={() => select(row)}
              >
                {tr('선택')}
              </button>
            ) : (
              row > 0 && (
                <>
                  <span className="pcDelta">{tr('코 증감')}</span>
                  {adjust(row)}
                </>
              )
            )}
          </div>
          {extra}
        </PatternChart>
      )}
      {!chart && sourceRowPicker && (
        <PdfRowTools
          r={r}
          preview={pick?.preview}
          lines={pick ? [] : lines}
          numbers={numbers}
          focus={focus}
          toggle={(i) => {
            patch(toggleBoundary(r, i), numbers[i])
            setPrinted(i)
          }}
        >
          {pick?.editor ?? (
            <div className="pdfToolLine">
              <div className="pdfStepRow">
                <button
                  type="button"
                  aria-label={tr('이전 줄')}
                  disabled={groups && !pick ? focus <= 0 : row <= 1}
                  onClick={() => step(-1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <strong aria-live="polite">{tr('{0}단', row)}</strong>
                <button
                  type="button"
                  aria-label={tr('다음 줄')}
                  disabled={groups && !pick ? focus >= lines.length - 1 : row >= r.rows}
                  onClick={() => step(1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              {pick ? (
                <>
                  <b className="pdfPickPrompt">{prompt}</b>
                  <button
                    type="button"
                    className="pdfJoin"
                    disabled={pick.blocked?.(row)}
                    onClick={() => select(row)}
                  >
                    {tr('선택')}
                  </button>
                </>
              ) : (
                <>
                  <span className="pdfStepTitle">{tr('코 증감')}</span>
                  {adjust(row)}
                  {beginRepeat && (
                    <button
                      type="button"
                      className="pdfJoin pdfAddLoop"
                      aria-label={tr('{0}단부터 부분 반복', row)}
                      title={tr('{0}단부터 부분 반복', row)}
                      onClick={() => beginRepeat(row)}
                    >
                      <Repeat2 size={15} />
                      <span>{tr('부분 반복')}</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {!pick && extra}
        </PdfRowTools>
      )}
      {!chart && !pick && !open && (
        <small className="pdfHint">{tr('도안에서 읽을 줄을 눌러 보세요.')}</small>
      )}
      {open && (
        <>
          <div className="printedLines" ref={list}>
            {entries.map(({ n, i }) => {
              const continued = groups && numbers[i - 1] === n
              const joined = groups && numbers[i + 1] === n
              const locked = !joined && !canJoin(r, n)
              const range = ranges.findIndex((b) => b.from <= n && n <= b.to)
              return (
                <div
                  key={i}
                  data-row={n}
                  className="printedLine"
                  data-grouped={continued || joined || undefined}
                  data-range={range >= 0 ? range % 2 : r.times > 1 && !ranges.length ? 0 : undefined}
                  data-chosen={row === n || undefined}
                >
                  <div className="sourceLine">
                    <button
                      type="button"
                      className="lineStrip"
                      aria-label={groups ? tr('원문 {0}번째 줄', i + 1) : tr('원문 {0}단', n)}
                      onClick={() => {
                        select(n)
                        setPrinted(i)
                      }}
                    >
                      <b>{continued ? <CornerDownRight size={15} /> : n}</b>
                      <span>{groups ? tr('원문 {0}번째 줄', i + 1) : tr('원문 {0}단', n)}</span>
                    </button>
                    {!continued && (
                      <span className="pdfChangeLabel">
                        {sign(sum(n))}
                        {tr('코')}
                      </span>
                    )}
                  </div>
                  {groups && (
                    <div className="boundaryTools">
                      {!joined && !continued && (
                        <button
                          type="button"
                          className="cutLine"
                          aria-label={tr('{0}번째 줄 반으로 나누기', i + 1)}
                          onClick={() => patch(splitLine(r, i), n)}
                        >
                          <Scissors size={13} />
                          {tr('반으로 나누기')}
                        </button>
                      )}
                      {i < lines.length - 1 && (
                        <button
                          type="button"
                          disabled={locked}
                          className="lineBoundary"
                          aria-label={
                            locked
                              ? tr('부분 반복 경계')
                              : joined
                                ? tr('{0}번째 줄 뒤에서 나누기', i + 1)
                                : tr('{0}번째 줄과 다음 줄 합치기', i + 1)
                          }
                          data-joined={joined || undefined}
                          onClick={() => patch(toggleBoundary(r, i), n)}
                        >
                          <span>
                            {locked ? tr('부분 반복 경계') : joined ? tr('나누기') : tr('합치기')}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {r.rows > size && (
            <div className="pcNav">
              <button type="button" aria-label={tr('이전')} disabled={!page} onClick={() => go(page - 1)}>
                <ChevronLeft size={16} />
              </button>
              <span>
                {start}–{end} / {r.rows}
              </span>
              <button
                type="button"
                aria-label={tr('다음')}
                disabled={end === r.rows}
                onClick={() => go(page + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}
      {!pick && !open && r.counters.some((t) => t.pattern && t.part === part) && (
        <div className="chartChanges">
          {[
            ...new Set(
              r.counters.flatMap((t) =>
                t.pattern && t.part === part && t.pattern.row <= r.rows ? [t.pattern.row] : [],
              ),
            ),
          ]
            .sort((a, b) => a - b)
            .map((n) => (
              <button type="button" key={n} aria-pressed={n === row} onClick={() => move(n)}>
                {tr('{0}단', n)} {sign(sum(n))}
              </button>
            ))}
        </div>
      )}
    </section>
  )
}
