import { ChartOptions } from './ChartTools'
import { RowLinks } from './RowLinks'
import { useSuggestion } from './render'
import type { Suggestion } from './suggest'
import { tr } from './i18n.ts'
import { ArrowRight, ChevronDown, Minus, Plus, Scan, Trash2, X } from 'lucide-react'
import { useRef, useState, useEffect } from 'react'
import {
  band,
  countAt,
  everyRow,
  shapingPreview,
  type Task,
  finalStitches,
  setRepeats,
  faces,
  limit,
  line,
  modes,
  openEnd,
  parsePiece,
  sampleText,
  total,
  validateRegion,
  type Piece,
  type Point,
  type Region,
  type Book,
} from './model'
import { Icon, Modal, NumberField } from './ui'

function Preview({ src, r }: { src: string; r: Region }) {
  const count = [1, 3].includes(r.mode) ? 1 : r.rows
  return (
    <div className="preview">
      <div>
        <img src={src} alt={tr('선택한 구간 미리보기')} />
        {count > 0 &&
          count < 201 &&
          Number.isInteger(count) &&
          Array.from({ length: count }, (_, i) => {
            const [, y, , h] = band(r, i)
            return (
              <i
                key={i}
                className={i === line(r) || count === 1 ? 'highlighted' : ''}
                style={{
                  top: ((y - r.rect[1]) / r.rect[3]) * 100 + '%',
                  height: (h / r.rect[3]) * 100 + '%',
                }}
              />
            )
          })}
      </div>
    </div>
  )
}
function Stepper({ label, value, change }: { label: string; value: number; change: (n: number) => void }) {
  return (
    <div className="repeatStepper">
      <Icon
        label={label + ' ' + tr('줄이기')}
        icon={Minus}
        disabled={value <= 1}
        onClick={() => change(value - 1)}
      />
      <input
        aria-label={label}
        type="number"
        inputMode="numeric"
        min={1}
        max={99999}
        value={value || ''}
        onFocus={(e) => e.target.select()}
        onChange={(e) => change(+e.target.value)}
      />
      <Icon
        label={label + ' ' + tr('늘리기')}
        icon={Plus}
        disabled={value >= 99999}
        onClick={() => change(Math.max(1, value + 1))}
      />
    </div>
  )
}
type EditRegion = (data: Partial<Region>) => void

function FirstFace({ r, change }: { r: Region; change: EditRegion }) {
  return (
    <label>
      {tr('첫 단의 면')}
      <select value={r.face} onChange={(e) => change({ face: +e.target.value })}>
        {faces.map((m, i) => (
          <option key={i} value={i}>
            {tr(m)}
          </option>
        ))}
      </select>
    </label>
  )
}

function TaskFields({ r, change, tasks }: { r: Region; change: EditRegion; tasks: boolean }) {
  return (
    <>
      <NumberField
        label={tr('구간 시작 코 수')}
        optional
        n={r.initial}
        change={(initial) => change({ initial })}
      />
      {(tasks || r.counters.length > 0) && (
        <p>
          {tr(
            '코 증감은 양쪽을 합한 값입니다. 줄임은 음수로 입력하고, 횟수를 비우면 구간 끝까지 반복합니다.',
          )}
        </p>
      )}
      {r.counters.map((t, i) => {
        const update = (field: keyof typeof t, v: string | number) =>
          change({ counters: r.counters.map((u, j) => (i === j ? { ...u, [field]: v } : u)) })
        return (
          <div className="rule" key={i}>
            <div className="row">
              <input
                aria-label={tr('작업 이름')}
                placeholder={tr('예: 양쪽 줄임')}
                value={t.label}
                onChange={(e) => update('label', e.target.value)}
              />
              <Icon
                icon={Trash2}
                label={tr('작업 삭제')}
                onClick={() => change({ counters: r.counters.filter((_, j) => j !== i) })}
              />
            </div>
            <div className="fields">
              {(['start', 'interval', 'times', 'delta'] as const).map((key, j) => (
                <NumberField
                  key={key}
                  label={[tr('첫 작업 단'), tr('간격 (단)'), tr('작업 횟수'), tr('코 증감')][j]}
                  n={t[key]}
                  min={j === 3 ? -99999 : 1}
                  optional={j > 1}
                  change={(v) => update(key, v)}
                />
              ))}
            </div>
          </div>
        )
      })}
      <button
        className="soft"
        onClick={() =>
          change({
            counters: [...r.counters, { label: '', interval: 1, start: r.first, times: 0, delta: 0 }],
          })
        }
      >
        <Plus />
        {tr('단별 작업 추가')}
      </button>
    </>
  )
}

