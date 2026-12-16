import { useEffect, useState } from 'react'
import { Copy, HardDrive, History, X } from 'lucide-react'
import { language, logLabel, tr } from './i18n'
import { logTime, position } from './log'
import { current, rowProgress } from './model'
import { nextLabel } from './RegionSummary'
import { readHistory, recordHistory } from './storage'
import { type Base, Icon } from './ui'
import { dayStart } from './workTime'
import './workHints.css'

const address = 'https://dangalpi.com/'
export function BrowserHint() {
  const [dismissed, dismiss] = useState(false)
  const [status, setStatus] = useState<'copied' | 'manual'>()
  const embedded =
    /Threads[ /]|Instagram|FBAN\/|FBAV\/|FB_IAB|KAKAOTALK|NAVER\(inapp|Line\/|MicroMessenger|; wv\)/i
  if (dismissed || !embedded.test(navigator.userAgent)) return null
  try {
    if (sessionStorage.getItem('dangalpi.browserHint')) return null
  } catch {
    /* Some embedded browsers disable storage. */
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }
  return (
    <section className="browserHint">
      <b>{tr('저장할 도안은 Safari나 Chrome에서 열어 주세요.')}</b>
      <span>
        {tr(
          '앱 안에서 저장한 도안은 다른 브라우저에서 보이지 않을 수 있어요. 주소만 복사되며 기록은 옮겨지지 않아요.',
        )}
      </span>
      {status === 'manual' && (
        <input readOnly aria-label={tr('주소 복사')} value={address} onFocus={(e) => e.target.select()} />
      )}
      <div>
        <button className="link" onClick={copy}>
          <Copy size={16} />
          {tr('주소 복사')}
        </button>
        <button
          onClick={() => {
            dismiss(true)
            try {
              sessionStorage.setItem('dangalpi.browserHint', '1')
            } catch {
              /* best effort */
            }
          }}
        >
          {tr('여기서 계속하기')}
        </button>
      </div>
      {status === 'copied' && <small role="status">{tr('복사했어요. 원하는 곳에 붙여넣으세요.')}</small>}
    </section>
  )
}

function useHistory(id: string) {
  const [history, set] = useState(() => readHistory(id))
  useEffect(() => {
    const refresh = () => set(readHistory(id))
    window.addEventListener('storage', refresh)
    window.addEventListener('dangalpi-history', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('dangalpi-history', refresh)
    }
  }, [id])
  return history
}

function stamp(at: number) {
  return new Date(at).toLocaleDateString(language()) + ' ' + logTime(at)
}
export function BackupHistory({ id, synced }: { id: string; synced?: number }) {
  const h = useHistory(id)
  return (
    <div className="backupHistory" aria-live="polite">
      <span>
        {tr('최근 백업 파일 생성')} · {h.file ? stamp(h.file) : tr('미기록')}
      </span>
      {h.file && <small>{tr('다운로드 폴더에 파일이 있는지 확인하세요.')}</small>}
      {!!h.drive && (
        <span>
          {tr('최근 Drive 저장')} · {stamp(h.drive)}
        </span>
      )}
      {!!synced && (!h.drive || synced - h.drive > 60000) && (
        <span>
          {tr('마지막 동기화')} · {stamp(synced)}
        </span>
      )}
    </div>
  )
}

const week = 7 * 86400000
export function WorkHints({
  b,
  open,
  go,
  syncing,
  synced,
}: Pick<Base, 'b' | 'open'> & {
  go: () => void
  syncing: boolean
  synced?: number
}) {
  const h = useHistory(b.id)
  const [hidden, hide] = useState(0)
  const [later, snooze] = useState(false)
  const last = b.log?.at(-1)
  const now = Date.now()
  if (!last || last.at > now) return null
  const saved = Math.max(h.file ?? 0, h.drive ?? 0, synced ?? 0)
  const due =
    !syncing &&
    !later &&
    last.at > saved &&
    now - Math.max(saved, h.later ?? 0) >= week &&
    b.log![0].at < dayStart(now)
  const resume =
    b.projectState !== 'finished' && last.at < dayStart(now) && Math.max(h.resume ?? 0, hidden) < last.at
  if (!resume && !due) return null
  const r = current(b)
  const pos = position(b)
  const rowNote = r?.notes[r.done]
  const note = rowNote || b.log?.findLast((e) => e.text && e.at >= dayStart(last.at))?.text
  function finish() {
    hide(last!.at)
    recordHistory(b.id, 'resume', last!.at)
  }
  return (
    <div className="workHints">
      {resume && (
        <section className="returnHint">
          <div className="spread">
            <small>
              <History size={15} />
              {stamp(last.at)} · {tr('누적 {0}단 완료', rowProgress(b).done)}
            </small>
            <Icon label={tr('요약 닫기')} icon={X} size={16} onClick={finish} />
          </div>
          <b>
            {pos.part} · {r ? nextLabel(r) : logLabel(pos.position)}
          </b>
          {note && (
            <button className="returnNote" onClick={() => open({ name: rowNote ? 'note' : 'log' })}>
              {note}
            </button>
          )}
          <button
            className="link"
            onClick={() => {
              finish()
              if (r) go()
            }}
          >
            {tr('이어서 뜨기')}
          </button>
        </section>
      )}
      {due && (
        <section className="backupHint">
          <span>
            <HardDrive size={17} />
            {tr('최근 작업을 백업해 두세요.')}
          </span>
          <div>
            <button className="link" onClick={() => open({ name: 'settings', section: 'backup' })}>
              {tr('백업 및 복원')}
            </button>
            <button
              onClick={() => {
                snooze(true)
                recordHistory(b.id, 'later')
              }}
            >
              {tr('일주일 뒤에')}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
