import { language, tr } from './i18n.ts'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { supportLinks } from './supportLinks'
import './support.css'

export function Support({ expanded = false }: { expanded?: boolean }) {
  const english = language() !== 'ko'
  const links = supportLinks(
    import.meta.env.VITE_TOONATION_URL,
    import.meta.env.VITE_BUYMEACOFFEE_URL,
    english,
  )
  if (!links.length) return null
  const title = tr('개발자에게 실 한 볼 선물하기')
  return (
    <details className="yarnSupport" open={expanded} lang={language()}>
      <summary>
        <span aria-hidden="true">🧶</span>
        {title}
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <p>{tr('단갈피는 무료예요. 오늘의 뜨개가 조금 더 편해졌다면 실 한 볼로 응원해 주세요.')}</p>
      <div>
        {links.map(({ name, hint, lang, url }) => (
          <a key={name} href={url} target="_blank" rel="noopener noreferrer" lang={lang}>
            {name}
            <span>{hint}</span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        ))}
      </div>
      <small>{tr('후원은 선택 사항이에요. 외부 후원 페이지가 새 탭에서 열려요.')}</small>
    </details>
  )
}
