import { tr, logLabel } from './i18n.ts'
import { countFeature } from './visits'
import { useState } from 'react'
import {
  CalendarDays,
  ChartColumn,
  Images,
  List,
  Check,
  ChevronRight,
  Copy,
  History,
  NotebookPen,
  Pencil,
  Play,
  Pause,
  Timer,
  Square,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import {
  canRestore,
  finishTimer,
  logCount,
  logDay,
  logText,
  logTime,
  position,
  previewProgress,
  restoreProgress,
  todayText,
  workNote,
} from './log'
import {
  clockTime,
  dayStart,
  duration,
  elapsed,
  finishEstimate,
  pauseEstimate,
  pauseTimer,
  rowsToday,
  startManual,
  timeLabel,
  timeTotals,
  type Estimate,
} from './workTime'
import type { Book } from './model'
import { Icon, Modal, type Edit } from './ui'
import { WorkCalendar } from './WorkCalendar'
import { PhotoPicker, PhotoStrip, PhotoGallery, emptyPhotos } from './WorkPhotos'
import type { PhotoFiles } from './photos'
import { LogCopy } from './LogCopy'
import { CardButton, RecordCard } from './RecordCard'
import type { ProjectDay } from './calendar'
import { useNow } from './useNow'
import './log.css'

type TimerProps = { b: Book; edit: Edit; estimate?: Estimate; resumeAuto: () => void }

function useClock({ b, edit, estimate, resumeAuto }: TimerProps) {
  const work = b.workTime
  const paused = work?.pausedEstimate
  const manual = work?.elapsed !== undefined
  const now = useNow(work?.since !== undefined || !!estimate)
  const gap = estimate ? Math.max(0, now - estimate.since) : 0
  const stopped = !!estimate && gap >= estimate.limit
  const time = clockTime(
    estimate ? estimate.elapsed + Math.min(gap, estimate.limit) : (paused?.elapsed ?? elapsed(work, now)),
  )
  const state = estimate
    ? stopped
      ? 'expired'
      : 'estimating'
    : work?.since !== undefined
      ? 'running'
      : manual || paused
        ? 'paused'
        : 'idle'
  const running = state === 'estimating' || state === 'running'
  const status = tr(
    {
      expired: '자동 일시정지',
      estimating: '시간 추정 중',
      running: '작업 중',
      paused: '일시정지 중',
      idle: '작업 타이머',
    }[state],
  )
  const action =
    stopped || paused
      ? tr('추정 타이머 재개')
      : tr(running ? '타이머 일시정지' : manual ? '타이머 재개' : '타이머 시작')
  function toggle() {
    if (stopped || paused) resumeAuto()
    else if (estimate) edit((book) => pauseEstimate(book, estimate))
    else edit(running ? pauseTimer : (book) => startManual(book))
    if (state === 'idle' && b.kind !== 'demo') countFeature('timer')
  }
  return { now, state, manual, paused, running, stopped, time, status, action, toggle }
}

export function LogControls({ open, ...props }: TimerProps & { open: () => void }) {
  const { state, running, stopped, time, status, action, toggle } = useClock(props)
  const timing = state !== 'idle'
  const Toggle = running || stopped ? Pause : Play
  return (
    <div className="logControls" data-state={state} role="group" aria-label={tr('작업 로그 및 타이머')}>
      <button
        className="timerToggle"
        type="button"
        title={action}
        aria-label={action}
        onKeyDown={(e) => {
          if (e.key !== ' ' && e.key !== 'Enter') return
          e.stopPropagation()
          if (e.repeat) e.preventDefault()
        }}
        onClick={(e) => {
          // Pointer users can go straight back to the Space shortcut for rows.
          if (e.detail) e.currentTarget.blur()
          toggle()
        }}
      >
        <Toggle fill="currentColor" aria-hidden="true" />
      </button>
      <button
        className={'logButton' + (timing ? ' timing' : '')}
        aria-label={tr('작업 로그')}
        aria-description={timing ? status + ' · ' + time : undefined}
        aria-haspopup="dialog"
        title={props.estimate ? status + ' · ' + tr('작업 로그') : tr('작업 로그 및 타이머')}
        onClick={open}
      >
        <History size={19} />
        {timing ? <b>{time}</b> : <span>{tr('작업 로그')}</span>}
      </button>
    </div>
  )
}

function Today({ summary, card, ...props }: TimerProps & { summary: () => void; card: () => void }) {
  const { b, edit, estimate } = props
  const work = b.workTime
  const { now, state, running, manual, paused, stopped, time, status, toggle } = useClock(props)
  const today = timeTotals(work, now, dayStart(now))
  const total = timeTotals(work, now)
  const count = logCount(position(b))
  return (
    <section className="today" aria-label={tr('오늘의 작업량')}>
      <div className="spread">
        <div className="timerFace">
          <small>{status}</small>
          <strong className={stopped ? 'timerPulse' : undefined}>{time}</strong>
        </div>
        <div className="row">
          <button className="primary" onClick={toggle}>
            {running ? <Pause size={16} /> : <Play size={16} />}
            {tr(running ? '일시정지' : state === 'idle' ? '시작' : '재개')}
          </button>
          {estimate && !stopped && (
            <button
              className="timerStop"
              title={tr('수동 타이머 시작')}
              onClick={() => {
                edit((book) => startManual(book, estimate))
                if (b.kind !== 'demo') countFeature('timer')
              }}
            >
              <Timer size={16} />
              {tr('수동 시작')}
            </button>
          )}
          {(manual || paused) && (
            <button className="timerStop" onClick={() => edit(paused ? finishEstimate : finishTimer)}>
              <Square size={16} />
              {tr('종료')}
            </button>
          )}
        </div>
      </div>
      {manual && !running && (
        <small className="estimateHint">
          {tr('한 단을 완료하면 수동 타이머가 다시 시작돼요. 멈춰 있던 시간은 더하지 않아요.')}
        </small>
      )}
      {paused && (
        <small className="estimateHint">
          {tr(
            '여기까지 기록했어요. 단을 완료하면 한 단 시간에서 이미 잰 만큼을 빼고 더한 뒤 자동으로 재개해요.',
          )}
        </small>
      )}
      {estimate && (
        <small className="estimateHint">
          {stopped
            ? tr(
                '재개를 누르면 멈춘 시점까지 기록해요. 바로 단을 완료하면 평소 한 단 시간으로 추정하고 다시 시작해요.',
              )
            : tr(
                '다음 단을 완료하면 작업 시간에 더해요. {0} 동안 단 완료가 없으면 자동으로 멈춰요.',
                duration(estimate.limit),
              )}
        </small>
      )}
      {!work?.pace?.length && work?.rowEstimates?.some((row) => row.ms === undefined) && (
        <small className="estimateHint">
          {tr('아직 이 도안의 한 단 시간을 몰라요. 한 단을 온전히 재면 앞서 놓친 시간도 추정해서 더해요.')}
        </small>
      )}
      <div className="todayStats">
        <div>
          <small>{tr('오늘 뜬 단수')}</small>
          <b>
            {rowsToday(b.log ?? [], now)}
            {tr('단')}
          </b>
        </div>
        <div>
          <small>{tr('현재 코 수')}</small>
          <b>{count || '—'}</b>
        </div>
        <div>
          <small>{tr('오늘 작업 시간')}</small>
          <b>{timeLabel(clockTime(today.ms), today.approximate)}</b>
        </div>
      </div>
      <div className="spread">
        <small>
          {tr('누적')} {timeLabel(duration(total.ms), total.approximate)}
        </small>
        <CardButton open={card} />
        <button className="link" onClick={summary}>
          {tr('오늘 요약 복사')} <ChevronRight size={16} />
        </button>
      </div>
    </section>
  )
}

type View = 'list' | 'calendar' | 'photos' | 'write' | 'copy' | 'restore' | 'delete' | 'summary'
type Props = TimerProps & {
  close: () => void
  restored: () => void
  saveRecord: (change: (b: Book) => void, files: PhotoFiles) => Promise<void>
}
export function WorkLog({ b, edit, estimate, resumeAuto, close, restored, saveRecord }: Props) {
  const [view, setView] = useState<View>('list')
  const [recap, showRecap] = useState(false)
  const [card, setCard] = useState<{ at: number; project: ProjectDay }>()
  const [date, setDate] = useState('')
  const [mine, setMine] = useState(false)
  const [limit, setLimit] = useState(50)
  const [selected, select] = useState(-1)
  const [draft, setDraft] = useState('')
  const [photos, setPhotos] = useState(emptyPhotos)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [origin, setOrigin] = useState<'list' | 'photos'>('list')
  const entries = b.log ?? []
  const entry = entries[selected]
  const back = () => setView('list')
  if (card) return <RecordCard {...card} close={() => setCard(undefined)} />
  const tabs = (
    <div className="manageNav logTabs">
      <button aria-pressed={view === 'list'} onClick={back}>
        <List size={16} />
        {tr('목록')}
      </button>
      <button aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>
        <CalendarDays size={16} />
        {tr('달력')}
      </button>
      <button aria-pressed={view === 'photos'} onClick={() => setView('photos')}>
        <Images size={16} />
        {tr('사진')}
      </button>
      <button
        className="openRecap"
        onClick={() => {
          showRecap(true)
          countFeature('recap')
        }}
        aria-haspopup="dialog"
      >
        <ChartColumn size={16} />
        {tr('뜨개 결산')}
      </button>
    </div>
  )
  if (view === 'calendar' || recap)
    return (
      <WorkCalendar
        b={b}
        estimate={estimate}
        tabs={tabs}
        close={close}
        recap={recap}
        back={() => showRecap(false)}
      />
    )
  if (view === 'photos')
    return (
      <Modal title={tr('작업 로그')} actions={tabs} close={close} wide>
        <PhotoGallery title={b.title} entries={entries} write={write} />
      </Modal>
    )
  // A long-running project can have thousands of entries on just a handful of days.
  const labels = new Map<number, string>()
  const matches = entries
    .map((e, i) => {
      const start = dayStart(e.at)
      if (!labels.has(start)) labels.set(start, logDay(e.at))
      return { e, i, day: labels.get(start)! }
    })
    .filter(({ e, day }) => (!date || day === date) && (!mine || e.text || e.photos?.length))
  const days = [...labels.values()].reverse()
  function write(index = -1) {
    setOrigin(view === 'photos' ? 'photos' : 'list')
    setPhotos({ ids: entries[index]?.photos ?? [], files: new Map() })
    fail('')
    select(index)
    setDraft(entries[index]?.text ?? '')
    setView('write')
  }
  function finish() {
    setPhotos(emptyPhotos())
    setView(origin)
  }
  async function save(remove = false) {
    if (busy || (!remove && !draft.trim() && !photos.ids.length)) return
    wait(true)
    fail('')
    try {
      await saveRecord(
        (v) => {
          if (remove) {
            v.log!.splice(selected, 1)
            return
          }
          const note = selected < 0 ? workNote(v, draft.trim()) : v.log![selected]
          if (selected < 0) (v.log ??= []).push(note)
          note.text = draft.trim()
          if (photos.ids.length) note.photos = photos.ids
          else delete note.photos
        },
        remove ? new Map() : photos.files,
      )
      if (selected < 0 || (remove && !entries.some((e, i) => i !== selected && logDay(e.at) === date)))
        setDate('')
      finish()
    } catch {
      fail(tr('기록을 저장하지 못했어요. 기기 여유 공간을 확인하고 다시 시도하세요.'))
    } finally {
      wait(false)
    }
  }
  if (view === 'write')
    return (
      <Modal
        key={view}
        title={entry ? tr('기록 수정') : tr('기록 남기기')}
        close={() => {
          if (!busy) finish()
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <label>
            {tr('작업 내용')}
            <textarea
              data-initial-focus
              rows={5}
              readOnly={busy}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={tr('오늘 뜬 부분이나 다음에 할 일을 적거나 붙여넣으세요.')}
            />
          </label>
          <PhotoPicker draft={photos} change={setPhotos} busy={busy} processing={wait} />
          {error && (
            <p role="alert" className="danger">
              {error}
            </p>
          )}
          <footer>
            {entry && (
              <Icon
                label={tr('기록 삭제')}
                disabled={busy}
                className="danger"
                icon={Trash2}
                onClick={() => setView('delete')}
              />
            )}
            <div className="grow" />
            <button type="button" disabled={busy} onClick={finish}>
              {tr('취소')}
            </button>
            <button className="primary" disabled={busy || (!draft.trim() && !photos.ids.length)}>
              {tr('저장')}
            </button>
          </footer>
        </form>
      </Modal>
    )
  if (view === 'copy' || view === 'summary')
    return (
      <LogCopy
        title={view === 'summary' ? tr('오늘의 요약') : tr('텍스트 복사')}
        close={back}
        back={tr('목록으로')}
        text={
          view === 'summary'
            ? draft
            : logText(
                b.title,
                matches.map(({ e }) => e),
              )
        }
      />
    )
  if (view === 'delete')
    return (
      <Modal
        key={view}
        title={entry.photos?.length ? tr('이 기록을 지울까요?') : tr('이 글을 지울까요?')}
        close={() => {
          if (!busy) setView('write')
        }}
      >
        <p>
          {entry.photos?.length
            ? tr('이 기록의 사진과 글을 지워요. 이전 백업과 Drive 사진 파일은 남아요.')
            : tr('직접 쓴 글만 삭제돼요. 단수와 자동 기록은 그대로 남아요.')}
        </p>
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <footer>
          <button disabled={busy} onClick={() => setView('write')}>
            {tr('취소')}
          </button>
          <button className="primary" disabled={busy} onClick={() => void save(true)}>
            {tr('삭제')}
          </button>
        </footer>
      </Modal>
    )
  if (view === 'restore') {
    const target = previewProgress(b, entry)
    return (
      <Modal key={view} title={tr('이 시점으로 돌아갈까요?')} close={back}>
        <div className="advanceSummary">
          <span>
            {logDay(entry.at)} · {logTime(entry.at)} · {entry.part}
          </span>
          <strong>{logLabel(entry.action)}</strong>
          <span>
            {target.part} · {logLabel(target.position)}
            {target.stitches !== null && target.stitches > 0 && ' · ' + target.stitches + tr('코')}
          </span>
        </div>
        <p>
          {b.kind === 'text'
            ? tr('이 부위의 진행과 코 수 실측 기록만 복원해요.')
            : !b.regions.length
              ? tr('단수만 복원해요. 읽는 줄은 그대로예요.')
              : tr('이 도안의 구간별 진행 위치를 복원해요. 코 수는 현재 설정으로 다시 계산해요.')}{' '}
          {tr('필기, 메모와 이후 작업 로그는 남아요.')}
        </p>
        <footer>
          <button onClick={back}>{tr('취소')}</button>
          <button
            className="primary"
            onClick={() => {
              edit((v) => restoreProgress(v, selected))
              restored()
            }}
          >
            <RotateCcw />
            {tr('이 시점으로 복원')}
          </button>
        </footer>
      </Modal>
    )
  }
  const shown = matches.slice(-limit).reverse()
  return (
    <Modal key={view} title={tr('작업 로그')} close={close} actions={tabs} wide>
      <div className="logTop spread">
        <b>{b.title}</b>
        <button className="primary" onClick={() => write()}>
          <Plus />
          {tr('기록 남기기')}
        </button>
      </div>
      <Today
        b={b}
        estimate={estimate}
        resumeAuto={resumeAuto}
        edit={edit}
        card={() => {
          const at = Date.now(),
            start = dayStart(at)
          setCard({
            at,
            project: {
              id: b.id,
              title: b.title,
              rows: rowsToday(entries, at),
              ...timeTotals(b.workTime, at, start),
              entries: entries.filter((e) => e.at >= start && e.at <= at),
            },
          })
        }}
        summary={() => {
          setDraft(todayText(b))
          setView('summary')
        }}
      />
      <div className="logFilters">
        <select
          aria-label={tr('기록 날짜')}
          value={date}
          onChange={(e) => {
            setDate(e.target.value)
            setLimit(50)
          }}
        >
          <option value="">{tr('전체 날짜')}</option>
          {days.map((day) => (
            <option key={day}>{day}</option>
          ))}
        </select>
        <button aria-pressed={mine} onClick={() => setMine(!mine)}>
          {tr('내 글만')}
        </button>
        <button disabled={!matches.length} onClick={() => setView('copy')}>
          <Copy size={16} />
          {tr('텍스트 복사')}
        </button>
      </div>
      <div className="logList">
        {!shown.length && (
          <div className="logEmpty">
            <History size={24} />
            <b>{mine ? tr('직접 쓴 글이 없어요.') : tr('아직 기록이 없어요.')}</b>
            <p>{tr('단을 완료하거나 되돌리면 여기에 자동으로 기록돼요.')}</p>
          </div>
        )}
        {shown.map(({ e, i, day }, j) => {
          const available = canRestore(b, e)
          return (
            <div key={i}>
              {(!j || shown[j - 1].day !== day) && <h3>{day}</h3>}
              <div className="logRow">
                <button
                  className="logEntry"
                  disabled={!available}
                  onClick={() => {
                    select(i)
                    setView('restore')
                  }}
                >
                  <time>{logTime(e.at)}</time>
                  <span className={'logIcon ' + (e.text || e.photos?.length ? 'written' : '')}>
                    {e.photos?.length ? (
                      <Images />
                    ) : e.text ? (
                      <NotebookPen />
                    ) : e.action.endsWith('완료') ? (
                      <Check />
                    ) : (
                      <History />
                    )}
                  </span>
                  <span className="logBody">
                    <b>
                      {e.photos?.length && !e.text ? tr('작업 사진') : logLabel(e.action)}{' '}
                      {logCount(e) && <em>{logCount(e)}</em>}
                    </b>
                    <small>
                      {e.part}
                      {!e.action.endsWith('완료') && ' · ' + logLabel(e.position)}
                    </small>
                    {e.text && <span className="logText">{e.text}</span>}
                    {!e.point && <small>{tr('구간 변경 전 기록 · 조회만 가능')}</small>}
                  </span>
                  {available && <ChevronRight size={16} />}
                </button>
                {(e.text || !!e.photos?.length) && (
                  <Icon label={tr('기록 수정')} icon={Pencil} size={16} onClick={() => write(i)} />
                )}
              </div>
              {!!e.photos?.length && <PhotoStrip title={b.title} entries={[e]} />}
            </div>
          )
        })}
        {matches.length > limit && (
          <button className="soft" onClick={() => setLimit(limit + 50)}>
            {tr('이전 기록 더 보기')}
          </button>
        )}
      </div>
      {shown.length > 0 && (
        <small>{tr('기록을 누르면 그 시점의 진행 상태를 확인하고 복원할 수 있어요.')}</small>
      )}
    </Modal>
  )
}
