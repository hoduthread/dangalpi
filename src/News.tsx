import { useCallback, useEffect, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Columns2,
  Crop,
  RotateCw,
  Maximize,
  Orbit,
  Search,
  ScanLine,
  Scan,
  Timer,
} from 'lucide-react'
import { language, tr } from './i18n'

// Bump this only when publishing new notes. A background app rebuild isn't news.
const edition = '2026-12-22.3'
const seenKey = 'dangalpi.news.seen'
const highlights = [
  [
    RotateCw,
    '페이지 회전',
    '가로 도안에 대한 의견 고마워요! 도구 모음에서 둥근 화살표를 누르면 현재 쪽만 90°씩 돌릴 수 있어요. 쪽마다 방향을 기억해요.',
    '의견 반영',
  ],
  [
    Crop,
    '선택 영역만 회전',
    '설명은 그대로 두고 차트만 돌려 보세요. 페이지 회전에서 ‘선택 영역만 회전’을 누르고 차트를 드래그하면 참고 창에 떠요.',
  ],
  [
    Scan,
    '차트 회전',
    '구간 지정에서 ‘차트 ↑’를 고르면 차트 회전, 네 모서리 맞춤, 부분 반복이 한 줄씩 보여요. 돌린 차트는 집중 모드에서 확인하세요.',
  ],
  [
    Search,
    '기능 찾기',
    '상단의 물음표를 눌러 하고 싶은 일을 고르세요. 바로 사용하거나 ‘기능별 체험’에서 내 도안을 바꾸지 않고 연습할 수 있어요.',
  ],
  [
    Orbit,
    '서술과 차트를 한 번에 오가세요',
    '도구 모음에서 포탈을 누르고 읽던 줄과 차트를 연결하세요. 차트를 확대한 뒤에도 돌아가기 버튼으로 읽던 줄에 돌아올 수 있어요.',
  ],
  [
    Columns2,
    '두 쪽을 함께 보세요',
    'PDF 쪽 번호 옆의 보기 버튼에서 ‘다른 쪽 함께 보기’를 선택하세요. 차트만 고정하려면 참고 창에서 자르기를 누르고 원하는 부분을 드래그하세요.',
  ],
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

export function ReleaseNotes({
  read,
  feedback,
  rotate,
}: {
  read: () => void
  feedback?: () => void
  rotate?: () => void
}) {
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
              {title === '페이지 회전' && rotate && (
                <button type="button" className="link newsRotate" onClick={rotate}>
                  {tr('바로 사용하기')} <ArrowRight size={15} />
                </button>
              )}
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
