import { useRef, useState, type FormEvent } from 'react'
import { CheckCircle2, Send } from 'lucide-react'
import { tr } from './i18n'
import { Modal } from './ui'
import './feedback.css'

// Web3Forms public form identifier, never an account token.
const formKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY?.trim() ?? ''
export const feedbackEnabled = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(formKey)
const categories = ['사용 중 불편', '오류 신고', '기능 제안', '기타'] as const

export function FeedbackDialog({ close }: { close: () => void }) {
  const [category, setCategory] = useState<string>(categories[0])
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'draft' | 'sending' | 'sent' | 'error'>('draft')
  const sending = state === 'sending'
  const pending = useRef(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!feedbackEnabled || pending.current || !message.trim()) return
    if (new FormData(e.currentTarget).has('botcheck')) return
    pending.current = true
    setState('sending')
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
      setState('sent')
    } catch {
      setState('error')
    } finally {
      pending.current = false
      window.clearTimeout(timeout)
    }
  }
  return (
    <Modal
      title={tr('의견 보내기')}
      close={() => {
        if (!sending) close()
      }}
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
            {tr(
              'Web3Forms는 의견을 최대 3년 보관해요. 개발자에게 의견과 IP 주소가 전달되며 도안과 작업 기록은 첨부되지 않아요.',
            )}{' '}
            <a className="link" href="./privacy.html#feedback" target="_blank" rel="noopener noreferrer">
              {tr('개인정보 처리 안내')}
            </a>
          </small>
          {state === 'error' && (
            <p className="danger" role="alert">
              {tr('전송을 확인하지 못했어요. 내용을 복사해 두거나 잠시 후 다시 시도해 주세요.')}
            </p>
          )}
          <button type="submit" className="primary" disabled={sending || !message.trim()}>
            <Send size={16} />{' '}
            {sending ? tr('보내는 중…') : state === 'error' ? tr('다시 시도') : tr('의견 보내기')}
          </button>
        </form>
      )}
    </Modal>
  )
}
