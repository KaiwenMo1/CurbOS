import { createHash } from 'node:crypto'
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
  const lite = mode === 'lite'
  return {
    root: fileURLToPath(new URL('./public-demo', import.meta.url)),
    publicDir: fileURLToPath(new URL('./public', import.meta.url)),
    envDir: false,
    base: './',
    plugins: [react(), ...(lite ? [{
      name: 'curbos-pinned-lite-inputs',
      async writeBundle() {
        const folder = process.env.CURBOS_LITE_DATA_DIR
        if (!folder) throw new Error('Set CURBOS_LITE_DATA_DIR to the prepared review pack.')
        const manifest = (await packFile(folder, 'SHA256SUMS', 512)).toString()
        const target = fileURLToPath(new URL('./dist-lite/data/', import.meta.url))
        const files = [['parking.json', 8 * 1024 * 1024], ['basemap.pmtiles', 128 * 1024 * 1024]] as const
        const checked = await Promise.all(files.map(async ([name, limit]) => {
          const body = await packFile(folder, name, limit)
          const pin = createHash('sha256').update(body).digest('hex')
          if (!manifest.split('\n').includes(pin + '  ' + name)) throw new Error('Lite checksum mismatch: ' + name)
          return { name, body }
        }))
        await mkdir(target, { recursive: true })
        await Promise.all(checked.map(({ name, body }) => writeFile(resolve(target, name), body)))
      },
      transformIndexHtml(html: string) {
        return html.replace('<link rel="manifest" href="./demo/manifest.webmanifest">', '')
          .replace('Interactive parking demo', 'Greater LA Lite')
          .replace('Explore a fictional parking map with sample curb, garage and meter reports.',
            'Explore Greater Los Angeles driving destinations, mapped parking and residential street leads.')
      },
    }] : [])],
    build: {
      outDir: lite ? '../dist-lite' : '../dist-demo',
      emptyOutDir: true,
      assetsInlineLimit: 0,
    },
  }
})
