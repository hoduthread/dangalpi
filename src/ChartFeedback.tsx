import { useEffect, useRef, useState } from 'react'
import { Check, ThumbsDown, ThumbsUp, X } from 'lucide-react'
import { tr } from './i18n'
import { current, type Book } from './model'
import { digest } from './photos'
import { canAskAboutChart, countFeature, subscribeStats } from './visits'
import './chartFeedback.css'

// The same selection can be repeated or renamed. Never write a survey answer
// into the book, its backups, or its Drive copy.
export function chartArea(book: Book) {
  const r = current(book)
  if (
    (book.kind === 'pdf' || book.kind === 'image') &&
    r?.mode === 5 &&
    r.done >= 3 &&
    r.page === book.page
  )
    return JSON.stringify([book.id, r.page, r.rect])
}

const reasons = [
  ['chartStart', '처음부터 안 맞아요'],
  ['chartDrift', '갈수록 밀려요'],
  ['chartRows', '단수가 잘못 잡혔어요'],
  ['chartPartial', '일부만 어긋나요'],
] as const
type Answer = 'chartFits' | (typeof reasons)[number][0]

export function ChartFeedback({ area }: { area: string }) {
  const [step, setStep] = useState<'waiting' | 'ask' | 'reason' | 'thanks' | 'closed'>('waiting')
  const [reading, setReading] = useState(false)
  const answered = useRef(false)
  useEffect(() => {
    if (!canAskAboutChart()) return
    let cancelled = false
    function close() {
      cancelled = true
      setStep('closed')
    }
    const stop = subscribeStats(() => {
      if (!canAskAboutChart()) close()
    })
    window.addEventListener('offline', close)
    const timer = window.setTimeout(async () => {
      try {
        const key = 'dangalpi.chartAsked.' + (await digest(new Blob([area])))
        if (cancelled || !canAskAboutChart() || document.hidden || localStorage.getItem(key)) return
        localStorage.setItem(key, '1')
        setStep('ask')
      } catch {
        // Skip when we can't remember the prompt locally.
      }
    }, 900)
    return () => {
      cancelled = true
      clearTimeout(timer)
      stop()
      window.removeEventListener('offline', close)
    }
  }, [area])

  useEffect(() => {
    if (step === 'waiting' || step === 'closed' || (step !== 'thanks' && reading)) return
    const timer = window.setTimeout(() => setStep('closed'), step === 'thanks' ? 2400 : 30000)
    return () => clearTimeout(timer)
  }, [step, reading])

  function answer(value: Answer) {
    if (answered.current || !canAskAboutChart()) return
    answered.current = true
    countFeature(value)
    setStep('thanks')
  }
  if (step === 'closed' || step === 'waiting') return null
  if (step === 'thanks')
    return (
      <div className="chartFeedback feedbackThanks" role="status">
        <Check size={17} />
        {tr('의견 고마워요!')}
      </div>
    )
  const question = tr(step === 'ask' ? '단 표시가 차트 칸에 잘 맞나요?' : '어떻게 어긋나나요?')
  return (
    <section
      className="chartFeedback"
      aria-label={question}
      onFocus={() => setReading(true)}
      onBlur={() => setReading(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          setStep('closed')
        }
      }}
    >
      <div className="chartFeedbackTitle">
        <b aria-live="polite">{question}</b>
        <button type="button" aria-label={tr('질문 닫기')} onClick={() => setStep('closed')}>
          <X size={17} />
        </button>
      </div>
      <div className="chartAnswers">
        {step === 'ask' ? (
          <>
            <button type="button" onClick={() => answer('chartFits')}>
              <ThumbsUp size={16} />
              {tr('잘 맞아요')}
            </button>
            <button
              type="button"
              onClick={() => {
                setReading(false)
                setStep('reason')
              }}
            >
              <ThumbsDown size={16} />
              {tr('조금 밀려요')}
            </button>
          </>
        ) : (
          reasons.map(([value, label]) => (
            <button type="button" key={value} onClick={() => answer(value)}>
              {tr(label)}
            </button>
          ))
        )}
      </div>
      <small>{tr('선택한 답만 익명으로 보내요.')}</small>
    </section>
  )
}
