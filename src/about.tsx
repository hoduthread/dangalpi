import './info.ts'
import { createRoot } from 'react-dom/client'
import { Support } from './Support'
import { Showcase } from './Showcase'

const chartFirst =
  document.documentElement.hasAttribute('data-guide') &&
  ['ja', 'zh-Hans'].includes(document.documentElement.lang)
createRoot(document.getElementById('showcase')!).render(<Showcase chartFirst={chartFirst} />)
createRoot(document.getElementById('support')!).render(<Support expanded />)

const menu = document.querySelector<HTMLDetailsElement>('.guideLocale')
if (menu) {
  document.addEventListener('click', (event) => {
    if (!menu.contains(event.target as Node)) menu.open = false
  })
  document.addEventListener('keydown', (event) => {
    if (menu.open && event.key === 'Escape') {
      menu.open = false
      menu.querySelector('summary')?.focus()
    }
  })
}
