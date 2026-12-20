import { language, tr } from './i18n.ts'

export const defaultFont = {
  id: 'pretendard',
  label: '기본 · Pretendard',
  group: '단정한',
  family: 'Pretendard',
} as const
export const fontLanguages = {
  ko: '한국어',
  ja: '日本語',
  'zh-Hans': '简体中文',
  latin: 'English · Español',
}
export const groups = ['단정한', '손글씨', '통통한'] as const
export const extraFonts = [
  {
    id: 'diary',
    label: '학교안심 그림일기',
    group: '단정한',
    family: 'Geurimilgi',
    locale: 'ko',
    bytes: 344084,
  },
  { id: 'kedu', label: '케리스 케듀체', group: '단정한', family: 'Kedu', locale: 'ko', bytes: 172976 },
  { id: 'seoyun', label: '이서윤체', group: '단정한', family: 'Lee Seoyun', locale: 'ko', bytes: 506520 },
  { id: 'wing', label: '학교안심 날개', group: '단정한', family: 'Nalgae', locale: 'ko', bytes: 236208 },
  {
    id: 'magic',
    label: '카페24 슈퍼매직',
    group: '단정한',
    family: 'Cafe24 Supermagic',
    locale: 'ko',
    bytes: 765684,
  },
  {
    id: 'oksooni',
    label: '그리운 옥수니 손글씨',
    group: '손글씨',
    family: 'Griun Oksooni',
    locale: 'ko',
    bytes: 775116,
  },
  {
    id: 'saeeum',
    label: '강원교육새음체',
    group: '손글씨',
    family: 'Gangwon Saeeum',
    locale: 'ko',
    bytes: 518996,
  },
  {
    id: 'nadeuri',
    label: '학교안심 나들이',
    group: '손글씨',
    family: 'Nadeuri',
    locale: 'ko',
    bytes: 172676,
  },
  {
    id: 'manito',
    label: '학교안심 마니또',
    group: '손글씨',
    family: 'Manito',
    locale: 'ko',
    bytes: 213188,
  },
  {
    id: 'chalk',
    label: '학교안심 몽당분필',
    group: '손글씨',
    family: 'Mondangbunfil',
    locale: 'ko',
    bytes: 502316,
  },
  {
    id: 'dandi',
    label: '부산단디손글씨',
    group: '손글씨',
    family: 'Busan Dandi',
    locale: 'ko',
    bytes: 903772,
  },
  {
    id: 'mongle',
    label: '학교안심 몽글몽글',
    group: '통통한',
    family: 'Monggeul',
    locale: 'ko',
    bytes: 177580,
  },
  { id: 'katuri', label: '엄마까투리체', group: '통통한', family: 'Katuri', locale: 'ko', bytes: 459420 },
  {
    id: 'gumi',
    label: '낭만있구미체',
    group: '통통한',
    family: 'Gumi Romance',
    locale: 'ko',
    bytes: 473748,
  },
  {
    id: 'teok',
    label: '학교안심 떡볶이',
    group: '통통한',
    family: 'Tteokbokki',
    locale: 'ko',
    bytes: 427108,
  },
  {
    id: 'aqua',
    label: '학교안심 어항꾸미기',
    group: '통통한',
    family: 'Eohang',
    locale: 'ko',
    bytes: 176264,
  },
  {
    id: 'eraser',
    label: '학교안심 지우개',
    group: '통통한',
    family: 'Jiugae',
    locale: 'ko',
    bytes: 197860,
  },
  {
    id: 'gowundodum',
    label: '고운돋움',
    group: '단정한',
    family: 'Gowun Dodum',
    locale: 'ko',
    bytes: 445304,
  },
  {
    id: 'gowunbatang',
    label: '고운바탕',
    group: '단정한',
    family: 'Gowun Batang',
    locale: 'ko',
    bytes: 535824,
  },
  {
    id: 'nanumsquareround',
    label: '나눔스퀘어라운드',
    group: '단정한',
    family: 'NanumSquareRound',
    locale: 'ko',
    bytes: 247228,
  },
  {
    id: 'ibmplexsanskr',
    label: 'IBM Plex Sans KR',
    group: '단정한',
    family: 'IBM Plex Sans KR',
    locale: 'ko',
    bytes: 561084,
  },
  {
    id: 'hahmlet',
    label: '함렡',
    group: '단정한',
    family: 'Hahmlet',
    locale: 'ko',
    bytes: 697656,
    weight: '100 900',
  },
  { id: 'gaegu', label: '개구쟁이', group: '손글씨', family: 'Gaegu', locale: 'ko', bytes: 485728 },
  {
    id: 'yeonsung',
    label: '배민 연성체',
    group: '손글씨',
    family: 'Yeon Sung',
    locale: 'ko',
    bytes: 542912,
  },
  {
    id: 'nanumpenscript',
    label: '나눔손글씨 펜',
    group: '손글씨',
    family: 'Nanum Pen',
    locale: 'ko',
    bytes: 615600,
  },
  {
    id: 'himelody',
    label: '하이멜로디',
    group: '손글씨',
    family: 'Hi Melody',
    locale: 'ko',
    bytes: 878608,
  },
  { id: 'jua', label: '배민 주아체', group: '통통한', family: 'Jua', locale: 'ko', bytes: 368996 },
  { id: 'dongle', label: '동글체', group: '통통한', family: 'Dongle', locale: 'ko', bytes: 247640 },
  {
    id: 'gamjaflower',
    label: '감자꽃마을',
    group: '통통한',
    family: 'Gamja Flower',
    locale: 'ko',
    bytes: 908216,
  },
  { id: 'dohyeon', label: '배민 도현체', group: '통통한', family: 'Do Hyeon', locale: 'ko', bytes: 204480 },
  { id: 'zenmarugothic', family: 'Zen Maru Gothic', group: '단정한', locale: 'ja', bytes: 1558476 },
  { id: 'kiwimaru', family: 'Kiwi Maru', group: '단정한', locale: 'ja', bytes: 1713036 },
  { id: 'kleeone', family: 'Klee One', group: '단정한', locale: 'ja', bytes: 2864820 },
  { id: 'hachimarupop', family: 'Hachi Maru Pop', group: '손글씨', locale: 'ja', bytes: 2103416 },
  { id: 'yomogi', family: 'Yomogi', group: '손글씨', locale: 'ja', bytes: 1735440 },
  { id: 'zenkurenaido', family: 'Zen Kurenaido', group: '손글씨', locale: 'ja', bytes: 1461556 },
  { id: 'mochiypopone', family: 'Mochiy Pop One', group: '통통한', locale: 'ja', bytes: 2240036 },
  { id: 'pottaone', family: 'Potta One', group: '통통한', locale: 'ja', bytes: 2044960 },
  { id: 'rocknrollone', family: 'RocknRoll One', group: '통통한', locale: 'ja', bytes: 1166624 },
  { id: 'zcoolxiaowei', family: '站酷小薇体', group: '단정한', locale: 'zh-Hans', bytes: 2633224 },
  {
    id: 'zcoolqingkehuangyou',
    family: 'ZCOOL QingKe HuangYou',
    group: '단정한',
    locale: 'zh-Hans',
    bytes: 2469456,
  },
  { id: 'wenkai', family: 'LXGW WenKai Lite', group: '손글씨', locale: 'zh-Hans', bytes: 5305868 },
  { id: 'mashanzheng', family: 'Ma Shan Zheng', group: '손글씨', locale: 'zh-Hans', bytes: 3250320 },
  { id: 'zcoolkuaile', family: 'ZCOOL KuaiLe', group: '통통한', locale: 'zh-Hans', bytes: 871512 },
  {
    id: 'cheese',
    family: 'Cheese Foam Oolong Song Lite',
    group: '통통한',
    locale: 'zh-Hans',
    bytes: 3487612,
  },
  { id: 'nunito', family: 'Nunito', group: '단정한', locale: 'latin', bytes: 101160, weight: '200 1000' },
  { id: 'figtree', family: 'Figtree', group: '단정한', locale: 'latin', bytes: 27744, weight: '300 900' },
  { id: 'outfit', family: 'Outfit', group: '단정한', locale: 'latin', bytes: 45060, weight: '100 900' },
  { id: 'mali', family: 'Mali', group: '손글씨', locale: 'latin', bytes: 46916 },
  { id: 'caveat', family: 'Caveat', group: '손글씨', locale: 'latin', bytes: 173688, weight: '400 700' },
  { id: 'patrickhand', family: 'Patrick Hand', group: '손글씨', locale: 'latin', bytes: 62800 },
  { id: 'fredoka', family: 'Fredoka', group: '통통한', locale: 'latin', bytes: 86248, weight: '300 700' },
  { id: 'baloo2', family: 'Baloo 2', group: '통통한', locale: 'latin', bytes: 179868, weight: '400 800' },
  { id: 'dynapuff', family: 'DynaPuff', group: '통통한', locale: 'latin', bytes: 97620, weight: '400 700' },
] as const
export type ExtraFont = (typeof extraFonts)[number]
export const fonts = [defaultFont, ...extraFonts]
export const extraFont = (id: string) => extraFonts.find((f) => f.id === id)
export function fontLocale(): ExtraFont['locale'] {
  const lang = language()
  return lang === 'en' || lang === 'es' ? 'latin' : lang
}
export function fontSizeText(bytes: number) {
  return bytes < 1000000 ? Math.ceil(bytes / 1000) + ' KB' : (bytes / 1000000).toFixed(2) + ' MB'
}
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
  'label' in f && (language() === 'ko' || f.id === 'pretendard') ? tr(f.label) : f.family
