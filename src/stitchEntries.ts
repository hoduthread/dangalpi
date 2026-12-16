import { messages } from './messages.ts'
import { tr } from './i18n.ts'

// The chart key takes priority. These are examples of RS-facing charts, not
// instructions to invert literal written abbreviations on every WS row.
export const increases = [
  {
    code: 'M1L',
    name: '왼쪽 기울임 늘리기',
    pick: '앞 → 뒤',
    knit: '뒤 고리 겉뜨기',
    purl: '뒤 고리 안뜨기',
  },
  {
    code: 'M1R',
    name: '오른쪽 기울임 늘리기',
    pick: '뒤 → 앞',
    knit: '앞 고리 겉뜨기',
    purl: '앞 고리 안뜨기',
  },
] as const
const knit = [
  'K',
  '실을 뒤에 두고 오른바늘을 코 앞쪽에 왼쪽에서 오른쪽으로 넣어 실을 걸어 빼세요.',
] as const
const purl = [
  'P',
  '실을 앞에 두고 오른바늘을 코 앞쪽에 오른쪽에서 왼쪽으로 넣어 실을 걸어 빼세요.',
] as const
const yo = [
  'YO',
  '다음 코를 뜨기 전에 오른바늘에 실을 한 번 감아 새 고리를 만드세요. 구멍이 생겨요.',
] as const
const skip = ['', '여기에는 코가 없어요. 바늘의 코를 옮기지 말고 다음 칸으로 넘어가세요.'] as const
export const chartStitches = [
  {
    code: 'K',
    symbol: '□ │',
    name: '겉뜨기',
    delta: 0,
    aliases: '빈칸 세로줄 ㅣ | blank 空白',
    rs: knit,
    ws: purl,
  },
  {
    code: 'P',
    symbol: '−',
    name: '안뜨기',
    delta: 0,
    aliases: '가로줄 가로선 대시 - — ㅡ － • ·',
    rs: purl,
    ws: knit,
  },
  {
    code: 'YO',
    symbol: '○',
    name: '바늘비우기',
    delta: 1,
    aliases: '실감기 동그라미 O ㅇ ◯',
    rs: yo,
    ws: yo,
  },
  {
    code: 'K2tog',
    symbol: '╱',
    name: '오른쪽 기울임 줄이기',
    delta: -1,
    aliases: '/ 왼코 겹쳐 2코 모아뜨기 오른쪽 사선',
    rs: ['K2tog', '다음 두 코의 앞쪽에 오른바늘을 한꺼번에 넣고 겉뜨기하세요. 두 코가 한 코가 돼요.'],
    ws: ['P2tog', '다음 두 코를 한꺼번에 안뜨기해 한 코로 만드세요.'],
  },
  {
    code: 'SSK',
    symbol: '╲',
    name: '왼쪽 기울임 줄이기',
    delta: -1,
    aliases: '\\ 오른코 겹쳐 2코 모아뜨기 왼쪽 사선',
    rs: [
      'SSK',
      '두 코를 겉뜨기 방향으로 한 코씩 옮기세요. 왼바늘을 두 코 앞쪽에 넣고 뒤 고리로 모아 겉뜨기하세요.',
    ],
    ws: [
      'SSP',
      '두 코를 겉뜨기 방향으로 한 코씩 옮겨 방향을 그대로 유지한 채 왼바늘로 돌려놓으세요. 뒤 고리로 모아 안뜨기하세요.',
    ],
  },
  {
    code: 'Sl1',
    symbol: 'V',
    name: '걸러뜨기',
    delta: 0,
    aliases: 'sl slip ∨',
    rs: [
      'Sl1 wyib',
      '실을 뒤에 두고 안뜨기 방향으로 한 코를 뜨지 않고 옮기세요. 실 위치는 범례를 확인하세요.',
    ],
    ws: [
      'Sl1 wyif',
      '실을 앞에 두고 안뜨기 방향으로 한 코를 뜨지 않고 옮기세요. 실 위치는 범례를 확인하세요.',
    ],
  },
  {
    code: 'Ktbl',
    symbol: 'Ktbl',
    name: '꼬아뜨기',
    delta: 0,
    aliases: 'k1tbl 뒤걸어 뜨기',
    rs: ['Ktbl', '오른바늘을 다음 코의 뒤 고리에 넣어 겉뜨기하세요.'],
    ws: ['Ptbl', '오른바늘을 다음 코의 뒤 고리에 넣어 안뜨기하세요.'],
  },
  {
    code: 'NS',
    symbol: '▧',
    name: '코 없음',
    delta: 0,
    aliases: '회색 빗금 색칠 no stitch',
    rs: skip,
    ws: skip,
  },
] as const
export type Stitch = (typeof chartStitches)[number]
export type Increase = (typeof increases)[number]

export function names(name: string) {
  const [en, ja] = messages[name]
  return [...new Set([name, en, ja])].filter((s) => s !== tr(name)).join(' · ')
}
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s/g, '')
export function matches(stitch: Stitch | Increase, search: string) {
  const term = normalize(search)
  if (!term) return true
  if (['k', 'p', 'o', 'v', 'sl'].includes(term)) {
    return (
      stitch.code === ({ k: 'K', p: 'P', o: 'YO', v: 'Sl1', sl: 'Sl1' } as Record<string, string>)[term]
    )
  }
  const words = [stitch.code, stitch.name, ...messages[stitch.name]]
  if ('symbol' in stitch) words.push(stitch.symbol, stitch.aliases, stitch.rs[0], stitch.ws[0])
  else
    words.push(
      stitch.code + 'p',
      '가로실 코늘림 늘림 코늘리기',
      stitch.pick,
      stitch.code === 'M1L' ? '왼코늘림 왼코늘리기' : '오른코늘림 오른코늘리기',
    )
  return words.some((word) => normalize(word).includes(term))
}
