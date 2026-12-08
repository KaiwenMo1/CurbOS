import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { chromium } from 'playwright'

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const prefix = '/CurbOS/'
const server = createServer(async (request, response) => {
  const path = (request.url ?? '').slice(prefix.length) || 'index.html'
  if (!request.url?.startsWith(prefix) || !/^[a-zA-Z0-9_./-]+$/.test(path) || path.includes('..')) {
    response.writeHead(404).end()
    return
  }
  try {
    const bytes = await readFile(new URL('../dist-demo/' + path, import.meta.url))
    response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' }).end(bytes)
  } catch {
    response.writeHead(404).end()
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
let browser
try {
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const origin = 'http://127.0.0.1:' + server.address().port
  for (const viewport of [{ width: 1360, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport })
    const errors = []
    page.on('pageerror', (error) => errors.push(String(error)))
    page.on('response', (response) => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()) })
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== origin || !url.pathname.startsWith(prefix)) {
        errors.push('Unexpected request: ' + url.href)
        return route.abort()
      }
      return route.continue()
    })
    await page.goto(origin + prefix)
    await page.getByText('Synthetic demo', { exact: true }).waitFor()
    await page.locator('canvas.maplibregl-canvas').waitFor()
    const input = page.getByRole('combobox', { name: 'Destination' })
    await input.fill('Library')
    await page.getByRole('option', { name: /Demo Library/ }).waitFor()
    await input.press('ArrowDown')
    await input.press('Enter')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await page.getByRole('heading', { name: 'Parking plan' }).waitFor()
    await page.getByRole('button', { name: 'Fresh only' }).click()
    await page.getByRole('button', { name: 'Search', exact: true }).waitFor()
    await page.getByRole('button', { name: 'All locations' }).click()
    await page.getByRole('button', { name: 'Search', exact: true }).waitFor()
    const manifest = await page.request.get(origin + prefix + 'demo/manifest.webmanifest')
    assert.equal(manifest.ok(), true)
    const settings = await manifest.json()
    assert.equal(new URL(settings.start_url, manifest.url()).href, origin + prefix)
    for (const { src } of settings.icons) assert.equal((await page.request.get(new URL(src, manifest.url()).href)).ok(), true)
    if (process.env.CURBOS_DEMO_SCREENSHOTS) {
      await page.screenshot({ path: process.env.CURBOS_DEMO_SCREENSHOTS + '/demo-' + viewport.width + '.png' })
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Static public demo passed at desktop and mobile widths under /CurbOS/.')
} finally {
  await browser?.close()
  await new Promise((resolve) => server.close(resolve))
}
