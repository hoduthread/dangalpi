import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CheckCircle2, Send } from 'lucide-react'
import { tr } from './i18n'
import { ReleaseNotes } from './News'
import { Modal } from './ui'
import './feedback.css'

// Web3Forms public form identifier, never an account token.
const formKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY?.trim() ?? ''
export const feedbackEnabled = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(formKey)
const categories = ['사용 중 불편', '오류 신고', '기능 제안', '기타'] as const
const cooldownKey = 'dangalpi.feedback.lastSent'
const cooldownMs = 30_000
let lastSent = 0

function remainingSeconds() {
  let sent = lastSent
  try {
    const stored = Number(localStorage.getItem(cooldownKey))
    if (Number.isFinite(stored) && stored <= Date.now()) sent = Math.max(sent, stored)
  } catch {
    // If browser storage is disabled, keep the limit for this tab.
  }
  const elapsed = Date.now() - sent
  return elapsed < 0 ? 0 : Math.max(0, Math.ceil((cooldownMs - elapsed) / 1000))
}

function recordSuccess() {
  lastSent = Date.now()
  try {
    localStorage.setItem(cooldownKey, String(lastSent))
  } catch {
    // Storage errors must not turn a successful submission into a retry.
  }
}

type Tab = 'news' | 'feedback'
export function NewsDialog({
  close,
  direct,
  unread,
  read,
}: {
  close: () => void
  direct: boolean
  unread: boolean
  read: () => void
}) {
  const [tab, select] = useState<Tab>(() => (feedbackEnabled && (direct || !unread) ? 'feedback' : 'news'))
  const tabs = useRef<HTMLDivElement>(null)
  const [category, setCategory] = useState<string>(categories[0])
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'draft' | 'sending' | 'sent' | 'error'>('draft')
  const sending = state === 'sending'
  function switchTab(next: Tab) {
    if (sending) return
    select(next)
    tabs.current?.querySelector<HTMLButtonElement>('#tab-' + next)?.focus({ preventScroll: true })
  }
  const pending = useRef(false)
  const [seconds, setSeconds] = useState(remainingSeconds)
  useEffect(() => {
    let timer: number
    function refresh() {
      window.clearTimeout(timer)
      const left = remainingSeconds()
      setSeconds(left)
      if (left) timer = window.setTimeout(refresh, 250)
    }
    function changed(event: StorageEvent) {
      if (event.key === cooldownKey) refresh()
    }
    refresh()
    window.addEventListener('storage', changed)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('storage', changed)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!feedbackEnabled || pending.current || !message.trim() || remainingSeconds()) return
    if (new FormData(e.currentTarget).has('botcheck')) return
    pending.current = true
    setState('sending')
    try {
      // Serialize simultaneous submits in tabs sharing this origin.
      if (navigator.locks) await navigator.locks.request(cooldownKey, send)
      else await send()
    } catch {
      setState('error')
    } finally {
      pending.current = false
    }
  }

  async function send() {
    if (remainingSeconds()) {
      setState('draft')
      return
    }
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    try {
      // Allow only the fields entered here. No book, logs, Google identity or device data.
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'origin',
        signal: controller.signal,
        body: JSON.stringify({
          access_key: formKey,
          subject: '[Dangalpi] ' + category,
          message: message.trim(),
          ...(email.trim() ? { email: email.trim() } : {}),
        }),
      })
      if (!response.ok || (await response.json()).success !== true) throw new Error()
      recordSuccess()
      setState('sent')
    } finally {
      window.clearTimeout(timeout)
    }
  }
  return (
    <Modal
      title={tr(feedbackEnabled ? '소식과 의견' : '업데이트 소식')}
      close={() => {
        if (!sending) close()
      }}
    >
      {feedbackEnabled && (
        <div
          className="newsTabs"
          ref={tabs}
          role="tablist"
          aria-label={tr('소식과 의견')}
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
            e.preventDefault()
            switchTab(
              e.key === 'Home'
                ? 'news'
                : e.key === 'End'
                  ? 'feedback'
                  : tab === 'news'
                    ? 'feedback'
                    : 'news',
            )
          }}
        >
          {(['news', 'feedback'] as const).map((name) => (
            <button
              type="button"
              key={name}
              id={'tab-' + name}
              role="tab"
              aria-controls={'panel-' + name}
              aria-selected={tab === name}
              disabled={sending && name !== tab}
              tabIndex={tab === name ? 0 : -1}
              onClick={() => switchTab(name)}
            >
              {tr(name === 'news' ? '업데이트 소식' : '의견 보내기')}
              {name === 'news' && unread && <i className="newsDot" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
      <div
        className="newsPanel"
        id="panel-news"
        hidden={tab !== 'news'}
        role={feedbackEnabled ? 'tabpanel' : undefined}
        aria-labelledby={feedbackEnabled ? 'tab-news' : undefined}
        tabIndex={0}
      >
        {tab === 'news' && (
          <ReleaseNotes read={read} feedback={feedbackEnabled ? () => switchTab('feedback') : undefined} />
        )}
      </div>
      {feedbackEnabled && (
        <div
          className="newsPanel"
          id="panel-feedback"
          hidden={tab !== 'feedback'}
          role="tabpanel"
          aria-labelledby="tab-feedback"
        >
          {state === 'sent' ? (
            <>
              <div className="feedbackThanks" role="status">
                <CheckCircle2 size={32} />
                <strong>{tr('의견을 보냈어요. 고마워요!')}</strong>
              </div>
              <button className="primary" onClick={close}>
                {tr('완료')}
              </button>
            </>
          ) : (
            <form className="feedbackForm" onSubmit={submit} aria-busy={sending}>
              <input type="checkbox" name="botcheck" hidden tabIndex={-1} autoComplete="off" />
              <div className="feedbackKinds" role="group" aria-label={tr('의견 종류')}>
                {categories.map((kind) => (
                  <button
                    type="button"
                    key={kind}
                    disabled={sending}
                    aria-pressed={category === kind}
                    onClick={() => setCategory(kind)}
                  >
                    {tr(kind)}
                  </button>
                ))}
              </div>
              <label>
                <span className="spread">
                  {tr('의견 내용')} <small>{message.length} / 2000</small>
                </span>
                <textarea
                  aria-label={tr('의견 내용')}
                  required
                  rows={5}
                  maxLength={2000}
                  disabled={sending}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={tr('어떤 점이 불편했거나 도움이 됐나요?')}
                />
              </label>
              <label>
                {tr('답변받을 이메일 (선택)')}
                <input
                  type="email"
                  autoComplete="off"
                  maxLength={254}
                  value={email}
                  disabled={sending}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                />
              </label>
              <small>
                {tr('도안과 작업 기록은 첨부되지 않아요. Web3Forms는 의견을 최대 30일 보관해요.')}{' '}
                <a
                  className="link"
                  href="./privacy.html#feedback"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {tr('개인정보 처리 안내')}
                </a>
              </small>
              {state === 'error' && (
                <p className="danger" role="alert">
                  {tr('전송을 확인하지 못했어요. 내용을 복사해 두거나 잠시 후 다시 시도해 주세요.')}
                </p>
              )}
              <button
                type="submit"
                className="primary"
                disabled={sending || seconds > 0 || !message.trim()}
              >
                <Send size={16} />{' '}
                {sending
                  ? tr('보내는 중…')
                  : seconds > 0
                    ? tr('{0}초 후 전송 가능', seconds)
                    : state === 'error'
                      ? tr('다시 시도')
                      : tr('의견 보내기')}
              </button>
            </form>
          )}
        </div>
      )}
    </Modal>
  )
}
