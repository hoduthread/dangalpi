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
      aria-label="작업 로그"
      title="작업 로그 및 타이머"
      onClick={open}
    >
      {active ? (
        <Clock b={b} />
      ) : (
        <>
          <History size={19} />
          <span>작업 로그</span>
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
    <section className="today" aria-label="오늘의 작업량">
      <div className="spread">
        <div className="timerFace">
          <small>{running ? '작업 중' : active ? '일시정지 중' : '작업 타이머'}</small>
          <strong>{clockTime(elapsed(work, now))}</strong>
        </div>
        <div className="row">
          <button className="primary" onClick={() => edit(running ? pauseTimer : startTimer)}>
            {running ? <Pause size={16} /> : <Play size={16} />}
            {running ? '일시정지' : active ? '재개' : '시작'}
          </button>
          {active && (
            <button className="timerStop" onClick={() => edit(finishTimer)}>
              <Square size={16} />
              종료
            </button>
          )}
        </div>
      </div>
      <div className="todayStats">
        <div>
          <small>오늘 뜬 단수</small>
          <b>{rowsToday(b.log ?? [], now)}단</b>
        </div>
        <div>
          <small>현재 코 수</small>
          <b>{count || '—'}</b>
        </div>
        <div>
          <small>오늘 작업 시간</small>
          <b>{clockTime(worked(work, now, start))}</b>
        </div>
      </div>
      <div className="spread">
        <small>누적 {duration(worked(work, now))}</small>
        <button className="link" onClick={summary}>
          오늘 요약 복사 <ChevronRight size={16} />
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
      say('복사했어요. 원하는 곳에 붙여넣으세요.')
    } catch {
      say('선택된 글을 직접 복사하세요.')
    }
  }
  if (view === 'write')
    return (
      <Modal key={view} title={entry ? '기록 수정' : '기록 남기기'} close={back}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <label>
            작업 내용
            <textarea
              data-initial-focus
              rows={7}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="오늘 뜬 부분이나 다음에 할 일을 적거나 붙여넣으세요."
            />
          </label>
          <footer>
            {entry && (
              <Icon label="기록 삭제" className="danger" icon={Trash2} onClick={() => setView('delete')} />
            )}
            <div className="grow" />
            <button type="button" onClick={back}>
              취소
            </button>
            <button className="primary" disabled={!draft.trim()}>
              저장
            </button>
          </footer>
        </form>
      </Modal>
    )
  if (view === 'copy' || view === 'summary')
    return (
      <Modal key={view} title={view === 'summary' ? '오늘의 요약' : '텍스트 복사'} close={back} wide>
        <label>
          복사할 내용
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
          {feedback || '필요한 부분만 편집해서 복사하세요. 원래 기록은 바뀌지 않아요.'}
        </small>
        <footer>
          <button onClick={back}>목록으로</button>
          <button className="primary" onClick={copy}>
            <Copy />
            복사하기
          </button>
        </footer>
      </Modal>
    )
  if (view === 'delete')
    return (
      <Modal key={view} title="이 글을 지울까요?" close={back}>
        <p>직접 쓴 글만 삭제돼요. 단수와 자동 기록은 그대로 남아요.</p>
        <footer>
          <button onClick={back}>취소</button>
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
            삭제
          </button>
        </footer>
      </Modal>
    )
  if (view === 'restore') {
    const target = previewProgress(b, entry)
    return (
      <Modal key={view} title="이 시점으로 돌아갈까요?" close={back}>
        <div className="advanceSummary">
          <span>
            {logDay(entry.at)} · {logTime(entry.at)} · {entry.part}
          </span>
          <strong>{entry.action}</strong>
          <span>
            {target.part} · {target.position}
            {target.stitches !== null && target.stitches > 0 && ' · ' + target.stitches + '코'}
          </span>
        </div>
        <p>
          {b.kind === 'text'
            ? '이 부위의 진행과 코 수 실측 기록만 복원해요.'
            : '이 도안의 구간별 진행 위치를 복원해요. 코 수는 현재 설정으로 다시 계산해요.'}{' '}
          필기, 메모와 이후 작업 로그는 남아요.
        </p>
        <footer>
          <button onClick={back}>취소</button>
          <button
            className="primary"
            onClick={() => {
              edit((v) => restoreProgress(v, selected))
              restored()
            }}
          >
            <RotateCcw />이 시점으로 복원
          </button>
        </footer>
      </Modal>
    )
  }
  const shown = matches.slice(-limit).reverse()
  return (
    <Modal key={view} title="작업 로그" close={close} wide>
      <div className="logTop spread">
        <b>{b.title}</b>
        <button className="primary" onClick={() => write()}>
          <Plus />
          기록 남기기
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
          aria-label="기록 날짜"
          value={date}
          onChange={(e) => {
            setDate(e.target.value)
            setLimit(50)
          }}
        >
          <option value="">전체 날짜</option>
          {days.map((day) => (
            <option key={day}>{day}</option>
          ))}
        </select>
        <button aria-pressed={mine} onClick={() => setMine(!mine)}>
          내 글만
        </button>
        <button disabled={!matches.length} onClick={() => setView('copy')}>
          <Copy size={16} />
          텍스트 복사
        </button>
      </div>
      <div className="logList">
        {!shown.length && (
          <div className="logEmpty">
            <History size={24} />
            <b>{mine ? '직접 쓴 글이 없어요.' : '아직 기록이 없어요.'}</b>
            <p>단을 완료하거나 되돌리면 여기에 자동으로 기록돼요.</p>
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
                      {e.action} {logCount(e) && <em>{logCount(e)}</em>}
                    </b>
                    <small>
                      {e.part}
                      {!e.action.endsWith('완료') && ' · ' + e.position}
                    </small>
                    {e.text && <span className="logText">{e.text}</span>}
                    {!e.point && <small>구간 변경 전 기록 · 조회만 가능</small>}
                  </span>
                  {available && <ChevronRight size={16} />}
                </button>
                {e.text && <Icon label="기록 수정" icon={Pencil} size={16} onClick={() => write(i)} />}
              </div>
            </div>
          )
        })}
        {matches.length > limit && (
          <button className="soft" onClick={() => setLimit(limit + 50)}>
            이전 기록 더 보기
          </button>
        )}
      </div>
      {shown.length > 0 && <small>기록을 누르면 그 시점의 진행 상태를 확인하고 복원할 수 있어요.</small>}
    </Modal>
  )
}
