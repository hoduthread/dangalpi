import { tr, logLabel } from './i18n.ts'
import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  Copy,
  History,
  NotebookPen,
  Pencil,
  Play,
  Pause,
  Square,
  Timer,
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
  pauseTimer,
  rowsToday,
  startTimer,
  worked,
} from './workTime'
import type { Book } from './model'
import { Icon, Modal, type Edit } from './ui'
import './log.css'

function useNow(running: boolean) {
  const [, tick] = useState(0)
  useEffect(() => {
    const interval = window.setInterval(() => tick((n) => n + 1), running ? 1000 : 30000)
    return () => window.clearInterval(interval)
  }, [running])
  return Date.now()
}

function Clock({ b }: { b: Book }) {
  const running = b.workTime?.since !== undefined
  const now = useNow(running)
  return (
    <>
      {running ? <Timer /> : <Pause />}
      <b>{clockTime(elapsed(b.workTime, now))}</b>
    </>
  )
}

export function LogButton({ b, open }: { b: Book; open: () => void }) {
  const active = b.workTime?.elapsed !== undefined
  return (
    <button
      className={'logButton' + (active ? ' timing' : '')}
      aria-label={tr('작업 로그')}
      title={tr('작업 로그 및 타이머')}
      onClick={open}
    >
      {active ? (
        <Clock b={b} />
      ) : (
        <>
          <History size={19} />
          <span>{tr('작업 로그')}</span>
        </>
      )}
    </button>
  )
}

function Today({ b, edit, summary }: { b: Book; edit: Edit; summary: () => void }) {
  const work = b.workTime
  const running = work?.since !== undefined,
    active = work?.elapsed !== undefined
  const now = useNow(running),
    start = dayStart(now)
  const count = logCount(position(b))
  return (
    <section className="today" aria-label={tr('오늘의 작업량')}>
      <div className="spread">
        <div className="timerFace">
          <small>{running ? tr('작업 중') : active ? tr('일시정지 중') : tr('작업 타이머')}</small>
          <strong>{clockTime(elapsed(work, now))}</strong>
        </div>
        <div className="row">
          <button className="primary" onClick={() => edit(running ? pauseTimer : startTimer)}>
            {running ? <Pause size={16} /> : <Play size={16} />}
            {running ? tr('일시정지') : active ? tr('재개') : tr('시작')}
          </button>
          {active && (
            <button className="timerStop" onClick={() => edit(finishTimer)}>
              <Square size={16} />
              {tr('종료')}
            </button>
          )}
        </div>
      </div>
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
          <b>{clockTime(worked(work, now, start))}</b>
        </div>
      </div>
      <div className="spread">
        <small>
          {tr('누적')} {duration(worked(work, now))}
        </small>
        <button className="link" onClick={summary}>
          {tr('오늘 요약 복사')} <ChevronRight size={16} />
        </button>
      </div>
    </section>
  )
}

