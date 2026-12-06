import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { get } from 'node:http'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const fixture = {
  type: 'FeatureCollection',
  metadata: {
    version: 1, kind: 'SYNTHETIC_FIXTURE', publisher: 'Synthetic preview fixture',
    title: 'Synthetic corridor', attribution: 'CurbOS synthetic test data.',
    displayCrs: 'CRS84_CONDITIONAL', crsEvidence: 'Synthetic longitude and latitude coordinates.',
    qaReportSha256: 'a'.repeat(64),
    artifacts: ['zones', 'policies'].map((role) => ({
      role, sha256: 'b'.repeat(64), sourceAsOf: '2026-01-01T00:00:00Z', reference: 'Synthetic fixture',
    })),
  },
  features: ['ACCEPTED', 'REVIEW_REQUIRED', 'EXCLUDED'].map((qa, i) => ({
    type: 'Feature', id: `00000000-0000-4000-8000-00000000000${i}`,
    geometry: { type: 'LineString', coordinates: [[-118.2502, 34.0499 + i / 10_000], [-118.2498, 34.0499 + i / 10_000]] },
    properties: {
      street: 'Synthetic Street', side: 'RIGHT', roadReference: 'synthetic-road', sourceIndex: i,
      policyIds: ['00000000-0000-4000-8000-000000000010'],
      policyStatus: qa === 'EXCLUDED' ? 'INCOMPLETE' : 'COMPLETE',
      qa, originalQA: qa, reasons: qa === 'ACCEPTED' ? [] : ['SYNTHETIC_QA_REASON'],
      originalReasons: qa === 'ACCEPTED' ? [] : ['SYNTHETIC_QA_REASON'],
    },
  })),
}
const file = (value) => ({ name: 'synthetic.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify(value)) })
const backend = spawn(process.execPath, [fileURLToPath(new URL('../tools/private-preview.mjs', import.meta.url))],
  { stdio: ['ignore', 'pipe', 'inherit'] })
const lines = createInterface({ input: backend.stdout })
let browser
process.once('SIGTERM', () => {
  process.exitCode = 143
  backend.kill()
  void browser?.close()
})
try {
  const origin = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Private preview did not launch')), 25_000)
    backend.once('error', reject)
    backend.once('exit', (code) => { clearTimeout(timeout); reject(new Error(`Private preview exited (${code})`)) })
    lines.on('line', (line) => {
      const found = /^Private preview available at (http:\/\/127\.0\.0\.1:\d+)$/.exec(line)
      if (found) { clearTimeout(timeout); resolve(found[1]) }
    })
  })

  assert.equal((await fetch(`${origin}/@fs/etc/passwd`)).status, 404)
  assert.equal((await fetch(`${origin}/src/private-preview/main.tsx`)).status, 404)
  assert.equal((await fetch(origin, { method: 'POST', body: 'synthetic upload' })).status, 405)
  const wrongHost = await new Promise((resolve, reject) => {
    get(origin, { headers: { host: 'unexpected.example' } }, (response) => {
      response.resume()
      resolve(response.statusCode)
    }).once('error', reject)
  })
  assert.equal(wrongHost, 421)
  assert.match((await fetch(origin)).headers.get('Content-Security-Policy'), /connect-src 'none'/)

  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(12_000)
  const requests = []
  page.on('request', (request) => requests.push(new URL(request.url())))
  await page.goto(origin)
  await page.getByRole('heading', { name: 'No evidence loaded' }).waitFor()
  const picker = page.getByLabel('Open a private bundle')
  await picker.setInputFiles(file(fixture))
  await page.getByText('Synthetic fixture · 3 source Zones', { exact: true }).waitFor()
  const canvas = page.locator('.map-canvas:not([inert]) canvas')
  await canvas.waitFor()
  const details = page.getByRole('region', { name: 'Source segment details' })
  for (let attempt = 0; attempt < 15 && !await details.isVisible(); attempt++) {
    await canvas.click()
    if (!await details.isVisible()) await delay(100)
  }
  await details.getByText(fixture.features[1].id, { exact: true }).waitFor()
  assert.equal(await details.getByText('UNKNOWN', { exact: true }).count(), 3)
  await details.getByRole('button', { name: 'Close details' }).click()
  const selector = page.getByRole('combobox', { name: 'Source segment' })
  assert(await selector.evaluate((el) => el === el.ownerDocument.activeElement))
  await selector.press('End')
  await details.getByText(fixture.features[2].id, { exact: true }).waitFor()
  await details.getByText('Quarantined', { exact: true }).first().waitFor()
  await page.setViewportSize({ width: 375, height: 812 })
  assert(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth))

  await picker.setInputFiles(file({ ...fixture, features: [...fixture.features, fixture.features[0]] }))
  await page.getByRole('alert').getByText('Zone IDs must be unique.').waitFor()
  assert.equal(await page.getByRole('region', { name: 'Private source map' }).count(), 0)
  assert(requests.every((url) => url.origin === origin && !url.pathname.includes('synthetic.geojson')))
  await page.reload()
  await page.getByRole('heading', { name: 'No evidence loaded' }).waitFor()
  console.log('PASS private preview loopback and request isolation, real WebGL selection, keyboard, mobile, and invalid file cleanup')
} finally {
  await browser?.close()
  lines.close()
  if (backend.exitCode === null && backend.signalCode === null) {
    backend.kill()
    await once(backend, 'exit')
  }
}
