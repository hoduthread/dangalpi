import { useEffect, useRef, useState } from 'react'
import { Lightbulb, X, ChevronRight } from 'lucide-react'
import { tr } from './i18n'
import type { Book } from './model'
import type { Feature } from './features'

const hints = {
  split: '서술과 차트를 나란히 볼 수 있어요.',
  portal: '자주 오가는 두 곳을 포탈로 연결해 보세요.',
  group: '설명이 두 줄이면 한 단으로 묶어 보세요.',
  size: '내 사이즈의 숫자만 표시해 보세요.',
  recentRows: '두 번 눌렀는지 최근 단 기록에서 확인해 보세요.',
} as const
type Tip = keyof typeof hints
const dismissed = new Set<Tip>()
const key = (tip: Tip) => 'dangalpi.tip.' + tip
function seen(tip: Tip) {
  if (dismissed.has(tip)) return true
  try {
    return localStorage.getItem(key(tip)) === '1'
  } catch {
    return false
  }
}
function remember(tip: Tip) {
  dismissed.add(tip)
  try {
    localStorage.setItem(key(tip), '1')
  } catch {
    /* session only */
  }
}

export function useFeatureTips(book: Book) {
  const [tip, set] = useState<Tip>()
  const pages = useRef<number[]>([])
  const highlights = useRef(0)
  function suggest(next: Tip) {
    if (!seen(next)) set(next)
  }
  function hide() {
    set(undefined)
  }
  useEffect(() => {
    pages.current = []
    highlights.current = 0
    set(undefined)
    if (book.kind === 'pdf' && book.pages > 1 && !book.portals?.length && !book.reference) suggest('split')
  }, [book.id])
  useEffect(() => {
    if (book.kind === 'demo' || book.pages < 4 || book.portals?.length) return
    const path = pages.current
    if (path.at(-1) === book.page) return
    path.push(book.page)
    if (path.length > 4) path.shift()
    const [a, b, c, d] = path
    if (a === c && b === d && Math.abs(a - b) >= 3) suggest('portal')
  }, [book.page, book.id])
  function highlighted() {
    if (book.kind === 'pdf' && !book.sizeChoice && ++highlights.current === 3) suggest('size')
  }
  const stale =
    (tip === 'split' && (book.reference || book.portals?.length)) ||
    (tip === 'portal' && book.portals?.length) ||
    (tip === 'size' && book.sizeChoice)
  return { tip: stale ? undefined : tip, hide, highlighted, rapid: () => suggest('recentRows') }
}
export function FeatureTip({
  tip,
  hide,
  launch,
}: {
  tip: Tip
  hide?: () => void
  launch: (action: Feature) => void
}) {
  const [closed, setClosed] = useState(false)
  if (closed || seen(tip)) return null
  function dismiss() {
    setClosed(true)
    remember(tip)
    hide?.()
  }
  return (
    <div className="featureTip">
      <button
        onClick={() => {
          dismiss()
          launch(tip)
        }}
        type="button"
      >
        <Lightbulb size={16} />
        <span>{tr(hints[tip])}</span>
        <ChevronRight size={15} />
      </button>
      <button type="button" aria-label={tr('이 팁 다시 보지 않기')} onClick={dismiss}>
        <X size={15} />
      </button>
    </div>
  )
}
