import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { SearchWorkspace } from './SearchWorkspace'
import { staticDemo } from './staticDemo'
import { loadLiteSearch } from './liteSearch'
import '../index.css'
import './preview.css'

const root = document.getElementById('root')
if (!root) throw new Error('Public demo root is missing')
const app = createRoot(root)
if (import.meta.env.MODE === 'lite') {
  const base = new URL('data/', document.baseURI)
  app.render(<p role="status" className="preview-empty">Loading the Greater LA map…</p>)
  void loadLiteSearch(new URL('parking.json', base)).then((search) => {
    app.render(<StrictMode>
      <SearchWorkspace mapEnabled geocoderEnabled staticSearch={search} liteTiles={new URL('basemap.pmtiles', base).href} />
    </StrictMode>)
  }).catch(() => {
    app.render(<p role="alert" className="preview-empty">The Greater LA map files could not be loaded. Reload to try again.</p>)
  })
} else {
  app.render(<StrictMode>
    <SearchWorkspace mapEnabled={false} geocoderEnabled demo staticSearch={staticDemo} />
  </StrictMode>)
}
