import { tr } from './i18n.ts'
import { makeBook, region, type Box } from './model'
const sections = ['몸판 무늬', '소매 무늬', '목둘레 고무단']
const width = 840,
  height = 1060
const grid: Box = [72 / width, 290 / height, 696 / width, 528 / height]
export function demo() {
  const b = makeBook('sample', tr('모스 스웨터'), 'demo', 'Moss Sweater.pdf', 3)
  b.regions = sections.map((s, i) => {
    const r = region(i, [...grid], tr(s), 24, 5)
    r.face = 1
    r.initial = [120, 48, 80][i]
    r.times = i === 1 ? 2 : 1
    return r
  })
  b.regions[0].done = 11
  b.regions[0].counters = [{ label: tr('무늬 반복'), start: 6, interval: 6, times: 4, delta: 0 }]
  return b
}
const knit = `<defs>
<pattern id="st" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#8b9970"/><path d="M.4 0Q0 4 3 6Q6 5 5.6 0L3 4Z" fill="#566648"/><path d="M.9 0L2.8 3.5L5 0" fill="none" stroke="#adba92" stroke-width="1.2"/></pattern>
<pattern id="rib" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#78865f"/><path d="M0 0V5M2 0V5" stroke="#49583c"/><path d="M3 0V5" stroke="#b1b994"/></pattern>
<pattern id="braid" width="20" height="28" patternUnits="userSpaceOnUse"><path d="M2 -2C-2 14 22 14 18 30M18 -2C22 14 -2 14 2 30" stroke="#394d2f" stroke-width="8" fill="none"/><path d="M2 -2C-2 14 22 14 18 30M18 -2C22 14 -2 14 2 30" stroke="#a8b489" stroke-width="5" fill="none"/><path d="M2 -2C-2 14 22 14 18 30M18 -2C22 14 -2 14 2 30" stroke="#637551" stroke-width="1.8" fill="none"/></pattern>
<g id="arm"><path d="M-34 -55L-74 -41Q-82 -39 -87 -26L-127 50Q-128 56 -122 59L-100 71Q-94 73 -89 67L-48 15L-28 -24Z" stroke="#4f6042" stroke-width="1.7" fill="url(#st)"/><path d="M-87 -20L-118 47M-73 -19L-105 55M-70 -32L-65 4" stroke="#d7debd" opacity=".6" stroke-width="2"/><rect x="-81" y="104" width="35" height="17" rx="3" transform="rotate(27)" fill="url(#rib)" stroke="#48583b"/></g></defs>
<g transform="translate(633 116) rotate(6) scale(1.02)"><use href="#arm"/><use href="#arm" transform="scale(-1 1)"/>
<path d="M-33 -57L-74 -41Q-57 -13 -61 34L-59 70Q0 79 59 70L61 30Q56 -13 74 -41L33 -57Q0 -47 -33 -57" fill="url(#st)" stroke="#455c3d" stroke-width="2"/>
<path d="M-56 68Q0 77 57 68M-61 44L-56 60M60 37L55 62" stroke="#405234" stroke-width="4" opacity=".5" fill="none"/>
${[-40, 0, 40].map((x) => `<g transform="translate(${x} 0)"><rect x="-10" y="-32" width="20" height="100" fill="url(#braid)"/><path d="M-14 -36V69M14 -36V69" stroke="#b8c59d" stroke-width="2.7" stroke-dasharray="2 2"/></g>`).join('')}
<path d="M-59 65Q0 72 59 65L58 81Q0 88 -58 81Z" fill="url(#rib)" stroke="#475736" stroke-width="1.7"/>
<ellipse cy="-56" rx="32" ry="13" fill="#3d4e33"/><path d="M-32 -58 Q0 -25 32 -58L38 -53Q2 -4 -38 -53Z" fill="url(#rib)" stroke="#495c3c" stroke-width="1.5"/><path d="M-32 -58Q0 -73 32 -58Q0 -84 -32 -58" fill="#a4af8a" stroke="#57654a" stroke-width="3"/></g>`
export function sheet(page: number) {
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 1060" width="1680" height="2120"><rect width="840" height="1060" fill="#fffefa"/>
 ${knit}
 <g fill="#343d30" font-family="Malgun Gothic, Apple SD Gothic Neo, sans-serif">
 <text x="70" y="71" fill="#727d60" letter-spacing="3" font-family="Georgia,serif" font-size="14">KNITTING PATTERN  /  01</text>
 <text x="67" y="143" font-size="63" font-family="Georgia,serif" letter-spacing="-2">Moss Sweater</text>
 <text x="72" y="184" font-size="19" fill="#65705e">${tr('모스 스웨터　　 대바늘 4.5 mm　　 사이즈 M')}</text>
 <path d="M72 225H768" stroke="#9ba28d"/>
 <text x="72" y="266" font-size="23" font-weight="bold">${'ABC'[page]}.  ${tr(sections[page])} ${tr('차트')}</text>
 <text x="767" y="265" font-size="17" fill="#666c62" text-anchor="end">${tr('30코 × 24단')}</text>
 <g transform="translate(72 290)">`,
  ]
  for (let i = 0; i <= 30; i++)
    parts.push(
      `<path d="M${i * 23.2} 0v528" stroke="${i % 10 ? '#a2a59b' : '#53594c'}" stroke-width="${i % 10 ? 1 : 1.9}"/>`,
    )
  for (let i = 0; i <= 24; i++)
    parts.push(
      `<path d="M0 ${i * 22}h696" stroke="${i % 6 ? '#a2a59b' : '#53594c'}" stroke-width="${i % 6 ? 1 : 1.6}"/>`,
    )
  for (let i = 0; i < 30; i++) {
    const x = (i + 0.5) * 23.2
    if ((30 - i) % 5 === 0 || i === 29)
      parts.push(`<text x="${x}" y="553" text-anchor="middle" font-size="16">${30 - i}</text>`)
    for (let j = 0; j < 24; j++) {
      const row = 24 - j,
        y = 11 + j * 22,
        dx = (i % 10) - 4.5,
        d = Math.abs(dx),
        offset = Math.abs(((row - 1) % 12) - 5.5)
      if (!i)
        parts.push(
          `<text x="${row % 2 ? 717 : -21}" y="${y + 5}" text-anchor="middle" fill="#555a51" font-size="15">${row}</text>`,
        )
      const symbol =
        page === 2
          ? i % 4 < 2
            ? '–'
            : ''
          : page === 1
            ? d === 4.5
              ? '–'
              : d === 1.5 && row % 4 === 1
                ? '○'
                : d === 0.5 && row % 4 === 1
                  ? '╱'
                  : ''
            : d === 4.5
              ? '–'
              : offset === d
                ? '○'
                : offset === d + 1
                  ? dx < 0
                    ? '╱'
                    : '╲'
                  : d === 0.5 && offset < 1
                    ? '–'
                    : offset === 5.5 && d === 3.5
                      ? '–'
                      : ''
      if (symbol === '○')
        parts.push(`<circle cx="${x}" cy="${y}" r="5.5" fill="none" stroke="#42493b" stroke-width="1.9"/>`)
      else if (symbol)
        parts.push(
          `<path d="M${x - 6} ${y + (symbol === '–' ? 0 : symbol === '╱' ? 6 : -6)} l12 ${symbol === '–' ? 0 : symbol === '╱' ? -12 : 12}" stroke="#394032" stroke-width="${symbol === '–' ? 2.6 : 2}" stroke-linecap="round"/>`,
        )
    }
  }
  parts.push(`</g><path d="M72 876H768" stroke="#c8cdbf"/><text x="72" y="914" font-size="20" font-weight="bold">${tr('기호 설명')}</text>
 <text x="72" y="956" font-size="18" textLength="696" lengthAdjust="spacingAndGlyphs">${tr('□  겉뜨기　　 −  안뜨기　　 ○  바늘비우기　　 ╱  오른쪽 기울임 줄이기　　 ╲  왼쪽 기울임 줄이기')}</text>
 <text x="72" y="1015" font-size="16" fill="#767e6b">${tr('단갈피 사용을 위한 예시 차트입니다.')}</text><text x="768" y="1015" text-anchor="end" font-size="16">${page + 1} / 3</text></g></svg>`)
  return new Blob(parts, { type: 'image/svg+xml' })
}
