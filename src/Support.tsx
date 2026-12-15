import { language, tr } from './i18n.ts'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { supportUrl } from './supportLinks'
import './support.css'

const priceUSD = 3
const url = supportUrl(import.meta.env.VITE_BUYMEACOFFEE_URL)

export function Support({ expanded = false }: { expanded?: boolean }) {
  if (!url) return null
  const title = tr('개발자에게 실 한 볼 선물하기')
  return (
    <details className="yarnSupport" open={expanded} lang={language()}>
      <summary>
        <span aria-hidden="true">🧶</span>
        {title}
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <p>{tr('단갈피는 무료예요. 오늘의 뜨개가 조금 더 편해졌다면 실 한 볼로 응원해 주세요.')}</p>
      <a href={url} target="_blank" rel="noopener noreferrer">
        <span lang="en">Buy Me a Coffee</span>
        <span className="price">{tr('한 볼 {0}달러', priceUSD)}</span>
        <ArrowUpRight size={16} aria-hidden="true" />
      </a>
      <small>{tr('일회성 후원은 가입 없이 할 수 있어요. 후원 페이지가 새 탭에서 열려요.')}</small>
    </details>
  )
}
