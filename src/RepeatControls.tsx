import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Grid2X2,
  Pencil,
  Repeat2,
  X,
} from 'lucide-react'
import { tr } from './i18n'
import { setRepeats, type Region } from './model'
import {
  blockLength,
  hasPartial,
  partialRanges,
  repeatPlan,
  repeatSegments,
  repeatStep,
  validRepeat,
  type RepeatBlock,
  type RepeatSpec,
} from './repeats'
import { Icon, Stepper } from './ui'
import './repeats.css'

const rowLabel = (from: number, to: number) => tr('{0}단', from === to ? from : from + '~' + to)
const presets = [2, 3, 5]
const gridSize = 20

type RepeatMode = 'once' | 'all' | 'part'

export function RepeatTotal({ spec, pending }: { spec: RepeatSpec; pending: boolean }) {
  const { blocks, total } = repeatPlan(spec)
  const valid = validRepeat(spec)
  const first = blocks[0]
  let detail = ''
  if (blocks.length > 1) detail = tr('반복 {0}개', blocks.length)
  else if (first && first.last === undefined)
    detail = rowLabel(first.from, first.to) + ' × ' + first.times + tr('회')
  else if (!first && spec.times > 1 && spec.links?.last === undefined)
    detail = tr('{0}단', spec.rows) + ' × ' + spec.times + tr('회')
  return (
    <div className="repeatTotal" aria-live="polite">
      {valid && !pending && detail && <small>{detail}</small>}
      <strong>
        {pending ? tr('설정 중') : valid ? tr('총') + ' ' + total + tr('단') : tr('단수 확인')}
      </strong>
    </div>
  )
}

function RowEndpoint({
  label,
  rows,
  value,
  change,
}: {
  label: string
  rows: number
  value: number
  change: (n: number) => void
}) {
  // Avoid creating thousands of options for long patterns.
  if (rows > 300)
    return (
      <input
        type="number"
        min={1}
        max={rows}
        inputMode="numeric"
        aria-label={label}
        placeholder={tr('선택')}
        value={value || ''}
        onChange={(e) => change(+e.target.value)}
      />
    )
  return (
    <select aria-label={label} value={value} onChange={(e) => change(+e.target.value)}>
      <option value={0} disabled>
        {tr('선택')}
      </option>
      {Array.from({ length: rows }, (_, i) => (
        <option key={i} value={i + 1}>
          {tr('{0}단', i + 1)}
        </option>
      ))}
      {value > rows && (
        <option value={value} disabled>
          {tr('{0}단', value)}
        </option>
      )}
    </select>
  )
}

