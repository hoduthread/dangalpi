import { ChevronRight, History, RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { language, logLabel, tr } from './i18n'
import type { Book } from './model'
import { averageRow, rapidMs, recentRows } from './rowHistory'
import { duration } from './workTime'
import './recentRows.css'

function Elapsed({ at }: { at: number }) {
  const [, tick] = useState(0)
  const ms = Date.now() - at
  const seconds = ms < 3600000
  useEffect(() => {
    const refresh = () => tick((n) => n + 1)
    const id = window.setInterval(refresh, seconds ? 1000 : 60000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [seconds, at])
  if (ms < 0 || ms >= 86400000)
    return new Date(at).toLocaleDateString(language(), { month: 'short', day: 'numeric' })
  return ms < 1000 ? tr('방금') : tr('{0} 전', duration(ms))
}

export function RecentButton({ b, show }: { b: Book; show: () => void }) {
  const last = recentRows(b, 1)[0]
  const avg = averageRow(b)
  return (
    <button className="recentButton" aria-haspopup="dialog" title={tr('최근 단 기록')} onClick={show}>
      <History size={15} aria-hidden />
      <span>
        {last ? (
          <>
            {logLabel(last.entry.action)} · <Elapsed at={last.entry.at} />
          </>
        ) : (
          tr('최근 단 기록')
        )}
      </span>
      {avg && <small>{tr('평균 한 단 {0}', duration(avg))}</small>}
      <ChevronRight size={14} aria-hidden />
    </button>
  )
}

export function RecentRows({ b, undo, jump }: { b: Book; undo?: () => void; jump?: () => void }) {
  const rows = recentRows(b)
  const avg = averageRow(b)
  const format = new Intl.DateTimeFormat(language(), {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  return (
    <div className="recentRows">
      {avg && <strong>{tr('평균 한 단 {0}', duration(avg))}</strong>}
      {rows.length > 0 && (
        <ol>
          {rows.map(({ entry, gap }, i) => {
            const at = new Date(entry.at)
            return (
              <li key={i}>
                <div>
                  <b>{logLabel(entry.action)}</b>
                  {entry.rs !== undefined && <em>{tr(entry.rs ? '겉면 RS' : '안면 WS')}</em>}
                  <small>{entry.part}</small>
                </div>
                <div>
                  <time dateTime={at.toISOString()}>
                    {at.toDateString() !== new Date().toDateString() &&
                      at.toLocaleDateString(language(), { month: 'numeric', day: 'numeric' }) + ' '}
                    {format.format(at)}
                  </time>
                  {gap !== undefined && (
                    <small className={gap < rapidMs ? 'rapidRow' : undefined}>
                      {tr('간격 {0}', duration(gap))}
                    </small>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      <p>{tr('최근 5개의 단 기록을 보여줘요. 완료 사이의 간격에는 쉬는 시간도 포함돼요.')}</p>
      {(undo || jump) && (
        <footer>
          {undo && (
            <button className="soft" onClick={undo}>
              <RotateCcw size={16} /> {tr('한 단 되돌리기')}
            </button>
          )}
          {jump && (
            <button className="soft" onClick={jump}>
              {tr('현재 단 설정')}
            </button>
          )}
        </footer>
      )}
    </div>
  )
}
