import { ChartOptions, RowSuggestion } from './ChartTools'
import { AutoChartScan, type ChartGuess } from './AutoChartScan'
import { tooDense } from './chartRows'
import { canFitRows } from './rowEdges'
import { ChartCorners, ChartGrid } from './ChartCorners'
import { PathSetup } from './PathPicker'
import { cornersOf, fitted, inView } from './chartGeometry'
import { LengthFields } from './GaugeControls'
import { decimal } from './gauge'
import { RowLinks } from './RowLinks'
import { LineGroups } from './LineGroups'
import { writtenMode } from './groupBands'
import { occurrences, schedulePatternTasks } from './patternTasks'
type SourceRowPicker = React.RefObject<((row: number) => void) | null>
import { MotifSetup } from './MotifPanel'
import { OrderPreview, RepeatSettings, RepeatTotal } from './RepeatControls'
import { hasPartial, validRepeat, partialRanges, outerTimes, repeatStep } from './repeats'
import { tr } from './i18n.ts'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Hand,
  RotateCw,
  ScanText,
  Plus,
  Ruler,
  Scan,
  Spline,
  Trash2,
  X,
} from 'lucide-react'
import { useRef, useState, useEffect } from 'react'
import {
  band,
  region,
  countAt,
  current,
  freeReading,
  previousStitches,
  status,
  everyRow,
  shapingPreview,
  type Task,
  type StitchPart,
  finalStitches,
  fixedBand,
  setRepeats,
  face,
  faces,
  limit,
  line,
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
import { type Edit, Icon, Modal, NumberField, Stepper } from './ui'

function Preview({ src, r }: { src: string; r: Region }) {
  const count = fixedBand(r) ? 1 : r.rows
  return (
    <div className="preview">
      <div>
        <img src={src} alt={tr('선택한 구간 미리보기')} />
        {fitted(r) && count > 0 ? (
          <ChartGrid r={r} points={inView(r.rect, r.chartCorners)} />
        ) : (
          count > 0 &&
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
          })
        )}
      </div>
    </div>
  )
}
type EditRegion = (data: Partial<Region>) => void

function FirstFace({ r, change }: { r: Region; change: EditRegion }) {
  const side = face(r)
  return (
    <label className="firstFace">
      <span>{tr('첫 단의 면')}</span>
      <select
        aria-label={tr('첫 단의 면')}
        value={r.face}
        onChange={(e) => change({ face: +e.target.value })}
      >
        {faces.map((m, i) => (
          <option key={i} value={i} disabled={r.mode === 5 && i === 0 && !!(r.across || r.path)}>
            {tr(m)}
          </option>
        ))}
      </select>
      {side && (
        <span className="sidePreview" aria-live="polite">
          {tr('{0}단', r.first + r.done) + ' · ' + side}
        </span>
      )}
    </label>
  )
}

