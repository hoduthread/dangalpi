import { tr, language, logLabel } from './i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { ChevronRight, History, Search, Undo2 } from 'lucide-react'
import {
  current,
  face,
  finalStitches,
  limit,
  matchingRows,
  openEnd,
  readingBand,
  status,
  upcoming,
  type Book,
  type Region,
} from './model'
import { applyMatch, matchingCheckpoint, position, restoreProgress } from './log'
import { useCanvas } from './render'
import { hasPartial, repeatStep } from './repeats'
import { Modal, type Base } from './ui'
import './finder.css'

const stamp = () =>
  new Intl.DateTimeFormat(language(), {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const finished = (r: Region, n: number) => (n ? tr('{0}단까지 완료', r.first + n - 1) : tr('구간 시작 전'))
const atEnd = (r: Region) => !openEnd(r) && r.done === limit(r)
function nextLabel(r: Region) {
  if (atEnd(r)) return tr('구간 끝')
  const { row, delta } = status(r)
  const step = repeatStep(r, r.done)
  return [
    tr('다음') + ' ' + tr('{0}단', row),
    face(r).split(' ')[0],
    hasPartial(r) && tr('원문 {0}단', step.source),
    step.times > 1 && !openEnd(r) && step.pass > 0 && step.pass + '/' + step.times + tr('회차'),
    delta !== 0 && Math.abs(delta) + tr('코') + ' ' + (delta > 0 ? tr('늘림') : tr('줄임')),
  ]
    .filter(Boolean)
    .join(' · ')
}

export function Resume({ b, open }: Pick<Base, 'b' | 'open'>) {
  const last = b.log?.findLast((e) => e.point && !e.text && !e.action.startsWith('작업 종료'))
  const r = current(b) ?? b.regions.at(-1)
  if (!r) return null
  const future = current(b) ? upcoming(r) : []
  const end = finalStitches(r)
  const step = repeatStep(r, r.done)
  const lastRepeat = step.finalBlock && step.times > 1 && step.pass === step.times
  const count = r.initial && status(r).before
  return (
    <div className="resumeBox">
      <div className="spread">
        <b>
          {finished(r, r.done)}
          {count > 0 && ' ' + tr('· 예상') + ' ' + count + tr('코')}
        </b>
        {last && (
          <small>
            {tr('최근 진행 ·')} {stamp().format(last.at)}
          </small>
        )}
      </div>
      {current(b) && <span>{nextLabel(r)}</span>}
      {future.slice(0, 2).map((task, i) => (
        <small key={i}>
          {task.away}
          {tr('단 뒤 ·')} {task.label} ({tr('{0}단', task.row)})
        </small>
      ))}
      {current(b) && r.notes[r.done + 1] && (
        <small>
          {tr('다음 단 메모 ·')} {r.notes[r.done + 1]}
        </small>
      )}
      {current(b) && lastRepeat && (
        <small>
          {tr('마지막 반복이에요')}
          {end && end > 0 ? ' ' + tr('· 완성 예상') + ' ' + end + tr('코') : ''}
        </small>
      )}
      <button onClick={() => open({ name: 'finder' })}>
        <Search size={16} />
        {tr('코 수로 단 찾기')}
        <ChevronRight size={16} />
      </button>
    </div>
  )
}

export function RegionPreview({ b, r, whole = false }: { b: Book; r: Region; whole?: boolean }) {
  const { canvas, error } = useCanvas(b, r.page)
  const ref = useRef<HTMLCanvasElement>(null)
  const [zoomed, zoom] = useState(false)
  useEffect(() => {
    if (!canvas || !ref.current) return
    const target = ref.current
    const [x, y, w, h] = whole ? r.rect : readingBand(r)
    target.width = Math.max(1, Math.round(w * canvas.width))
    target.height = Math.max(1, Math.round(h * canvas.height))
    target
      .getContext('2d')!
      .drawImage(
        canvas,
        x * canvas.width,
        y * canvas.height,
        w * canvas.width,
        h * canvas.height,
        0,
        0,
        target.width,
        target.height,
      )
  }, [canvas, r, whole])
  return canvas ? (
    <div className={whole ? 'findStrip wholeRegion' : 'findStrip'}>
      <button
        type="button"
        aria-label={tr('원문 확대')}
        aria-pressed={zoomed}
        onClick={() => zoom(!zoomed)}
      >
        <canvas ref={ref} aria-label={tr('도안 원문 미리보기')} />
      </button>
    </div>
  ) : (
    <small>{error || tr('원문을 불러오는 중…')}</small>
  )
}

type Props = Omit<Base, 'notice'> & { close: () => void; follow: () => void }
export function RowFinder({ b, edit, open, close, follow }: Props) {
  const [index, setIndex] = useState(Math.min(b.index, b.regions.length - 1))
  const r = b.regions[index]
  const [result, setResult] = useState<{ matches: number[]; count: number }>()
  const [choice, choose] = useState(0)
  const [changed, setChanged] = useState(false)
  const matches = result?.matches ?? []
  const done = matches[choice]
  const candidate = { ...r, done }
  const same = done === r.done
  const checkpoint = done === undefined ? -1 : matchingCheckpoint(b, index, done)
  const canSwitch = b.index > 0 && current(b)?.done === 0
  const prior = b.index - 1
  const hasShaping = r.counters.some((t) => t.delta !== 0)
  const start = Math.floor(choice / 5) * 5
  const next = atEnd(candidate) ? b.regions[index + 1] : candidate
  const summary = position(b)
  const logButton = (
    <button className="link" onClick={() => open({ name: 'log' })}>
      <History size={16} />
      {tr('작업 로그 확인')}
    </button>
  )
  if (changed)
    return (
      <Modal title={tr('진행 위치를 변경했어요')} close={close}>
        <div className="findInfo">
          <b>
            {summary.part} · {logLabel(summary.position)}
          </b>
          <span>{tr('이전 위치는 작업 로그에 남아 있어요.')}</span>
        </div>
        <button className="primary" onClick={close}>
          {tr('도안 보기')}
        </button>
        <button
          className="soft"
          onClick={() => {
            edit((v) => restoreProgress(v, v.log!.length - 2))
            follow()
            close()
          }}
        >
          <Undo2 size={16} />
          {tr('변경 취소')}
        </button>
      </Modal>
    )
  return (
    <Modal title={tr('코 수로 단 찾기')} close={close}>
      {canSwitch ? (
        <label>
          {tr('찾을 구간')}
          <select
            value={index}
            onChange={(e) => {
              setIndex(+e.target.value)
              setResult(undefined)
            }}
          >
            {[b.index, prior].map((i) => (
              <option key={i} value={i}>
                {i === prior ? tr('직전') : tr('현재')} · {b.regions[i].title}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <b>{r.title}</b>
      )}
      <div className="findInfo">
        <b>
          {finished(r, r.done)}
          {r.initial > 0 && status(r).before > 0 && ' ' + tr('· 예상') + ' ' + status(r).before + tr('코')}
        </b>
        {openEnd(r) && <small>{tr('직접 종료하는 구간은 기록된 단까지 찾아요.')}</small>}
        {r.mode === 4 && <small>{tr('수동 이동 구간의 줄 위치는 그대로 유지돼요.')}</small>}
      </div>
      {!r.initial || !hasShaping ? (
        <>
          <p>
            {!r.initial
              ? tr('시작 코 수와 늘림·줄임 규칙이 필요해요.')
              : tr('코 수가 일정한 구간이에요. 작업 로그에서 마지막으로 뜬 단을 확인하세요.')}
          </p>
          <button
            className="soft"
            onClick={() =>
              open(index === b.index ? { name: 'tasks' } : { name: 'region', index, draft: r })
            }
          >
            {tr('코 수와 규칙 설정')}
          </button>
          {logButton}
        </>
      ) : (
        <>
          <form
            key={index}
            className="findForm"
            onSubmit={(e) => {
              e.preventDefault()
              const count = Number(new FormData(e.currentTarget).get('count'))
              const found = matchingRows(r, count)
              setResult({ matches: found, count })
              const nearest = found.findIndex((n) => n >= r.done)
              choose(
                nearest < 0
                  ? Math.max(0, found.length - 1)
                  : nearest > 0 && r.done - found[nearest - 1] < found[nearest] - r.done
                    ? nearest - 1
                    : nearest,
              )
            }}
          >
            <label htmlFor="needleCount">{tr('한 단을 마친 뒤 바늘에 몇 코가 있나요?')}</label>
            <input
              id="needleCount"
              type="number"
              name="count"
              inputMode="numeric"
              min="1"
              max={Number.MAX_SAFE_INTEGER}
              required
              placeholder={tr('직접 센 코 수')}
              onChange={() => setResult(undefined)}
            />
            <button className="primary">{tr('찾기')}</button>
          </form>
          {!result && <p>{tr('코를 따로 빼두었거나 아직 한 단을 뜨는 중이면 예상과 다를 수 있어요.')}</p>}
          {result && (
            <div className="findResults" aria-live="polite">
              {!matches.length ? (
                <>
                  <b>
                    {result.count}
                    {tr('코와 맞는 단이 없어요.')}
                  </b>
                  <p>
                    {tr('진행 기록은 그대로예요. 시작')} {r.initial}
                    {tr('코와 증감 규칙, 빠뜨린 코가 있는지 확인해 보세요.')}
                  </p>
                  {logButton}
                </>
              ) : (
                <>
                  <b>
                    {result.count}
                    {tr('코와 맞는 위치')} {matches.length}
                    {tr('곳')}
                  </b>
                  {matches.length > 1 && (
                    <>
                      <p>{tr('면과 무늬를 대조해 위치를 선택하세요.')}</p>
                      <div className="findChoices">
                        {matches.slice(start, start + 5).map((n, i) => (
                          <button
                            key={n}
                            aria-pressed={choice === start + i}
                            onClick={() => choose(start + i)}
                          >
                            {finished(r, n)}
                            <small>{nextLabel({ ...r, done: n })}</small>
                          </button>
                        ))}
                      </div>
                      {matches.length > 5 && (
                        <div className="spread">
                          <button disabled={!start} onClick={() => choose(start - 5)}>
                            {tr('앞 후보')}
                          </button>
                          <small>
                            {start + 1}–{Math.min(start + 5, matches.length)} / {matches.length}
                          </small>
                          <button disabled={start + 5 >= matches.length} onClick={() => choose(start + 5)}>
                            {tr('뒤 후보')}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  <div className="findInfo chosen">
                    <b>
                      {finished(r, done)}
                      {same && ' ' + tr('· 기록과 같아요')}
                    </b>
                    {next ? (
                      <>
                        <span>
                          {next !== candidate && next.title + ' · '}
                          {nextLabel(next)}
                        </span>
                        <RegionPreview b={b} r={next} />
                        <small>{tr('원문을 누르면 확대할 수 있어요.')}</small>
                        {next.notes[next.done] && (
                          <small>
                            {tr('메모 ·')} {next.notes[next.done]}
                          </small>
                        )}
                      </>
                    ) : (
                      <span>{tr('모든 구간 완료')}</span>
                    )}
                    {checkpoint >= 0 && (
                      <small>
                        {tr('작업 기록 ·')} {stamp().format(b.log![checkpoint].at)}
                      </small>
                    )}
                  </div>
                  {!same && (
                    <>
                      <p>
                        {tr(
                          '늘림이나 줄임을 빠뜨려도 코 수가 같을 수 있어요. 편물과 비교한 뒤 선택하세요.',
                        )}
                      </p>
                      <button
                        className="primary"
                        onClick={() => {
                          edit((v) => applyMatch(v, index, done))
                          setChanged(true)
                          follow()
                        }}
                      >
                        {checkpoint >= 0 ? tr('이 기록으로 복원') : tr('이 위치로 변경')}
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
