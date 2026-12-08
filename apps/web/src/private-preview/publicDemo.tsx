import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { SearchWorkspace } from './SearchWorkspace'
import { staticDemo } from './staticDemo'
import '../index.css'
import './preview.css'

const root = document.getElementById('root')
if (!root) throw new Error('Public demo root is missing')
createRoot(root).render(<StrictMode>
  <SearchWorkspace mapEnabled={false} geocoderEnabled demo staticDemo={staticDemo} />
</StrictMode>)