function RepeatSetup({
  r,
  change,
  perRow,
  mode,
  connect,
  analysis,
  lastHint,
}: {
  connect: (suggestion?: Suggestion) => void
  analysis: ReturnType<typeof useSuggestion>
  lastHint?: number
  r: Region
  change: EditRegion
  perRow: boolean
  mode: (v: number) => void
}) {
  const chart = r.mode === 5
  const { suggestion, checking } = analysis
  const rowsLabel = chart ? tr('단수') : tr('줄 수')
  return (
    <>
      <div className="spread">
        <div className="typeChoice">
          <button aria-pressed={!chart} onClick={() => mode(0)}>
            {tr('글 도안 ↓')}
          </button>
          <button aria-pressed={chart} onClick={() => mode(5)}>
            {tr('차트 ↑')}
          </button>
        </div>
        <small>
          {chart
            ? tr('아래 단부터 위로')
            : r.links
              ? tr('단 연결')
              : suggestion
                ? ''
                : tr('한 줄에 한 단씩')}
        </small>
      </div>
      {!chart && (
        <div className={suggestion && !r.links ? 'linkEntry autoEntry' : 'linkEntry'}>
          <button
            aria-label={r.links ? tr('단 연결 수정') : suggestion ? tr('자동 연결 검토') : tr('단 연결')}
            onClick={() => connect(suggestion)}
          >
            <b>{r.links ? tr('단 연결 수정') : suggestion ? tr('자동 연결 검토') : tr('단 연결')}</b>
            <small>
              {r.links
                ? tr('연결한 단 {0}개', r.rows) + (r.links.partner ? ' · A + B' : '')
                : suggestion
                  ? tr(
                      '{0}단 중 {1}단을 찾았어요',
                      suggestion.rows.length,
                      suggestion.rows.filter(Boolean).length,
                    )
                  : checking
                    ? tr('단 번호를 찾는 중…')
                    : analysis.unavailable
                      ? tr('단 번호를 찾지 못했어요. 직접 연결할 수 있어요.')
                      : tr('여러 줄을 묶거나 같은 지시를 다시 뜰 때')}
            </small>
            <ArrowRight size={16} />
          </button>
          {suggestion && !r.links && (
            <button className="link" onClick={() => connect()}>
              {tr('직접 연결')}
            </button>
          )}
          {r.links && (
            <button className="link" onClick={() => change({ links: undefined, bands: [] })}>
              {tr('연결 해제')}
            </button>
          )}
        </div>
      )}
      <div className="repeatBox">
        {!r.links && (
          <div className="spread">
            <span>{chart ? tr('차트 단수') : tr('선택한 줄 수')}</span>
            <Stepper
              label={rowsLabel}
              value={r.rows}
              change={(rows) =>
                change({
                  rows,
                  bands: [],
                  cursor: 0,
                  ...(perRow ? { counters: [{ ...r.counters[0], times: 0 }] } : {}),
                })
              }
            />
          </div>
        )}
        <div className="spread">
          <span>
            {tr('반복 횟수')}
            <small>{tr('첫 번째 포함')}</small>
          </span>
          <Stepper
            label={tr('반복 횟수')}
            value={r.times}
            change={(times) => change(setRepeats(r, times, perRow))}
          />
        </div>
        {r.links && r.times > 1 && (
          <div className="spread">
            <span>{tr('마지막 반복은 몇 단까지?')}</span>
            <Stepper
              label={tr('마지막 반복 단수')}
              value={r.links.last ?? r.rows}
              change={(n) => change({ links: { ...r.links!, last: n === r.rows ? undefined : n } })}
            />
          </div>
        )}
        {r.links && lastHint && lastHint < r.rows && r.links.last !== lastHint && (
          <div className="spread endHint">
            <small>{tr('마지막 반복은 {0}단까지라는 안내가 있어요.', lastHint)}</small>
            {r.times > 1 && (
              <button className="link" onClick={() => change({ links: { ...r.links!, last: lastHint } })}>
                {tr('{0}단 적용', lastHint)}
              </button>
            )}
          </div>
        )}
        <div className="spread repeatTotal" aria-live="polite">
          <span>
            {r.rows || '–'}
            {chart || r.links ? tr('단') : tr('줄')} ×{' '}
            {(r.links?.last !== undefined ? r.times - 1 : r.times) || '–'}
            {tr('회')}
            {r.links?.last !== undefined && ' + ' + tr('{0}단', r.links.last)}
          </span>
          <strong>{limit(r) > 0 ? tr('총') + ' ' + limit(r) + tr('단') : tr('단수 확인')}</strong>
        </div>
      </div>
    </>
  )
}

