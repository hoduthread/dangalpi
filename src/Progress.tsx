import {
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Circle,
  Ellipsis,
  Layers,
  NotebookPen,
  Plus,
  Repeat2,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  PanelsTopLeft,
  Target,
} from 'lucide-react'
import {
  type Book,
  type Region,
  countAt,
  current,
  describe,
  face,
  hits,
  limit,
  modes,
  openEnd,
  phase,
  rowProgress,
  status,
  step,
  total,
} from './model'
import { useId, useState, type ReactNode } from 'react'
import { type Base, Icon, Modal } from './ui'
import { Counters } from './Counters'
import { Resume } from './RowFinder'
type Props = Base & {
  locked: boolean
  advance: (action: 1 | 0 | -1) => void
  select: () => void
  go: () => void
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
            완료 구간 <span>{b.index}</span>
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
                  title={s.title + ' 원문 보기'}
                >
                  <CheckCircle2 />
                  <span>{s.title}</span>
                  <small>
                    {s.page + 1}쪽 · {s.done}단
                  </small>
                </button>
                <Icon
                  icon={Ellipsis}
                  size={16}
                  label={s.title + ' 수정'}
                  onClick={() => open({ name: 'region', index: i, draft: s })}
                />
              </div>
            ))}
        </div>
      )}
    </div>
  )
}

