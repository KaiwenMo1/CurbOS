import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Preview } from './Preview'
import { SearchWorkspace } from './SearchWorkspace'
import '../index.css'
import './preview.css'

const root = document.getElementById('root')
if (!root) throw new Error('Private preview root is missing')
createRoot(root).render(<StrictMode>{root.hasAttribute('data-private-search') ?
  <SearchWorkspace mapEnabled={root.hasAttribute('data-basemap')} geocoderEnabled={root.hasAttribute('data-geocoder')} build={root.dataset.build} demo={root.hasAttribute('data-demo')} beta={root.hasAttribute('data-beta')} betaDownload={root.dataset.betaDownload} /> :
  <Preview />}</StrictMode>)
