// Only public paths and fixed event labels cross this boundary. No DOM text or app state.
const pages = new Set([
  '/',
  '/about.html',
  '/ko/',
  '/en/',
  '/ja/',
  '/zh/',
  '/es/',
  '/privacy.html',
  '/tools/gauge/',
  '/tools/shaping/',
  '/tools/units/',
])
const sources = [
  'threads.com',
  'threads.net',
  'instagram.com',
  'facebook.com',
  't.co',
  'google.com',
  'google.co.kr',
  'google.co.jp',
  'naver.com',
  'daum.net',
  'bing.com',
  'yahoo.co.jp',
  'ravelry.com',
]

const features = {
  tour: '기능-예시둘러보기',
  pdf: '기능-도안추가-PDF',
  image: '기능-도안추가-사진',
  text: '기능-도안추가-글',
  region: '기능-구간추가',
  chart: '기능-구간추가-차트',
  chartFits: '차트응답-잘맞음',
  chartStart: '차트응답-처음부터어긋남',
  chartDrift: '차트응답-점점밀림',
  chartRows: '차트응답-단수오류',
  chartPartial: '차트응답-일부구간',
  row: '기능-단완료',
  focus: '기능-집중모드',
  highlight: '기능-형광펜',
  sticky: '기능-붙임메모',
  bookmark: '기능-책갈피',
  timer: '기능-타이머수동시작',
  recap: '기능-결산열기',
  download: '기능-결산저장',
  copy: '기능-결산복사',
  drive: '기능-Drive연결',
} as const
const milestones = [
  [0, '체류-시작'],
  [30, '체류-30초'],
  [120, '체류-2분'],
  [300, '체류-5분'],
  [900, '체류-15분'],
  [1800, '체류-30분'],
  [3600, '체류-60분'],
  [7200, '체류-120분'],
] as const
type EventName = (typeof features)[keyof typeof features] | (typeof milestones)[number][1] | '참여-첫단완료'
const code = import.meta.env.VITE_GOATCOUNTER_CODE?.trim()
const page = location.pathname.replace(/\/index\.html$/, '/')
const configured =
  import.meta.env.PROD &&
  code &&
  /^[a-z0-9][a-z0-9-]{0,62}$/.test(code) &&
  location.origin === 'https://dangalpi.com' &&
  pages.has(page) &&
  !navigator.webdriver
const optOutKey = 'dangalpi.stats.off'
export function privacySignal() {
  return (
    navigator.doNotTrack === '1' ||
    ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl === true)
  )
}

function readOptOut() {
  try {
    return localStorage.getItem(optOutKey) === '1'
  } catch {
    return true
  }
}
let optedOut = readOptOut()
export const statsEnabled = () => !optedOut && !privacySignal()
const allowed = () => configured && navigator.onLine && statsEnabled()
export const canAskAboutChart = () => Boolean(allowed() && page === '/')

function send(event?: EventName) {
  if (!allowed() || (event && page !== '/')) return
  try {
    const url = new URL(`https://${code}.goatcounter.com/count`)
    if (event) {
      url.searchParams.set('p', event)
      url.searchParams.set('e', '1')
      // Count repeated uses without asking GoatCounter to associate them with a session.
      url.searchParams.set('ns', '1')
    } else {
      url.searchParams.set('p', page)
      url.searchParams.set('s', [screen.width, screen.height, devicePixelRatio].join(','))
      if (document.referrer) {
        const host = new URL(document.referrer).hostname
        const source = sources.find((d) => host === d || host.endsWith('.' + d))
        if (source) url.searchParams.set('r', 'https://' + source)
      }
    }
    void fetch(url, {
      mode: 'no-cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      keepalive: true,
    }).catch(() => {})
  } catch {
    // No retry queue, even when the counter is blocked.
  }
}

let firstRow = true
export function countFeature(key: keyof typeof features) {
  if (!allowed() || !Object.hasOwn(features, key)) return
  send(features[key])
  if (key === 'row' && firstRow) {
    firstRow = false
    send('참여-첫단완료')
  }
}

// One cumulative reach count per threshold per loaded workspace. A static pattern
// may be in use for a long time without clicks. Do not inspect user input.
let elapsed = 0,
  next = 0,
  timer = 0
let since: number | undefined
let away = false
function updateTime() {
  clearTimeout(timer)
  const now = performance.now()
  if (since !== undefined && allowed()) {
    // A suspended device can wake up hours later without visibilitychange.
    const gap = now - since
    if (gap <= 45000) elapsed += gap
  }
  since = undefined
  if (!allowed() || page !== '/') return
  const visible = !away && document.visibilityState === 'visible'
  if (!visible && next === 0) return
  while (next < milestones.length && elapsed >= milestones[next][0] * 1000) {
    send(milestones[next++][1])
  }
  if (!visible || next === milestones.length) return
  since = now
  timer = window.setTimeout(updateTime, Math.min(30000, milestones[next][0] * 1000 - elapsed))
}
const listeners = new Set<() => void>()
export function subscribeStats(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function applyOptOut(value: boolean) {
  optedOut = value
  updateTime()
  listeners.forEach((listener) => listener())
}
export function setStatsEnabled(enabled: boolean) {
  try {
    if (enabled) localStorage.removeItem(optOutKey)
    else localStorage.setItem(optOutKey, '1')
  } catch {
    return false
  }
  applyOptOut(!enabled)
  return true
}

send()
if (page === '/' || page === '/privacy.html') {
  window.addEventListener('storage', (e) => {
    if (e.key === optOutKey || e.key === null) applyOptOut(readOptOut())
  })
  window.addEventListener('pageshow', () => {
    away = false
    applyOptOut(readOptOut())
  })
  if (configured && page === '/') {
    document.addEventListener('visibilitychange', updateTime)
    window.addEventListener('offline', updateTime)
    window.addEventListener('online', updateTime)
    window.addEventListener('pagehide', () => {
      away = true
      updateTime()
    })
    updateTime()
  }
}
