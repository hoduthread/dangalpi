import './info.ts'
import { createRoot } from 'react-dom/client'
import { Support } from './Support'

createRoot(document.getElementById('support')!).render(<Support expanded />)