type View = 'list' | 'write' | 'copy' | 'restore' | 'delete' | 'summary'
type Props = { b: Book; edit: Edit; close: () => void; restored: () => void }
export function WorkLog({ b, edit, close, restored }: Props) {
  const [view, setView] = useState<View>('list')
  const [date, setDate] = useState('')
  const [mine, setMine] = useState(false)
  const [limit, setLimit] = useState(50)
  const [selected, select] = useState(-1)
  const [draft, setDraft] = useState('')
  const [feedback, say] = useState('')
  const preview = useRef<HTMLTextAreaElement>(null)
  const entries = b.log ?? []
  const entry = entries[selected]
  const days = [...new Set(entries.map((e) => logDay(e.at)))].reverse()
  const matches = entries
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => (!date || logDay(e.at) === date) && (!mine || e.text))
  const back = () => {
    setView('list')
    say('')
  }
  function write(index = -1) {
    select(index)
    setDraft(entries[index]?.text ?? '')
    setView('write')
  }
  function save() {
    if (!draft.trim()) return
    edit((v) => {
      if (selected < 0) (v.log ??= []).push(workNote(v, draft.trim()))
      else v.log![selected].text = draft.trim()
    })
    if (selected < 0) setDate('')
    back()
  }
  async function copy() {
    const field = preview.current!
    field.focus()
    field.select()
    try {
      await navigator.clipboard.writeText(field.value)
      say(tr('복사했어요. 원하는 곳에 붙여넣으세요.'))
    } catch {
      say(tr('선택된 글을 직접 복사하세요.'))
    }
  }
  if (view === 'write')
    return (
      <Modal key={view} title={entry ? tr('기록 수정') : tr('기록 남기기')} close={back}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <label>
            {tr('작업 내용')}
            <textarea
              data-initial-focus
              rows={7}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={tr('오늘 뜬 부분이나 다음에 할 일을 적거나 붙여넣으세요.')}
            />
          </label>
          <footer>
            {entry && (
              <Icon
                label={tr('기록 삭제')}
                className="danger"
                icon={Trash2}
                onClick={() => setView('delete')}
              />
            )}
            <div className="grow" />
            <button type="button" onClick={back}>
              {tr('취소')}
            </button>
            <button className="primary" disabled={!draft.trim()}>
              {tr('저장')}
            </button>
          </footer>
        </form>
      </Modal>
    )
  if (view === 'copy' || view === 'summary')
    return (
      <Modal
        key={view}
        title={view === 'summary' ? tr('오늘의 요약') : tr('텍스트 복사')}
        close={back}
        wide
      >
        <label>
          {tr('복사할 내용')}
          <textarea
            ref={preview}
            rows={10}
            defaultValue={
              view === 'summary'
                ? draft
                : logText(
                    b.title,
                    matches.map(({ e }) => e),
                  )
            }
          />
        </label>
        <small role="status">
          {feedback || tr('필요한 부분만 편집해서 복사하세요. 원래 기록은 바뀌지 않아요.')}
        </small>
        <footer>
          <button onClick={back}>{tr('목록으로')}</button>
          <button className="primary" onClick={copy}>
            <Copy />
            {tr('복사하기')}
          </button>
        </footer>
      </Modal>
    )
  if (view === 'delete')
    return (
      <Modal key={view} title={tr('이 글을 지울까요?')} close={back}>
        <p>{tr('직접 쓴 글만 삭제돼요. 단수와 자동 기록은 그대로 남아요.')}</p>
        <footer>
          <button onClick={back}>{tr('취소')}</button>
          <button
            className="primary"
            onClick={() => {
              edit((v) => {
                v.log!.splice(selected, 1)
              })
              if (!entries.some((e, i) => i !== selected && logDay(e.at) === date)) setDate('')
              back()
            }}
          >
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
    <Modal key={view} title={tr('작업 로그')} close={close} wide>
      <div className="logTop spread">
        <b>{b.title}</b>
        <button className="primary" onClick={() => write()}>
          <Plus />
          {tr('기록 남기기')}
        </button>
      </div>
      <Today
        b={b}
        edit={edit}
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
        {shown.map(({ e, i }, j) => {
          const day = logDay(e.at)
          const available = canRestore(b, e)
          return (
            <div key={i}>
              {(!j || logDay(shown[j - 1].e.at) !== day) && <h3>{day}</h3>}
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
                  <span className={'logIcon ' + (e.text ? 'written' : '')}>
                    {e.text ? <NotebookPen /> : e.action.endsWith('완료') ? <Check /> : <History />}
                  </span>
                  <span className="logBody">
                    <b>
                      {logLabel(e.action)} {logCount(e) && <em>{logCount(e)}</em>}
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
                {e.text && (
                  <Icon label={tr('기록 수정')} icon={Pencil} size={16} onClick={() => write(i)} />
                )}
              </div>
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