export function RepeatSettings({
  r,
  change,
  perRow,
  showRepeats,
  pending,
  seek,
}: {
  r: Region
  change: (patch: Partial<Region>) => void
  perRow: boolean
  showRepeats?: boolean
  pending: (value: boolean) => void
  seek: (n?: number) => void
}) {
  const blocks = partialRanges(r)
  const [mode, select] = useState<RepeatMode>(() =>
    blocks.length || showRepeats ? 'part' : r.times > 1 ? 'all' : 'once',
  )
  const [grid, showGrid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<RepeatBlock>({ from: 0, to: 0, times: 2 })
  // Remember both alternatives only for this edit. Commit just the active plan.
  const whole = useRef<{ times: number; last?: number }>({ times: 2 })
  const ranges = useRef<RepeatBlock[]>([])
  const partial = mode === 'part'
  const multiple = blocks.length > 1
  const picker = partial && (grid || multiple)
  const block = blocks[0] ?? draft
  const needsCount = mode === 'all' && r.times < 2
  const waiting = partial ? !blocks.length || (picker && busy) : needsCount
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    pending(waiting)
    return () => pending(false)
  }, [waiting, pending])

  function apply(next: RepeatBlock[], times = 1, last?: number) {
    const base = setRepeats(r, times, perRow)
    seek(undefined)
    change({
      ...base,
      mode: next.length && r.mode !== 5 ? 2 : base.mode,
      links: base.links && { ...base.links, last },
      repeatRange: undefined,
      repeatRanges: next.length ? next : undefined,
    })
  }
  function choose(next: RepeatMode) {
    if (next === mode) return
    if (!blocks.length && r.times >= 2) whole.current = { times: r.times, last: r.links?.last }
    if (partial) ranges.current = blocks
    select(next)
    showGrid(false)
    if (next === 'all') apply([], whole.current.times, whole.current.last)
    else apply(next === 'part' ? ranges.current : [])
    if (next !== 'once') requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'nearest' }))
  }
  function update(patch: Partial<RepeatBlock>) {
    const next = { ...block, ...patch }
    if (next.last !== undefined && (next.last < next.from || next.last > next.to)) next.last = undefined
    setDraft(next)
    apply(next.from && next.to ? [next] : [])
  }
  const short = block.last !== undefined && block.last < block.to
  return (
    <div className="repeatSettings" ref={panel}>
      <div className="repeatModes" role="group" aria-label={tr('반복 방식')}>
        {(['once', 'all', 'part'] as const).map((v, i) => (
          <button
            type="button"
            key={v}
            aria-pressed={v === mode}
            disabled={v === 'part' && r.rows < 2 && !partial}
            onClick={() => choose(v)}
          >
            {v === mode && <Check size={14} aria-hidden />}
            {tr(['한 번만', '전체 반복', '부분 반복'][i])}
          </button>
        ))}
      </div>
      {partial && !picker && (
        <div className="spread repeatRangeFields">
          <span>{tr('반복할 구간')}</span>
          <div>
            <RowEndpoint
              label={tr('반복 시작 단')}
              rows={r.rows}
              value={block.from}
              change={(from) => update({ from })}
            />
            <span>~</span>
            <RowEndpoint
              label={tr('반복 끝 단')}
              rows={r.rows}
              value={block.to}
              change={(to) => update({ to })}
            />
          </div>
        </div>
      )}
      {mode !== 'once' && !picker && (
        <div className="spread repeatPasses">
          <span>
            {tr('반복 횟수')}
            <small>{tr('첫 번째 포함')}</small>
          </span>
          <Stepper
            label={tr('반복 횟수')}
            value={partial ? block.times : r.times}
            min={2}
            change={(times) => (partial ? update({ times }) : apply([], times, r.links?.last))}
          />
        </div>
      )}
      {needsCount && (
        <small role="alert" className="danger">
          {tr('전체 반복은 2회부터예요.')}
        </small>
      )}
      {mode === 'all' && r.links && (
        <div className="spread repeatPasses">
          <span>{tr('마지막 반복은 몇 단까지?')}</span>
          <Stepper
            label={tr('마지막 반복 단수')}
            value={r.links.last ?? r.rows}
            max={r.rows}
            change={(n) => change({ links: { ...r.links!, last: n === r.rows ? undefined : n } })}
          />
        </div>
      )}
      {partial && !picker && short && (
        <small>
          {tr('마지막 반복 단수')} · {rowLabel(block.from, block.last!)}
        </small>
      )}
      {partial && !multiple && (
        <button
          type="button"
          className="repeatGridSwitch"
          aria-expanded={picker}
          onClick={() => showGrid(!grid)}
        >
          <Grid2X2 size={15} />
          {tr(picker ? '간단히 설정' : '여러 구간 설정')}
        </button>
      )}
      {picker && (
        <RepeatPicker
          key={r.rows}
          spec={r}
          pending={setBusy}
          linked={!!r.links}
          change={(next) => {
            if (!next.length) {
              select('once')
              ranges.current = []
              setDraft({ from: 0, to: 0, times: 2 })
            }
            showGrid(!!next.length)
            apply(next)
          }}
        />
      )}
    </div>
  )
}

