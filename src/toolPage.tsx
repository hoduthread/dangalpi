import './visits'
import { createRoot } from 'react-dom/client'
import './style.css'
import { guidePath, language, tr } from './i18n'
import { Calculator, tools } from './KnittingTools'
import './toolPage.css'

const root = document.getElementById('calculator')!
const tool = tools.find((t) => t.id === root.dataset.tool)!
const lang = language()
const copies = {
  en: [
    'Knitting tools',
    'Example',
    'Open pattern reader',
    'About Dangalpi',
    '11 stitches and 14 rows over 5 cm give 22 stitches and 28 rows per 10 cm. For 45 × 18.5 cm, allow 99 stitches and 52 rows.',
    'To go from 100 to 110 stitches, work 5, make 1, then work 5. Repeat this sequence 10 times in total, with no reserved edge stitches.',
    '220 yards is about 201.17 metres. 4 inches equals 10.16 cm.',
  ],
  ja: [
    '編み物ツール',
    '計算例',
    '編み図を開く',
    'Dangalpi について',
    '5cmで11目・14段なら10cmで22目・28段です。45 × 18.5cmには99目・52段が必要です。',
    '100目から110目に増やすには、5目編み、1目増し、5目編む手順を計10回繰り返します。端の目は別に残しません。',
    '220ヤードは約201.17m、4インチは10.16cmです。',
  ],
  'zh-Hans': [
    '编织工具',
    '计算示例',
    '打开图解阅读器',
    '关于 Dangalpi',
    '5厘米内11针14行相当于每10厘米22针28行。45 × 18.5厘米需要99针52行。',
    '100针增加至110针时，不另留边针，织5针、加1针、织5针，共重复10次。',
    '220码约为201.17米，4英寸为10.16厘米。',
  ],
  es: [
    'Herramientas',
    'Ejemplo',
    'Abrir lector de patrones',
    'Sobre Dangalpi',
    'Si 5 cm equivalen a 11 puntos y 14 vueltas, en 10 cm habrá 22 puntos y 28 vueltas. Para 45 × 18,5 cm calcula 99 puntos y 52 vueltas.',
    'Para pasar de 100 a 110 puntos, teje 5 puntos, aumenta 1 y teje 5. Repite 10 veces en total sin reservar orillos.',
    '220 yardas son unos 201,17 metros. 4 pulgadas equivalen a 10,16 cm.',
  ],
}
if (lang !== 'ko') {
  const [nav, example, open, about, ...examples] = copies[lang]
  document.documentElement.lang = lang
  document.title = tr(tool.title) + ' · Dangalpi'
  document.querySelector('.toolHome')!.lastChild!.textContent = 'Dangalpi'
  document.querySelector('h1')!.textContent = tr(tool.title)
  document.querySelector('[data-intro]')!.textContent = tr(tool.description)
  document.querySelector('nav')!.setAttribute('aria-label', nav)
  document.querySelectorAll('nav a').forEach((el, i) => (el.textContent = tr(tools[i].title)))
  document.querySelector('h2')!.textContent = example
  document.querySelector('section p')!.textContent = examples[tools.indexOf(tool)]
  document.querySelectorAll('footer a').forEach((el, i) => (el.textContent = i ? about : open))
}
if (new URLSearchParams(location.search).get('lang') === lang) {
  document.querySelectorAll<HTMLAnchorElement>('.toolHome, nav a, footer a').forEach((link) => {
    if (link.pathname.endsWith('/about.html')) link.href = '../../' + guidePath(lang)
    else link.search = '?lang=' + lang
  })
}
createRoot(root).render(<Calculator id={tool.id} />)
