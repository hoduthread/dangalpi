import './info.ts'
import { createRoot } from 'react-dom/client'
import { Support } from './Support'
import { Showcase } from './Showcase'

createRoot(document.getElementById('showcase')!).render(<Showcase />)
createRoot(document.getElementById('support')!).render(<Support expanded />)
