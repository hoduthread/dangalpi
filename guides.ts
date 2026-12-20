import { normalizePath, type Plugin } from 'vite'
import { guidePath, languages, translate, type Language } from './src/i18n.ts'

// The guide pages share navigation and the live examples, but are crawlable
// as complete documents before any app script runs.
const site = 'https://dangalpi.com'
const pages: Record<Language, { open: string; title: string; description: string }> = {
  ko: {
    open: '단갈피 열기',
    title: '단갈피 | 무료 뜨개 도안 리더와 단수 카운터',
    description:
      '뜨개 도안 PDF나 사진에서 지금 뜨는 단을 표시하고 단수와 코 수를 세어 보세요. 서술 도안의 구간 반복과 차트의 격자 맞춤을 설치나 가입 없이 체험할 수 있어요.',
  },
  en: {
    open: 'Open Dangalpi',
    title: 'Dangalpi | Free Knitting Pattern Reader & Row Counter',
    description:
      'Highlight your current row on a knitting chart or written PDF pattern. Count rows and stitches, follow repeats and mark up photos for free in your browser.',
  },
  ja: {
    open: '無料で開く',
    title: 'Dangalpi（ダンガルピ）｜無料の編み図リーダー・段数カウンター',
    description:
      'PDFや写真の編み図に、今編んでいる段をハイライト。段数カウンターと一緒に目印が移動します。模様の繰り返しや目数も記録できる無料の編み物アプリ。登録・インストール不要です。',
  },
  'zh-Hans': {
    open: '打开 Dangalpi',
    title: 'Dangalpi｜免费编织图解阅读器与行数计数器',
    description:
      '在 PDF 或照片上高亮当前编织行，记录行数和针数。用 Dangalpi 对齐符号图解的网格、标记文字说明中的重复段落。无需注册或安装，打开浏览器即可免费使用。',
  },
  es: {
    open: 'Abrir Dangalpi',
    title: 'Dangalpi | Lector de patrones de punto y contador de vueltas gratis',
    description:
      'Resalta la vuelta que estás tejiendo en un PDF o una foto. Cuenta puntos y vueltas, sigue repeticiones y marca gráficos sin instalar nada ni crear una cuenta.',
  },
}
const locales = Object.keys(pages) as Language[]
export const guideEntries = locales.map((lang) => guidePath(lang) + 'index.html')

function links(current?: Language) {
  const base = current ? '../' : './'
  return locales
    .map(
      (lang) =>
        `<a href="${base}${guidePath(lang)}" lang="${lang}" hreflang="${lang}"${lang === current ? ' aria-current="page"' : ''}>${languages[lang]}</a>`,
    )
    .join(' ')
}

function navigation(lang: Language) {
  const t = (key: string) => translate(lang, key)
  return `<header class="top"><nav class="wrap">
    <a class="brand" href="../?lang=${lang}"><img width="34" height="34" src="../icon.svg" alt="">${lang === 'ko' ? '단갈피' : 'Dangalpi'}</a>
    <a href="#preview">${t('기능 미리보기')}</a>
    <a href="#features">${t('전체 기능')}</a>
    <a href="#save">${t('저장과 백업')}</a>
    <details class="guideLocale">
      <summary aria-label="${t('언어')} · ${languages[lang]}">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" width="20" height="20"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.4" ry="10"/><path d="M2 12h20"/></svg>
        <span>${languages[lang]}</span>
      </summary>
      <div>${links(lang)}</div>
    </details>
    <a class="launch" href="../?lang=${lang}">${pages[lang].open}</a>
  </nav></header>`
}

function footer(lang: Language) {
  const t = (key: string) => translate(lang, key)
  const tools = [
    ['gauge', '게이지 계산기'],
    ['shaping', '코 늘림·줄임 계산기'],
    ['units', '단위 변환기'],
    ['profile', '뜨개 프로필 만들기'],
  ]
  return `<footer class="wrap">
    <nav class="guideTools" aria-label="${t('뜨개 도구')}">
      ${tools.map(([id, key]) => `<a href="../tools/${id}/?lang=${lang}">${t(key)}</a>`).join(' ')}
    </nav>
    <a href="../privacy.html?lang=${lang}">${t('개인정보 처리 안내')}</a>
    <a class="guideOpen" href="../?lang=${lang}">${pages[lang].open} <span aria-hidden="true">→</span></a>
  </footer>`
}

export function guides(): Plugin {
  return {
    name: 'dangalpi-guides',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const file = normalizePath(ctx.filename)
        const lang = locales.find((l) => file.endsWith('/' + guidePath(l) + 'index.html'))
        if (!lang && !html.includes('<!-- languages -->')) return
        if (!lang) html = html.replace('<!-- languages -->', `<nav class="guideLanguages">${links()}</nav>`)
        // The workspace is not an alternative translation of the introduction.
        if (!lang && !file.endsWith('/about.html')) return html
        const alternates = [...locales, 'x-default' as const].map((l) => ({
          tag: 'link',
          attrs: {
            rel: 'alternate',
            hreflang: l,
            href: site + '/' + (l === 'x-default' ? 'about.html' : guidePath(l)),
          },
          injectTo: 'head' as const,
        }))
        if (!lang) return { html, tags: alternates }
        const { title, description } = pages[lang]
        const url = site + '/' + guidePath(lang)
        return {
          html: html
            .replace('<!-- navigation -->', navigation(lang))
            .replace('<!-- footer -->', footer(lang)),
          tags: [
            { tag: 'title', children: title.replaceAll('&', '&amp;') },
            { tag: 'meta', attrs: { name: 'description', content: description } },
            { tag: 'link', attrs: { rel: 'canonical', href: url } },
            { tag: 'meta', attrs: { property: 'og:url', content: url } },
            { tag: 'meta', attrs: { property: 'og:title', content: title } },
            { tag: 'meta', attrs: { property: 'og:description', content: description } },
            { tag: 'meta', attrs: { property: 'og:type', content: 'website' } },
            { tag: 'meta', attrs: { property: 'og:image', content: site + '/icon-512.png' } },
            ...alternates,
          ].map((tag) => ({ ...tag, injectTo: 'head' as const })),
        }
      },
    },
  }
}
