import { createServer, request as proxyRequest } from 'node:http'
import { lstat, open, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'
import { createGeocoder, readJSON } from './private-geocoder.mjs'

const host = '127.0.0.1'
const buildSHA = /^[0-9a-f]{40}$/.test(process.env.CURBOS_BUILD_SHA ?? '') ? process.env.CURBOS_BUILD_SHA : ''
const buildLabel = buildSHA && (buildSHA + (process.env.CURBOS_BUILD_DIRTY === '1' ? ' + working tree changes' : ''))
const searchSocket = process.env.CURBOS_PRIVATE_SEARCH_SOCKET
const metersEnabled = !!(searchSocket && process.env.CURBOS_METER_FRESH_SECONDS)
const demo = searchSocket && process.env.CURBOS_SYNTHETIC_DEMO === '1'
const beta = process.env.CURBOS_BETA_ORIGIN ? new URL(process.env.CURBOS_BETA_ORIGIN) : undefined
if (beta && (beta.origin !== process.env.CURBOS_BETA_ORIGIN ||
    !(beta.protocol === 'https:' || (beta.protocol === 'http:' && beta.hostname === host)) ||
    demo || metersEnabled || !searchSocket)) {
  throw new Error('Invalid OSM beta origin or data configuration.')
}
let betaDownload
if (beta && ![host, 'localhost', '[::1]'].includes(beta.hostname)) {
  // The deployment owner records the scope and artifact approval. The server verifies pins.
  const receiptPath = process.env.CURBOS_BETA_RELEASE_FILE
  try {
    const info = await lstat(receiptPath)
    if (!info.isFile() || info.uid !== process.getuid() || (info.mode & 0o077) || info.size > 4096) throw new Error()
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
    const pins = {
      crop: process.env.CURBOS_BETA_CROP_SHA256,
      overlay: process.env.CURBOS_PRIVATE_OSM_SHA256,
      tiles: process.env.CURBOS_BETA_TILE_SHA256,
      graph: process.env.CURBOS_OSRM_GRAPH_ID,
    }
    if (receipt.origin !== beta.origin || receipt.scope !== 'OSM_ONLY' || receipt.license !== 'ODbL-1.0' ||
        typeof receipt.approvedBy !== 'string' || !receipt.approvedBy.trim() ||
        !Number.isFinite(Date.parse(receipt.approvedAt)) ||
        !Object.entries(pins).every(([key, value]) => /^[0-9a-f]{64}$/.test(value) && receipt[key] === value) ||
        typeof receipt.databaseDownload !== 'string' ||
        !/^https:\/\/[A-Za-z0-9._:/%-]+$/.test(receipt.databaseDownload)) throw new Error()
    betaDownload = receipt.databaseDownload
  } catch {
    throw new Error('Public OSM beta requires an owner-approved, artifact-bound ODbL release receipt.')
  }
}
const namespace = beta ? '/beta/' : '/private/'
const port = searchSocket && !demo ? Number(process.env.CURBOS_PRIVATE_WEB_PORT ?? 0) : 0
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid private web port.')
const demoPlaces = [
  { id: 'demo-library', name: 'Demo Library', point: [0, 0.00038] },
  { id: 'demo-coffee', name: 'Demo Coffee', point: [0.0008, -0.00045] },
  { id: 'demo-home', name: 'Demo Home', point: [-0.0012, 0.001] },
]
const geocoder = searchSocket ? createGeocoder(process.env.CURBOS_GEOCODER_ORIGIN) : undefined
const archive = searchSocket && process.env.CURBOS_PRIVATE_BASEMAP ? await open(process.env.CURBOS_PRIVATE_BASEMAP, 'r') : undefined
if (beta && !archive) throw new Error('OSM beta requires a map archive.')
const archiveInfo = await archive?.stat()
if (archiveInfo && (!archiveInfo.isFile() || archiveInfo.size < 127 || archiveInfo.size > 128 * 1024 * 1024)) {
  throw new Error('Invalid private basemap archive.')
}
const root = fileURLToPath(new URL('..', import.meta.url))
const output = await build({
  root,
  configFile: false,
  envDir: false,
  publicDir: false,
  plugins: [react()],
  build: {
    write: false,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    rolldownOptions: { input: fileURLToPath(new URL('../src/private-preview/main.tsx', import.meta.url)) },
  },
})
const files = new Map()
const styles = []
let entry
for (const item of output.output) {
  const path = `/${item.fileName}`
  const extension = path.slice(path.lastIndexOf('.'))
  const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
  if (!Object.hasOwn(types, extension)) throw new Error('Unexpected private preview asset type.')
  files.set(path, { content: item.type === 'chunk' ? item.code : item.source, type: types[extension] })
  if (extension === '.css') styles.push(`<link rel="stylesheet" href="${path}">`)
  if (item.type === 'chunk' && item.isEntry) entry = path
}
if (!entry) throw new Error('Private preview entry was not built.')
files.set('/', { type: 'text/html', content: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${searchSocket ? 'CurbOS · Find parking nearby' : 'CurbOS · Evidence inspector'}</title>${styles.join('')}</head>
<body><div id="root"${searchSocket ? ' data-private-search=""' : ''}${archive ? ' data-basemap=""' : ''}${geocoder || demo ? ' data-geocoder=""' : ''}${demo ? ' data-demo=""' : ''}${beta ? ' data-beta=""' : ''}${betaDownload ? ` data-beta-download="${betaDownload}"` : ''}${buildLabel ? ` data-build="${buildLabel}"` : ''}></div><script type="module" src="${entry}"></script></body>
</html>` })

const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src ${searchSocket ? "'self'" : "'none'"}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': searchSocket && !demo ? 'geolocation=(self)' : 'geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}
function privatePost(request) {
  const limit = request.url === '/private/meters' ? 4096 : 768
  return request.method === 'POST' &&
    request.headers['x-curbos-private-search'] === '1' &&
    request.headers.origin === (beta?.origin ?? `http://${address}`) &&
    request.headers['content-type'] === 'application/json' &&
    /^[1-9]\d{0,3}$/.test(request.headers['content-length'] ?? '') &&
    Number(request.headers['content-length']) <= limit
}

const betaOperations = ['places', 'corpus', 'search', 'route', 'walk-back', 'ready']
let betaActive = 0
let betaBudget = 360
let betaWindow = 0
const server = createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (request, response) => {
  if (request.headers.host !== (beta?.host ?? address)) {
    response.writeHead(421, headers).end()
    return
  }
  if (beta && request.url?.startsWith('/private/')) {
    response.writeHead(404, headers).end()
    return
  }
  if (beta && betaOperations.some((name) => request.url === namespace + name)) {
    const now = performance.now()
    if (now >= betaWindow) {
      betaWindow = now + 60000
      betaBudget = 360
    }
    if (!betaBudget || betaActive >= 12) {
      const retry = betaBudget ? 1 : Math.ceil((betaWindow - now) / 1000)
      response.writeHead(429, { ...headers, 'Retry-After': String(retry) }).end()
      return
    }
    betaBudget--
    betaActive++
    response.once('close', () => { betaActive-- })
  }
  if ((geocoder || demo) && request.url === namespace + 'places') {
    if (!privatePost(request)) { response.writeHead(403, headers).end(); return }
    let query
    try {
      const json = await readJSON(request, 768)
      if (typeof json?.query !== 'string') throw new Error('Missing place query.')
      query = json.query.trim()
      if (query.length < 3 || query.length > 120 ||
        [...query].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) throw new Error('Invalid place query.')
    } catch {
      response.writeHead(400, headers).end()
      return
    }
    const controller = new AbortController()
    response.on('close', () => controller.abort())
    try {
      const matches = demo ? demoPlaces.filter(({ name }) => name.toLowerCase().includes(query.toLowerCase()))
        .map((place) => ({ ...place, label: place.name + ' (synthetic)', kind: 'Place', approximate: false }))
        : await geocoder.suggest(query, controller.signal)
      if (!controller.signal.aborted) {
        response.writeHead(200, { ...headers, 'Content-Type': 'application/json' }).end(JSON.stringify(matches))
      }
    } catch {
      if (!controller.signal.aborted) response.writeHead(503, headers).end()
    }
    return
  }
  const meterRequest = !beta && (request.url === '/private/meters' || request.url === '/private/meter-route')
  if (searchSocket && (['corpus', 'search', 'route', 'walk-back'].some((name) => request.url === namespace + name) ||
    (beta && request.url === '/beta/ready') || meterRequest)) {
    const search = request.url !== namespace + 'corpus' && request.url !== '/beta/ready'
    if (search ? !privatePost(request) : request.method !== 'GET' || request.headers['x-curbos-private-search'] !== '1') {
      response.writeHead(403, headers).end()
      return
    }
    if (meterRequest && !metersEnabled) {
      response.writeHead(404, headers).end()
      return
    }
    const upstream = proxyRequest({ socketPath: searchSocket, path: request.url, method: request.method,
      headers: search ? { 'Content-Type': 'application/json', 'Content-Length': request.headers['content-length'] } : {},
      agent: false, timeout: 7500,
    }, (result) => {
      response.writeHead(result.statusCode, { ...headers, 'Content-Type': 'application/json',
        ...(result.headers['server-timing'] && { 'Server-Timing': result.headers['server-timing'] }),
      })
      result.pipe(response)
    })
    upstream.on('error', () => {
      if (response.headersSent) response.destroy()
      else response.writeHead(503, headers).end()
    })
    upstream.on('timeout', () => upstream.destroy(new Error('Private search timed out')))
    response.on('close', () => upstream.destroy())
    request.pipe(upstream)
    return
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { ...headers, Allow: 'GET, HEAD' }).end()
    return
  }
  if (archive && request.url === namespace + 'basemap.pmtiles') {
    const size = archiveInfo.size
    const range = /^bytes=(\d{1,9})-(\d{1,9})$/.exec(request.headers.range ?? '')
    const start = Number(range?.[1])
    const end = Math.min(Number(range?.[2]), size - 1)
    const etag = `"${size}-${archiveInfo.mtimeMs}"`
    const tileHeaders = { ...headers, ...(beta && { 'Cache-Control': 'public, max-age=60' }), 'Accept-Ranges': 'bytes', ETag: etag, 'Content-Type': 'application/octet-stream' }
    if (request.method === 'HEAD') { response.writeHead(200, { ...tileHeaders, 'Content-Length': size }).end(); return }
    if (!range || start >= size || end < start || end - start >= 2 * 1024 * 1024) {
      response.writeHead(416, { ...tileHeaders, 'Content-Range': `bytes */${size}` }).end()
      return
    }
    const content = Buffer.alloc(end - start + 1)
    try {
      const { bytesRead } = await archive.read(content, 0, content.length, start)
      if (bytesRead !== content.length) throw new Error('Incomplete tile range.')
      response.writeHead(206, { ...tileHeaders, 'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': content.length }).end(content)
    } catch {
      if (!response.headersSent) response.writeHead(503, headers).end()
      else response.destroy()
    }
    return
  }
  const file = files.get(request.url)
  if (!file) {
    response.writeHead(404, headers).end()
    return
  }
  response.writeHead(200, { ...headers, ...(beta && request.url.startsWith('/assets/') &&
    { 'Cache-Control': 'public, max-age=31536000, immutable' }), 'Content-Type': file.type })
  response.end(request.method === 'HEAD' ? undefined : file.content)
})
let address
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? 'Private web port is busy. Stop the existing preview or configure a different CURBOS_PRIVATE_WEB_PORT.' : 'Private preview could not start.')
  process.exitCode = 1
})
server.listen(port, host, () => {
  address = `${host}:${server.address().port}`
  console.log('Frontend ready on IPv4 loopback.')
  console.log(`Private preview available at http://${address}`)
})
