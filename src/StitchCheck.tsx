import { Bell, BellRing } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { tr } from './i18n'
import type { Book } from './model'
import { stitchCheckStatus, toggleStitchCheck } from './stitchChecks'
import { Modal, Stepper, type Base, type Edit } from './ui'

export function StitchCheck({
  b,
  count,
  edit,
  open,
  locked,
  children,
}: Pick<Base, 'b' | 'edit' | 'open'> & {
  count: number
  locked: boolean
  children: ReactNode
}) {
  const { checked, due, last, rows, delta } = stitchCheckStatus(b, count)
  const Icon = b.stitchReminder ? BellRing : Bell
  const caption = tr('코 수 확인')
  return (
    <span className="stitchCheck" data-due={due || undefined}>
      <span className="stitchButtons">
        {children}
        <label title={caption}>
          <input
            type="checkbox"
            aria-label={tr('코 수 확인')}
            checked={checked}
            disabled={locked}
            onChange={() => edit((next) => toggleStitchCheck(next, count))}
          />
          <span>{caption}</span>
        </label>
        {!locked && (
          <button
            type="button"
            className="stitchBell"
            title={tr('코 수 확인 알림')}
            aria-label={tr('코 수 확인 알림')}
            aria-haspopup="dialog"
            data-on={!!b.stitchReminder || undefined}
            onClick={() => open({ name: 'stitchReminder' })}
          >
            <Icon size={16} aria-hidden />
          </button>
        )}
      </span>
      <span className="stitchSince" aria-live="polite">
        {checked
          ? tr('확인 완료')
          : last
            ? tr('확인 후 {0}단', rows) + (delta ? ' · ' + tr('{0}코', (delta > 0 ? '+' : '') + delta) : '')
            : due
              ? tr('코 수 확인 필요')
              : null}
      </span>
    </span>
  )
}

export function StitchReminderEditor({ book, edit, close }: { book: Book; edit: Edit; close: () => void }) {
  const [periodic, setPeriodic] = useState(!!book.stitchReminder?.interval)
  const [interval, setIntervalRows] = useState(book.stitchReminder?.interval || 10)
  const [shaping, setShaping] = useState(book.stitchReminder?.shaping ?? false)
  return (
    <Modal title={tr('코 수 확인 알림')} close={close}>
      <form
        className="stitchReminder"
        onSubmit={(e) => {
          e.preventDefault()
          edit((next) => {
            if (periodic || shaping) next.stitchReminder = { interval: periodic ? interval : 0, shaping }
            else delete next.stitchReminder
          })
          close()
        }}
      >
        <p>
          {tr(
            '이 도안에서 확인할 때가 되면 체크박스가 주황색으로 바뀌어요. 구간이나 부위가 바뀌면 새로 세요.',
          )}
        </p>
        <label>
          <input type="checkbox" checked={periodic} onChange={(e) => setPeriodic(e.target.checked)} />
          {tr('일정한 단수마다')}
        </label>
        {periodic && (
          <div className="row">
            <Stepper label={tr('확인 간격')} value={interval} change={setIntervalRows} max={9999} />
            {tr('단마다')}
          </div>
        )}
        <label>
          <input type="checkbox" checked={shaping} onChange={(e) => setShaping(e.target.checked)} />
          {tr('늘림·줄임이 있는 단을 마치면')}
        </label>
        <small>{tr('둘 다 끄면 직접 체크할 때만 기록해요.')}</small>
        <button
          className="primary"
          disabled={periodic && (!Number.isInteger(interval) || interval < 1 || interval > 9999)}
        >
          {tr('저장')}
        </button>
      </form>
    </Modal>
  )
}
