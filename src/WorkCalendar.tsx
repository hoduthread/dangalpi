import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  NotebookPen,
  SlidersHorizontal,
  Timer,
  CalendarDays,
} from 'lucide-react'
import { language, logLabel, tr } from './i18n.ts'
import {
  calendarMonth,
  calendarText,
  calendarTime,
  monthStart,
  rowTotal,
  rowUnit,
  type CalendarBook,
  type ProjectDay,
} from './calendar'
import { logDay, logTime, logCount } from './log'
import { dayStart, type Estimate } from './workTime'
import { library, readCalendarExclusions, saveCalendarExclusions } from './storage'
import { Icon, Modal } from './ui'
import { LogCopy } from './LogCopy'
import { CardButton, RecordCard } from './RecordCard'
import { Recap } from './Recap'
import { Photo, PhotoStrip } from './WorkPhotos'
import { useNow } from './useNow'
import './calendar.css'

function ProjectRecord({ project, card }: { project: ProjectDay; card: () => void }) {
  const { title, rows, ms, entries } = project
  const [expanded, expand] = useState(false)
  const headline = (
    <span>
      <b>{title}</b>
      <small>
        {rowTotal(rows)} · {calendarTime(ms, project.approximate)}
      </small>
    </span>
  )
  return (
    <article className="calProject">
      {entries.length ? (
        <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {headline}
          <ChevronRight size={16} />
        </button>
      ) : (
        headline
      )}
      {expanded ? (
        <ol>
          {entries.map((e, i) => (
            <li key={i}>
              <time>{logTime(e.at)}</time>
              <div>
                {logLabel(e.action)} {logCount(e)}
                <small>
                  {e.part}
                  {!e.action.endsWith('완료') && ' · ' + logLabel(e.position)}
                </small>
                {e.text && <p>{e.text}</p>}
                {!!e.photos?.length && <PhotoStrip title={title} entries={[e]} />}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <>
          {entries.map((e, i) => e.text && <p key={i}>{e.text}</p>)}
          <PhotoStrip title={title} entries={entries} />
        </>
      )}
      <CardButton open={card} />
    </article>
  )
}

function calendarBook({ id, title, folder, log, workTime, updated, projectState }: CalendarBook) {
  return { id, title, folder, log, workTime, updated, projectState }
}
function named(book: CalendarBook) {
  return book.folder ? book.folder + ' / ' + book.title : book.title
}

export function WorkCalendar({
  b,
  estimate,
  tabs,
  close,
  recap,
  back,
}: {
  b: CalendarBook
  estimate?: Estimate
  tabs: ReactNode
  close: () => void
  recap: boolean
  back: () => void
}) {
  const [others, setOthers] = useState<CalendarBook[]>()
  const [failed, setFailed] = useState(false)
  const [retry, reload] = useState(0)
  const [scope, choose] = useState('')
  const [excluded, setExcluded] = useState(readCalendarExclusions)
  const [storageError, warn] = useState(false)
  const [filters, showFilters] = useState(false)
  const [date, select] = useState<number>()
  const [draft, preview] = useState<string>()
  const [card, setCard] = useState<{ at: number; project: ProjectDay }>()
  useEffect(() => {
    let cancelled = false
    library()
      .then((books) => {
        if (!cancelled) setOthers(books.filter((book) => book.id !== b.id).map(calendarBook))
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [b.id, retry])

  const books = useMemo(() => [calendarBook(b), ...(others ?? [])], [b, others])
  const visible = useMemo(
    () => books.filter((book) => (scope ? book.id === scope : !excluded.includes(book.id))),
    [books, scope, excluded],
  )
  const running = !recap && visible.some((book) => book.workTime?.since !== undefined)
  const now = useNow(running),
    today = dayStart(now)
  const selected = date ?? today
  const month = monthStart(selected)
  const data = useMemo(() => calendarMonth(visible, month, now), [visible, month, now])
  const day = data.days.find((d) => d.at === selected)!
  const monthLabel = new Intl.DateTimeFormat(language(), { year: 'numeric', month: 'long' }).format(month)
  const shortDate = new Intl.DateTimeFormat(language(), { month: 'long', day: 'numeric', weekday: 'short' })
  const weekday = new Intl.DateTimeFormat(language(), { weekday: 'short' })
  const hidden = books.filter((book) => excluded.includes(book.id)).length
  function include(id: string, yes: boolean) {
    const ids = yes ? excluded.filter((item) => item !== id) : [...excluded, id]
    setExcluded(ids)
    choose('')
    try {
      saveCalendarExclusions(ids)
      warn(false)
    } catch {
      warn(true)
    }
  }
  function move(delta: number) {
    const next = monthStart(month, delta)
    select(next === monthStart(today) ? undefined : next)
  }

  if (recap && others)
    return (
      <Recap
        books={books}
        estimate={estimate}
        excluded={excluded}
        initialScope={scope}
        at={selected}
        close={back}
      />
    )
  if (card) return <RecordCard {...card} close={() => setCard(undefined)} />
  if (draft !== undefined)
    return (
      <LogCopy
        title={tr('하루 기록')}
        text={draft}
        close={() => preview(undefined)}
        back={tr('달력으로')}
      />
    )
  return (
    <Modal title={tr('작업 로그')} actions={recap ? null : tabs} close={recap ? back : close} wide>
      {failed ? (
        <div role="alert" className="spread">
          {tr('작업 기록을 불러오지 못했어요.')}
          <button
            className="soft"
            onClick={() => {
              setFailed(false)
              reload(retry + 1)
            }}
          >
            {tr('다시 시도')}
          </button>
        </div>
      ) : !others ? (
        <p role="status">{tr('불러오는 중…')}</p>
      ) : (
        <div className="workCalendar">
          <section className="calMonth" aria-label={monthLabel}>
            <div className="calNav">
              <Icon icon={ChevronLeft} label={tr('이전 달')} onClick={() => move(-1)} />
              <h3 aria-live="polite">{monthLabel}</h3>
              <Icon icon={ChevronRight} label={tr('다음 달')} onClick={() => move(1)} />
              <button onClick={() => select(undefined)}>{tr('오늘')}</button>
            </div>
            <div className="calScope">
              <select
                aria-label={tr('달력에 표시할 작품')}
                value={scope}
                onChange={(e) => {
                  choose(e.target.value)
                  showFilters(false)
                }}
              >
                <option value="">{hidden ? tr('전체 작품 · {0}개 제외', hidden) : tr('전체 작품')}</option>
                <option value={b.id}>
                  {tr('현재 작품만')} · {b.title}
                </option>
                {others.map((book) => (
                  <option key={book.id} value={book.id}>
                    {named(book)}
                  </option>
                ))}
              </select>
              <Icon
                icon={SlidersHorizontal}
                label={tr('합산할 작품 선택')}
                aria-expanded={filters}
                onClick={() => showFilters(!filters)}
              />
            </div>
            {filters && (
              <div className="calFilters">
                <div className="spread">
                  <b>{tr('합산할 작품 선택')}</b>
                  <button className="link" onClick={() => showFilters(false)}>
                    {tr('완료')}
                  </button>
                </div>
                <p>
                  {tr('기록이 겹치는 사본은 체크를 해제하세요. 이 브라우저의 전체 작품 합계에서만 빠져요.')}
                </p>
                <div>
                  {books.map((book) => (
                    <label key={book.id}>
                      <input
                        type="checkbox"
                        checked={!excluded.includes(book.id)}
                        onChange={(e) => include(book.id, e.target.checked)}
                      />
                      <span>
                        {named(book)}
                        {book.id === b.id && ' · ' + tr('현재 작품')}
                        <small>
                          {logDay(book.updated)} {logTime(book.updated)}
                        </small>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            {storageError && <p role="alert">{tr('기기 공간이 부족해 화면 설정을 저장하지 못했어요.')}</p>}
            <div className="calStats">
              <div>
                <small>{tr('작업한 날')}</small>
                <b>{tr('{0}일', data.count)}</b>
              </div>
              <div>
                <small>{tr('뜬 단수')}</small>
                <b>{rowTotal(data.rows)}</b>
              </div>
              <div>
                <small>{tr('작업 시간')}</small>
                <b>{calendarTime(data.ms, data.approximate)}</b>
              </div>
            </div>
            <div className="calGrid">
              {Array.from({ length: 7 }, (_, i) => (
                <small key={i}>{weekday.format(new Date(2023, 0, 1 + i))}</small>
              ))}
              {data.days.map(({ at, projects, rows, ms, approximate }, i) => {
                const count = projects.length
                const first = projects[0]
                const label = [
                  shortDate.format(at),
                  first?.title,
                  count > 1 ? tr('외 {0}개', count - 1) : '',
                  first && rowTotal(rows),
                  first && calendarTime(ms, approximate),
                ]
                  .filter(Boolean)
                  .join(' · ')
                const note = projects.some((p) => p.entries.some((e) => e.text))
                const photo = projects
                  .map((p) => p.entries.findLast((e) => e.photos?.length)?.photos?.at(-1))
                  .find(Boolean)
                return (
                  <button
                    key={at}
                    aria-label={photo ? label + ' · ' + tr('작업 사진') : label}
                    title={label}
                    aria-pressed={selected === at}
                    aria-current={at === today ? 'date' : undefined}
                    className={first ? 'calActive' : ''}
                    onClick={() => select(at === today ? undefined : at)}
                    style={i === 0 ? { gridColumnStart: new Date(at).getDay() + 1 } : undefined}
                  >
                    <span>
                      {new Date(at).getDate()}
                      {count > 1 && <em>+{count - 1}</em>}
                    </span>
                    {first && (
                      <>
                        {photo ? (
                          <Photo key={photo} id={photo} />
                        ) : (
                          <span className="calName">{first.title}</span>
                        )}
                        <strong>
                          {rows ? (
                            <>
                              {rows}
                              <span>{rowUnit(rows)}</span>
                            </>
                          ) : photo ? null : note ? (
                            <NotebookPen />
                          ) : ms ? (
                            <Timer />
                          ) : (
                            '•'
                          )}
                        </strong>
                      </>
                    )}
                  </button>
                )
              })}
            </div>
          </section>
          <section className="calDetail" key={selected} aria-label={tr('하루 기록')}>
            <div className="spread">
              <h3>{shortDate.format(selected)}</h3>
              {day.projects.length > 0 && (
                <button className="link" onClick={() => preview(calendarText(day, logDay(selected)))}>
                  <Copy size={16} />
                  {tr('하루 기록 복사')}
                </button>
              )}
            </div>
            {day.projects.length ? (
              <>
                <p>
                  {tr('작품 {0}개', day.projects.length)} · {rowTotal(day.rows)} ·{' '}
                  {calendarTime(day.ms, day.approximate)}
                </p>
                {day.projects.map((project) => (
                  <ProjectRecord
                    project={project}
                    key={project.id}
                    card={() => setCard({ at: selected, project })}
                  />
                ))}
              </>
            ) : (
              <div className="calEmpty">
                <CalendarDays size={25} />
                <p>{tr('이날은 작업 기록이 없어요.')}</p>
              </div>
            )}
          </section>
        </div>
      )}
    </Modal>
  )
}
