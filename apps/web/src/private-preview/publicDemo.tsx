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
if (import.meta.env.CURBOS_LITE_REVIEW && window.location.hostname !== '127.0.0.1') {
  app.render(<p role="alert" className="preview-empty">Open the private review on IPv4 loopback.</p>)
} else if (import.meta.env.MODE === 'lite' || import.meta.env.MODE === 'lite-review') {
  const base = new URL('data/', document.baseURI)
  app.render(<p role="status" className="preview-empty">Loading the Greater LA map…</p>)
  void loadLiteSearch(base, import.meta.env.CURBOS_LITE_METERS, import.meta.env.CURBOS_LITE_PERMITS,
    import.meta.env.CURBOS_LITE_CITY_REVIEW, import.meta.env.CURBOS_LITE_REGULATION_REVIEW).then((search) => {
    app.render(<StrictMode>
      <SearchWorkspace mapEnabled geocoderEnabled staticSearch={search} liteTiles={new URL('basemap.pmtiles', base).href}
        liteFeedURL={import.meta.env.CURBOS_LITE_FEED_URL}
        betaDownload={import.meta.env.CURBOS_LITE_RELEASE ? new URL('greater-la-lite-corresponding-data.tar.gz', base).href : undefined} />
    </StrictMode>)
  }).catch(() => {
    app.render(<p role="alert" className="preview-empty">The Greater LA map files could not be loaded. Reload to try again.</p>)
  })
} else {
  app.render(<StrictMode>
    <SearchWorkspace mapEnabled={false} geocoderEnabled demo staticSearch={staticDemo} />
  </StrictMode>)
}
