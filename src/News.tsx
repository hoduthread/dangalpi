import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, BookOpen, CalendarDays, Maximize, ScanLine, Scan, Timer } from 'lucide-react'
import { language, tr } from './i18n'

// Bump this only when publishing new notes. A background app rebuild isn't news.
const edition = '2026-12-16.4'
const seenKey = 'dangalpi.news.seen'
const highlights = [
  [
    Timer,
    '작업 타이머',
    '상단 ▶로 시작하고 Ⅱ로 잠시 멈추세요. 다른 앱이나 탭을 보는 동안에도 시간이 흐르고, 단갈피 탭을 닫으면 일시정지돼요.',
  ],
  [
    CalendarDays,
    '뜨개 결산',
    '작업 로그 → 뜨개 결산에서 ‘계절별’을 골라 보세요. 겨울에는 12월부터 다음 해 2월까지 뜬 단수를 한눈에 볼 수 있어요.',
  ],
  [
    Maximize,
    '도안을 더 넓게 볼 수 있어요',
    '도안 오른쪽 위에서 전체화면을 누르세요. 아래에서 단을 완료하거나 되돌릴 수 있어요.',
    '의견 반영',
  ],
  [
    ScanLine,
    '사진 스캔 보정',
    '사진을 열고 해 모양 왼쪽의 스캔 버튼을 눌러 기울기와 밝기를 조절해 보세요.',
  ],
  [
    Scan,
    '차트 모서리 맞춤',
    '구간 수정에서 차트 ↑를 고르고 네 모서리를 격자에 맞추면 강조선도 기울기를 따라가요.',
  ],
  [BookOpen, '기호 사전', '도구 모음에서 책 아이콘을 눌러 M1L과 M1R의 차이를 그림으로 비교해 보세요.'],
] as const

export function useNews() {
  const [unread, setUnread] = useState(() => {
    try {
      return localStorage.getItem(seenKey) !== edition
    } catch {
      return true
    }
  })
  const read = useCallback(() => {
    setUnread(false)
    try {
      localStorage.setItem(seenKey, edition)
    } catch {
      // This tab still remembers the visit.
    }
  }, [])
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key === seenKey && e.newValue === edition) setUnread(false)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  return { unread, read }
}

export function ReleaseNotes({ read, feedback }: { read: () => void; feedback?: () => void }) {
  useEffect(read, [read])
  const date = edition.split('.')[0]
  return (
    <div className="releaseNotes">
      <time dateTime={date}>
        {new Intl.DateTimeFormat(language(), { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date))}
      </time>
      <ul>
        {highlights.map(([Icon, title, detail, badge]) => (
          <li key={title}>
            <span className="newsIcon">
              <Icon size={18} />
            </span>
            <div>
              <h3>
                {tr(title)}
                {badge && <small>{tr(badge)}</small>}
              </h3>
              <p>{tr(detail)}</p>
            </div>
          </li>
        ))}
      </ul>
      {feedback && (
        <button type="button" className="newsReply" onClick={feedback}>
          {tr('써보고 의견 남기기')} <ArrowRight size={16} />
        </button>
      )}
    </div>
  )
}