function Pages({ page, pages, go }: { page: number; pages: number; go: (n: number) => void }) {
  if (pages <= 1) return null
  return (
    <div className="repeatPages">
      <Icon label={tr('이전')} icon={ChevronLeft} disabled={!page} onClick={() => go(page - 1)} />
      <span>
        {page + 1} / {pages}
      </span>
      <Icon
        label={tr('다음')}
        icon={ChevronRight}
        disabled={page + 1 >= pages}
        onClick={() => go(page + 1)}
      />
    </div>
  )
}

// Render just a page of passes, even for a very long pattern.
function ExpandedOrder({ spec }: { spec: RepeatSpec }) {
  const [page, go] = useState(0)
  const { total } = repeatPlan(spec)
  const size = 60
  const pages = Math.ceil(total / size)
  const current = Math.min(page, pages - 1)
  const start = current * size
  const groups: { rows: number[]; tone?: number }[] = []
  let offset = 0,
    tone = 0
  for (const b of repeatSegments(spec)) {
    const width = b.to - b.from + 1
    const end = offset + blockLength(b)
    for (let n = Math.max(start, offset); n < Math.min(start + size, end); n++) {
      const i = (n - offset) % width
      if (i === 0 || n === start) groups.push({ rows: [], tone: b.times > 1 ? tone % 2 : undefined })
      groups.at(-1)!.rows.push(b.from + i)
    }
    if (end >= start + size) break
    if (b.times > 1) tone++
    offset = end
  }
  return (
    <details className="expandedOrder">
      <summary>{tr('한 단씩 펼쳐보기')}</summary>
      <div className="passList">
        {groups.map((g, i) => (
          <span key={i} data-repeat={g.tone}>
            {g.rows.join(' ')}
          </span>
        ))}
      </div>
      <Pages page={current} pages={pages} go={go} />
    </details>
  )
}

export function RepeatToggle({
  open,
  toggle,
  count,
}: {
  open: boolean
  toggle: () => void
  count: number
}) {
  return (
    <button
      className="repeatToggle"
      aria-expanded={open}
      aria-label={tr('부분 반복 설정')}
      onClick={toggle}
    >
      <Repeat2 size={16} />
      {tr('부분 반복')}
      {count > 0 && <span aria-label={tr('반복 {0}개', count)}>{count}</span>}
      <ChevronDown size={16} />
    </button>
  )
}