export function Sections({ b, open, select, go }: Props) {
  return (
    <div className="sections">
      <div className="spread">
        <h3>
          <Layers />
          구간 목록 <small>{b.regions.length}</small>
        </h3>
        <Icon icon={Plus} label="구간 추가" onClick={select} />
      </div>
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
                {!openEnd(s) && ' / ' + limit(s)}단
              </small>
            </button>
            <Icon
              size={16}
              icon={Ellipsis}
              label={s.title + ' 수정'}
              onClick={() => open({ name: 'region', index: i, draft: s })}
            />
          </div>
        )
      })}
      {!b.regions.length && <p>도안을 드래그해 첫 구간을 지정하세요.</p>}
    </div>
  )
}
export function Tasks({ r, open }: { r: Region; open: Base['open'] }) {
  const { row } = status(r)
  return (
    <div className="taskList">
      <div className="spread">
        <h3>
          <Repeat2 />
          단별 작업
        </h3>
        <Icon
          icon={r.counters.length ? SlidersHorizontal : Plus}
          label="단별 작업 설정"
          onClick={() => open({ name: 'tasks' })}
        />
      </div>
      {!r.counters.length && (
        <button className="emptyTask" onClick={() => open({ name: 'tasks' })}>
          특정 단에 할 작업 추가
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
                {t.label} {t.delta !== 0 && (t.delta > 0 ? ' +' : ' ') + t.delta + '코'}
              </b>
              <small>
                {t.interval}단마다 · {done}
                {goal ? ' / ' + goal : ''}회 완료
              </small>
            </span>
            <em>
              {due
                ? '이번 단'
                : (!openEnd(r) && next >= r.first + limit(r)) || (goal && done === goal)
                  ? '완료'
                  : next + '단 · ' + (next - row) + '단 뒤'}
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
  const r = current(b),
    p = b.pieces[b.active],
    state = p ? phase(p) : ''
  const complete = p ? state === 'done' : !r && !!b.regions.length
  const done = p ? p.completed_rows : r?.done || 0
  const max = p ? total(p) : r && !openEnd(r) ? limit(r) : 0
  const n = p ? (state === 'row' ? done + 1 : done) : r ? r.first + r.done : 0
  const overall = rowProgress(b)
  const section = state === 'row' ? p.sections.find((s) => s.from <= n && n <= s.to) : null
  const offset = r && r.first !== 1
  const info = r ? status(r) : null
  const taskNames = info?.due
    .map((t) => t.label + (t.delta ? ' ' + (t.delta > 0 ? '+' : '') + t.delta + '코' : ''))
    .join(', ')
  const side = p ? (state === 'row' ? (describe(p, n).rs ? '겉면 RS' : '안면 WS') : '') : r ? face(r) : ''
  const nowNote = r?.notes[done]
  const est =
    info && r!.initial
      ? info.before > 0
        ? info.before +
          '코' +
          (info.before !== info.after ? ' → ' + (info.after > 0 ? info.after + '코' : '확인 필요') : '')
        : '코 수 확인 필요'
      : ''
  const prevDisabled = p ? !step(p) : !b.index && !done
  const hasSections = !p && b.regions.length > 0
  const manageButton = !locked && (
    <button className="manageButton" aria-haspopup="dialog" onClick={() => open({ name: 'manage' })}>
      <Ellipsis size={18} /> 작업 관리
    </button>
  )
  return (
    <aside className="progressPane" aria-label="현재 작업">
      <div className="meter">
        {hasSections && !locked && (
          <SectionBar key={b.id + ':' + b.index} b={b} open={open}>
            <button className="addSection" onClick={select}>
              <Plus size={16} />
              구간 추가
            </button>
            {manageButton}
          </SectionBar>
        )}
        {r || p || complete ? (
          <>
            <div className="spread counterHead" inert={locked}>
              <button
                onClick={p || complete ? () => open({ name: 'manage' }) : go}
                title={p ? '부위 선택' : complete ? '구간 목록' : '현재 단으로 이동'}
              >
                {p ? p.name : complete ? '모두 완료' : r?.title}
                {p ? <ChevronDown size={17} /> : r && <Target size={16} />}
              </button>
              {side && !complete && <em className="tinySide">{side.split(' ')[0]}</em>}
              {r && (
                <button
                  className="mode"
                  title="구간 목표와 진행 방식 수정"
                  onClick={() => open({ name: 'region', index: b.index, draft: r })}
                >
                  {r.mode === 5 ? (
                    <>
                      <ArrowUp size={14} />
                      차트
                    </>
                  ) : r.mode === 3 && r.targetCm ? (
                    '목표 ' + r.targetCm + 'cm'
                  ) : r.mode === 2 ? (
                    '반복 ' + (Math.floor(r.done / r.rows) + 1) + ' / ' + r.times + '회'
                  ) : (
                    modes[r.mode]
                  )}
                  <SlidersHorizontal size={14} />
                </button>
              )}
            </div>
            <div className="countWrap">
              <div className="numeric">
                {complete ? (
                  <strong className="end">완성!</strong>
                ) : (
                  <>
                    <div className="rowNumber">
                      <small>{p ? '부위' : offset ? '도안' : '구간'}</small>
                      <button
                        aria-label="현재 단 설정"
                        disabled={locked || !r}
                        onClick={() => open({ name: 'jump' })}
                      >
                        {n}
                      </button>
                      <b>단</b>
                    </div>
                    {!!max && !offset && <span>/ {max}단</span>}
                  </>
                )}
              </div>
              {!complete && (
                <div className="sideLabel">
                  {side && <em>{side}</em>}
                  {!!est && <small>{est}</small>}
                </div>
              )}
            </div>
            {!complete && max > 0 && (
              <div className="bar">
                <span style={{ width: (done / max) * 100 + '%' }} />
              </div>
            )}
            <div className="rowDetails">
              {!complete && (
                <div className={'spread fine' + (offset || section ? ' hasLocalRow' : '')}>
                  <span>
                    {offset ? (
                      <>
                        구간 {done + 1}
                        {max > 0 && ' / ' + max}단
                      </>
                    ) : section ? (
                      <>
                        구간 {n - section.from + 1} / {section.to - section.from + 1}단
                      </>
                    ) : (
                      done + '단 완료'
                    )}
                  </span>
                  {r && r.times > 1 ? (
                    <span>
                      {r.mode === 5
                        ? '반복 ' + (Math.floor(done / r.rows) + 1) + ' / ' + r.times + '회'
                        : (done % r.rows) + 1 + ' / ' + r.rows + '줄'}
                    </span>
                  ) : max > 0 ? (
                    <span>{Math.round((done * 100) / max)}%</span>
                  ) : (
                    <span>직접 종료</span>
                  )}
                </div>
              )}
              <div className="spread rowSummary">
                {overall.row !== null ? (
                  <span>
                    전체 <b>{overall.row}단</b>
                    {overall.goal !== null && ' / ' + overall.goal + '단'}
                  </span>
                ) : (
                  <span>
                    전체 <b>{overall.goal}단</b>
                  </span>
                )}
                <span>누적 {overall.done}단 완료</span>
              </div>
            </div>
            <div className="actions">
              <Icon
                icon={RotateCcw}
                size={21}
                label="한 단 되돌리기"
                disabled={prevDisabled}
                onClick={() => advance(-1)}
              />
              <button
                className="primary"
                disabled={complete}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.repeat) e.preventDefault()
                  if (e.key === ' ' && (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey))
                    e.preventDefault()
                }}
                onClick={() => advance(1)}
              >
                <Check />
                {advanceLabel(b) ?? '완료됨'}
              </button>
            </div>
            {!complete && (taskNames || nowNote || est) && (
              <div
                className={'alertsSlot' + (!taskNames && !nowNote ? ' estimateOnly' : '')}
                inert={locked}
              >
                {taskNames || nowNote ? (
                  <button className="alerts" onClick={() => open({ name: nowNote ? 'note' : 'tasks' })}>
                    {taskNames && (
                      <span>
                        이번 단 · {taskNames}
                        {est && <span className="mobileStitches"> · {est}</span>}
                      </span>
                    )}
                    {nowNote && (
                      <span>
                        메모 · {nowNote}
                        {!taskNames && est && <span className="mobileStitches"> · {est}</span>}
                      </span>
                    )}
                  </button>
                ) : (
                  <span>{est}</span>
                )}
              </div>
            )}
            {r && openEnd(r) && (
              <div className="row manualTools" inert={locked}>
                {r.mode === 4 && (
                  <>
                    <Icon
                      icon={ChevronUp}
                      label="이전 줄"
                      onClick={() => edit((d) => (current(d)!.cursor = Math.max(0, r.cursor - 1)))}
                    />
                    {r.cursor + 1} / {r.rows}줄
                    <Icon
                      icon={ChevronDown}
                      label="다음 줄"
                      onClick={() => edit((d) => (current(d)!.cursor = Math.min(r.cursor + 1, r.rows - 1)))}
                    />
                  </>
                )}
                <button onClick={() => advance(0)}>
                  구간 종료 <ChevronRight />
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="first" inert={locked}>
            <h2>어디부터 뜰까요?</h2>
            <p>도안에서 읽을 범위를 드래그하면 한 단씩 따라갈 수 있어요.</p>
            <button className="primary" onClick={select}>
              <Scan />
              구간 지정
            </button>
          </div>
        )}
        {!hasSections && manageButton}
      </div>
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
    ['sections', p ? '부위' : '구간'],
    ...(r ? [['tasks', '단별 작업']] : []),
    ['counters', '카운터'],
  ]
  return (
    <Modal title="작업 관리" close={close}>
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
                  부위 목록
                </h3>
                <Icon label="부위 추가" icon={Plus} onClick={() => open({ name: 'text' })} />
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
                      {v.completed_rows} / {total(v)}단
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
              메모 편집
            </button>
            {!p && (
              <button className="soft" onClick={reference}>
                <PanelsTopLeft size={17} />
                참고 고정
              </button>
            )}
          </div>
          {!p && <Resume b={b} open={open} />}
        </>
      )}
      {tab === 'tasks' && r && <Tasks r={r} open={open} />}
      {tab === 'counters' && <Counters b={b} open={open} edit={edit} managing />}
    </Modal>
  )
}
export function TextReader({ b, open, locked }: Base & { locked: boolean }) {
  const p = b.pieces[b.active],
    now = phase(p),
    row = p.completed_rows + 1
  const d = describe(p, row)
  return (
    <section className="textDesk">
      <article>
        <div className="spread">
          <h2>{p.name}</h2>
          <button className="soft" disabled={locked} onClick={() => open({ name: 'measure' })}>
            코 수 실측
          </button>
        </div>
        <div className="instruction">
          {now === 'row' ? (
            <>
              <p>
                {row}단 · {d.rs ? '겉면 RS' : '안면 WS'}
              </p>
              <h1>{d.work}</h1>
              <p>
                {d.before === null || d.after === null
                  ? '실측 코 수를 확인하세요.'
                  : d.before + '코 → ' + d.after + '코'}
              </p>
              {d.due.map((t, i) => (
                <b key={i}>
                  {t.source} · {hits(t, row)}회차
                </b>
              ))}
            </>
          ) : (
            <h1>
              {now === 'setup'
                ? p.cast_on + '코 잡기'
                : now === 'manual'
                  ? p.manual[p.manual_done].source
                  : now === 'finish'
                    ? '남은 코 확인 · ' + (countAt(p, row - 1) ?? '실측')
                    : '부위 완성'}
            </h1>
          )}
        </div>
        <h3>진행표</h3>
        {p.sections.map((s, i) => (
          <div
            className={'instructionRow ' + (now === 'row' && s.from <= row && s.to >= row ? 'active' : '')}
            key={i}
          >
            <b>
              {s.from}–{s.to}단
            </b>
            <span>{s.source}</span>
          </div>
        ))}
        <h3>원문</h3>
        <p className="source">{p.source}</p>
      </article>
    </section>
  )
}
