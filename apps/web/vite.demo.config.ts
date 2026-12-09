import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

async function packFile(folder: string, name: string, limit: number) {
  const path = resolve(folder, name)
  const info = await lstat(path)
  if (!info.isFile() || info.size < 1 || info.size > limit) throw new Error('Invalid Lite file: ' + name)
  const body = await readFile(path)
  if (body.length > limit) throw new Error('Lite file exceeded its bound: ' + name)
  return body
}

export default defineConfig(({ mode }) => {
  const review = mode === 'lite-review'
  const lite = mode === 'lite' || review
  const folder = process.env.CURBOS_LITE_DATA_DIR
  const hasFile = (name: string) => !!folder && existsSync(resolve(folder, name))
  const meters = lite && hasFile('meters.json')
  const permits = lite && hasFile('permit-districts.json')
  const release = process.env.CURBOS_LITE_RELEASE === '1'
  if (review && release) throw new Error('Private review cannot be built as a release.')
  const cityReview = review && hasFile('curb-review.geojson')
  const regulationReview = review && hasFile('regulation-review.geojson')
  const configuredFeed = lite ? process.env.CURBOS_LITE_FEED_URL : undefined
  const feed = configuredFeed ? new URL(configuredFeed) : undefined
  if (feed && (feed.username || feed.password || feed.hash || feed.search || feed.pathname !== '/v1/occupancy' ||
      (feed.protocol !== 'https:' && !(feed.protocol === 'http:' && feed.hostname === '127.0.0.1' && !release)))) {
    throw new Error('Configure an HTTPS Lite feed endpoint, or IPv4 loopback for local review.')
  }
  const out = review ? 'dist-lite-review' : lite ? 'dist-lite' : 'dist-demo'
  return {
    define: {
      'import.meta.env.CURBOS_LITE_FEED_URL': JSON.stringify(feed?.href ?? ''),
      'import.meta.env.CURBOS_LITE_METERS': JSON.stringify(meters),
      'import.meta.env.CURBOS_LITE_PERMITS': JSON.stringify(permits),
      'import.meta.env.CURBOS_LITE_REVIEW': JSON.stringify(review),
      'import.meta.env.CURBOS_LITE_CITY_REVIEW': JSON.stringify(cityReview),
      'import.meta.env.CURBOS_LITE_REGULATION_REVIEW': JSON.stringify(regulationReview),
      'import.meta.env.CURBOS_LITE_RELEASE': JSON.stringify(release),
    },
    root: fileURLToPath(new URL('./public-demo', import.meta.url)),
    publicDir: fileURLToPath(new URL('./public', import.meta.url)),
    envDir: false,
    base: './',
    plugins: [react(), ...(lite ? [{
      name: 'curbos-pinned-lite-inputs',
      async writeBundle() {
        if (!folder) throw new Error('Set CURBOS_LITE_DATA_DIR to the prepared review pack.')
        const manifest = (await packFile(folder, 'SHA256SUMS', 1024)).toString()
        const target = fileURLToPath(new URL('./' + out + '/data/', import.meta.url))
        const files = [['parking.json', 8 * 1024 * 1024], ['basemap.pmtiles', 128 * 1024 * 1024]] as const
        if (!review && (hasFile('curb-review.geojson') || hasFile('regulation-review.geojson'))) {
          throw new Error('Private curb evidence cannot be built in public Lite mode.')
        }
        if (release && !meters) throw new Error('Public Lite requires the approved LADOT snapshot.')
        const extra: [string, number][] = [
          ...(meters ? [['meters.json', 12 * 1024 * 1024] as [string, number]] : []),
          ...(permits ? [['permit-districts.json', 4 * 1024 * 1024] as [string, number]] : []),
          ...(cityReview ? [['curb-review.geojson', 4 * 1024 * 1024] as [string, number]] : []),
          ...(regulationReview ? [['regulation-review.geojson', 12 * 1024 * 1024] as [string, number]] : []),
        ]
        const checked = await Promise.all([...files, ...extra].map(async ([name, limit]) => {
          const body = await packFile(folder, name, limit)
          const pin = createHash('sha256').update(body).digest('hex')
          if (!manifest.split('\n').includes(pin + '  ' + name)) throw new Error('Lite checksum mismatch: ' + name)
          return { name, body }
        }))
        await mkdir(target, { recursive: true })
        await Promise.all(checked.map(({ name, body }) => writeFile(resolve(target, name), body)))
      },
      transformIndexHtml(html: string) {
        const withFeed = feed ? html.replace("connect-src 'self';", "connect-src 'self' " + feed.origin + ';') : html
        return withFeed.replace('<link rel="manifest" href="./demo/manifest.webmanifest">', '')
          .replace('Interactive parking demo', 'Greater LA Lite')
          .replace('Explore a fictional parking map with sample curb, garage and meter reports.',
            'Explore Greater Los Angeles driving destinations, mapped parking and residential street leads.')
      },
    }] : [])],
    build: {
      outDir: '../' + out,
      emptyOutDir: true,
      assetsInlineLimit: 0,
    },
  }
})
