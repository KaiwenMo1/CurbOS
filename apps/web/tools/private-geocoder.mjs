import { request } from 'node:http'

const loopbackOrigin = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/
const resultLimit = 6

export function createGeocoder(origin) {
  if (!origin) return undefined
  const port = Number(loopbackOrigin.exec(origin)?.[1])
  if (!(port >= 1 && port <= 65_535)) throw new Error('Geocoding requires an IPv4 loopback origin.')

  // This boundary is the only component that knows the provider's endpoint or schema.
  return {
    async suggest(query, signal) {
      const path = '/autocomplete?' + new URLSearchParams({ q: query, limit: String(resultLimit) })
      const upstream = await new Promise((resolve, reject) => {
        const call = request({ hostname: '127.0.0.1', port, path, agent: false,
          signal: AbortSignal.any([signal, AbortSignal.timeout(1500)]) }, resolve)
        call.on('error', reject)
        call.end()
      })
      if (upstream.statusCode !== 200 || !upstream.headers['content-type']?.startsWith('application/json')) {
        upstream.destroy()
        throw new Error('Local geocoder did not return JSON.')
      }
      const body = await readJSON(upstream, 64 * 1024)
      if (body?.type !== 'FeatureCollection' || !Array.isArray(body.features) || body.features.length > resultLimit) {
        throw new Error('Invalid local geocoder response.')
      }
      const results = new Map()
      for (const item of body.features) {
        const { id, name, label, layer, accuracy, source } = item?.properties ?? {}
        const point = item?.geometry?.coordinates
        if (item?.geometry?.type !== 'Point' || !Array.isArray(point) || point.length !== 2 ||
          !point.every(Number.isFinite) || Math.abs(point[0]) > 180 || Math.abs(point[1]) > 85 ||
          typeof id !== 'string' || !/^osm:(node|way|relation):[1-9]\d{0,18}$/.test(id) || source?.dataset !== 'osm' ||
          typeof name !== 'string' || !name.trim() || name.length > 180 ||
          typeof label !== 'string' || !label.trim() || label.length > 300) continue
        const kind = layer === 'address' ? 'Address' : layer === 'street' ? 'Street' : 'Place'
        const approximate = layer === 'street' || accuracy !== 'rooftop'
        // One OSM object can provide both the address and a POI. Keep the
        // provider's highest-ranked result for each kind.
        const key = kind + ':' + id
        if (!results.has(key)) results.set(key, { id, name, label, point, kind, approximate })
      }
      return [...results.values()]
    },
  }
}

export async function readJSON(stream, limit) {
  const parts = []
  let size = 0
  for await (const part of stream) {
    size += part.length
    if (size > limit) throw new Error('Payload exceeds local request limit.')
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts).toString())
}
