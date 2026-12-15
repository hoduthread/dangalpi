// One aggregate visit per page load. Never pass app state, URLs or titles to the counter.
const pages = new Set([
  '/',
  '/about.html',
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

function countVisit() {
  const code = import.meta.env.VITE_GOATCOUNTER_CODE?.trim()
  const page = location.pathname.replace(/\/index\.html$/, '/')
  if (
    !import.meta.env.PROD ||
    !code ||
    !/^[a-z0-9][a-z0-9-]{0,62}$/.test(code) ||
    location.origin !== 'https://dangalpi.com' ||
    !pages.has(page) ||
    !navigator.onLine ||
    navigator.webdriver ||
    navigator.doNotTrack === '1' ||
    ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl === true)
  )
    return

  const url = new URL(`https://${code}.goatcounter.com/count`)
  url.searchParams.set('p', page)
  url.searchParams.set('s', [screen.width, screen.height, devicePixelRatio].join(','))
  if (document.referrer) {
    const host = new URL(document.referrer).hostname
    const source = sources.find((d) => host === d || host.endsWith('.' + d))
    if (source) url.searchParams.set('r', 'https://' + source)
  }
  // Use the public pixel protocol without granting a remote script access to the reader.
  return fetch(url, {
    mode: 'no-cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
}

// A blocked counter must never interrupt reading or queue data for a later upload.
void Promise.resolve()
  .then(countVisit)
  .catch(() => {})
