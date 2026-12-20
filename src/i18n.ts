import { messages } from './messages.ts'

export const languages = {
  ko: '한국어',
  en: 'English',
  ja: '日本語',
  'zh-Hans': '简体中文',
  es: 'Español',
} as const
export type Language = keyof typeof languages
export type LanguageChoice = Language | 'auto'
const columns = { en: 0, ja: 1, 'zh-Hans': 2, es: 3 } as const
const storageKey = 'dangalpi.language'

export function browserLanguage(tags: readonly string[]): Language {
  for (const tag of tags) {
    const base = tag.toLowerCase().split('-')[0]
    if (base === 'zh') return 'zh-Hans'
    if (base === 'ko' || base === 'en' || base === 'ja' || base === 'es') return base
  }
  return 'en'
}
export function getLanguageChoice(): LanguageChoice {
  if (typeof window === 'undefined') return 'auto'
  // A shared guide has a fixed language. Opening its reader or tools should
  // neither depend on the browser locale nor change an existing preference.
  const requested = document.documentElement.hasAttribute('data-guide')
    ? document.documentElement.lang
    : new URLSearchParams(location.search).get('lang')
  if (requested && Object.hasOwn(languages, requested)) return requested as Language
  try {
    const choice = localStorage.getItem(storageKey)
    if (choice && Object.hasOwn(languages, choice)) return choice as Language
  } catch {
    /* Local preferences may be disabled. */
  }
  return 'auto'
}
function resolve(choice: LanguageChoice): Language {
  if (choice !== 'auto') return choice
  return typeof window === 'undefined'
    ? 'ko'
    : browserLanguage(navigator.languages?.length ? navigator.languages : [navigator.language])
}
let current = resolve(getLanguageChoice())
export const language = () => current
export function setPageLanguage(choice: LanguageChoice) {
  current = resolve(choice)
}
export function chooseLanguage(choice: LanguageChoice) {
  setPageLanguage(choice)
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(storageKey, choice)
    const url = new URL(location.href)
    if (url.searchParams.has('lang')) {
      url.searchParams.delete('lang')
      history.replaceState(history.state, '', url)
    }
  } catch {
    /* Keep the selection for this session. */
  }
}
export function guidePath(lang: Language = current) {
  return (lang === 'zh-Hans' ? 'zh' : lang) + '/'
}
export function translate(lang: Language, key: string) {
  return lang === 'ko' || !Object.hasOwn(messages, key) ? key : messages[key][columns[lang]]
}
export function tr(key: string, ...args: (number | string)[]) {
  const value = translate(current, key)
  return args.length ? value.replace(/\{(\d+)\}/g, (match, n) => String(args[+n] ?? match)) : value
}

// Stored actions and positions remain stable across devices and language changes.
export function logLabel(value: string, button = false) {
  if (current === 'ko') return value
  const done = value.match(/^(\d+)단 완료$/)
  if (done) return tr(button ? '{0}단 완료' : '{0}단 기록', done[1])
  const next = value.match(/^(\d+)단 뜰 차례$/)
  if (next) return tr('{0}단 뜰 차례', next[1])
  if (value.startsWith('작업 종료 · '))
    return tr('작업 종료 ·') + ' ' + value.slice('작업 종료 · '.length).replace(/시간|분|초/g, (u) => tr(u))
  return tr(value)
}