// The compact form edits one shaping rule. Other reminders keep their order and values.
function shapingIndex(r: Region) {
  const first = r.counters.findIndex((t) => t.delta !== 0)
  return first >= 0 && r.counters.slice(first + 1).some((t) => t.delta !== 0) ? null : first
}

function StitchSetup({
  r,
  change,
  index,
  select,
  valid,
}: {
  r: Region
  change: EditRegion
  index: number
  select: (index: number) => void
  valid: boolean
}) {
  const t = r.counters[index]
  const [direction, setDirection] = useState(t?.delta < 0 ? -1 : 1)
  const removed = useRef<{ task: Task; index: number } | undefined>(undefined)
  const fields = useRef<HTMLDivElement>(null)
  function toggle() {
    if (t) {
      removed.current = { task: t, index }
      change({ counters: r.counters.filter((_, i) => i !== index) })
      select(-1)
    } else {
      const task = removed.current?.task ?? {
        label: tr('코늘림'),
        interval: 1,
        start: r.first,
        times: 0,
        delta: 1,
      }
      const at = removed.current?.index ?? r.counters.length
      const counters = [...r.counters]
      counters.splice(at, 0, task)
      change({ counters })
      select(at)
      setDirection(task.delta < 0 ? -1 : 1)
      requestAnimationFrame(() => fields.current?.scrollIntoView({ block: 'nearest' }))
    }
  }
  function update(data: Partial<Task>) {
    const next = { ...t, ...data }
    if ((data.start !== undefined || data.interval !== undefined) && everyRow(r)) next.times = 0
    if (data.delta && ['코늘림', '코줄임', tr('코늘림'), tr('코줄임')].includes(t.label))
      next.label = data.delta < 0 ? tr('코줄임') : tr('코늘림')
    change({ counters: r.counters.map((task, i) => (i === index ? next : task)) })
  }
  const preview = t && valid ? shapingPreview(r, t) : null
  return (
    <div className="stitchSetup">
      <label>
        <input type="checkbox" checked={!!t} onChange={toggle} />
        {tr('코 수가 달라져요')}
      </label>
      {t && (
        <div className="shaping" ref={fields}>
          <div className="shapingLine">
            <input
              type="number"
              inputMode="numeric"
              aria-label={tr('첫 작업 단')}
              min={r.first}
              value={t.start || ''}
              onFocus={(e) => e.target.select()}
              onChange={(e) => update({ start: +e.target.value })}
            />
            <span>{tr('단부터')}</span>
            <input
              type="number"
              inputMode="numeric"
              aria-label={tr('간격 (단)')}
              min={1}
              value={t.interval || ''}
              onFocus={(e) => e.target.select()}
              onChange={(e) => update({ interval: +e.target.value })}
            />
            <span>{tr('단마다')}</span>
          </div>
          <div className="shapingLine">
            <input
              type="number"
              inputMode="numeric"
              aria-label={tr('한 번에 바뀌는 코 수')}
              min={1}
              value={Math.abs(t.delta) || ''}
              onFocus={(e) => e.target.select()}
              onChange={(e) => update({ delta: direction * Math.abs(+e.target.value) })}
            />
            <span>{tr('코씩')}</span>
            <select
              aria-label={tr('증감')}
              value={direction}
              onChange={(e) => {
                const sign = +e.target.value
                setDirection(sign)
                update({ delta: sign * Math.abs(t.delta) })
              }}
            >
              <option value={1}>{tr('늘림')}</option>
              <option value={-1}>{tr('줄임')}</option>
            </select>
          </div>
          <small>{tr('양쪽에서 1코씩이면 합쳐서 2코로 입력하세요.')}</small>
          {preview && (
            <div className="shapingPreview" aria-live="polite">
              <strong>
                {preview.rows.map((n) => tr('{0}단', n)).join(' · ')}
                {preview.more ? ' …' : ''}
              </strong>
              <span>
                {preview.total === null
                  ? tr('구간 끝까지 반복')
                  : tr(
                      t.delta > 0 ? '총 {0}회 · {1}코 늘림' : '총 {0}회 · {1}코 줄임',
                      preview.total,
                      Math.abs(t.delta) * preview.total,
                    )}
              </span>
            </div>
          )}
          <label className="openingCount">
            {tr('시작 코 수')}
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={99999}
              placeholder={tr('선택')}
              value={r.initial || ''}
              onChange={(e) => change({ initial: +e.target.value })}
            />
          </label>
        </div>
      )}
    </div>
  )
}

