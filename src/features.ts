import { current, freeReading, type Book } from './model'
import { tr } from './i18n'

export const goals = [
  [
    '서술과 차트 오가기',
    ['포탈', '페이지 보기 방식', '참고 고정'],
    '차트 왔다갔다 도안 왔다 갔다 페이지 왔다갔다 서술과 차트를 같이 보고 싶어요 차트 같이 보기 두 페이지 같이 보기 back and forth jump between pages side by side チャートを行き来 編み図と文章 同時に表示 来回切换 同时看两页 ir y volver ver dos páginas',
  ],
  [
    '가로 도안 돌리기',
    ['페이지 회전', '선택 영역만 회전', '차트 회전'],
    '가로로 된 페이지를 돌려서 보고 싶어요 가로 도안 회전 차트만 돌리기 도안 방향 바꾸기 sideways chart rotate a page 横向きの編み図を回転 横向图解旋转 girar patrón horizontal',
  ],
  [
    '같은 구간 반복하기',
    ['반복 횟수', '부분 반복', '한 단으로 묶기'],
    '반복해서 뜨고 싶어요 반복 설정 구간 반복하기 여러번 뜨기',
  ],
  ['길이에 맞춰 뜨기', ['길이 도달'], '원하는 길이까지 뜨고 싶어요 몇 cm까지 뜨기 센티 고무단'],
  [
    '코 늘림·줄임 설정',
    ['단별 작업', '현재 코 수'],
    '코수 증감 코 늘림과 줄임을 기록하고 싶어요 코늘리기 코줄이기',
  ],
  [
    '단수 실수 확인하기',
    ['최근 단 기록', '단 완료'],
    '단수 잘못 눌렀어 단 완료 두 번 눌렀어 단수 헷갈려 마지막 단 언제 눌렀지 단 잘못 눌렀어요 tapped twice pressed twice wrong row 二度押し 間違えて押した 多按了一次 按错了 pulsé dos veces vuelta equivocada',
  ],
  ['내 사이즈 표시', ['내 사이즈'], '내 사이즈만 표시하고 싶어요 사이즈별 하이라이트 사이즈 표시'],
  [
    '차트 격자 맞추기',
    ['격자 자동 맞춤', '차트 ↑', '곡선 맞춤', '네 모서리 맞춤'],
    '차트가 밀려요 차트 자동 보정 격자 인식',
  ],
] as const

export function findGoal(query: string, normalize: (s: string) => string) {
  const key = normalize(query)
  const goal = goals.find(([title]) => normalize(tr(title)) === key)
  if (goal) return goal
  // Match common requests even when a whole phrase isn't in the manual.
  const words = query.trim().split(/\s+/).map(normalize)
  if (key.length < 4) return
  return goals.find(
    ([, , aliases]) =>
      normalize(aliases).includes(key) ||
      (words.length > 1 && words.every((word) => normalize(aliases).includes(word))),
  )
}

const shortcuts = {
  포탈: 'portal',
  '페이지 보기 방식': 'split',
  '참고 고정': 'reference',
  '길이 도달': 'length',
  '반복 횟수': 'repeat',
  '부분 반복': 'partial',
  '한 단으로 묶기': 'group',
  '구간 지정': 'section',
  '격자 자동 맞춤': 'grid',
  '차트 ↑': 'grid',
  '단별 작업': 'shape',
  '최근 단 기록': 'recentRows',
  '내 사이즈': 'size',
  '현재 코 수': 'stitchCount',
  형광펜: 'highlight',
  '붙임 메모': 'sticky',
  펜: 'pen',
  지우개: 'eraser',
  체크: 'check',
  '페이지 미리보기': 'pages',
  '페이지 회전': 'rotate',
  '선택 영역만 회전': 'rotateSelection',
  '기호 사전': 'symbols',
  '내 도안': 'library',
  '도안 추가': 'add',
  '작업 관리': 'manage',
  '작업 로그': 'log',
  '내 뜨개도구함': 'kit',
  '백업 및 복원': 'backup',
  '화면 설정': 'screen',
  책갈피: 'bookmark',
} as const
export type Feature = (typeof shortcuts)[keyof typeof shortcuts]
export type Lesson = 'portal' | 'repeat' | 'shape' | 'grid'
export function shortcut(name: string): Feature | undefined {
  return Object.hasOwn(shortcuts, name) ? shortcuts[name as keyof typeof shortcuts] : undefined
}
export function lessonFor(action: Feature): Lesson | undefined {
  if (action === 'portal' || action === 'repeat' || action === 'shape' || action === 'grid') return action
}
export function unavailable(b: Book, action: Feature) {
  if (action === 'split' && (b.kind !== 'pdf' || b.pages < 2))
    return tr('여러 쪽인 PDF에서 사용할 수 있어요.')
  if (action === 'size' && b.kind !== 'pdf') return tr('PDF 도안을 열면 사용할 수 있어요.')
  if ((action === 'portal' || action === 'pages') && b.pages < 2)
    return tr('여러 쪽인 도안을 열면 사용할 수 있어요.')
  if (['library', 'add', 'backup', 'screen', 'log', 'manage', 'kit', 'recentRows'].includes(action)) return
  if (b.kind === 'text') return tr('PDF나 사진 도안을 열면 사용할 수 있어요.')
  if (action === 'stitchCount' && !current(b) && !freeReading(b)) return tr('먼저 구간을 지정하세요.')
}