export function RepeatPicker({
  spec,
  change,
  pending,
  linked = false,
}: {
  spec: RepeatSpec
  change: (blocks: RepeatBlock[]) => void
  pending: (value: boolean) => void
  linked?: boolean
}) {
  const blocks = partialRanges(spec)
  const grid = useRef<HTMLDivElement>(null)
  const choices = useRef<HTMLDivElement>(null)
  const [first, start] = useState<number>()
  const [selection, pick] = useState<RepeatBlock>()
  const [custom, enter] = useState(false)
  const [offset, go] = useState(0)
  const rows = Number.isInteger(spec.rows) && spec.rows > 0 && spec.rows <= 99999 ? spec.rows : 0
  const pages = Math.ceil(rows / gridSize)
  const page = Math.min(offset, Math.max(0, pages - 1))
  const existing = selection && blocks.find((b) => b.from === selection.from)
  const valid = validRepeat(spec)
  const { total } = repeatPlan(spec)
  const busy = !!first || !!selection
  useEffect(() => {
    pending(busy)
    return () => pending(false)
  }, [busy, pending])

  useLayoutEffect(() => {
    if (selection) choices.current?.scrollIntoView({ block: 'nearest' })
    else if (grid.current) {
      const tools = grid.current.closest('.editorFields')?.querySelector('.repeatGridSwitch, .linkRepeats')
      tools?.scrollIntoView({ block: 'start' })
      grid.current.scrollIntoView({ block: 'nearest' })
    }
  }, [selection?.from, selection?.to, custom])

  if (!blocks.length && rows < 2)
    return <small className="repeatMinimum">{tr('두 단 이상이면 일부 단만 반복할 수 있어요.')}</small>
  function cancel() {
    start(undefined)
    pick(undefined)
    enter(false)
  }
  function edit(b: RepeatBlock) {
    start(undefined)
    pick(b)
    enter(!!b.times && (!presets.includes(b.times) || b.last !== undefined))
    go(Math.floor((b.to - 1) / gridSize))
  }
  function select(n: number, block?: RepeatBlock) {
    if (first) {
      edit({ from: Math.min(first, n), to: Math.max(first, n), times: 0 })
    } else if (block) edit(block)
    else {
      cancel()
      start(n)
    }
  }
  function save(times: number) {
    if (!selection) return
    const next = blocks.filter((b) => b.from !== selection.from)
    if (times) next.push({ ...selection, times })
    change(next.sort((a, b) => a.from - b.from))
    cancel()
  }
  const full = blocks.reduce((n, b) => n + b.to - b.from + 1, 0) === rows
  const header = selection
    ? tr('{0}을 몇 번 뜰까요?', rowLabel(selection.from, selection.to))
    : first
      ? tr('{0}단부터 어디까지 뜰까요?', first)
      : full
        ? tr('수정할 반복을 선택하세요')
        : tr('반복할 첫 단을 선택하세요')
  const lastValid =
    selection?.last === undefined ||
    (Number.isInteger(selection.last) && selection.last >= selection.from && selection.last <= selection.to)
  const canApply =
    selection &&
    lastValid &&
    Number.isInteger(selection.times) &&
    selection.times >= 2 &&
    selection.times <= 99999
  const indices = new Map(blocks.map((b, i) => [b.from, i]))
  const pieces = valid ? repeatSegments(spec) : blocks
  return (
    <div className="repeatPanel repeatPicker">
      <div className="spread repeatHint">
        <b aria-live="polite">{header}</b>
        {busy && <button onClick={cancel}>{tr('선택 취소')}</button>}
      </div>
      {!blocks.length && spec.times > 1 && <small>{tr('부분 반복을 정하면 전체 반복을 대신해요.')}</small>}
      <div className="repeatGrid" ref={grid} role="group" aria-label={tr('부분 반복 설정')}>
        {Array.from({ length: Math.min(gridSize, rows - page * gridSize) }, (_, i) => {
          const n = page * gridSize + i + 1
          const index = blocks.findIndex((b) => b.from <= n && n <= b.to)
          const b = blocks[index]
          const active = selection ? n >= selection.from && n <= selection.to : first === n
          const blocked =
            !!first && blocks.some((b) => b.from <= Math.max(n, first) && b.to >= Math.min(n, first))
          return (
            <button
              key={n}
              aria-label={tr('{0}단', n)}
              aria-pressed={active}
              disabled={blocked}
              data-long={n >= 1000 ? '' : undefined}
              data-repeat={b ? index % 2 : undefined}
              data-join={b && n > b.from && i % 5 !== 0 ? '' : undefined}
              aria-description={b ? rowLabel(b.from, b.to) + ' × ' + b.times : undefined}
              onClick={() => select(n, b)}
            >
              {n < 100 ? tr('{0}단', n) : n}
              {n === first ? <em>{tr('시작')}</em> : b && n === b.to ? <em>×{b.times}</em> : null}
            </button>
          )
        })}
      </div>
      <Pages page={page} pages={pages} go={go} />
      {selection && (
        <div className="repeatChoice" ref={choices}>
          <b>{tr('총 횟수')}</b> <small>{tr('첫 번째 포함')}</small>
          <div className="repeatPresets">
            {presets.map((n) => (
              <button
                key={n}
                disabled={!lastValid}
                aria-pressed={!custom && selection.times === n}
                onClick={() => save(n)}
              >
                {n}
                {tr('회')}
              </button>
            ))}
            <button
              aria-pressed={custom}
              onClick={() => {
                enter(true)
                if (!selection.times) pick({ ...selection, times: 4 })
              }}
            >
              {tr('직접')}
            </button>
          </div>
          {custom && linked && selection.to > selection.from && (
            <div className="spread shortPass">
              <span>{tr('마지막 반복은 몇 단까지?')}</span>
              <Stepper
                label={tr('마지막 반복 단수')}
                value={selection.last ?? selection.to}
                min={selection.from}
                max={selection.to}
                change={(n) => pick({ ...selection, last: n === selection.to ? undefined : n })}
              />
            </div>
          )}
          {custom && (
            <div className="row customPasses">
              <Stepper
                label={tr('총 횟수')}
                min={2}
                value={selection.times}
                change={(times) => pick({ ...selection, times })}
              />
              <button className="primary" disabled={!canApply} onClick={() => save(selection.times)}>
                {tr('적용')}
              </button>
            </div>
          )}
          {existing && (
            <button className="removeRepeat" onClick={() => save(0)}>
              {tr('반복 해제')}
            </button>
          )}
        </div>
      )}
      <div className="spread repeatHeading">
        <b>{tr('뜨는 순서')}</b>
        <strong aria-live="polite">{valid ? tr('총') + ' ' + total + tr('단') : tr('단수 확인')}</strong>
      </div>
      <div className="repeatList">
        {pieces.map((b) => {
          const idx = indices.get(b.from) ?? -1
          const short = b.last !== undefined && b.last < b.to
          const label = rowLabel(b.from, b.to)
          const info = (
            <>
              <b>{label}</b>
              <span>{b.times === 1 ? tr('한 번') : tr('총') + ' ' + b.times + tr('회')}</span>
              <strong>
                {blockLength(b)}
                {tr('단')}
              </strong>
            </>
          )
          return idx < 0 ? (
            <div className="repeatPiece" key={b.from}>
              {info}
            </div>
          ) : (
            <div key={b.from}>
              <button
                className="repeatPiece"
                data-repeat={idx % 2}
                onClick={() => edit(b)}
                aria-label={label + ' ' + tr('반복') + ' ' + tr('수정')}
              >
                {info}
                <Pencil size={16} />
              </button>
              {short && (
                <small>
                  {tr('마지막 반복 단수')} · {rowLabel(b.from, b.last!)}
                </small>
              )}
            </div>
          )
        })}
      </div>
      {valid && <ExpandedOrder spec={spec} />}
    </div>
  )
}

