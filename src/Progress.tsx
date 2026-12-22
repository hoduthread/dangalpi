import { ChartArrow, AcrossControls } from './ChartTools'
import { canFitRows } from './rowEdges'
import { RecentButton } from './RecentRows'
import { ScreenButton, type ReaderScreen } from './ReaderScreen'
import { LengthProgress } from './GaugeControls'
import { tr, logLabel, language } from './i18n.ts'
import {
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Circle,
  Copy,
  Ellipsis,
  Layers,
  LockKeyhole,
  LockKeyholeOpen,
  NotebookPen,
  Plus,
  Repeat2,
  Minus,
  RotateCcw,
  Scan,
  Spline,
  SlidersHorizontal,
  PanelsTopLeft,
  Target,
} from 'lucide-react'
import {
  type Book,
  type Region,
  countAt,
  clearReadingLine,
  freeReading,
  current,
  duplicateRegion,
  describe,
  face,
  hits,
  limit,
  line,
  modes,
  openEnd,
  phase,
  rowProgress,
  status,
  partCounts,
  withinRow,
  step,
  total,
} from './model'
import { useId, useState, type ReactNode } from 'react'
import { type Base, Icon, Modal } from './ui'
import { Counters } from './Counters'
import { MotifProgress } from './MotifPanel'
import { pathRun } from './chartPath'
import { Resume } from './RegionSummary'
import { hasPartial, repeatStep } from './repeats'
type Props = Base & {
  full?: boolean
  toggleLock?: () => void
  intro?: ReactNode
  feedback?: ReactNode
  practiceStep?: number
  locked: boolean
  advance: (action: 1 | 0 | -1) => void
  select: () => void
  go: () => void
}
function SectionActions({ s, index, open }: { s: Region; index: number; open: Base['open'] }) {
  return (
    <>
      <Icon
        icon={Copy}
        size={16}
        label={s.title + ' ' + tr('구간 복제')}
        onClick={() => open({ name: 'region', index: -1, draft: duplicateRegion(s) })}
      />
      <Icon
        icon={Ellipsis}
        size={16}
        label={s.title + ' ' + tr('수정')}
        onClick={() => open({ name: 'region', index, draft: s })}
      />
    </>
  )
}
function SectionBar({ b, open, children }: Pick<Base, 'b' | 'open'> & { children?: ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  return (
    <div className="sectionBar">
      <div className="sectionLinks">
        {b.index > 0 && (
          <button
            className="doneToggle"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded(!expanded)}
          >
            {tr('완료 구간')} <span>{b.index}</span>
            <ChevronRight size={15} />
          </button>
        )}
        {children}
      </div>
      {b.index > 0 && (
        <div className="doneList" hidden={!expanded} id={listId}>
          {expanded &&
            b.regions.slice(0, b.index).map((s, i) => (
              <div className="sectionRow" key={i}>
                <button
                  onClick={() => open({ name: 'completed', index: i })}
                  title={s.title + ' ' + tr('원문 보기')}
                >
                  <CheckCircle2 />
                  <span>{s.title}</span>
                  <small>
                    {tr('{0}쪽', s.page + 1)} · {s.done}
                    {tr('단')}
                  </small>
                </button>
                <SectionActions s={s} index={i} open={open} />
              </div>
            ))}
        </div>
      )}
    </div>
  )
}

function SectionList({ count, add, children }: { count: number; add?: () => void; children: ReactNode }) {
  const listId = useId()
  const key = 'dangalpi.sections.collapsed.' + (add ? 'manager' : 'reader')
  const [expanded, setExpanded] = useState(() => {
    try {
      return localStorage.getItem(key) !== '1'
    } catch {
      return true
    }
  })
  function toggle() {
    setExpanded(!expanded)
    try {
      if (expanded) localStorage.setItem(key, '1')
      else localStorage.removeItem(key)
    } catch {
      // The toggle also works when device storage is unavailable.
    }
  }
  const label = tr(expanded ? '구간 목록 접기' : '구간 목록 펼치기')
  return (
    <div className={add ? 'sections' : 'readerSections'}>
      <div className="spread">
        <h3 className="grow">
          <button
            type="button"
            className="sectionListToggle"
            aria-label={label}
            title={label}
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={toggle}
          >
            {add && <Layers />}
            {tr('구간 목록')} <small>{count}</small>
            {expanded ? <ChevronDown /> : <ChevronRight />}
          </button>
        </h3>
        {add && <Icon icon={Plus} label={tr('구간 추가')} onClick={add} />}
      </div>
      <div className="sectionListItems" hidden={!expanded} id={listId}>
        {children}
      </div>
    </div>
  )
}

