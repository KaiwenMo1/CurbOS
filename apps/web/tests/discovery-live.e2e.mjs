import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

// The Go integration test owns the isolated PostGIS fixture and synthetic HTTP handler.
const [api, scope, release, policy] = process.argv.slice(2)
assert.match(api, /^http:\/\/127\.0\.0\.1:\d+$/)
assert.match(scope, /^synthetic-/)
const entry = fileURLToPath(new URL('../src/main.tsx', import.meta.url))
const app = fileURLToPath(new URL('../src/App.tsx', import.meta.url))
const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  configFile: false,
  envDir: false,
  server: { host: '127.0.0.1', port: 0, hmr: false, proxy: { '^/v1/parking/': api } },
  plugins: [react(), {
    name: 'curbos-real-synthetic-discovery-fixture',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use('/test-style.json', (_request, response) => {
        response.setHeader('Content-Type', 'application/json')
        response.end(JSON.stringify({
          version: 8, center: [0.01, 0.015], zoom: 14, sources: {},
          layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#fff' } }],
        }))
      })
    },
    transform(code, id) {
      if (id === entry) {
        assert(code.includes('<App />'))
        return "import { createDiscoveryClient } from './discovery/client'\n" +
          code.replace('<App />', '<App discoveryClient={createDiscoveryClient({ allowSynthetic: true })} />')
      }
      if (id === app) {
        return code.replace('import.meta.env.VITE_PARKING_SCOPE', JSON.stringify(scope))
          .replace('import.meta.env.VITE_MAP_STYLE_URL', "'/test-style.json'")
      }
    },
  }],
})
let browser
try {
  await server.listen()
  const { port } = server.httpServer.address()
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(12_000)
  const origin = `http://127.0.0.1:${port}`
  const mapResponse = page.waitForResponse((r) => r.url().startsWith(`${origin}/v1/parking/map?`) && r.ok())
  await page.goto(origin)
  const map = await (await mapResponse).json()
  assert.equal(map.meta.release_id, release)
  assert(map.features.length > 0)
  const canvas = page.locator('.map-canvas:not([inert]) canvas')
  const details = page.getByRole('region', { name: 'Source segment details' })
  const detailResponse = page.waitForResponse((r) => r.url().startsWith(`${origin}/v1/parking/zones/`) && r.ok())
  for (let attempt = 0; attempt < 15 && !await details.isVisible(); attempt++) {
    await canvas.click()
    if (!await details.isVisible()) await delay(100)
  }
  const pinned = new URL((await detailResponse).url())
  assert.equal(pinned.searchParams.get('release_id'), release)
  await details.getByText(policy, { exact: true }).waitFor()
  assert.equal(await details.getByText('UNKNOWN', { exact: true }).count(), 3)
  await page.getByText('Synthetic test data', { exact: true }).waitFor()
  console.log('PASS composed synthetic PostGIS → Go Discovery → Vite → Chromium geometry and pinned Policy detail')
} finally {
  await browser?.close()
  await server.close()
}