export function OrderPreview({
  spec,
  at,
  select,
  side,
}: {
  spec: RepeatSpec
  at?: number
  select: (n?: number) => void
  side: string
}) {
  if (!validRepeat(spec) || (!hasPartial(spec) && spec.times <= 1)) return null
  const { total } = repeatPlan(spec)
  if (at === undefined)
    return (
      <button className="openOrder" onClick={() => select(0)}>
        <Eye size={16} />
        {tr('진행 미리보기')}
      </button>
    )
  const current = Math.min(at, total - 1)
  const step = repeatStep(spec, current)
  return (
    <div className="orderPreview">
      <div className="spread">
        <b aria-live="polite">
          {tr('구간')} {current + 1} / {total} · {tr('원문 {0}단', step.source)}
          {side && ' · ' + side}
        </b>
        <Icon label={tr('미리보기 닫기')} icon={X} onClick={() => select()} />
      </div>
      <div className="row">
        <Icon
          label={tr('미리보기 이전 단')}
          icon={ChevronLeft}
          disabled={!current}
          onClick={() => select(current - 1)}
        />
        <input
          type="range"
          autoFocus
          aria-label={tr('미리보기 단수')}
          min={1}
          max={total}
          value={current + 1}
          onChange={(e) => select(+e.target.value - 1)}
        />
        <Icon
          label={tr('미리보기 다음 단')}
          icon={ChevronRight}
          disabled={current === total - 1}
          onClick={() => select(current + 1)}
        />
      </div>
      <small>
        {step.pass
          ? tr('반복') + ' ' + step.pass + ' / ' + step.times + tr('회')
          : step.phase === 'before'
            ? tr('반복 전')
            : step.phase === 'between'
              ? tr('반복 사이')
              : tr('반복 후')}{' '}
        · {tr('진행 기록은 바뀌지 않아요.')}
      </small>
    </div>
  )
}