export function Sections({ b, open, select, go }: Props) {
  return (
    <SectionList count={b.regions.length} add={select}>
      {b.index > 0 && <SectionBar b={b} open={open} />}
      {b.regions.slice(b.index).map((s, offset) => {
        const i = b.index + offset
        return (
          <div key={i} className={'sectionRow ' + (i === b.index ? 'active' : '')}>
            <button onClick={() => (i === b.index ? go() : open({ name: 'region', index: i, draft: s }))}>
              {i === b.index ? <span className="radio" /> : <Circle />}
              <span>{s.title}</span>
              <small>
                {s.done}
                {!openEnd(s) && ' / ' + limit(s)}
                {tr('단')}
              </small>
            </button>
            <SectionActions s={s} index={i} open={open} />
          </div>
        )
      })}
      {!b.regions.length && <p>{tr('도안에서 대각선 두 모서리를 찍어 첫 구간을 지정하세요.')}</p>}
    </SectionList>
  )
}
export function Tasks({ r, open }: { r: Region; open: Base['open'] }) {
  const { row } = status(r)
  return (
    <div className="taskList">
      <div className="spread">
        <h3>
          <Repeat2 />
          {tr('단별 작업')}
        </h3>
        <Icon
          icon={r.counters.length ? SlidersHorizontal : Plus}
          label={tr('단별 작업 설정')}
          onClick={() => open({ name: 'tasks' })}
        />
      </div>
      {!r.counters.length && (
        <button className="emptyTask" onClick={() => open({ name: 'tasks' })}>
          {tr('특정 단에 할 작업 추가')}
        </button>
      )}
      {r.counters.map((t, i) => {
        const done = hits(t, row - 1),
          next = t.start + done * t.interval,
          due = hits(t, row) > done,
          goal = openEnd(r) ? t.times : hits(t, r.first + limit(r) - 1)
        return (
          <button className={'task ' + (due ? 'due' : '')} key={i} onClick={() => open({ name: 'tasks' })}>
            <span>
              <b>
                {t.part !== undefined && r.parts?.[t.part]?.name + ' · '}
                {t.label} {t.delta !== 0 && (t.delta > 0 ? ' +' : ' ') + t.delta + tr('코')}
                {t.within && ' × ' + t.within}
              </b>
              <small>
                {t.interval}
                {tr('단마다 ·')} {done}
                {goal ? ' / ' + goal : ''}
                {tr('회 완료')}
              </small>
            </span>
            <em>
              {due
                ? tr('이번 단')
                : (!openEnd(r) && next >= r.first + limit(r)) || (goal && done === goal)
                  ? tr('완료')
                  : next + tr('단 ·') + ' ' + (next - row) + tr('단 뒤')}
            </em>
          </button>
        )
      })}
    </div>
  )
}
export function advanceLabel(b: Book) {
  const p = b.pieces[b.active]
  if (!p) {
    if (freeReading(b)) return (b.freeRows ?? 0) >= 999999 ? null : (b.freeRows ?? 0) + 1 + '단 완료'
    const r = current(b)
    return r ? r.first + r.done + '단 완료' : null
  }
  switch (phase(p)) {
    case 'setup':
      return '코잡기 완료'
    case 'manual':
      return '확인 완료'
    case 'finish':
      return '부위 완성'
    case 'row':
      return p.completed_rows + 1 + '단 완료'
    case 'done':
      return null
  }
}
export function Progress(props: Props) {
  const { b, edit, open, advance, select, go, locked } = props
  const [settings, showSettings] = useState(false)
  const r = current(b),
    p = b.pieces[b.active],
    state = p ? phase(p) : ''
  const complete = p ? state === 'done' : !r && !!b.regions.length
  const done = p ? p.completed_rows : (r?.done ?? b.freeRows ?? 0)
  const max = p ? total(p) : r && !openEnd(r) ? limit(r) : 0
  const n = p ? (state === 'row' ? done + 1 : done) : r ? r.first + r.done : 0
  const overall = rowProgress(b)
  const latin = language() === 'en' || language() === 'es'
  const section = state === 'row' ? p.sections.find((s) => s.from <= n && n <= s.to) : null
  const offset = r && r.first !== 1
  const info = r ? status(r) : null
  const free = freeReading(b)
  const textRow = p && state === 'row' ? describe(p, n) : undefined
  const part = r && hasPartial(r) ? repeatStep(r, r.done) : undefined
  const taskNames = info?.due
    .filter((t) => !t.within || t.delta)
    .map(
      (t) =>
        (t.part !== undefined ? r?.parts?.[t.part]?.name + ' · ' : '') +
        t.label +
        (t.delta ? ' ' + (t.delta > 0 ? '+' : '') + t.delta + tr('코') : ''),
    )
    .join(', ')
  const side = textRow ? tr(textRow.rs ? '겉면 RS' : '안면 WS') : r ? face(r) : ''
  const nowNote = r?.notes[done]
  const counts = r?.initial ? info : free ? { before: b.freeStitches, after: b.freeStitches } : textRow
  const before = counts?.before,
    after = counts?.after
  const est =
    before == null
      ? ''
      : before <= 0
        ? tr('코 수 확인 필요')
        : after === before
          ? tr('현재 {0}코', before)
          : after && after > 0
            ? tr('{0}코 → {1}코', before, after)
            : before + tr('코 →') + ' ' + tr('확인 필요')
  const editable = !locked && !props.practiceStep && !r?.parts && (free || !!r)
  const stitchCount = editable ? (
    <button
      className="liveStitches"
      data-empty={!est || undefined}
      title={tr('코 수 설정')}
      onClick={() => open({ name: 'stitchCount' })}
    >
      {est || tr('코 수 입력')}
      <SlidersHorizontal size={14} aria-hidden />
    </button>
  ) : est ? (
    <span className="liveStitches">{est}</span>
  ) : null
  const readingSection = !!r && !props.practiceStep && !props.full
  const prevDisabled = p ? !step(p) : !b.index && !done
  const hasSections = !p && b.regions.length > 0
  const manageButton = !locked && (
    <button className="manageButton" aria-haspopup="dialog" onClick={() => open({ name: 'manage' })}>
      <Ellipsis size={18} /> {tr('작업 관리')}
    </button>
  )
  const manualTools = r && openEnd(r) && (
    <div className="row manualTools" inert={locked}>
      {r.mode === 3 && r.rows > 1 && (
        <span className="lengthLine">
          <Repeat2 size={14} aria-hidden /> {tr('{0} / {1}줄', line(r) + 1, r.rows)}
        </span>
      )}
      {r.mode === 3 && <LengthProgress r={r} gauge={b.gauge} />}
      {r.mode === 4 && (
        <>
          <Icon
            icon={ChevronUp}
            label={tr('이전 줄')}
            onClick={() => edit((d) => (current(d)!.cursor = Math.max(0, r.cursor - 1)))}
          />
          {r.cursor + 1} / {r.rows}
          {tr('줄')}
          <Icon
            icon={ChevronDown}
            label={tr('다음 줄')}
            onClick={() => edit((d) => (current(d)!.cursor = Math.min(r.cursor + 1, r.rows - 1)))}
          />
        </>
      )}
      <button onClick={() => advance(0)}>
        {tr('구간 종료')} <ChevronRight />
      </button>
    </div>
  )
  const compactTask = taskNames && taskNames.length <= 8 ? taskNames : undefined
  const choosePath = !!r?.path && !pathRun(r)
  const pathButton = r?.path && !choosePath && !locked && (
    <button className="changePath" onClick={() => open({ name: 'path' })}>
      <Target size={15} />
      {tr('시작 칸 변경')}
    </button>
  )
  const dockAlert = [compactTask ? '' : taskNames, nowNote].filter(Boolean).join(' · ')
  const recent = !props.practiceStep && <RecentButton b={b} show={() => open({ name: 'recentRows' })} />
  const rowActions = (
    <div className="actions">
      {props.full && (
        <Icon
          className="dockLock"
          icon={locked ? LockKeyhole : LockKeyholeOpen}
          label={tr(locked ? '도안 잠금 해제' : '도안 잠금')}
          aria-pressed={locked}
          onClick={props.toggleLock}
        />
      )}
      <Icon
        icon={RotateCcw}
        size={21}
        label={tr('한 단 되돌리기')}
        disabled={prevDisabled || !!props.practiceStep}
        onClick={() => advance(-1)}
      />
      {props.full && (
        <button
          className="dockCount"
          title={r ? tr('현재 단으로 이동') : undefined}
          onClick={go}
          disabled={locked || !r}
        >
          <small>{compactTask ? <em>{compactTask}</em> : (r?.title ?? p?.name ?? tr('현재 작업'))}</small>
          <b>
            {complete
              ? tr('완성!')
              : p && state !== 'row'
                ? tr('누적 {0}단 완료', done)
                : tr('{0}단', r || p ? n : done + 1)}
            {!complete && max > 0 && !offset && (!p || state === 'row') && <span> / {max}</span>}
          </b>
        </button>
      )}
      <button
        className="primary"
        disabled={complete || !advanceLabel(b) || (choosePath && locked)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.repeat) e.preventDefault()
          if (e.key === ' ' && (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey)) e.preventDefault()
        }}
        onClick={() => advance(1)}
      >
        {choosePath ? (
          <>
            <Target />
            {tr('시작 칸 선택')}
          </>
        ) : (
          <>
            <Check />
            {logLabel(advanceLabel(b) ?? '완료됨', true)}
          </>
        )}
      </button>
    </div>
  )
  const reading = b.readingLine
  const repeats = r ? withinRow(r) : []
  const details = r && (r.parts || repeats.length > 0) && (
    <div className="rowTaskDetails">
      {r.parts && (
        <div className="partCounts" aria-label={tr('부위별 코 수')}>
          {partCounts(r).map(({ name, before, after }) => (
            <span key={name}>
              {name}{' '}
              <b>
                {before}
                {before !== after && ' → ' + after}
                {tr('코')}
              </b>
            </span>
          ))}
        </div>
      )}
      {repeats.map(({ i, label, count, goal }) => {
        const set = (value: number) =>
          edit((d) => {
            current(d)!.counters[i].count = value
          })
        return (
          <div className="row withinRow" key={i}>
            <span>{label}</span>
            <Icon
              icon={Minus}
              label={label + ' −1'}
              disabled={locked || !count}
              onClick={() => set(count - 1)}
            />
            <button
              className="soft"
              aria-label={label + ' +1'}
              disabled={locked || count === goal}
              onClick={() => set(count + 1)}
            >
              {count === goal ? <Check size={16} /> : <Plus size={16} />} {count} / {goal}
            </button>
          </div>
        )
      })}
    </div>
  )
  if (props.full)
    return (
      <aside className="fullDock" aria-label={tr('현재 작업')}>
        {r?.motifs?.length ? (
          <MotifProgress key={b.id + ':' + b.index} book={b} r={r} locked={locked} />
        ) : null}
        {(dockAlert || stitchCount) && (
          <div className="dockInfo">
            {stitchCount}
            {dockAlert && <div className="dockAlert">{dockAlert}</div>}
          </div>
        )}
        {pathButton}
        {details}
        {r?.across && <AcrossControls r={r} edit={edit} locked={locked} />}
        {manualTools}
        {recent}
        {rowActions}
      </aside>
    )
  return (
    <aside
      className={'progressPane' + (readingSection ? ' activeSection' : '')}
      aria-label={tr('현재 작업')}
      inert={!!props.practiceStep && props.practiceStep !== 2}
    >
      {settings && r && !locked && (
        <Modal title={tr('구간 설정')} close={() => showSettings(false)}>
          <div
            className="sectionSettings"
            onClick={(e) => {
              if ((e.target as Element).closest('button')) showSettings(false)
            }}
          >
            <h3>
              {r.title} · {tr('{0}쪽', r.page + 1)}
            </h3>
            <button className="menuItem" onClick={() => open({ name: 'region', index: b.index, draft: r })}>
              <SlidersHorizontal />
              {tr('단수와 반복 설정')}
              <ChevronRight />
            </button>
            {[0, 2, 5].includes(r.mode) && (r.rows > 1 || part) && (
              <button
                className="menuItem"
                onClick={() => open({ name: 'region', index: b.index, draft: r, showRepeats: true })}
              >
                <Repeat2 />
                {tr('부분 반복')}
                <ChevronRight />
              </button>
            )}
            <button className="menuItem" onClick={() => open({ name: r.parts ? 'tasks' : 'stitchCount' })}>
              <Layers />
              {tr('코 수 설정')}
              <ChevronRight />
            </button>
            {r.mode === 5 && !!r.rows && (
              <>
                <h3>{tr('차트 조정')}</h3>
                <button
                  className="menuItem"
                  onClick={() =>
                    open({ name: 'region', index: b.index, draft: r, showAlignment: 'manual' })
                  }
                >
                  <Scan />
                  <span>
                    {tr('차트 회전')} · {tr('네 모서리 맞춤')}
                  </span>
                  <ChevronRight />
                </button>
                {canFitRows(r.rows) && (
                  <button
                    className="menuItem"
                    onClick={() =>
                      open({ name: 'region', index: b.index, draft: r, showAlignment: 'curve' })
                    }
                  >
                    <Spline />
                    {tr('곡선 맞춤')}
                    <ChevronRight />
                  </button>
                )}
              </>
            )}
            <h3>
              {tr('전체 단')} {overall.row}
              {overall.goal != null && ' / ' + overall.goal} · {tr('누적 {0}단 완료', overall.done)}
            </h3>
            <button className="menuItem" onClick={() => open({ name: 'manage' })}>
              <PanelsTopLeft />
              {tr('작업 관리')}
              <ChevronRight />
            </button>
            <button className="menuItem" onClick={select}>
              <Plus />
              {tr('구간 추가')}
              <ChevronRight />
            </button>
          </div>
        </Modal>
      )}
      {props.intro}
      <div className={free ? 'meter freeMeter' : 'meter'}>
        {hasSections && !locked && (
          <SectionBar key={b.id + ':' + b.index} b={b} open={open}>
            <button className="addSection" onClick={select}>
              <Plus size={16} />
              {tr('구간 추가')}
            </button>
            {r && [0, 2, 5].includes(r.mode) && (r.rows > 1 || part) && (
              <button
                className="quickRepeat"
                onClick={() => open({ name: 'region', index: b.index, draft: r, showRepeats: true })}
              >
                <Repeat2 size={16} />
                {tr('부분 반복')}
              </button>
            )}
            {manageButton}
          </SectionBar>
        )}
        {r || p || complete ? (
          <>
            <div className="spread counterHead" inert={locked}>
              <button
                onClick={p || complete ? () => open({ name: 'manage' }) : go}
                title={p ? tr('부위 선택') : complete ? tr('구간 목록') : tr('현재 단으로 이동')}
              >
                <span>{p ? p.name : complete ? tr('모두 완료') : r?.title}</span>
                {p ? <ChevronDown size={17} /> : r && <Target size={16} />}
              </button>
              {readingSection && <div className="headStitches">{stitchCount}</div>}
              {r && !readingSection && <ChartArrow r={r} />}
              {side && !complete && !readingSection && <em className="tinySide">{side.split(' ')[0]}</em>}
              {r && (
                <button
                  className="mode"
                  data-simple={(r.mode === 5 && !part) || undefined}
                  title={tr('구간 목표와 진행 방식 수정')}
                  onClick={() => open({ name: 'region', index: b.index, draft: r })}
                >
                  {part ? (
                    part.phase === 'before' ? (
                      tr('반복 전')
                    ) : part.phase === 'after' ? (
                      tr('반복 후')
                    ) : part.phase === 'between' ? (
                      tr('반복 사이')
                    ) : (
                      tr('반복') + ' ' + part.pass + ' / ' + part.times + tr('회')
                    )
                  ) : r.mode === 5 ? (
                    <>
                      <ArrowUp size={14} />
                      {tr('차트')}
                    </>
                  ) : r.links && r.times === 1 ? (
                    tr('단별 원문 지정')
                  ) : r.mode === 3 && r.targetCm ? (
                    tr('목표') + ' ' + r.targetCm + 'cm'
                  ) : r.mode === 2 ? (
                    tr('반복') + ' ' + (Math.floor(r.done / r.rows) + 1) + ' / ' + r.times + tr('회')
                  ) : (
                    tr(modes[r.mode])
                  )}
                  <SlidersHorizontal size={14} />
                </button>
              )}
              {readingSection && (
                <button className="sectionGear" aria-haspopup="dialog" onClick={() => showSettings(true)}>
                  <SlidersHorizontal size={15} />
                  {tr('구간 설정')}
                </button>
              )}
            </div>
            <div className="countWrap">
              <div className="numeric">
                {complete ? (
                  <strong className="end">{tr('완성!')}</strong>
                ) : (
                  <>
                    <div className="rowNumber">
                      <small>
                        {latin
                          ? tr(p ? '부위 단' : offset ? '도안 단' : '구간 단')
                          : p
                            ? tr('부위')
                            : offset
                              ? tr('도안')
                              : tr('구간')}
                      </small>
                      <button
                        aria-label={tr('현재 단 설정')}
                        disabled={locked || !r}
                        onClick={() => open({ name: 'jump' })}
                      >
                        {n}
                      </button>
                      {!latin && <b>{tr('단')}</b>}
                    </div>
                    {!!max && !offset && (
                      <span>
                        / {max}
                        {!latin && tr('단')}
                      </span>
                    )}
                  </>
                )}
              </div>
              {!complete && (
                <div className="sideLabel">
                  {side && <em>{side}</em>}
                  {readingSection && <ChartArrow r={r} />}
                  {stitchCount}
                </div>
              )}
            </div>
            {readingSection && (
              <div className="row mobileFace">
                {side && <em>{side.split(' ')[0]}</em>}
                <ChartArrow r={r} />
              </div>
            )}
            {!complete && max > 0 && (
              <div className="bar">
                <span style={{ width: (done / max) * 100 + '%' }} />
              </div>
            )}
            <div className="rowDetails">
              {!complete && (
                <div className={'spread fine' + (offset || section || part ? ' hasLocalRow' : '')}>
                  <span>
                    {offset ? (
                      <>
                        {tr('구간')} {done + 1}
                        {max > 0 && ' / ' + max}
                        {tr('단')}
                      </>
                    ) : section ? (
                      <>
                        {tr('구간')} {n - section.from + 1} / {section.to - section.from + 1}
                        {tr('단')}
                      </>
                    ) : (
                      done + tr('단 완료')
                    )}
                  </span>
                  {part ? (
                    <span>{tr('원문 {0}단', part.source)}</span>
                  ) : r && r.times > 1 ? (
                    <span>
                      {r.links
                        ? tr('{0}단', (done % r.rows) + 1) +
                          ' / ' +
                          tr('{0}단', Math.min(r.rows, max - done + (done % r.rows)))
                        : r.mode === 5
                          ? tr('반복') + ' ' + (Math.floor(done / r.rows) + 1) + ' / ' + r.times + tr('회')
                          : (done % r.rows) + 1 + ' / ' + r.rows + tr('줄')}
                    </span>
                  ) : max > 0 ? (
                    <span>{Math.round((done * 100) / max)}%</span>
                  ) : (
                    <span>{tr('직접 종료')}</span>
                  )}
                </div>
              )}
              <div className="spread rowSummary">
                {overall.row !== null ? (
                  <span>
                    {language() === 'ko' ? tr('전체') : tr('전체 단')}{' '}
                    <b>
                      {overall.row}
                      {!latin && tr('단')}
                    </b>
                    {overall.goal !== null && ' / ' + overall.goal + (latin ? '' : tr('단'))}
                  </span>
                ) : (
                  <span>
                    {language() === 'ko' ? tr('전체') : tr('전체 단')}{' '}
                    <b>
                      {overall.goal}
                      {tr('단')}
                    </b>
                  </span>
                )}
                <span>{tr('누적 {0}단 완료', overall.done)}</span>
              </div>
            </div>
            {r?.across && <AcrossControls r={r} edit={edit} locked={locked} />}
            {rowActions}
            {recent}
            {pathButton}
            {!complete && (taskNames || nowNote || stitchCount) && (
              <div
                className={'alertsSlot' + (!taskNames && !nowNote ? ' estimateOnly' : '')}
                inert={locked}
              >
                {stitchCount && <span className="mobileStitches">{stitchCount}</span>}
                {(taskNames || nowNote) && (
                  <button className="alerts" onClick={() => open({ name: nowNote ? 'note' : 'tasks' })}>
                    {taskNames && (
                      <span>
                        {tr('이번 단 ·')} {taskNames}
                      </span>
                    )}
                    {nowNote && (
                      <span>
                        {tr('메모 ·')} {nowNote}
                      </span>
                    )}
                  </button>
                )}
              </div>
            )}
            {details}
            {r?.motifs?.length ? (
              <MotifProgress
                key={b.id + ':' + b.index}
                book={b}
                r={r}
                locked={locked}
                edit={() => open({ name: 'tasks' })}
              />
            ) : null}
            {manualTools}
          </>
        ) : (
          <div className="first freeCounter">
            {!locked && (
              <div className="sectionLinks">
                <button className="addSection" onClick={select}>
                  <Scan size={16} />
                  {tr('구간 지정')}
                </button>
                <button onClick={() => open({ name: 'note' })}>
                  <NotebookPen size={16} />
                  {tr('메모')}
                </button>
                {manageButton}
              </div>
            )}
            <div className="freeCount">
              <div className="numeric">
                <div className="rowNumber">
                  <small>{latin ? tr('단수') : tr('현재')}</small>
                  <button
                    aria-label={tr('현재 단 설정')}
                    disabled={locked}
                    onClick={() => open({ name: 'jump' })}
                  >
                    {done + 1}
                  </button>
                  {!latin && <b>{tr('단')}</b>}
                </div>
              </div>
              {stitchCount}
              <small aria-live="polite">{tr('누적 {0}단 완료', done)}</small>
            </div>
            {rowActions}
            {recent}
            {!locked && (
              <div className="readingHint">
                {reading ? (
                  <>
                    <button
                      className="readingJump"
                      onClick={() => {
                        edit((v) => {
                          v.page = reading.page
                          v.focus = false
                        })
                        go()
                      }}
                    >
                      <Target size={16} />
                      {tr('읽던 줄로 이동')} · {tr('{0}쪽', reading.page + 1)}
                    </button>
                    <button onClick={() => edit(clearReadingLine)}>{tr('줄 표시 지우기')}</button>
                  </>
                ) : (
                  <span>{tr('도안에서 읽을 줄을 눌러 보세요.')}</span>
                )}
              </div>
            )}
          </div>
        )}
        {!hasSections && !free && manageButton}
      </div>
      {props.feedback}
      {readingSection && !locked && b.regions.length > 0 && (
        <SectionList count={b.regions.length}>
          {b.regions.map((region, index) => (
            <button
              key={index}
              aria-current={index === b.index ? 'step' : undefined}
              onClick={() => (index === b.index ? go() : open({ name: 'region', index, draft: region }))}
            >
              <b>{index + 1}</b>
              <span>{region.title}</span>
              <small>{tr('{0}쪽', region.page + 1)}</small>
            </button>
          ))}
        </SectionList>
      )}
      <Counters b={b} open={open} edit={edit} locked={locked} />
    </aside>
  )
}