export function RegionEditor({
  book,
  initial,
  bands = [],
  index,
  completed,
  tasks,
  save,
  close,
  erase,
  redraw,
  redrawing,
  preview,
  startNow,
  showChart,
}: {
  book: Book
  showChart: (chart?: Region) => void
  initial: Region
  bands?: Point[]
  index: number
  completed: boolean
  tasks: boolean
  startNow: boolean
  save: (r: Region) => void
  close: () => void
  erase?: () => void
  redraw: () => void
  redrawing: boolean
  preview?: string
}) {
  const [r, set] = useState(initial)
  const [linking, connect] = useState<{ proposal?: Suggestion }>()
  const [lastHint, setLastHint] = useState<number>()
  const [sizeHint, setSizeHint] = useState<Suggestion['size']>()
  const analysis = useSuggestion(
    book,
    !tasks && !redrawing && [0, 2].includes(r.mode) && !r.links ? r : undefined,
  )
  const [compact, fold] = useState(false)
  const title = tasks ? tr('단별 작업 · 코 수') : index < 0 ? tr('새 구간') : tr('구간 수정')
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
  }, [])
  const [remove, ask] = useState(false)
  const [advanced, showAdvanced] = useState(tasks || initial.mode === 4)
  const [length, setLength] = useState(initial.targetCm?.toString() ?? '')
  // Keep each choice's layout while trying different goals in the same editor.
  const layouts = useRef(
    new Map<number, Pick<Region, 'rows' | 'times' | 'bands' | 'cursor' | 'mode' | 'links'>>(),
  )
  // Resizing the selection only replaces its geometry. Keep the unsaved form intact.
  useEffect(() => {
    if (initial.rect === r.rect) return
    layouts.current.clear()
    setLastHint(undefined)
    setSizeHint(undefined)
    set((prev) => ({
      ...prev,
      page: initial.page,
      rect: initial.rect,
      bands: [],
      cursor: prev.mode === 5 ? prev.cursor : 0,
    }))
    fold(false)
  }, [initial.rect, initial.page, r.rect])
  const [stitchIndex, setStitchIndex] = useState(() => shapingIndex(initial))
  const change: EditRegion = (data) => set({ ...r, ...data })
  const detected = bands.length ? bands : initial.bands
  const repeatable = [0, 2, 5].includes(r.mode)
  const goal = repeatable ? 0 : r.mode
  const simple = !advanced && !tasks && goal !== 4
  const shaping = simple && stitchIndex !== null ? r.counters[stitchIndex] : undefined
  const otherTasks = r.counters.length - Number(!!shaping)
  const cm = length.trim().replace(',', '.')
  const across = r.mode === 5 ? r.across : undefined
  const gridChanged =
    across?.stitches !== initial.across?.stitches || across?.repeats !== initial.across?.repeats
  const draft = {
    ...r,
    across,
    reverseChart: r.mode === 5 ? r.reverseChart : undefined,
    cursor: r.mode === 5 ? (gridChanged || initial.mode !== 5 ? 0 : initial.cursor) : r.cursor,
    targetCm: r.mode === 3 && cm ? (/^(?:\d+\.?\d*|\.\d+)$/.test(cm) ? Number(cm) : NaN) : undefined,
  }
  const issue =
    shaping && !shaping.delta ? tr('한 번에 바뀌는 코 수를 입력하세요.') : validateRegion(draft, completed)
  // Only preview the draft on the reader. Saving and cancelling stay independent.
  useEffect(() => {
    if ((r.mode === 5 || r.links) && r.rows > 0 && Number.isInteger(r.rows) && !tasks && !completed) {
      showChart({ ...r, across, cursor: draft.cursor })
    } else showChart()
    return () => showChart()
  }, [r, draft.cursor, tasks, completed, showChart])
  const final = finalStitches(r)
  const toggleAdvanced = () => {
    if (advanced) setStitchIndex(shapingIndex(r))
    showAdvanced(!advanced)
  }
  const mode = (v: number) => {
    if (v === r.mode || (v === 0 && r.mode === 2)) return
    const nextGoal = v
    const oldGoal = r.mode === 5 ? 5 : goal
    if (oldGoal !== nextGoal) {
      const { rows, times, bands, cursor, links } = r
      layouts.current.set(oldGoal, { rows, times, bands, cursor, mode: r.mode, links })
      const cached = layouts.current.get(nextGoal)
      if (cached) {
        change(cached)
        return
      }
    }
    const times = repeatable && [0, 5].includes(v) ? r.times : 1
    const lines = [0, 4].includes(v)
    const layout = {
      ...(v === 5 && !r.face ? { face: 1 } : {}),
      mode: v === 0 && times > 1 ? 2 : v,
      times,
      cursor: 0,
      rows:
        v === 1
          ? Math.min(99999, Math.max(r.done + 1, limit(r)))
          : lines && detected.length
            ? detected.length
            : v === 3
              ? 1
              : r.rows,
      bands: lines ? detected : [],
      links: undefined,
    }
    change(layout)
  }
  if (linking)
    return (
      <RowLinks
        book={book}
        r={r}
        proposal={linking.proposal}
        allowSize={index < 0 && r.times === 1 && !r.links && !r.counters.length && !r.initial}
        cancel={() => connect(undefined)}
        apply={(links, useSize) => {
          const choice = useSize ? linking.proposal?.size : undefined
          const defaults: Partial<Region> = {}
          if (choice && choice.times > 0 && links.rows.length === linking.proposal?.rows.length) {
            defaults.times = choice.times
            defaults.mode = choice.times > 1 ? 2 : 0
            if (choice.initial && choice.delta) {
              if (!r.face) defaults.face = 1
              defaults.initial = choice.initial
              defaults.counters = [
                {
                  label: tr(choice.delta > 0 ? '코늘림' : '코줄임'),
                  start: r.first,
                  interval: links.rows.length,
                  delta: choice.delta,
                  times: 0,
                },
              ]
              setStitchIndex(0)
            }
            setSizeHint(choice)
          }
          change({
            links,
            rows: links.rows.length,
            bands: [],
            cursor: 0,
            ...(simple && everyRow(r) ? { counters: [{ ...r.counters[0], times: 0 }] } : {}),
            ...defaults,
          })
          if (!r.links) setLastHint(linking.proposal?.last)
          connect(undefined)
        }}
      />
    )
  return (
    <aside className={'regionEditor modal' + (compact || redrawing ? ' compact' : '')} aria-label={title}>
      <div className="editorHeading">
        <h2 ref={titleRef} tabIndex={-1}>
          {title}
        </h2>
        <small>{tr('{0}쪽', initial.page + 1)}</small>
        <div className="grow" />
        {!redrawing && (
          <button className="foldEditor" onClick={() => fold(!compact)}>
            {compact ? tr('편집 펼치기') : tr('접기')} <ChevronDown size={16} />
          </button>
        )}
        {redrawing && (
          <button className="link" onClick={redraw}>
            {tr('다시 지정 취소')}
          </button>
        )}
        <Icon icon={X} label={tr('편집 취소')} onClick={close} />
      </div>
      <div className="editorFields">
        {tasks ? (
          <p>
            {r.title} · {tr('{0}단부터', r.first)}{' '}
            {openEnd(r) ? tr('직접 종료') : tr('{0}단까지', r.first + limit(r) - 1)}
          </p>
        ) : (
          <>
            <div className="regionHeading">
              <label>
                {tr('구간 이름')}
                <input value={r.title} onChange={(e) => change({ title: e.target.value })} />
              </label>
              {(index >= 0 || preview) && (
                <button className="link" onClick={redraw} disabled={redrawing}>
                  <Scan />
                  {tr('범위 다시 지정')}
                </button>
              )}
            </div>
            {preview && !r.links && <Preview src={preview} r={r} />}
            <div className="manageNav" role="group" aria-label={tr('구간 목표')}>
              <button aria-pressed={goal === 1} onClick={() => mode(1)}>
                {tr('단수 지정')}
              </button>
              <button
                aria-pressed={goal === 0}
                onClick={() => {
                  if (goal !== 0) mode(layouts.current.has(5) && !layouts.current.has(0) ? 5 : 0)
                }}
              >
                {tr('구간 반복')}
              </button>
              <button aria-pressed={goal === 3} onClick={() => mode(3)}>
                {tr('길이 도달')}
              </button>
            </div>
            {goal === 1 && (
              <div className="repeatBox">
                <div className="spread">
                  <span>
                    {tr('뜰 단수')}
                    <small>{tr('선택한 영역 고정')}</small>
                  </span>
                  <Stepper label={tr('단수')} value={r.rows} change={(rows) => change({ rows })} />
                </div>
              </div>
            )}
            {goal === 3 && (
              <>
                <div className="fields">
                  <label>
                    {tr('목표 길이 (cm)')}
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder={tr('선택')}
                      value={length}
                      onChange={(e) => setLength(e.target.value)}
                    />
                  </label>
                  <FirstFace r={r} change={change} />
                </div>
                <p className="info">
                  {tr('원하는 길이까지 단을 세고, 직접 길이를 잰 뒤')} <b>{tr('구간 종료')}</b>
                  {tr('를 누르세요.')}
                </p>
              </>
            )}
            {goal === 1 && <FirstFace r={r} change={change} />}
            {repeatable && (
              <RepeatSetup
                r={r}
                change={change}
                perRow={simple && everyRow(r)}
                mode={mode}
                analysis={analysis}
                lastHint={lastHint}
                connect={(proposal) => connect({ proposal })}
              />
            )}
            {r.links && sizeHint?.target && book.sizeChoice && (
              <p className="sizeHint">
                {book.sizeChoice.labels[book.sizeChoice.index]} · {tr('원문 목표 {0}코', sizeHint.target)}
                {final !== null && final !== sizeHint.target && (
                  <small role="alert">{tr('예상 코 수가 원문과 달라요. 확인해 주세요.')}</small>
                )}
              </p>
            )}
            {r.mode === 5 && <ChartOptions r={r} change={change} />}
            {gridChanged && initial.across && initial.cursor > 0 && (
              <small>{tr('저장하면 이 단의 가로 카운트가 초기화돼요.')}</small>
            )}
            {simple && stitchIndex !== null && (
              <StitchSetup
                r={r}
                change={change}
                index={stitchIndex}
                select={setStitchIndex}
                valid={!issue}
              />
            )}
            {simple && otherTasks > 0 && (
              <button className="soft" onClick={toggleAdvanced}>
                {tr('단별 작업')} {r.counters.length}
                {tr('개 확인')} <ArrowRight size={16} />
              </button>
            )}
          </>
        )}
        {!tasks && initial.done > 0 && initial.mode !== r.mode && (
          <small>
            {tr('완료한')} {initial.done}
            {tr('단은 유지돼요. 진행 방식을 바꾸면 이 구간의 이전 작업 로그는 조회만 할 수 있어요.')}
          </small>
        )}
        {!issue && final !== null && (
          <div className="stitchResult" aria-live="polite">
            <span>
              {tr('시작')} {r.initial}
              {tr('코')}
            </span>
            <ArrowRight size={16} />
            <strong>
              {tr('완성')} {final}
              {tr('코')}
            </strong>
          </div>
        )}
        {!tasks && goal !== 4 && (
          <button className="advancedToggle" aria-expanded={advanced} onClick={toggleAdvanced}>
            <span>{tr('고급 설정')}</span>
            <small>
              {repeatable && r.mode !== 5
                ? tr('시작 단 · 겉면/안면 · 단별 작업')
                : tr('시작 단 · 단별 작업')}
            </small>
            <ChevronDown size={16} />
          </button>
        )}
        {advanced && (
          <>
            {!tasks && (
              <>
                <div className="fields">
                  <label>
                    {tr('진행 방식')}
                    <select value={r.mode === 2 ? 0 : r.mode} onChange={(e) => mode(+e.target.value)}>
                      {modes.map(
                        (m, i) =>
                          i !== 2 && (
                            <option key={i} value={i}>
                              {tr(m)}
                            </option>
                          ),
                      )}
                    </select>
                  </label>
                  {goal !== 1 && goal !== 3 && r.mode !== 5 && <FirstFace r={r} change={change} />}
                </div>
                {goal !== 3 && !r.links && (
                  <p className="info">
                    {
                      [
                        tr('위에서 아래로 한 줄씩 읽습니다.'),
                        tr('같은 영역을 보면서 입력한 단수까지 셉니다.'),
                        tr('마지막 줄에서 첫 줄로 돌아가 반복합니다.'),
                        tr('목표 길이에 도달하면 직접 구간을 종료하세요.'),
                        tr('단수와 읽는 줄을 따로 옮깁니다. 종료는 직접 해주세요.'),
                        tr('숫자 칸을 빼고 실제 격자만 선택하세요. 맨 아래 단부터 위로 읽습니다.'),
                      ][r.mode]
                    }
                  </p>
                )}
                <div className="fields">
                  {r.mode === 4 && (
                    <NumberField
                      label={tr('줄 수')}
                      n={r.rows}
                      change={(rows) => change({ rows, bands: [], cursor: 0 })}
                    />
                  )}
                  <NumberField
                    label={tr('시작 단')}
                    n={r.first}
                    change={(first) =>
                      change({
                        first,
                        counters: r.counters.map((t) =>
                          t.delta && t.start === r.first && (!t.times || everyRow(r))
                            ? { ...t, start: first }
                            : t,
                        ),
                      })
                    }
                  />
                </div>
                {detected.length > 0 && !r.links && [0, 2, 4].includes(r.mode) && (
                  <button
                    className="soft"
                    onClick={() =>
                      change(
                        r.bands.length
                          ? { bands: [] }
                          : { bands: detected, rows: detected.length, cursor: 0 },
                      )
                    }
                  >
                    {r.bands.length
                      ? tr('균등 분할로 변경')
                      : tr('감지한') + ' ' + detected.length + tr('줄 적용')}
                  </button>
                )}
              </>
            )}
            <TaskFields r={r} change={change} tasks={tasks} />
            {erase && !tasks && (
              <button className="danger" onClick={() => (remove ? erase() : ask(true))}>
                <Trash2 />
                {remove ? tr('구간과 진행 기록을 삭제할까요? 다시 눌러 삭제') : tr('구간 삭제')}
              </button>
            )}
          </>
        )}
      </div>
      {issue && (
        <p role="alert" className="danger">
          {issue}
        </p>
      )}
      <footer className="regionFooter">
        <button onClick={close}>{tr('취소')}</button>
        <button className="primary" disabled={!!issue || redrawing} onClick={() => save(draft)}>
          {startNow ? tr('뜨기 시작') : index < 0 ? tr('구간 추가') : tr('저장')}
        </button>
      </footer>
    </aside>
  )
}

