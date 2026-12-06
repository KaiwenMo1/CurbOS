import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const scratch = await mkdtemp(join(tmpdir(), 'curbos-search-e2e-'))
const input = join(scratch, 'corpus.json')
const uid = (n) => `00000000-0000-4000-8000-00000000000${n}`
const hash = '0'.repeat(64)
const geometries = [0, 0.0014, 0.0003]
const corpus = {
  title: 'Synthetic Search Fixture', kind: 'SYNTHETIC_FIXTURE', publisher: 'Synthetic',
  areaId: uid(7), attribution: 'CurbOS synthetic search evidence', version: 1,
  batchId: uid(8), reportSHA256: hash,
  artifacts: ['zones', 'policies', 'areas'].map((role, i) => ({
    role, id: uid(i + 5), sha256: hash, sourceAsOf: '2026-01-01T00:00:00Z', reference: 'Synthetic corpus',
  })),
  zones: ['ACCEPTED', 'REVIEW_REQUIRED', 'EXCLUDED'].map((qa, i) => ({
    id: uid(i + 1), geometry: qa === 'EXCLUDED' ? null : {
      type: 'LineString', coordinates: [[-0.003, geometries[i]], [0.003, geometries[i]]],
    },
    street: 'Synthetic Street', side: 'LEFT', roadReference: 'Synthetic',
    sourceIndex: i, policyIds: [uid(9)], policyStatus: 'COMPLETE', policyParseStatus: 'PASSED', qa,
    originalQA: qa === 'EXCLUDED' ? 'EXCLUDED' : 'REVIEW_REQUIRED',
    originalReasons: ['SOURCE_CRS_UNDECLARED'],
    reasons: qa === 'ACCEPTED' ? [] : [qa === 'EXCLUDED' ? 'POLICY_REFERENCE_NOT_FOUND' : 'STREET_SIDE_UNKNOWN'],
  })),
}
await writeFile(input, JSON.stringify(corpus), { mode: 0o600 })
const digest = createHash('sha256').update(JSON.stringify(corpus)).digest('hex')
const launcher = spawn('bash', ['tools/private-search.sh', input, digest], {
  cwd: root, stdio: ['ignore', 'pipe', 'inherit'],
})
const lines = createInterface({ input: launcher.stdout })
let browser
const interrupt = () => {
  process.exitCode = 143
  launcher.kill()
  void browser?.close()
}
process.once('SIGTERM', interrupt)
try {
  const origin = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Private search did not launch')), 100_000)
    launcher.once('error', reject)
    launcher.once('exit', (code) => { clearTimeout(timeout); reject(new Error(`Private search exited (${code})`)) })
    lines.on('line', (line) => {
      const match = /^Private preview available at (http:\/\/127\.0\.0\.1:\d+)$/.exec(line)
      if (match) { clearTimeout(timeout); resolve(match[1]) }
    })
  })
  assert.equal((await fetch(`${origin}/v1/parking/map`)).status, 404)
  assert.equal((await fetch(`${origin}/private/corpus`)).status, 403)
  const probe = await fetch(`${origin}/private/search`, {
    method: 'POST', body: '{}', headers: {
      'content-type': 'application/json', 'x-curbos-private-search': '1', origin: 'https://synthetic.invalid',
    },
  })
  assert.equal(probe.status, 403)
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } })
  const origins = new Set()
  const payloads = []
  page.on('request', (request) => {
    origins.add(new URL(request.url()).origin)
    if (request.url().endsWith('/private/search')) payloads.push(request.postDataJSON())
  })
  await page.goto(origin)
  await page.getByText('Synthetic fixture · 2 searchable of 3 Zones · 1 quarantined', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Pick on map' }).click()
  await page.locator('.map-canvas:not([inert]) canvas').click()
  assert.notEqual(await page.getByLabel('Longitude').inputValue(), '')
  await page.getByLabel('Planned stay').fill('60')
  await page.getByRole('button', { name: 'Search this destination' }).click()
  const results = page.getByRole('region', { name: 'Search results' })
  await results.getByText('2 shown · 2 within 600 m', { exact: true }).waitFor()
  await results.getByRole('heading', { name: 'Potential Discovery', exact: true }).waitFor()
  await results.getByRole('heading', { name: /Unverified Discovery/ }).waitFor()
  assert.equal(await results.getByRole('button', { name: /Synthetic Street/ }).count(), 2)
  await results.getByRole('button', { name: /Synthetic Street/ }).first().click()
  const detail = page.getByRole('region', { name: 'Source segment details' })
  await detail.getByText(uid(9), { exact: true }).waitFor()
  await detail.getByText('UNVERIFIED', { exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth))
  await page.getByRole('radio', { name: 'Going Out' }).check()
  assert.equal(await detail.count(), 0)
  await page.getByRole('button', { name: 'Search this destination' }).click()
  await results.getByText('2 shown · 2 within 1,000 m', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Open evidence file' }).click()
  await page.getByRole('heading', { name: 'No evidence loaded' }).waitFor()
  assert.deepEqual(payloads.map((request) => request.journey), ['home', 'out'])
  assert(payloads.every((request) => request.stayMinutes === 60))
  assert.deepEqual([...origins], [origin])
  console.log('PASS shared private PostGIS search, map picking, both journey bounds, grouped details, quarantine and loopback isolation')
} finally {
  await browser?.close()
  lines.close()
  if (launcher.exitCode === null && launcher.signalCode === null) {
    launcher.kill()
    await once(launcher, 'exit')
  }
  await rm(scratch, { recursive: true, force: true })
}
