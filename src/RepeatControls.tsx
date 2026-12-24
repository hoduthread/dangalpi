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
import { repeatLabel, setRepeats, type Region } from './model'
import {
  blockLength,
  outerTimes,
  orderBlocks,
  fitsRange,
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
import type { RowPick } from './LineGroups'
type RenderRows = (
  pick?: RowPick,
  begin?: (row: number) => void,
  range?: (blocks: RepeatBlock[]) => void,
) => React.ReactNode
import './repeats.css'

const rowLabel = (from: number, to: number) => tr('{0}단', from === to ? from : from + '~' + to)
const formula = ({ from, to, times }: RepeatBlock) =>
  '(' + tr('{0}단', from) + (from === to ? '' : ' ~ ' + tr('{0}단', to)) + ') × ' + times + tr('회')
const presets = [2, 3, 5]
const gridSize = 20

type RepeatMode = 'once' | 'all' | 'part'

export function RepeatTotal({ spec, pending }: { spec: RepeatSpec; pending: boolean }) {
  const { blocks, total, root, valid } = repeatPlan(spec)
  const first = blocks[0]
  let detail = ''
  if (blocks.length && root.times > 1 && root.last === undefined)
    detail = tr('한 바퀴 {0}단', root.width) + ' × ' + root.times + tr('회')
  else if (blocks.length > 1) detail = tr('반복 {0}개', blocks.length)
  else if (first && first.last === undefined)
    detail = rowLabel(first.from, first.to) + ' × ' + first.times + tr('회')
  else if (!first && spec.times > 1 && spec.links?.last === undefined)
    detail = tr('{0}단', spec.rows) + ' × ' + spec.times + tr('회')
  return (
    <div className="repeatTotal" aria-live="polite">
      {valid && !pending && detail && <small>{detail}</small>}
      <strong>
        {pending
          ? tr('설정 중')
          : valid
            ? spec.mode === 3
              ? tr('한 바퀴 {0}단', total)
              : tr('총') + ' ' + total + tr('단')
            : tr('단수 확인')}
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
  goalControls,
  renderRows,
  r,
  change,
  perRow,
  showRepeats,
  pending,
  seek,
}: {
  goalControls: {
    switchTo: (goal: number, repeatAll?: boolean) => void
    fields: React.ReactNode
    summary?: React.ReactNode
    target?: number
  }
  r: Region
  change: (patch: Partial<Region>) => void
  perRow: boolean
  showRepeats?: boolean
  pending: (value: boolean) => void
  seek: (n?: number) => void
  renderRows: RenderRows
}) {
  const blocks = partialRanges(r)
  const [mode, select] = useState<RepeatMode>(() =>
    blocks.length || showRepeats ? 'part' : r.mode === 5 && r.times > 1 ? 'all' : 'once',
  )
  const [grid, showGrid] = useState(false)
  const [quick, setQuick] = useState<{
    range: RepeatBlock
    anchor: number
    replace?: boolean
    panel?: boolean
  }>()
  const [busy, setBusy] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [first, setFirst] = useState<number>()
  const [draft, setDraft] = useState<RepeatBlock>({ from: 0, to: 0, times: 2 })
  // Remember both alternatives only for this edit. Commit just the active plan.
  const whole = useRef<{ times: number; last?: number }>({ times: 2 })
  const ranges = useRef<RepeatBlock[]>([])
  const length = r.mode === 3
  const written = r.mode !== 5 || !!(r.repeatRanges && r.times > 1)
  const passes = outerTimes(r)
  const [folded, fold] = useState(false)
  const [wholeOn, setWholeOn] = useState(() => passes > 1)
  const partial = mode === 'part'
  const multiple = blocks.length > 1
  const picker = !quick && partial && (grid || multiple)
  const block = blocks[0] ?? draft
  const needsCount = (written ? wholeOn : mode === 'all') && passes < 2
  const onPage = partial && !picker && (choosing || !blocks.length)
  const waiting = !!quick || needsCount || (partial && (!blocks.length || (picker ? busy : choosing)))
  const panel = useRef<HTMLDivElement>(null)
  function resetChoice() {
    setChoosing(false)
    setFirst(undefined)
    setQuick(undefined)
  }
  function pickRow(n: number) {
    if (!first || first > r.rows) {
      setFirst(n)
      return
    }
    update({ from: Math.min(first, n), to: Math.max(first, n) })
  }
  useLayoutEffect(() => {
    resetChoice()
    setDraft({ from: 0, to: 0, times: 2 })
    ranges.current = []
    whole.current = { times: 2 }
  }, [r.rows])
  useLayoutEffect(() => {
    pending(waiting)
    return () => pending(false)
  }, [waiting, pending])

  function apply(
    next: RepeatBlock[],
    times = written ? passes : 1,
    last = written && !r.repeatRange ? r.links?.last : undefined,
  ) {
    const base = setRepeats(r, times, perRow)
    seek(undefined)
    change({
      ...base,
      mode: length ? 3 : next.length && r.mode !== 5 ? 2 : base.mode,
      links: base.links && { ...base.links, last: times > 1 ? last : undefined },
      repeatRange: undefined,
      repeatRanges: next.length ? next : undefined,
    })
  }
  function choose(next: RepeatMode) {
    if (written) {
      if (next !== 'part') {
        const on = next === 'all'
        if (wholeOn === on) return
        if (passes >= 2) whole.current = { times: passes, last: r.repeatRange ? undefined : r.links?.last }
        setWholeOn(on)
        apply(blocks, on ? whole.current.times : 1, on ? whole.current.last : undefined)
        return
      }
      if (partial && blocks.length) {
        if (choosing || busy) return
        fold(!folded)
        return
      }
      resetChoice()
      fold(false)
      showGrid(false)
      if (!partial && r.mode !== 5)
        setQuick({ range: { from: 0, to: 0, times: 2 }, anchor: 0, panel: true })
      select(partial ? 'once' : 'part')
      if (partial && !blocks.length) setDraft({ from: 0, to: 0, times: 2 })
      return
    }
    if (next === mode) return
    resetChoice()
    if (!blocks.length && r.times >= 2) whole.current = { times: r.times, last: r.links?.last }
    if (partial) ranges.current = blocks
    select(next)
    showGrid(false)
    if (next === 'all') apply([], whole.current.times, whole.current.last)
    else apply(next === 'part' ? ranges.current : [])
    if (next !== 'once')
      requestAnimationFrame(() =>
        panel.current?.querySelector('.repeatModes')?.scrollIntoView({ block: 'start' }),
      )
  }
  function update(patch: Partial<RepeatBlock>) {
    if (patch.from || patch.to) resetChoice()
    const next = { ...block, ...patch }
    if (next.last !== undefined && (next.last < next.from || next.last > next.to)) next.last = undefined
    if (r.mode !== 5 && next.from === 1 && next.to === r.rows && !next.last) {
      setQuick({ range: next, anchor: 1, replace: true, panel: true })
      return
    }
    setDraft(next)
    apply(next.from && next.to ? [next] : [])
  }
  function begin(n: number) {
    seek(undefined)
    setQuick({ range: { from: n, to: n, times: 2 }, anchor: n })
  }
  const incomplete = quick && (!quick.range.from || !quick.range.to)
  const full = quick && quick.range.from === 1 && quick.range.to === r.rows
  const currentFull = blocks.find((b) => b.from === 1 && b.to === r.rows && !b.last)
  const other = blocks.filter((b) => b !== currentFull)
  const goalText = length
    ? goalControls.target
      ? tr('{0}cm까지 반복', goalControls.target)
      : tr('원하는 길이까지')
    : wholeOn
      ? '× ' + passes + tr('회')
      : tr('한 번만')
  const remaining = quick?.replace ? blocks.slice(1) : blocks
  const next = full
    ? remaining.filter((b) => b !== currentFull)
    : quick
      ? [...remaining, quick.range].sort(orderBlocks)
      : blocks
  const nextTimes = full && !length ? quick.range.times : passes
  const plan =
    quick &&
    repeatPlan({
      rows: r.rows,
      times: nextTimes,
      repeatRanges: next.length ? next : undefined,
      links: r.repeatRange || nextTimes === 1 ? undefined : r.links,
    })
  const overlap = quick && !incomplete && !full && !fitsRange(remaining, quick.range.from, quick.range.to)
  function commitQuick() {
    if (!quick || !plan?.valid || overlap) return
    apply(next, nextTimes)
    setWholeOn(nextTimes > 1)
    resetChoice()
    setDraft({ from: 0, to: 0, times: 2 })
    select(next.length ? 'part' : 'once')
    showGrid(next.length > 1)
    fold(next.length === 1)
  }
  function cancelQuick() {
    resetChoice()
    if (!blocks.length) select('once')
  }
  const quickEditor = quick && plan && (
    <div className="repeatDraft" role="group" aria-label={tr('부분 반복 설정')}>
      <div className="quickFormula">
        <span className="quickBounds">
          (
          <RowEndpoint
            rows={r.rows}
            label={tr('반복 시작 단')}
            value={quick.range.from}
            change={(from) => setQuick({ ...quick, anchor: from, range: { ...quick.range, from } })}
          />
          ~
          <RowEndpoint
            rows={r.rows}
            label={tr('반복 끝 단')}
            value={quick.range.to}
            change={(to) => setQuick({ ...quick, range: { ...quick.range, to } })}
          />
          )
        </span>
        {full && length ? (
          <strong>{goalText}</strong>
        ) : (
          <span className="quickCount">
            ×
            <Stepper
              label={tr('반복 횟수')}
              value={quick.range.times}
              min={2}
              change={(times) => setQuick({ ...quick, range: { ...quick.range, times } })}
            />
            {tr('회')}
          </span>
        )}
      </div>
      <div className="quickActions">
        <small aria-live="polite">
          {incomplete
            ? tr(quick.anchor ? '끝 단을 선택하세요' : '반복할 첫 단을 선택하세요')
            : full
              ? tr('구간 전체를 선택했어요.')
              : overlap
                ? tr('기존 반복과 일부만 겹칠 수 없어요.')
                : !plan.valid
                  ? tr('단수 확인')
                  : tr('한 바퀴 {0}단', plan.root.width)}
        </small>
        <button type="button" onClick={cancelQuick}>
          {tr('취소')}
        </button>
        <button type="button" className="primary" disabled={!plan.valid || !!overlap} onClick={commitQuick}>
          {tr(full ? (length ? '길이 목표 사용' : '전체 반복으로 적용') : '적용')}
        </button>
      </div>
    </div>
  )
  useLayoutEffect(() => {
    if (quick?.panel) panel.current?.querySelector('.repeatDraft')?.scrollIntoView({ block: 'nearest' })
  }, [quick?.panel])
  const quickPick: RowPick | undefined = quick && {
    first: quick.anchor || undefined,
    summary: incomplete ? undefined : full ? tr('구간 전체를 선택했어요.') : formula(quick.range),
    editor: quick.panel ? undefined : quickEditor,
    preview: plan?.valid && !overlap && !full ? quick.range : undefined,
    choose: (n) =>
      setQuick(
        !quick.anchor
          ? { ...quick, anchor: n, range: { ...quick.range, from: n } }
          : {
              ...quick,
              range: { ...quick.range, from: Math.min(n, quick.anchor), to: Math.max(n, quick.anchor) },
            },
      ),
  }
  function chartRange(next: RepeatBlock[]) {
    resetChoice()
    fold(false)
    const all = outerTimes(r)
    setWholeOn(all > 1)
    select('part')
    showGrid(next.length > 1)
    ranges.current = next
    setDraft(next[0])
    apply(next, all)
  }
  const short = block.last !== undefined && block.last < block.to
  return (
    <div className="repeatSettings" ref={panel}>
      {written ? (
        <>
          <div className="cycleHeader">
            <div className="goalLabel" data-once={(!length && !wholeOn && !partial) || undefined}>
              <b>{tr('구간 목표')}</b>
              <span>
                {tr('전체 {0}', rowLabel(1, r.rows))} · {goalText}
              </span>
            </div>
            <div className="repeatModes outerModes" role="group" aria-label={tr('반복 방식')}>
              {(['once', 'all', 'length'] as const).map((v, i) => {
                if (v === 'length' && r.mode === 5) return null
                const active = length ? v === 'length' : v === (wholeOn ? 'all' : 'once')
                return (
                  <button
                    type="button"
                    key={v}
                    aria-pressed={active}
                    disabled={!!quick}
                    onClick={() => {
                      if (active) return
                      if (v === 'length') goalControls.switchTo(3)
                      else if (length) goalControls.switchTo(0, v === 'all')
                      else choose(v)
                    }}
                  >
                    {active && <Check size={14} aria-hidden />}
                    {tr(['한 번만', '전체 반복', '길이 도달'][i])}
                  </button>
                )
              })}
            </div>
          </div>
          {length && (
            <div className="cycleLength">
              {goalControls.fields}
              {goalControls.summary}
            </div>
          )}
          {!length && wholeOn && !quick && (
            <>
              <div className="spread repeatPasses">
                <span>
                  {tr('전체 반복')}
                  <small>{tr('첫 번째 포함')}</small>
                </span>
                <Stepper
                  label={tr(partial ? '전체 반복 횟수' : '반복 횟수')}
                  value={passes}
                  min={2}
                  change={(n) => apply(blocks, n)}
                />
              </div>
              {r.links && (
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
            </>
          )}
          {quick ? (
            quick.panel ? (
              <>
                {quickEditor}
                {blocks.length < 2 && (
                  <button
                    type="button"
                    className="repeatGridSwitch"
                    onClick={() => {
                      resetChoice()
                      select('part')
                      showGrid(true)
                      fold(false)
                    }}
                  >
                    <Grid2X2 size={15} />
                    {tr('여러 구간 설정')}
                  </button>
                )}
              </>
            ) : (
              <button type="button" className="cycleToggle" onClick={cancelQuick}>
                {tr('선택 취소')}
                <small>{full && length ? goalText : formula(quick.range)}</small>
              </button>
            )
          ) : (
            <>
              {(!length || r.rows > 1 || partial) && (
                <button
                  type="button"
                  disabled={r.rows < 2 && !partial}
                  className="cycleToggle"
                  aria-label={tr('부분 반복')}
                  aria-expanded={partial && !folded}
                  aria-pressed={partial}
                  onClick={() => choose('part')}
                >
                  <Repeat2 size={16} />
                  {tr('부분 반복')}
                  <small>
                    {blocks.length
                      ? blocks.length === 1
                        ? formula(block)
                        : tr('반복 {0}개', blocks.length)
                      : tr('도안에서 선택')}
                  </small>
                  <ChevronDown size={15} />
                </button>
              )}
              {currentFull && r.mode !== 5 && (
                <div className="fullRepeatNote">
                  <span>{tr('전체 단이 부분 반복에도 들어 있어요.')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      apply(other)
                      if (!other.length) {
                        select('once')
                        setDraft({ from: 0, to: 0, times: 2 })
                      }
                    }}
                  >
                    {tr('부분 반복 해제')}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      ) : (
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
      )}
      {needsCount && (
        <small role="alert" className="danger">
          {tr('전체 반복은 2회부터예요.')}
        </small>
      )}
      {folded && blocks.length > 1 && !quick && (
        <small className="cycleNote">{blocks.map(formula).join(' · ')}</small>
      )}
      {!folded && !quick && (
        <>
          {partial && !picker && (
            <div className="spread repeatRangeFields">
              <button
                type="button"
                className="pickSource"
                aria-pressed={onPage}
                onClick={() => {
                  if (onPage && (first || blocks.length)) {
                    resetChoice()
                    return
                  }
                  setChoosing(true)
                  panel.current?.querySelector('.lineGroups')?.scrollIntoView({ block: 'start' })
                }}
              >
                {tr(onPage && (first || blocks.length) ? '선택 취소' : '도안에서 선택')}
              </button>
              <div>
                <RowEndpoint
                  label={tr('반복 시작 단')}
                  rows={r.rows}
                  value={first ?? block.from}
                  change={(from) => update({ from })}
                />
                <span>~</span>
                <RowEndpoint
                  label={tr('반복 끝 단')}
                  rows={r.rows}
                  value={first ? 0 : block.to}
                  change={(to) => (first ? pickRow(to) : update({ to }))}
                />
              </div>
            </div>
          )}
          {(partial || (!written && mode === 'all')) && !picker && (
            <div className="spread repeatPasses">
              <span>
                {tr(written && partial ? '부분 반복' : '반복 횟수')}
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
          {!written && mode === 'all' && r.links && (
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
              onClick={() => {
                resetChoice()
                showGrid(!grid)
              }}
            >
              <Grid2X2 size={15} />
              {tr(picker ? '간단히 설정' : '여러 구간 설정')}
            </button>
          )}
          {written && partial && !picker && blocks.length === 1 && (
            <button
              type="button"
              className="removeRepeat"
              onClick={() => {
                apply([])
                resetChoice()
                select('once')
                setDraft({ from: 0, to: 0, times: 2 })
              }}
            >
              {tr('반복 해제')}
            </button>
          )}
        </>
      )}
      {(!picker || folded) &&
        renderRows(
          quickPick ?? (!folded && onPage ? { first, choose: pickRow } : undefined),
          r.mode !== 5 && r.rows > 1 ? begin : undefined,
          r.mode === 5 && r.rows > 1 ? chartRange : undefined,
        )}
      {picker && !folded && (
        <RepeatPicker
          renderRows={(pick) =>
            renderRows(
              pick,
              !pick && !busy && r.mode !== 5 ? begin : undefined,
              r.mode === 5 && !busy ? chartRange : undefined,
            )
          }
          key={r.rows}
          spec={r}
          pending={setBusy}
          linked={!!r.links || written}
          nested={written}
          onWhole={r.mode !== 5 ? (range) => setQuick({ range, anchor: 1, panel: true }) : undefined}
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
  if (hasPartial(spec) && (outerTimes(spec) > 1 || repeatPlan(spec).nodes.some((n) => n.depth))) {
    let prev = ''
    for (let n = start; n < Math.min(start + size, total); n++) {
      const step = repeatStep(spec, n)
      const key = step.path.map((v) => v.pass).join('/')
      if (n === start || key !== prev || groups.at(-1)!.rows.at(-1)! + 1 !== step.source)
        groups.push({ rows: [], tone: step.path.length ? step.path.length % 2 : undefined })
      groups.at(-1)!.rows.push(step.source)
      prev = key
    }
  } else {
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
  renderRows,
  spec,
  change,
  pending,
  linked = false,
  nested = false,
  onWhole,
}: {
  spec: RepeatSpec
  change: (blocks: RepeatBlock[]) => void
  pending: (value: boolean) => void
  linked?: boolean
  nested?: boolean
  onWhole?: (range: RepeatBlock) => void
  renderRows?: RenderRows
}) {
  const blocks = partialRanges(spec)
  const grid = useRef<HTMLDivElement>(null)
  const choices = useRef<HTMLDivElement>(null)
  const [first, start] = useState<number>()
  const [selection, pick] = useState<RepeatBlock>()
  const [custom, enter] = useState(false)
  const [onPage, togglePage] = useState(false)
  const [offset, go] = useState(0)
  const rows = Number.isInteger(spec.rows) && spec.rows > 0 && spec.rows <= 99999 ? spec.rows : 0
  const pages = Math.ceil(rows / gridSize)
  const page = Math.min(offset, Math.max(0, pages - 1))
  const [adding, add] = useState(false)
  const existing = selection && blocks.find((b) => b.from === selection.from && b.to === selection.to)
  const { total, valid, nodes, root } = repeatPlan(spec)
  const busy = !!first || !!selection || adding
  const blockedRow = (n: number) =>
    !!first &&
    (adding
      ? !fitsRange(blocks, Math.min(first, n), Math.max(first, n))
      : blocks.some((b) => b.from <= Math.max(n, first) && b.to >= Math.min(n, first)))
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
    add(false)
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
    } else if (block && !adding) edit(block)
    else {
      if (!adding) cancel()
      start(n)
    }
  }
  function save(times: number) {
    if (!selection) return
    if (times && onWhole && selection.from === 1 && selection.to === rows && !selection.last) {
      cancel()
      onWhole({ ...selection, times })
      return
    }
    const next = blocks.filter((b) => b !== existing)
    if (times) next.push({ ...selection, times })
    if (adding) togglePage(false)
    change(next.sort(orderBlocks))
    cancel()
  }
  const full = !adding && root.children.reduce((n, b) => n + b.to - b.from + 1, 0) === rows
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
  const pieces = valid ? repeatSegments(spec) : blocks
  const indexes = new Map(blocks.map((b, i) => [b.from + '-' + b.to, i]))
  return (
    <div className="repeatPanel repeatPicker">
      <div className="spread repeatHint">
        <b aria-live="polite">{header}</b>
        {busy && (
          <button
            onClick={() => {
              cancel()
              togglePage(false)
            }}
          >
            {tr('선택 취소')}
          </button>
        )}
      </div>
      {nested && !!blocks.length && !busy && (
        <button
          type="button"
          aria-label={tr('반복 추가')}
          className="addCycle"
          onClick={() => {
            cancel()
            add(true)
            togglePage(!!renderRows)
          }}
        >
          <Repeat2 size={15} />
          {tr('반복 추가')}
          <small>{tr('반복 안에도 추가할 수 있어요.')}</small>
        </button>
      )}
      {adding && !selection && (
        <small className="cycleNote">
          {tr('첫 단과 끝 단을 눌러요. 기존 반복과 일부만 겹칠 수는 없어요.')}
        </small>
      )}
      <div className="repeatGrid" ref={grid} role="group" aria-label={tr('부분 반복 설정')}>
        {Array.from({ length: Math.min(gridSize, rows - page * gridSize) }, (_, i) => {
          const n = page * gridSize + i + 1
          const index = blocks.findLastIndex((b) => b.from <= n && n <= b.to)
          const b = blocks[index]
          const active = selection ? n >= selection.from && n <= selection.to : first === n
          const blocked = blockedRow(n)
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
        <strong aria-live="polite">
          {valid
            ? spec.mode === 3 || (root.times > 1 && blocks.length)
              ? tr('한 바퀴 {0}단', root.width)
              : tr('총') + ' ' + total + tr('단')
            : tr('단수 확인')}
        </strong>
      </div>
      <div className="repeatList">
        {pieces.map((b) => {
          const idx = indexes.get(b.from + '-' + b.to) ?? -1
          const node = nodes[idx]
          const short = b.last !== undefined && b.last < b.to
          const label = rowLabel(b.from, b.to)
          const info = (
            <>
              <b>{label}</b>
              <span>{b.times === 1 ? tr('한 번') : tr('총') + ' ' + b.times + tr('회')}</span>
              <strong>
                {node?.total ?? blockLength(b)}
                {tr('단')}
              </strong>
            </>
          )
          return idx < 0 ? (
            <div className="repeatPiece" key={b.from}>
              {info}
            </div>
          ) : (
            <div
              key={b.from + '-' + b.to}
              className={node?.depth ? 'nestedPiece' : undefined}
              style={{ marginInlineStart: Math.min(4, node?.depth ?? 0) * 12 }}
            >
              <button
                className="repeatPiece"
                data-repeat={idx % 2}
                onClick={() => {
                  cancel()
                  edit(blocks[idx])
                }}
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
      {renderRows && (
        <>
          {!adding && (
            <button
              type="button"
              className="pickSource"
              aria-pressed={onPage}
              onClick={() => {
                cancel()
                togglePage(!onPage)
              }}
            >
              {tr(onPage ? '선택 취소' : '도안에서 선택')}
            </button>
          )}
          {renderRows(
            onPage && !selection
              ? {
                  first,
                  choose: (n) =>
                    select(
                      n,
                      blocks.findLast((b) => b.from <= n && n <= b.to),
                    ),
                  blocked: blockedRow,
                }
              : undefined,
          )}
        </>
      )}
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
        {repeatLabel(step)} · {tr('진행 기록은 바뀌지 않아요.')}
      </small>
    </div>
  )
}
