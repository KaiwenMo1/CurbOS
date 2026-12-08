import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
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
const graph = 'f'.repeat(64)
let routingAvailable = true
let renderedPaths = 0
async function osrmFixture(mode) {
  const server = createServer((request, response) => {
    if (!routingAvailable) { response.writeHead(503).end(); return }
    const url = new URL(request.url, 'http://127.0.0.1')
    const [, service, , profile, path] = url.pathname.split('/')
    assert.equal(profile, mode)
    const points = path.split(';').map((point) => point.split(',').map(Number))
    const waypoint = (p) => ({ location: p, distance: 0, hint: 'synthetic_hint' })
    const meta = { code: 'Ok', data_version: graph + '-' + mode }
    const seconds = mode === 'car' ? 90 : 150
    const meters = mode === 'car' ? 250 : 170
    let body
    if (service === 'nearest') {
      body = { waypoints: points.map(waypoint) }
    } else if (service === 'table') {
      const source = url.searchParams.get('sources').split(';').map(Number)
      const dest = url.searchParams.get('destinations').split(';').map(Number)
      const matrix = (value) => source.map(() => dest.map(() => value))
      body = { sources: source.map((i) => waypoint(points[i])), destinations: dest.map((i) => waypoint(points[i])),
        distances: matrix(meters), durations: matrix(seconds) }
    } else {
      assert.equal(service, 'route')
      renderedPaths++
      body = { waypoints: points.map(waypoint), routes: [{ distance: meters, duration: seconds,
        geometry: { type: 'LineString', coordinates: points } }] }
    }
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({ ...meta, ...body }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, origin: `http://127.0.0.1:${server.address().port}` }
}
const [car, foot] = await Promise.all([osrmFixture('car'), osrmFixture('foot')])
const placeQueries = []
const places = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1')
  assert.equal(url.pathname, '/autocomplete')
  assert.equal(url.searchParams.get('limit'), '6')
  const query = url.searchParams.get('q')
  placeQueries.push(query)
  const origin = query === 'Synthetic Origin'
  const name = origin ? query : '1 Synthetic Street'
  response.setHeader('Content-Type', 'application/json')
  response.end(JSON.stringify({ type: 'FeatureCollection', features: [{
    type: 'Feature',
    geometry: { type: 'Point', coordinates: origin ? [0.001, 0.0005] : [0, 0] },
    properties: { id: origin ? 'osm:node:11' : 'osm:node:12', name, label: name + ', Synthetic City',
      layer: 'address', accuracy: 'rooftop', source: { dataset: 'osm' } },
  }, ...(!origin ? [{
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [0, 0] },
    properties: { id: 'osm:node:12', name: 'Synthetic Bookstore', label: 'Synthetic Bookstore, Synthetic City',
      layer: 'poi', accuracy: 'rooftop', source: { dataset: 'osm' } },
  }] : [])] }))
})
await new Promise((resolve) => places.listen(0, '127.0.0.1', resolve))
const launcher = spawn('bash', ['tools/private-search.sh', input, digest], {
  cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env: {
    ...process.env, CURBOS_OSRM_GRAPHS_DIR: '', CURBOS_OSRM_GRAPH_ID: graph,
    CURBOS_OSRM_CAR_ORIGIN: car.origin, CURBOS_OSRM_FOOT_ORIGIN: foot.origin,
    CURBOS_PRIVATE_METER_INVENTORY: '', CURBOS_PRIVATE_METER_SHA256: '', CURBOS_PRIVATE_WORKSPACE_DIR: '',
    CURBOS_PRIVATE_MAP_DIR: '', CURBOS_PRIVATE_BASEMAP: '', CURBOS_PRIVATE_GEOCODER: '', CURBOS_GEOCODER_ORIGIN: `http://127.0.0.1:${places.address().port}`,
  },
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
  const meterHeaders = { 'content-type': 'application/json', 'x-curbos-private-search': '1' }
  const rejectedMeter = await fetch(`${origin}/private/meters`, {
    method: 'POST', body: '{}', headers: { ...meterHeaders, origin: 'https://synthetic.invalid' },
  })
  assert.equal(rejectedMeter.status, 403)
  assert.equal((await fetch(`${origin}/private/walk-back`, {
    method: 'POST', body: '{"from":[0,0],"to":[0.001,0]}', headers: { ...meterHeaders, origin: 'https://synthetic.invalid' },
  })).status, 403)
  const disabledMeter = await fetch(`${origin}/private/meters`, {
    method: 'POST', body: '{}', headers: { ...meterHeaders, origin },
  })
  assert.equal(disabledMeter.status, 404)
  const retiredExplorer = await fetch(`${origin}/private/explorer`, {
    method: 'POST', body: '{}', headers: { ...meterHeaders, origin },
  })
  assert.equal(retiredExplorer.status, 405)
  const invalidRanking = await fetch(`${origin}/private/search`, {
    method: 'POST', body: JSON.stringify({ destination: [0, 0], journey: 'home', rankMode: 'UNSUPPORTED' }), headers: {
      'content-type': 'application/json', 'x-curbos-private-search': '1', origin,
    },
  })
  assert.equal(invalidRanking.status, 400)
  const rejectedPlace = await fetch(`${origin}/private/places`, {
    method: 'POST', body: '{"query":"A private fixture query"}', headers: {
      'content-type': 'application/json', 'x-curbos-private-search': '1', origin: 'https://synthetic.invalid',
    },
  })
  assert.equal(rejectedPlace.status, 403)
  assert.deepEqual(placeQueries, ['Grand Central Market'])
  placeQueries.length = 0
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } })
  const origins = new Set()
  const payloads = []
  const pathPayloads = []
  page.on('request', (request) => {
    origins.add(new URL(request.url()).origin)
    if (request.url().endsWith('/private/search')) payloads.push(request.postDataJSON())
    if (request.url().endsWith('/private/route')) pathPayloads.push(request.postDataJSON())
  })
  await page.goto(origin)
  await page.getByRole('heading', { name: 'Find parking nearby' }).waitFor()
  const diagnostics = page.getByRole('dialog', { name: 'Diagnostics' })
  const showDiagnostics = () => page.getByRole('button', { name: 'Diagnostics', exact: true }).click()
  const hideDiagnostics = () => diagnostics.getByRole('button', { name: 'Close', exact: true }).click()
  assert.equal(await diagnostics.count(), 0)
  await showDiagnostics()
  await diagnostics.getByText('Synthetic fixture · 2 searchable of 3 Zones · 1 quarantined', { exact: true }).waitFor()
  await hideDiagnostics()
  const destination = page.getByRole('combobox', { name: 'Destination', exact: true })
  await destination.fill('1 Syn')
  await page.getByRole('option', { name: /Synthetic Bookstore/ }).waitFor()
  await page.getByRole('option', { name: /1 Synthetic Street/ }).waitFor()
  await destination.press('ArrowDown')
  await destination.press('Enter')
  assert.equal(await destination.inputValue(), '1 Synthetic Street, Synthetic City')
  const options = page.locator('.search-advanced')
  async function openOptions() {
    if (await options.getAttribute('open') === null) await options.locator('summary').first().click()
  }
  const from = page.getByRole('combobox', { name: 'Origin (optional)' })
  await openOptions()
  await from.fill('Synthetic Origin')
  await page.getByRole('option', { name: /Synthetic Origin/ }).click()
  assert.equal(await from.inputValue(), 'Synthetic Origin, Synthetic City')
  assert.deepEqual(placeQueries, ['1 Syn', 'Synthetic Origin'])
  await page.getByLabel('Scheduled time (Los Angeles)').fill('2026-12-06T08:00')
  await page.getByLabel('Planned stay').fill('60')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const results = page.getByRole('region', { name: 'Search results' })
  await results.getByRole('heading', { name: 'Nearby parking' }).waitFor()
  await results.getByText('Rules unverified · Check signs on arrival').waitFor()
  assert.equal(await results.getByRole('button', { name: /Route · Synthetic Street/ }).count(), 2)
  assert.equal(await results.getByText(/30% drive, 70% walk/).count(), 0)
  assert.equal(renderedPaths, 0)
  await results.getByRole('button', { name: /Route · Synthetic Street/ }).first().click()
  const card = page.getByRole('region', { name: 'Selected parking' })
  await card.getByText('Route on map').waitFor()
  await card.getByRole('button', { name: 'Details', exact: true }).click()
  const legs = diagnostics.getByRole('region', { name: 'Routing details' })
  await legs.locator('time[datetime="2026-12-06T16:01:30Z"]').waitFor()
  await legs.locator('time[datetime="2026-12-06T17:01:30Z"]').waitFor()
  await legs.getByText(/Driving route drawn.*Walking route drawn/).waitFor()
  await diagnostics.getByText('0 nearby meter spaces · 2 nearby curb segments within 600 m.', { exact: true }).waitFor()
  await diagnostics.getByText(/30% drive, 70% walk/).waitFor()
  assert.equal(await diagnostics.getByText(/#1 in group/).count(), 2)
  assert.equal(renderedPaths, 2)
  assert.equal(pathPayloads[0].candidateId, uid(1))
  assert.equal(pathPayloads[0].rankMode, 'BALANCED')
  const detail = diagnostics.getByRole('region', { name: 'Source segment details' })
  await diagnostics.getByText('Source segment details', { exact: true }).click()
  await detail.getByText(uid(9), { exact: true }).waitFor()
  await detail.getByText('UNVERIFIED', { exact: true }).waitFor()
  await hideDiagnostics()
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth))
  await results.getByRole('button', { name: 'Search results', exact: true }).click()
  let intercepted
  const pathStarted = new Promise((resolve) => {
    intercepted = resolve
  })
  let releaseOldPath
  const gate = new Promise((resolve) => {
    releaseOldPath = resolve
  })
  await page.route('**/private/route', async (route) => {
    intercepted()
    await gate
    await route.continue().catch(() => {})
  })
  await results.getByRole('button', { name: /Route · Synthetic Street/ }).last().click()
  await pathStarted
  const ranking = page.getByLabel('Sort results')
  await openOptions()
  await ranking.selectOption('SHORTEST_WALK')
  releaseOldPath()
  await page.unroute('**/private/route')
  await results.getByRole('heading', { name: 'Nearby parking' }).waitFor()
  assert.equal(await card.count(), 0)
  await showDiagnostics()
  await diagnostics.getByText(/Ranked by walking distance/).waitFor()
  assert.equal(await detail.count(), 0)
  assert.equal(await legs.count(), 0)
  await hideDiagnostics()
  await options.locator('summary').first().click()
  await results.getByRole('button', { name: /Route · Synthetic Street/ }).first().click()
  await card.getByText('Route on map').waitFor()
  assert.equal(pathPayloads.at(-1).candidateId, uid(1))
  assert.equal(pathPayloads.at(-1).rankMode, 'SHORTEST_WALK')
  let searchIntercepted
  const searchStarted = new Promise((resolve) => { searchIntercepted = resolve })
  let releaseOldSearch
  const searchGate = new Promise((resolve) => { releaseOldSearch = resolve })
  await page.route('**/private/search', async (route) => {
    searchIntercepted()
    await searchGate
    await route.continue().catch(() => {})
  })
  await openOptions()
  await ranking.selectOption('FASTEST_DRIVE')
  await searchStarted
  await page.getByRole('radio', { name: 'Going Out' }).check()
  routingAvailable = false
  releaseOldSearch()
  await page.unroute('**/private/search')
  assert.equal(await results.getByRole('heading', { name: 'Nearby parking' }).count(), 0)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await results.getByRole('heading', { name: 'Nearby parking' }).waitFor()
  await showDiagnostics()
  await diagnostics.getByText('0 nearby meter spaces · 2 nearby curb segments within 1,000 m.', { exact: true }).waitFor()
  assert.equal(await diagnostics.getByText(/Unranked · Missing driving minutes/).count(), 2)
  assert.equal(await legs.count(), 0)
  await hideDiagnostics()
  await openOptions()
  await ranking.selectOption('NEAREST_GEOGRAPHICALLY')
  await results.getByRole('heading', { name: 'Nearby parking' }).waitFor()
  await showDiagnostics()
  await diagnostics.getByText(/Ranked by geographic distance/).waitFor()
  assert.equal(await diagnostics.getByText(/#1 in group/).count(), 2)
  await hideDiagnostics()
  await from.fill('')
  await ranking.selectOption('BALANCED')
  routingAvailable = true
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await results.getByRole('heading', { name: 'Nearby parking' }).waitFor()
  await showDiagnostics()
  await diagnostics.getByText(/No origin\. Ranked by walking time/).waitFor()
  assert.equal(payloads.at(-1).origin, undefined)
  assert.equal(await diagnostics.getByText(/#1 in group/).count(), 2)
  await hideDiagnostics()
  await openOptions()
  await page.getByRole('button', { name: 'Pick destination on map' }).click()
  await page.locator('.map-canvas:not([inert]) canvas').click({position:{x:195,y:410}})
  assert.equal(await destination.inputValue(), 'Map point selected')
  await openOptions()
  await page.getByText('Enter coordinates manually', { exact: true }).click()
  assert.notEqual(await page.getByLabel('Longitude', { exact: true }).inputValue(), '')
  await showDiagnostics()
  await diagnostics.getByRole('button', { name: 'Evidence inspector' }).click()
  await page.getByRole('heading', { name: 'No evidence loaded' }).waitFor()
  assert.deepEqual(payloads.map((request) => [request.journey, request.rankMode]), [
    ['home', 'BALANCED'], ['home', 'SHORTEST_WALK'], ['home', 'FASTEST_DRIVE'],
    ['out', 'FASTEST_DRIVE'], ['out', 'NEAREST_GEOGRAPHICALLY'], ['out', 'BALANCED'],
  ])
  assert(payloads.every((request) => request.stayMinutes === 60 &&
    Date.parse(request.departureAt) === Date.parse('2026-12-06T16:00:00Z')))
  assert(pathPayloads.every((request) => request.departureAt === '2026-12-06T16:00:00Z'))
  await page.setViewportSize({ width: 1360, height: 900 })
  await page.getByRole('button', { name: 'Back to destination search' }).click()
  await destination.fill('1 Syn')
  await page.getByRole('option', { name: /1 Synthetic Street/ }).click()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await results.getByRole('button', { name: /Route · Synthetic Street/ }).first().click()
  await card.getByRole('button', { name: 'I parked here' }).click()
  const saved = results.getByRole('region', { name: 'Saved parking' })
  await saved.getByText('Saved on this browser.').waitFor()
  await page.reload()
  await saved.getByText('Synthetic Street', { exact: true }).waitFor()
  await saved.getByRole('button', { name: 'Show car' }).click()
  await saved.getByRole('button', { name: 'Walk back' }).click()
  await page.locator('.map-canvas:not([inert]) canvas').click({ position: { x: 450, y: 450 } })
  const walking = page.getByRole('status', { name: 'Walking route' })
  await walking.waitFor()
  assert.equal(await walking.textContent(), '3 min walk to saved parking.')
  await saved.getByRole('button', { name: 'Clear car' }).click()
  await page.reload()
  await page.getByRole('heading', { name: 'Parking in view' }).waitFor()
  assert.equal(await saved.count(), 0)
  assert.deepEqual([...origins], [origin])
  console.log('PASS private autocomplete, bounded search, evidence ranking, stale-response isolation, selected routes, routing outage and saved parking')
} finally {
  await browser?.close()
  lines.close()
  if (launcher.exitCode === null && launcher.signalCode === null) {
    launcher.kill()
    await once(launcher, 'exit')
  }
  car.server.close()
  foot.server.close()
  places.close()
  await rm(scratch, { recursive: true, force: true })
}
