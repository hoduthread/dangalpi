import { language, tr } from './i18n'
export const details = {
  yarn: '좋아하는 실',
  needle: '애정하는 바늘',
  favorite: '즐겨 뜨는 것',
  technique: '좋아하는 기법',
  current: '요즘 뜨는 작품',
  extra: '추가 기록',
}
export const crafts = ['대바늘뜨기', '코바늘뜨기']
// The tool inventory translates 대바늘 as a needle type. Here the labels describe crafts.
export function craftLabel(key: string) {
  return language() === 'ko' ? key.replace(/뜨기$/, '') : tr(key)
}

export const traits = [
  '문어발 뜨개러',
  '밤뜨개파',
  '실 수집가',
  '한 작품씩',
  '아침 뜨개파',
  '초보 뜨개러',
  '선물 뜨개파',
  '뜨개 모임파',
]
export type Intro = Record<keyof typeof details | 'name' | 'handle' | 'year' | 'bio', string> & {
  crafts: string[]
}
export function example(): Intro {
  return {
    name: language() === 'ko' ? '단갈피' : 'Dangalpi',
    handle: '@_dangalpi',
    year: '2022',
    crafts: [crafts[0]],
    yarn: tr('포근한 메리노 울'),
    needle: tr('나무 줄바늘 4mm'),
    favorite: tr('스웨터와 양말'),
    technique: tr('꽈배기와 배색'),
    current: tr('모스 스웨터'),
    extra: '',
    bio: tr('오늘도 한 단만 더 뜨고 잘게요!'),
  }
}
export function blank(): Intro {
  return {
    name: '',
    handle: '',
    year: '',
    crafts: [],
    yarn: '',
    needle: '',
    favorite: '',
    technique: '',
    current: '',
    extra: '',
    bio: '',
  }
}
