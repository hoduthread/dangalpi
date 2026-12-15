import { language, tr } from './i18n.ts'
export const fonts = [
  { id: 'pretendard', label: '기본 · Pretendard', group: '단정한', family: 'Pretendard' },
  { id: 'diary', label: '학교안심 그림일기', group: '단정한', family: 'Geurimilgi' },
  { id: 'kedu', label: '케리스 케듀체', group: '단정한', family: 'Kedu' },
  { id: 'seoyun', label: '이서윤체', group: '단정한', family: 'Lee Seoyun' },
  { id: 'wing', label: '학교안심 날개', group: '단정한', family: 'Nalgae' },
  { id: 'magic', label: '카페24 슈퍼매직', group: '단정한', family: 'Cafe24 Supermagic' },
  { id: 'oksooni', label: '그리운 옥수니 손글씨', group: '손글씨', family: 'Griun Oksooni' },
  { id: 'saeeum', label: '강원교육새음체', group: '손글씨', family: 'Gangwon Saeeum' },
  { id: 'nadeuri', label: '학교안심 나들이', group: '손글씨', family: 'Nadeuri' },
  { id: 'manito', label: '학교안심 마니또', group: '손글씨', family: 'Manito' },
  { id: 'chalk', label: '학교안심 몽당분필', group: '손글씨', family: 'Mondangbunfil' },
  { id: 'dandi', label: '부산단디손글씨', group: '손글씨', family: 'Busan Dandi' },
  { id: 'mongle', label: '학교안심 몽글몽글', group: '통통한', family: 'Monggeul' },
  { id: 'katuri', label: '엄마까투리체', group: '통통한', family: 'Katuri' },
  { id: 'gumi', label: '낭만있구미체', group: '통통한', family: 'Gumi Romance' },
  { id: 'teok', label: '학교안심 떡볶이', group: '통통한', family: 'Tteokbokki' },
  { id: 'aqua', label: '학교안심 어항꾸미기', group: '통통한', family: 'Eohang' },
  { id: 'eraser', label: '학교안심 지우개', group: '통통한', family: 'Jiugae' },
] as const
export type AppFont = (typeof fonts)[number]['id']
export const getFont = (id: string | null) => fonts.find((f) => f.id === id) ?? fonts[0]

export function fontStyle(id: AppFont) {
  if (id === 'pretendard') return {}
  return {
    fontFamily: '"' + getFont(id).family + '", Pretendard, "Malgun Gothic", sans-serif',
    letterSpacing: 'normal',
  }
}
export const fontLabel = (f: (typeof fonts)[number]) =>
  language() === 'ko' || f.id === 'pretendard' ? tr(f.label) : f.family