export function WorkManager({
  close,
  reference,
  ...props
}: Props & { close: () => void; reference: () => void }) {
  const { b, open, edit, go } = props
  const r = current(b),
    p = b.pieces[b.active]
  const [tab, setTab] = useState('sections')
  const tabs = [
    ['sections', p ? tr('부위') : tr('구간')],
    ...(r ? [['tasks', tr('단별 작업')]] : []),
    ['counters', tr('카운터')],
  ]
  return (
    <Modal title={tr('작업 관리')} close={close}>
      <div className="manageNav">
        {tabs.map(([id, title]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {title}
          </button>
        ))}
      </div>
      {tab === 'sections' && (
        <>
          {p ? (
            <div className="sections">
              <div className="spread">
                <h3>
                  <Layers />
                  {tr('부위 목록')}
                </h3>
                <Icon label={tr('부위 추가')} icon={Plus} onClick={() => open({ name: 'text' })} />
              </div>
              {b.pieces.map((v, i) => (
                <div key={i} className={'sectionRow ' + (i === b.active ? 'active' : '')}>
                  <button
                    onClick={() => {
                      edit((d) => (d.active = i))
                      close()
                    }}
                  >
                    <Circle />
                    {v.name}
                    <small>
                      {v.completed_rows} / {total(v)}
                      {tr('단')}
                    </small>
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <Sections
              {...props}
              go={() => {
                close()
                go()
              }}
            />
          )}
          <div className="manageShortcuts">
            <button className="soft" onClick={() => open({ name: 'note' })}>
              <NotebookPen size={17} />
              {tr('메모 편집')}
            </button>
            {!p && (
              <button className="soft" onClick={reference}>
                <PanelsTopLeft size={17} />
                {tr('참고 고정')}
              </button>
            )}
          </div>
          {!p && <Resume b={b} />}
        </>
      )}
      {tab === 'tasks' && r && <Tasks r={r} open={open} />}
      {tab === 'counters' && <Counters b={b} open={open} edit={edit} managing />}
    </Modal>
  )
}
export function TextReader({ b, open, locked, screen }: Base & { locked: boolean; screen: ReaderScreen }) {
  const p = b.pieces[b.active],
    now = phase(p),
    row = p.completed_rows + 1
  const d = describe(p, row)
  return (
    <section className="textDesk">
      <article>
        <div className="spread">
          <h2 className="grow">{p.name}</h2>
          {!locked && <ScreenButton screen={screen} />}
          <button className="soft" disabled={locked} onClick={() => open({ name: 'measure' })}>
            {tr('코 수 실측')}
          </button>
        </div>
        <div className="instruction">
          {now === 'row' ? (
            <>
              <p>
                {row}
                {tr('단 ·')} {d.rs ? tr('겉면 RS') : tr('안면 WS')}
              </p>
              <h1>{d.work}</h1>
              <p>
                {d.before === null || d.after === null
                  ? tr('실측 코 수를 확인하세요.')
                  : d.before + tr('코 →') + ' ' + d.after + tr('코')}
              </p>
              {d.due.map((t, i) => (
                <b key={i}>
                  {t.source} · {hits(t, row)}
                  {tr('회차')}
                </b>
              ))}
            </>
          ) : (
            <h1>
              {now === 'setup'
                ? p.cast_on + tr('코 잡기')
                : now === 'manual'
                  ? p.manual[p.manual_done].source
                  : now === 'finish'
                    ? tr('남은 코 확인 ·') + ' ' + (countAt(p, row - 1) ?? tr('실측'))
                    : tr('부위 완성')}
            </h1>
          )}
        </div>
        <h3>{tr('진행표')}</h3>
        {p.sections.map((s, i) => (
          <div
            className={'instructionRow ' + (now === 'row' && s.from <= row && s.to >= row ? 'active' : '')}
            key={i}
          >
            <b>
              {s.from}–{s.to}
              {tr('단')}
            </b>
            <span>{s.source}</span>
          </div>
        ))}
        <h3>{tr('원문')}</h3>
        <p className="source">{p.source}</p>
      </article>
    </section>
  )
}