export function TextEditor({
  close,
  save,
  append,
}: {
  close: () => void
  save: (title: string, p: Piece) => void
  append: boolean
}) {
  const [title, setTitle] = useState(''),
    [source, setSource] = useState(''),
    [piece, set] = useState<Piece>()
  const p = piece
  let issue = ''
  if (p) {
    if (
      !p.name.trim() ||
      !p.cast_on ||
      !p.sections.length ||
      p.sections.some(
        (s, i) =>
          s.from !== (i ? p.sections[i - 1].to + 1 : 1) || s.to < s.from || s.to > 99999 || !s.text.trim(),
      )
    )
      issue = tr('코잡기와 1단부터 이어지는 구간, 지시문을 확인하세요.')
    else if (
      p.rules.some(
        (t) =>
          !t.start ||
          !t.interval ||
          !t.amount ||
          t.start + (Math.max(1, t.times) - 1) * t.interval > total(p),
      ) ||
      p.manual.some((m) => m.after > total(p))
    )
      issue = tr('반복 작업과 직접 확인 단수를 확인하세요.')
    else if (p.rules.length)
      for (let n = 1; n <= total(p); n++)
        if ((countAt(p, n) ?? 0) < 1) {
          issue = n + tr('단의 코 수가 1개 미만입니다.')
          break
        }
  }
  const refresh = () => set({ ...p! })
  return (
    <Modal
      title={p ? tr('해석 결과 검토') : append ? tr('부위 추가') : tr('글 도안 입력')}
      close={close}
      wide
    >
      {!append && (
        <label>
          {tr('작품 이름')}
          <input
            placeholder={tr('예: 달빛 가디건')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      )}
      {!p ? (
        <>
          <div className="spread">
            <h3>{tr('한글 도안')}</h3>
            <button
              className="link"
              onClick={() => {
                setSource(sampleText)
                if (!title) setTitle(tr('달빛 가디건'))
              }}
            >
              {tr('예시 불러오기')}
            </button>
          </div>
          <textarea
            rows={9}
            value={source}
            placeholder={sampleText}
            onChange={(e) => setSource(e.target.value)}
          />
          <p>
            {tr(
              '부위별로 코잡기, 구간, 증감 규칙을 문장으로 나눠 적어 주세요. 인식하지 못한 문장은 직접 확인 목록에 남습니다.',
            )}
          </p>
          <button
            className="primary"
            disabled={(!append && !title.trim()) || !source.trim()}
            onClick={() => set(parsePiece(source, tr('몸판')))}
          >
            {tr('해석 결과 검토')} <ArrowRight />
          </button>
        </>
      ) : (
        <>
          <details>
            <summary>{tr('입력한 원문')}</summary>
            <p className="source">{source}</p>
          </details>
          <div className="fields">
            <label>
              {tr('부위')}
              <input value={p.name} onChange={(e) => set({ ...p, name: e.target.value })} />
            </label>
            <NumberField label={tr('시작 코')} n={p.cast_on} change={(cast_on) => set({ ...p, cast_on })} />
          </div>
          <div className="fields">
            <label>
              {tr('방식')}
              <select value={p.method} onChange={(e) => set({ ...p, method: e.target.value })}>
                <option value="flat">{tr('평면뜨기')}</option>
                <option value="round">{tr('원통뜨기')}</option>
              </select>
            </label>
            <label>
              {tr('시작 면')}
              <select value={p.first_side} onChange={(e) => set({ ...p, first_side: e.target.value })}>
                <option>RS</option>
                <option>WS</option>
              </select>
            </label>
          </div>
          <h3>{tr('진행 구간')}</h3>
          {p.sections.map((s, i) => (
            <div key={i} className="rule">
              <div className="fields">
                <NumberField
                  label={tr('시작 단')}
                  n={s.from}
                  change={(v) => {
                    s.from = v
                    refresh()
                  }}
                />
                <NumberField
                  label={tr('끝 단')}
                  n={s.to}
                  change={(v) => {
                    s.to = v
                    refresh()
                  }}
                />
                <Icon
                  label={tr('구간 제외')}
                  icon={Trash2}
                  onClick={() => {
                    p.sections.splice(i, 1)
                    refresh()
                  }}
                />
              </div>
              <input
                aria-label={tr('지시문')}
                value={s.text}
                onChange={(e) => {
                  s.text = e.target.value
                  s.source = s.text
                  s.pattern = 4
                  refresh()
                }}
              />
            </div>
          ))}
          <button
            className="soft"
            onClick={() => {
              const n = total(p) + 1
              p.sections.push({ from: n, to: n, text: '', pattern: 4, source: '' })
              refresh()
            }}
          >
            {tr('＋ 구간')}
          </button>
          {p.rules.map((t, i) => (
            <div className="rule" key={i}>
              <div className="row">
                <select
                  aria-label={tr('증감 방식')}
                  value={t.kind}
                  onChange={(e) => {
                    t.kind = +e.target.value
                    refresh()
                  }}
                >
                  {[tr('양쪽 줄임'), tr('양쪽 늘림'), tr('줄임'), tr('늘림')].map((s, j) => (
                    <option value={j} key={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <Icon
                  icon={Trash2}
                  label={tr('규칙 삭제')}
                  onClick={() => {
                    p.rules.splice(i, 1)
                    refresh()
                  }}
                />
              </div>
              <div className="fields">
                {(['start', 'interval', 'times', 'amount'] as const).map((key, j) => (
                  <NumberField
                    key={key}
                    label={
                      [tr('첫 단'), tr('간격'), tr('횟수'), t.kind < 2 ? tr('한쪽 코') : tr('코 수')][j]
                    }
                    n={t[key]}
                    optional={j === 2}
                    change={(v) => {
                      t[key] = v
                      refresh()
                    }}
                  />
                ))}
              </div>
            </div>
          ))}
          <button
            className="soft"
            onClick={() => {
              p.rules.push({ start: 1, interval: 1, times: 1, amount: 1, kind: 0, source: '' })
              refresh()
            }}
          >
            {tr('＋ 증감 규칙')}
          </button>
          {p.manual.length > 0 && <h3>{tr('직접 확인')}</h3>}
          {p.manual.map((m, i) => (
            <div key={i} className="row">
              <input
                style={{ width: 72 }}
                type="number"
                min={0}
                aria-label={tr('확인 시점')}
                value={m.after}
                onChange={(e) => {
                  m.after = +e.target.value
                  refresh()
                }}
              />
              {tr('단 후')} <span>{m.source}</span>
              <Icon
                label={tr('확인 제외')}
                icon={Trash2}
                onClick={() => {
                  p.manual.splice(i, 1)
                  refresh()
                }}
              />
            </div>
          ))}
          {issue && <p className="danger">{issue}</p>}
          <footer>
            <button onClick={() => set(undefined)}>{tr('입력으로')}</button>
            <button
              className="primary"
              disabled={!!issue || (!append && !title.trim())}
              onClick={() => {
                p.manual.sort((a, b) => a.after - b.after)
                p.rules.forEach(
                  (t) =>
                    (t.source =
                      (t.kind < 2 ? tr('양쪽') + ' ' : '') +
                      t.amount +
                      tr('코') +
                      (t.kind < 2 ? tr('씩') : '') +
                      (t.kind % 2 ? ' ' + tr('늘림') : ' ' + tr('줄임'))),
                )
                save(title, p)
              }}
            >
              {tr('확정하고 시작')}
            </button>
          </footer>
        </>
      )}
    </Modal>
  )
}