function TaskFields({ r, change, tasks }: { r: Region; change: EditRegion; tasks: boolean }) {
  function setParts(parts: StitchPart[], removed?: number) {
    change({
      initial: parts.length ? parts.reduce((sum, p) => sum + p.initial, 0) : r.initial,
      parts: parts.length ? parts : undefined,
      counters: r.counters.map((t) => {
        if (t.part === undefined || removed === undefined) return t
        return { ...t, part: t.part === removed ? undefined : t.part - Number(t.part > removed) }
      }),
    })
  }
  return (
    <>
      <div className="partSetup">
        {r.parts && (
          <>
            <div className="spread">
              <b>
                {tr('부위별 코 수')} · {r.initial}
                {tr('코')}
              </b>
              <button
                className="link"
                onClick={() =>
                  change({ parts: undefined, counters: r.counters.map((t) => ({ ...t, part: undefined })) })
                }
              >
                {tr('합계만 사용')}
              </button>
            </div>
            {r.parts.map((part, i) => {
              const patch = (data: Partial<StitchPart>) =>
                setParts(r.parts!.map((p, j) => (j === i ? { ...p, ...data } : p)))
              return (
                <div className="row" key={i}>
                  <label>
                    {tr('부위 이름')}
                    <input
                      maxLength={60}
                      value={part.name}
                      onChange={(e) => patch({ name: e.target.value })}
                    />
                  </label>
                  <NumberField
                    label={tr('시작 코 수')}
                    min={0}
                    n={part.initial}
                    change={(initial) => patch({ initial })}
                  />
                  <Icon
                    label={tr('부위 삭제')}
                    icon={Trash2}
                    onClick={() =>
                      setParts(
                        r.parts!.filter((_, j) => i !== j),
                        i,
                      )
                    }
                  />
                </div>
              )
            })}
          </>
        )}
        <button
          className="soft"
          disabled={r.parts?.length === 50}
          onClick={() =>
            setParts([...(r.parts ?? [{ name: '', initial: r.initial }]), { name: '', initial: 0 }])
          }
        >
          <Plus size={16} />
          {tr(r.parts ? '부위 추가' : '부위별 코 수')}
        </button>
      </div>
      {(tasks || r.counters.length > 0) && (
        <p>
          {tr(
            '코 증감은 양쪽을 합한 값입니다. 줄임은 음수로 입력하고, 횟수를 비우면 구간 끝까지 반복합니다.',
          )}
        </p>
      )}
      {r.counters.map((t, i) => {
        const update = (field: keyof typeof t, v: string | number | undefined) =>
          change({
            counters: r.counters.map((u, j) =>
              i === j
                ? {
                    ...u,
                    [field]: v,
                    pattern: ['start', 'interval', 'times', 'within'].includes(field)
                      ? undefined
                      : u.pattern,
                    count: ['start', 'interval', 'times', 'within'].includes(field) ? undefined : u.count,
                  }
                : u,
            ),
          })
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
              {t.pattern && hasPartial(r) && (
                <small>
                  {tr('원문 {0}단', t.pattern.row)} ·{' '}
                  {tr(
                    t.pattern.scope === 'first'
                      ? '첫 회만'
                      : t.pattern.scope === 'last'
                        ? '마지막만'
                        : '매회',
                  )}
                </small>
              )}
              {(['start', 'interval', 'times', 'delta'] as const).map((key, j) =>
                t.pattern && hasPartial(r) && j < 3 ? null : (
                  <NumberField
                    key={key}
                    label={[tr('첫 작업 단'), tr('간격 (단)'), tr('작업 횟수'), tr('코 증감')][j]}
                    n={t[key]}
                    min={j === 3 ? -99999 : 1}
                    optional={j > 1}
                    change={(v) => update(key, v)}
                  />
                ),
              )}
              {r.parts && (
                <label>
                  {tr('부위 선택')}
                  <select
                    value={t.part ?? ''}
                    onChange={(e) => update('part', e.target.value === '' ? undefined : +e.target.value)}
                  >
                    <option value="">{tr('선택')}</option>
                    {r.parts.map((p, j) => (
                      <option value={j} key={j}>
                        {p.name || j + 1}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <NumberField
                label={tr('한 단 안의 반복')}
                optional
                n={t.within ?? 0}
                change={(n) => update('within', n || undefined)}
              />
            </div>
            {!!t.within && <small>{tr('한 번씩 눌러 세세요. 코 증감은 이 단의 합계로 입력해요.')}</small>}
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
      <button
        className="soft"
        onClick={() =>
          change({
            counters: [
              ...r.counters,
              { label: '', interval: 1, start: r.first, times: 0, delta: 0, within: 2 },
            ],
          })
        }
      >
        <Plus size={16} />
        {tr('한 단 안의 반복')}
      </button>
    </>
  )
}

// Draw the part that will be highlighted, including the first row's direction.
function ModeIcon({ value }: { value: number }) {
  if (value === 3) return <Ruler aria-hidden />
  if (value === 4) return <Hand aria-hidden />
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
      {value === 0 ? (
        <>
          <rect x="2" y="3" width="20" height="5" rx="1" fill="currentColor" fillOpacity=".22" />
          <path d="M3 12h16M3 16h18M3 20h12" strokeLinecap="round" />
        </>
      ) : value === 5 ? (
        <>
          <rect x="2" y="3" width="20" height="18" rx="1.5" />
          <path d="M7 3v18M12 3v18M17 3v18M2 9h20M2 15h20" />
          <path d="M2 15h20v6H2z" fill="currentColor" fillOpacity=".35" />
        </>
      ) : (
        <>
          <rect x="2" y="3" width="20" height="18" rx="2" fill="currentColor" fillOpacity=".14" />
          <path d="M6 8h12M6 12h12M6 16h7" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

const readingModes = [
  [0, '한 줄씩 ↓', '위에서 아래로'],
  [5, '차트 ↑', '아래에서 위로'],
  [1, '영역 고정', '단수만 세기'],
  [3, '길이 도달', '원하는 길이까지'],
  [4, '수동 이동', '단수와 줄 따로 이동'],
] as const

function RegionModes({
  selected,
  advanced,
  choose,
}: {
  selected: number
  advanced: boolean
  choose: (value: number) => void
}) {
  return (
    <div
      className="regionModes"
      data-passage={writtenMode(selected) || undefined}
      role="group"
      aria-label={tr('구간 목표')}
    >
      {readingModes.map(([value, label, hint]) => {
        if ((value === 4 && !advanced) || (value === 3 && writtenMode(selected))) return null
        const active = selected === value
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            aria-label={tr(label)}
            aria-description={tr(hint)}
            title={tr(hint)}
            onClick={() => choose(value)}
          >
            <ModeIcon value={value} />
            <span>
              {tr(label)}
              <small>{tr(hint)}</small>
            </span>
            {active && <Check size={14} aria-hidden />}
          </button>
        )
      })}
    </div>
  )
}

function RepeatSetup({
  goalControls,
  chartPath,
  sourceRowPicker,
  startCount,
  selected,
  selectRow,
  estimate,
  showGroups,
  showGrid,
  book,
  selectionSize,
  showRepeats,
  r,
  change,
  perRow,
  connect,
  pending,
  at,
  seek,
}: {
  book: Book
  goalControls: React.ComponentProps<typeof RepeatSettings>['goalControls']
  pending: (v: boolean) => void
  startCount: React.ReactNode
  chartPath?: 'fresh' | 'edit'
  sourceRowPicker?: SourceRowPicker
  selected: number
  selectRow: (n: number) => void
  estimate?: 'check' | 'ok'
  showGroups?: boolean
  showGrid?: boolean
  selectionSize?: Point
  showRepeats?: boolean
  connect: () => void
  at?: number
  seek: (n?: number) => void
  r: Region
  change: EditRegion
  perRow: boolean
}) {
  const chart = r.mode === 5
  const [align, aligning] = useState<'auto' | 'manual' | 'curve' | false>(false)
  const canFit = canFitRows(r.rows)
  const [adjust, setAdjust] = useState(!!showGrid)
  const lengthGoal = r.mode === 3
  const rowsLabel = chart ? tr('단수') : tr(lengthGoal ? '반복할 줄 수' : '줄 수')
  const setRows = (rows: number) => {
    seek(undefined)
    change({
      rows,
      bands: lengthGoal && rows === r.bands.length ? r.bands : [],
      chartEdges: undefined,
      chartCurves: undefined,
      path: undefined,
      cursor: 0,
      ...(perRow ? { counters: [{ ...r.counters[0], times: 0 }] } : {}),
    })
  }
  return (
    <>
      <div className="repeatBox">
        {chart && estimate && (
          <div className="spread chartGuess">
            <span role="status">
              {tr('{0}단으로 추정', r.rows)} · {tr(r.chartCurves ? '곡선 맞춤' : '격자 자동 맞춤')}
              <small>
                {estimate === 'check'
                  ? tr('단수가 다를 수 있어요. 경계선을 확인하세요.')
                  : tr('첫 단과 마지막 단을 확인하세요.')}
              </small>
            </span>
            <button className="link" aria-haspopup="dialog" onClick={() => aligning('manual')}>
              {tr('확대 확인')}
            </button>
          </div>
        )}
        <div className="repeatCounts">
          {!r.links && !r.sourceBands && (
            <div className="countControl">
              <span>
                {chart ? tr('차트 단수') : tr(lengthGoal ? '반복할 줄 수' : '선택한 줄 수')}
                {chart && <small>{tr('숫자 칸 제외')}</small>}
              </span>
              <Stepper label={rowsLabel} value={r.rows} change={setRows} />
            </div>
          )}
        </div>
        {chart && !r.links && !r.sourceBands && (
          <RowSuggestion book={book} r={r} apply={setRows} selectionSize={selectionSize} />
        )}
        <RepeatSettings
          goalControls={{
            ...goalControls,
            summary: lengthGoal && (
              <div className="cycleSummary">
                <span>{tr('한 바퀴 {0}단', limit(r))}</span>
                <small>
                  {r.rows === 1
                    ? tr('같은 영역을 계속 표시해요.')
                    : validRepeat(r) &&
                      Array.from(
                        { length: Math.min(limit(r) + 1, 7) },
                        (_, i) => repeatStep(r, i).source,
                      ).join(' → ') + ' …'}
                </small>
              </div>
            ),
          }}
          renderRows={(pick, beginRepeat, range) => (
            <>
              {startCount}
              <LineGroups
                sourceRowPicker={sourceRowPicker}
                current={selected}
                setCurrent={selectRow}
                chartPath={chartPath}
                range={range}
                pick={pick}
                beginRepeat={beginRepeat}
                showGroups={showGroups}
                book={book}
                r={r}
                change={(patch) => {
                  seek(undefined)
                  const counters = patch.counters ?? r.counters
                  change(
                    perRow
                      ? { ...patch, counters: [{ ...counters[0], times: 0 }, ...counters.slice(1)] }
                      : patch,
                  )
                }}
              />
            </>
          )}
          r={r}
          change={change}
          perRow={perRow}
          showRepeats={showRepeats}
          pending={pending}
          seek={seek}
        />
        <OrderPreview
          spec={r}
          at={at}
          select={seek}
          side={at === undefined ? '' : face({ ...r, done: at })}
        />
      </div>
      {!chart && (
        <div className="repeatTools">
          <button
            className="linkEntry"
            onClick={connect}
            title={
              r.links
                ? tr('{0}단 연결 완료', r.rows) + (r.links.partner ? ' · A + B' : '')
                : tr('여러 줄을 묶거나 같은 지시를 다시 뜰 때')
            }
          >
            <ScanText size={16} />
            {r.links ? tr('단마다 볼 설명 바꾸기') : tr('단마다 볼 설명')}
            <ArrowRight size={16} />
          </button>
        </div>
      )}
      {!chart && r.links && (
        <div className="spread linkSummary">
          <small>{tr('{0}단 연결 완료', r.rows) + (r.links.partner ? ' · A + B' : '')}</small>
          <button className="link" onClick={() => change({ links: undefined, bands: [] })}>
            {tr('설명 연결 해제')}
          </button>
        </div>
      )}
      {chart && (
        <section className="chartAdjust" aria-label={tr('차트 조정')}>
          <button
            type="button"
            className="advancedToggle"
            aria-label={tr('차트 조정')}
            aria-expanded={adjust}
            onClick={(event) => {
              const panel = event.currentTarget.parentElement
              setAdjust(!adjust)
              if (!adjust) requestAnimationFrame(() => panel?.scrollIntoView({ block: 'nearest' }))
            }}
          >
            <span>{tr('차트 조정')}</span>
            <small>
              {tr('곡선 맞춤')} · {tr('차트 회전')}
            </small>
            <ChevronDown size={16} />
          </button>
          {adjust && (
            <>
              {!canFit && (
                <small className="repeatMinimum">
                  {tr('자동·곡선 맞춤은 4~500단에서 사용할 수 있어요.')}
                </small>
              )}
              <div className="repeatTools gridFitActions">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  disabled={!canFit}
                  onClick={() => aligning('auto')}
                >
                  <Scan size={16} /> {tr('격자 자동 맞춤')}
                  {r.chartEdges ? <Check size={16} /> : <ArrowRight size={16} />}
                </button>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  disabled={!canFit}
                  onClick={() => aligning('curve')}
                >
                  <Spline size={16} /> {tr('곡선 맞춤')}
                  {r.chartCurves ? <Check size={16} /> : <ArrowRight size={16} />}
                </button>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  disabled={!r.rows}
                  onClick={() => aligning('manual')}
                >
                  <RotateCw size={16} /> {tr('차트 회전')}
                  {!!r.chartTurn && <span aria-hidden="true">{r.chartTurn * 90}°</span>}
                  <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className="fitEntry"
                  aria-haspopup="dialog"
                  disabled={!r.rows}
                  onClick={() => aligning('manual')}
                >
                  <Scan size={16} />
                  {tr('네 모서리 맞춤')}
                  {r.chartCorners ? <Check size={16} /> : <ArrowRight size={16} />}
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {align && chart && (
        <ChartCorners
          initialFit={align}
          book={book}
          r={at === undefined ? r : { ...r, done: at }}
          close={() => aligning(false)}
          apply={(chartCorners, chartEdges, chartTurn, chartCurves) => {
            const unchanged =
              chartCorners === r.chartCorners &&
              chartEdges === r.chartEdges &&
              chartCurves === r.chartCurves
            change({
              chartCorners,
              chartEdges,
              chartTurn,
              chartCurves,
              chartColumns: (chartTurn ?? 0) % 2 === (r.chartTurn ?? 0) % 2 ? r.chartColumns : undefined,
              path: unchanged ? r.path : undefined,
            })
            aligning(false)
          }}
        />
      )}
    </>
  )
}

// The compact form edits one shaping rule. Other reminders keep their order and values.
function shapingIndex(r: Region) {
  if (r.parts || r.counters.some((t) => t.within)) return null
  const first = r.counters.findIndex((t) => !t.pattern && t.delta !== 0)
  return first >= 0 && r.counters.slice(first + 1).some((t) => !t.pattern && t.delta !== 0) ? null : first
}

function StitchCountField({
  value,
  change,
  previous,
  label,
  autoFocus = false,
}: {
  value: number
  change: (count: number) => void
  previous?: number
  label: string
  autoFocus?: boolean
}) {
  return (
    <div className="stitchCountField">
      <label className="openingCount">
        {label}
        {/* A number input steps the stitch count when a wheel scrolls the editor. */}
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]{1,5}"
          placeholder={tr('선택')}
          value={value || ''}
          data-initial-focus={autoFocus || undefined}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const digits = e.target.value.trim()
            if (/^\d*$/.test(digits)) change(Number(digits))
          }}
        />
      </label>
      {!!previous && (
        <button
          type="button"
          className="link"
          disabled={value === previous}
          onClick={() => change(previous)}
        >
          {value === previous && <Check size={16} aria-hidden />}
          {tr('이전 코 수 사용 · {0}코', previous)}
        </button>
      )}
    </div>
  )
}

export function StitchCountEditor({ book, edit, close }: { book: Book; edit: Edit; close: () => void }) {
  const r = current(book)
  const free = freeReading(book)
  const [value, set] = useState((free ? book.freeStitches : r?.initial) ?? 0)
  if ((!free && !r) || r?.parts) return null
  const draft = r && { ...r, initial: value }
  const issue = draft ? validateRegion(draft) : ''
  const count = draft && value ? status(draft).before : 0
  return (
    <Modal title={tr('코 수 설정')} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (issue) return
          edit((next) => {
            if (free) next.freeStitches = value || undefined
            else current(next)!.initial = value
          })
          close()
        }}
      >
        <StitchCountField
          value={value}
          change={set}
          label={tr(free ? '현재 코 수' : '시작 코 수')}
          autoFocus
          previous={free ? undefined : previousStitches(book, book.index)}
        />
        {issue ? (
          <small role="alert" className="danger">
            {issue}
          </small>
        ) : r?.counters.some((t) => t.delta) ? (
          <small>
            {tr('이 구간의 첫 단을 뜨기 전 코 수를 적으세요.')}
            {count > 0 && ' · ' + tr('현재 {0}코', count)}
          </small>
        ) : (
          <small>{tr('매 단에 같은 코 수를 표시해요. 비워 두면 표시를 지워요.')}</small>
        )}
        <button className="primary" disabled={!!issue}>
          {tr('저장')}
        </button>
      </form>
    </Modal>
  )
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
        </div>
      )}
    </div>
  )
}

export function RegionEditor({
  sourceRowPicker,
  guide,
  showRepeats,
  book,
  initial,
  selectionSize,
  rising,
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
  sourceRowPicker?: SourceRowPicker
  showRepeats?: boolean
  guide?: import('./features').Feature
  initial: Region
  selectionSize?: Point
  rising?: boolean
  bands?: Point[]
  index: number
  completed: boolean
  tasks: boolean
  startNow: boolean
  save: (r: Region, next?: Region) => void
  close: () => void
  erase?: () => void
  redraw: () => void
  redrawing: boolean
  preview?: string
}) {
  // Save absolute chart orientation so focus never turns a chart twice.
  function chartOrientation(page: number, rect: Region['rect']) {
    const chartTurn = book.pageTurns?.[page]
    if (!chartTurn) return { chartCorners: undefined, chartTurn: undefined }
    const points = cornersOf(rect)
    return { chartTurn, chartCorners: points.map((_, i) => points[(i + 4 - chartTurn) % 4]) }
  }
  const [r, set] = useState(() =>
    initial.mode === 5 && index < 0 && !initial.chartCorners
      ? { ...initial, ...chartOrientation(initial.page, initial.rect) }
      : initial,
  )
  const [pendingRepeat, setPendingRepeat] = useState(false)
  const freshSelection = index < 0 && rising !== undefined
  const [following, setFollowing] = useState<ChartGuess>()
  const [scanning, setScanning] = useState(freshSelection && initial.mode === 5)
  const [estimate, setEstimate] = useState<{ guess: ChartGuess; review: boolean } | null>()
  const [linking, connect] = useState(false)
  const [at, seek] = useState<number>()
  const [compact, fold] = useState(false)
  const title = tasks ? tr('단별 작업 · 코 수') : index < 0 ? tr('새 구간') : tr('구간 수정')
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
    if (!guide) return
    const root = titleRef.current?.closest('.regionEditor')
    const target =
      guide === 'repeat'
        ? root?.querySelector('.repeatModes')
        : guide === 'group'
          ? root?.querySelector('.lineHeading')
          : guide === 'length'
            ? root?.querySelector(
                '.editorFields input[type="number"],.editorFields input[inputmode="decimal"]',
              )
            : guide === 'shape'
              ? root?.querySelector('.stitchSetup')
              : guide === 'grid'
                ? root?.querySelector('.repeatBox')
                : null
    if (!target) return
    const frame = requestAnimationFrame(() => {
      target.scrollIntoView({ block: 'center' })
      target.classList.add('featureTarget')
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  const [remove, ask] = useState(false)
  const [advanced, showAdvanced] = useState(tasks || initial.mode === 4)
  const [length, setLength] = useState(initial.targetCm?.toString() ?? '')
  const [startCm, setStartCm] = useState(initial.startCm?.toString() ?? '')
  const [rowText, setRowText] = useState<string | undefined>(
    initial.rowGauge === null ? '' : initial.rowGauge?.toString(),
  )
  // Keep each choice's layout while trying different goals in the same editor.
  const layouts = useRef(
    new Map<
      number,
      Pick<
        Region,
        | 'rows'
        | 'times'
        | 'bands'
        | 'sourceBands'
        | 'cursor'
        | 'mode'
        | 'links'
        | 'repeatRange'
        | 'repeatRanges'
      >
    >(),
  )
  // Keep the unsaved form, but re-detect the cycle for a new length passage.
  const originalRect = useRef(initial.rect)
  useEffect(() => {
    if (initial.rect === originalRect.current) return
    originalRect.current = initial.rect
    setFollowing(undefined)
    setEstimate(undefined)
    setScanning(
      freshSelection &&
        r.mode === 5 &&
        !r.links &&
        !r.across &&
        !r.path &&
        !hasPartial(r) &&
        !r.counters.length,
    )
    layouts.current.clear()
    seek(undefined)
    selectRow(undefined)
    set((prev) =>
      schedulePatternTasks({
        ...prev,
        page: initial.page,
        rect: initial.rect,
        ...chartOrientation(initial.page, initial.rect),
        chartColumns: undefined,
        chartEdges: undefined,
        chartCurves: undefined,
        path: undefined,
        ...(prev.mode === 3 && !prev.links ? { rows: Math.max(1, bands.length), bands } : { bands: [] }),
        sourceBands: undefined,
        cursor: prev.mode === 5 ? prev.cursor : 0,
      }),
    )
    fold(false)
  }, [initial.rect, initial.page])
  const [stitchIndex, setStitchIndex] = useState(() => shapingIndex(initial))
  const [selected, selectRow] = useState<number>()
  const [checkLayout, setCheckLayout] = useState(false)
  const change: EditRegion = (data) => {
    const next = schedulePatternTasks({ ...r, ...data })
    if (r.counters.some((t) => t.pattern) || next.counters.some((t) => t.pattern))
      setStitchIndex(shapingIndex(next))
    set(next)
  }
  const detected = bands.length ? bands : (initial.sourceBands ?? initial.bands)
  const repeatable = [0, 2, 5].includes(r.mode)
  const goal = r.mode === 2 ? 0 : r.mode
  const rowBased = repeatable || goal === 3
  const simple = !advanced && !tasks && goal !== 4
  const startCount = !r.parts && (
    <StitchCountField
      label={tr(simple ? '시작 코 수' : '구간 시작 코 수')}
      value={r.initial}
      change={(initial) => change({ initial })}
      previous={previousStitches(book, index)}
    />
  )
  const shaping = simple && stitchIndex !== null ? r.counters[stitchIndex] : undefined
  const otherTasks = r.counters.filter((t) => !t.pattern).length - Number(!!shaping)
  const across = r.mode === 5 ? r.across : undefined
  const gridChanged =
    across?.span?.join() !== initial.across?.span?.join() ||
    across?.single !== initial.across?.single ||
    across?.stitches !== initial.across?.stitches ||
    across?.repeats !== initial.across?.repeats
  const draft = {
    ...r,
    // Outside row-based reading, retain the actual scheduled changes.
    counters: rowBased ? r.counters : r.counters.map((t) => (t.pattern ? { ...t, pattern: undefined } : t)),
    path: r.mode === 5 ? r.path : undefined,
    across,
    reverseChart: r.mode === 5 ? r.reverseChart : undefined,
    chartCorners: r.mode === 5 ? r.chartCorners : undefined,
    chartEdges: r.mode === 5 ? r.chartEdges : undefined,
    chartCurves: r.mode === 5 ? r.chartCurves : undefined,
    chartTurn: r.mode === 5 ? r.chartTurn : undefined,
    chartColumns: r.mode === 5 ? r.chartColumns : undefined,
    hideChartGrid: r.mode === 5 ? r.hideChartGrid : undefined,
    cursor: r.mode === 5 ? (gridChanged || initial.mode !== 5 ? 0 : initial.cursor) : r.cursor,
    targetCm: r.mode === 3 ? decimal(length) : undefined,
    startCm: r.mode === 3 ? decimal(startCm) : undefined,
    rowGauge:
      r.mode === 3 && rowText !== undefined
        ? (decimal(rowText) ?? (book.gauge?.rows ? null : undefined))
        : undefined,
  }
  const issue =
    shaping && !shaping.delta
      ? tr('한 번에 바뀌는 코 수를 입력하세요.')
      : goal === 3 && r.counters.some((t) => t.pattern?.scope === 'last')
        ? tr('길이 도달에서는 마지막 회를 알 수 없어요. 코 증감을 매회 또는 첫 회만으로 바꿔 주세요.')
        : validateRegion(draft, completed)
  const previewDone =
    at !== undefined && rowBased && (hasPartial(r) || r.times > 1) && validRepeat(r)
      ? Math.min(at, limit(r) - 1)
      : undefined
  const displayedDone = previewDone ?? (completed ? Math.max(0, r.done - 1) : r.done)
  const shownLine = validRepeat(r) ? line({ ...r, done: displayedDone }) : 0
  const sourceRow = r.mode === 5 ? r.rows - shownLine : shownLine + 1
  const selectedRow = previewDone !== undefined ? sourceRow : (selected ?? sourceRow)
  // Only preview the draft on the reader. Saving and cancelling stay independent.
  useEffect(() => {
    if (validRepeat(r) && !tasks && (!completed || previewDone !== undefined || writtenMode(goal))) {
      showChart({
        ...r,
        across,
        cursor: previewDone === undefined ? draft.cursor : 0,
        done:
          previewDone ??
          (selected && rowBased && selected <= r.rows ? occurrences(r, selected).start - 1 : displayedDone),
      })
    } else showChart()
    return () => showChart()
  }, [r, draft.cursor, tasks, completed, showChart, previewDone, selected, rowBased, displayedDone, goal])
  const final = finalStitches(r)
  const toggleAdvanced = () => {
    if (advanced) setStitchIndex(shapingIndex(r))
    showAdvanced(!advanced)
  }
  const mode = (v: number, repeatAll?: boolean) => {
    if (v === goal) return
    seek(undefined)
    const { rows, bands, cursor, links, repeatRange, repeatRanges } = r
    layouts.current.set(goal, {
      rows,
      times: r.times,
      bands,
      sourceBands: r.sourceBands,
      cursor,
      mode: r.mode,
      links,
      repeatRange,
      repeatRanges,
    })
    // The cycle (including linked instructions) belongs to the written passage.
    // Switching its stopping condition only changes the outer count.
    if (writtenMode(goal)) {
      const other = goal === 3 ? 0 : 3
      const prior = layouts.current.get(other)
      const savedTimes = prior ? outerTimes(prior) : 1
      const times =
        other === 3 || repeatAll === false ? 1 : repeatAll ? Math.max(2, savedTimes) : savedTimes
      const ranges = partialRanges(r)
      const last = other === 0 && prior && !prior.repeatRange ? prior.links?.last : undefined
      layouts.current.set(other, {
        mode: other === 3 ? 3 : times > 1 || ranges.length ? 2 : 0,
        times,
        rows,
        bands,
        sourceBands: r.sourceBands,
        cursor: 0,
        links: links && { ...links, last: times > 1 && last && last <= rows ? last : undefined },
        repeatRange: undefined,
        repeatRanges: ranges.length ? ranges : undefined,
      })
    }
    const cached = layouts.current.get(v)
    const shared = repeatable && [0, 5].includes(v) && !r.links && !cached?.links
    const previousCount = cached?.rows ?? (v === 0 && detected.length ? detected.length : r.rows)
    setCheckLayout(
      shared &&
        previousCount !== r.rows &&
        (hasPartial(r) || r.times > 1 || r.counters.some((t) => t.pattern)),
    )
    if (previousCount !== r.rows) selectRow(undefined)
    const sharedRepeat = shared
      ? {
          times: r.times,
          repeatRange,
          repeatRanges,
          mode: v === 5 ? 5 : r.times > 1 || hasPartial(r) ? 2 : 0,
        }
      : {}
    if (cached) {
      change(cached.rows === r.rows ? { ...cached, ...sharedRepeat } : cached)
      return
    }
    const times = repeatable && !hasPartial(r) && [0, 5].includes(v) ? r.times : 1
    const lines = [0, 3, 4].includes(v)
    const layout = {
      ...(v === 5 && !r.chartCorners ? chartOrientation(r.page, r.rect) : {}),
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
      sourceBands: undefined,
      links: undefined,
      repeatRange: undefined,
      repeatRanges: undefined,
    }
    change(layout.rows === r.rows ? { ...layout, ...sharedRepeat } : layout)
  }
  if (scanning && rising !== undefined)
    return (
      <aside className="regionEditor modal" aria-label={title}>
        <div className="editorHeading">
          <h2 ref={titleRef} tabIndex={-1}>
            {title}
          </h2>
          <div className="grow" />
          <Icon icon={X} label={tr('편집 취소')} onClick={close} />
        </div>
        <AutoChartScan
          book={book}
          r={r}
          rising={rising}
          close={close}
          done={(result) => {
            setScanning(false)
            if (result === 'skip') return
            if (result === 'miss') return setEstimate(null)
            if ('manual' in result) {
              setEstimate(null)
              set({ ...r, chartCorners: result.manual, chartEdges: undefined, chartCurves: undefined })
              return
            }
            const { guess, review } = result
            setFollowing(result.next)
            const size = selectionSize?.[(guess.chartTurn ?? 0) % 2 ? 0 : 1]
            setEstimate({ guess, review: !!review || (!!size && tooDense(guess.rows, size)) })
            layouts.current.set(0, {
              mode: r.times > 1 ? 2 : 0,
              rows: Math.max(1, detected.length),
              times: r.times,
              cursor: 0,
              bands: detected,
              sourceBands: undefined,
              links: undefined,
              repeatRange: undefined,
              repeatRanges: undefined,
            })
            set({
              ...r,
              ...guess,
              mode: 5,
              face: r.face || 1,
              cursor: 0,
              bands: [],
              sourceBands: undefined,
            })
          }}
        />
      </aside>
    )
  if (linking)
    return (
      <RowLinks
        book={book}
        r={r}
        cancel={() => connect(false)}
        apply={(links, times, repeatRanges) => {
          change({
            ...setRepeats(r, times, simple && everyRow(r)),
            links,
            mode: goal === 3 ? 3 : repeatRanges || times > 1 ? 2 : 0,
            repeatRange: undefined,
            repeatRanges,
            rows: links.rows.length,
            bands: [],
            sourceBands: undefined,
            cursor: 0,
          })
          connect(false)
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
        {index < 0 && !book.regions.length && !!book.freeRows && (
          <small className="info">
            {tr('앞서 뜬 {0}단은 전체 단수에 포함돼요. 새 구간은 1단부터 시작해요.', book.freeRows)}
          </small>
        )}
        {tasks ? (
          <p>
            {r.title} · {tr('{0}단부터', r.first)}{' '}
            {openEnd(r) ? tr('직접 종료') : tr('{0}단까지', r.first + limit(r) - 1)}
          </p>
        ) : (
          <>
            <div className="regionHeading">
              <label>
                <span>{tr('구간 이름')}</span>
                <input
                  aria-label={tr('구간 이름')}
                  placeholder={tr('구간 이름')}
                  value={r.title}
                  onChange={(e) => change({ title: e.target.value })}
                />
              </label>
              <button className="link" onClick={redraw} disabled={redrawing}>
                <Scan />
                {tr('범위 다시 지정')}
              </button>
            </div>
            <RegionModes selected={goal} choose={mode} advanced={advanced} />
            {checkLayout && (
              <small className="info" role="status">
                {tr('두 보기의 단수가 달라요. 반복 범위와 코 증감을 확인하세요.')}
              </small>
            )}
            {following && r.mode === 5 && (
              <div className="spread info">
                <span>{tr('아래 {0}단 → 위 {1}단 · 두 구간으로 저장해요.', limit(r), following.rows)}</span>
                <button type="button" className="link" onClick={() => setFollowing(undefined)}>
                  {tr('연결 해제')}
                </button>
              </div>
            )}
            <FirstFace r={{ ...r, done: displayedDone }} change={change} />
            {goal === 1 && (
              <div className="repeatBox">
                <div className="spread">
                  <span>
                    {tr('뜰 단수')}
                    <small>{tr('표시가 이동하지 않아요')}</small>
                  </span>
                  <Stepper label={tr('단수')} value={r.rows} change={(rows) => change({ rows })} />
                </div>
              </div>
            )}
            {rowBased && (
              <RepeatSetup
                goalControls={{
                  switchTo: mode,
                  target: draft.targetCm,
                  fields: goal === 3 && (
                    <>
                      <div className="lengthGoal">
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
                      </div>
                      <LengthFields
                        gauge={book.gauge}
                        r={draft}
                        rowText={rowText}
                        setRowText={setRowText}
                        start={startCm}
                        setStart={setStartCm}
                      />
                      <p className="info">
                        {tr('원하는 길이까지 단을 세고, 직접 길이를 잰 뒤')} <b>{tr('구간 종료')}</b>
                        {tr('를 누르세요.')}
                      </p>
                    </>
                  ),
                }}
                startCount={simple && startCount}
                selected={selectedRow}
                selectRow={(n) => {
                  seek(undefined)
                  selectRow(n)
                }}
                chartPath={completed ? undefined : index < 0 ? 'fresh' : 'edit'}
                sourceRowPicker={redrawing ? undefined : sourceRowPicker}
                estimate={
                  estimate &&
                  estimate.guess.rows === r.rows &&
                  estimate.guess.chartEdges === r.chartEdges &&
                  estimate.guess.chartCurves === r.chartCurves
                    ? estimate.review
                      ? 'check'
                      : 'ok'
                    : undefined
                }
                showGroups={guide === 'group'}
                showGrid={guide === 'grid'}
                key={goal}
                selectionSize={selectionSize}
                book={book}
                showRepeats={showRepeats}
                pending={setPendingRepeat}
                r={r}
                change={change}
                perRow={simple && everyRow(r)}
                connect={() => {
                  seek(undefined)
                  connect(true)
                }}
                at={previewDone}
                seek={seek}
              />
            )}
            {estimate === null && goal === 5 && (
              <small className="info" role="status">
                {tr('격자를 찾지 못했어요. 차트 단수를 직접 입력하세요.')}
              </small>
            )}
            {preview &&
              (advanced || !fitted(r)) &&
              initial.rect === r.rect &&
              !r.path &&
              !r.links &&
              (!writtenMode(goal) || (!r.sourceBands && r.bands.length < 2)) && (
                <Preview src={preview} r={previewDone === undefined ? r : { ...r, done: previewDone }} />
              )}
            {r.mode === 5 && (
              <>
                {!completed && <PathSetup r={r} book={book} change={change} fresh={index < 0} />}
                <ChartOptions r={r} change={change} />
              </>
            )}
            {gridChanged && initial.across && initial.cursor > 0 && (
              <small>{tr('저장하면 이 단의 가로 카운트가 초기화돼요.')}</small>
            )}
            {simple && !rowBased && startCount}
            {simple && stitchIndex !== null && (
              <StitchSetup
                r={r}
                change={change}
                index={stitchIndex}
                select={setStitchIndex}
                valid={!issue}
              />
            )}
            {simple && (otherTasks > 0 || r.parts) && (
              <button className="soft" onClick={toggleAdvanced}>
                {r.parts ? tr('부위별 코 수') : tr('단별 작업') + ' ' + r.counters.length + tr('개 확인')}{' '}
                <ArrowRight size={16} />
              </button>
            )}
          </>
        )}
        <MotifSetup book={book} r={r} change={change} done={displayedDone} />
        {!tasks && initial.done > 0 && initial.mode !== r.mode && (
          <small>
            {tr('완료한')} {initial.done}
            {tr('단은 유지돼요. 진행 방식을 바꾸면 이 구간의 이전 작업 로그는 조회만 할 수 있어요.')}
          </small>
        )}
        {!issue && final !== null && r.counters.some((t) => t.delta) && (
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
              {tr('단별 작업')} · {tr('부위별 코 수')} · {tr('한 단 안의 반복')}
            </small>
            <ChevronDown size={16} />
          </button>
        )}
        {advanced && (
          <>
            {!tasks && (
              <>
                {goal === 4 && (
                  <p className="info">{tr('단수와 읽는 줄을 따로 옮깁니다. 종료는 직접 해주세요.')}</p>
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
                {detected.length > 0 &&
                  !r.links &&
                  !r.sourceBands &&
                  ([0, 2, 4].includes(r.mode) || (goal === 3 && detected.length > 1)) && (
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
            {startCount}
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
        {!tasks && (repeatable || (goal === 3 && hasPartial(r))) && (
          <RepeatTotal spec={r} pending={pendingRepeat} />
        )}
        <button onClick={close}>{tr('취소')}</button>
        <button
          className="primary"
          disabled={!!issue || redrawing || pendingRepeat}
          onClick={() => {
            if (!following || draft.mode !== 5) return save(draft)
            const face =
              (draft.face === 1 || draft.face === 2) && limit(draft) % 2 === 1 ? 3 - draft.face : draft.face
            save(draft, {
              ...region(
                draft.page,
                following.rect,
                draft.title + ' · ' + tr('위쪽 차트'),
                following.rows,
                5,
              ),
              ...following,
              face,
              reverseChart: draft.reverseChart,
            })
          }}
        >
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
