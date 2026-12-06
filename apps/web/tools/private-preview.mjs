import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'

const host = '127.0.0.1'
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
<title>CurbOS Private Curb Evidence</title>${styles.join('')}</head>
<body><div id="root"></div><script type="module" src="${entry}"></script></body>
</html>` })

const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}
const server = createServer((request, response) => {
  if (request.headers.host !== address) {
    response.writeHead(421, headers).end()
    return
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { ...headers, Allow: 'GET, HEAD' }).end()
    return
  }
  const file = files.get(request.url)
  if (!file) {
    response.writeHead(404, headers).end()
    return
  }
  response.writeHead(200, { ...headers, 'Content-Type': file.type })
  response.end(request.method === 'HEAD' ? undefined : file.content)
})
let address
server.listen(0, host, () => {
  address = `${host}:${server.address().port}`
  console.log(`Private preview available at http://${address}`)
})
