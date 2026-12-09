import type { MapPoint } from '../MapViewport'
import type { Bounds } from '../discovery/client'
import type { StaticSearch } from './staticDemo'
import type { Candidate, OSMCandidate, Place, Summary } from './searchClient'

type Reference = [ref: string, label: string, point: MapPoint]
type Pack = {
  version: 1
  region: { label: string; bounds: Bounds; timeZone: string }
  sourceAsOf: string
  sourceSHA256: string
  records: OSMCandidate['osm'][]
  places: [...Reference, 'Place' | 'Street'][]
  leads: Reference[]
}

function normalized(value: string) {
  return value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function candidateDistance(destination: MapPoint, osm: OSMCandidate['osm']) {
  const xScale = 111_195 * Math.cos(destination[1] * Math.PI / 180)
  const yScale = 111_195
  const coordinates = osm.geometry?.coordinates ?? (osm.point ? [osm.point] : [])
  let nearest = Infinity
  for (let i = 0; i < coordinates.length; i++) {
    const [x, y] = coordinates[i]
    const east = (x - destination[0]) * xScale
    const north = (y - destination[1]) * yScale
    if (i === 0) {
      nearest = Math.hypot(east, north)
      continue
    }
    const [px, py] = coordinates[i - 1]
    const dx = (px - x) * xScale
    const dy = (py - y) * yScale
    const length = dx * dx + dy * dy
    const along = length > 0 ? Math.max(0, Math.min(1, -(east * dx + north * dy) / length)) : 0
    nearest = Math.min(nearest, Math.hypot(east + dx * along, north + dy * along))
  }
  return nearest
}

export function createLiteSearch(pack: Pack): StaticSearch {
  const mapped: OSMCandidate[] = pack.records.map(osm => ({
    id: 'osm:' + osm.ref + ':' + (osm.side ?? ''), kind: osm.point ? 'PARKING_FACILITY' : 'OSM_CURB', osm,
  }))
  const leads: OSMCandidate[] = pack.leads.map(([ref, street, point]) => ({
    id: 'lead:' + ref, kind: 'RESIDENTIAL_LEAD', osm: { ref, street, point, tags: {} },
  }))
  const places = pack.places.map(([id, name, point, kind]) => ({
    place: { id, name, label: name + ' · approximate OSM reference', point, kind, approximate: true } satisfies Place,
    key: normalized(name),
  }))
  const summary: Summary = {
    kind: 'OSM_LITE', title: pack.region.label, publisher: 'OpenStreetMap contributors',
    attribution: '© OpenStreetMap contributors · ODbL', batchId: '', reportSHA256: '',
    snapshotSHA256: pack.sourceSHA256, osmSourceSHA256: pack.sourceSHA256, osmSourceAsOf: pack.sourceAsOf,
    bounds: pack.region.bounds, artifacts: [], overview: [], scopedCount: mapped.length,
    searchableCount: mapped.length, excludedCount: 0,
    mapCurbs: mapped.filter(({ kind }) => kind === 'OSM_CURB'),
    mapFacilities: mapped.filter(({ kind }) => kind === 'PARKING_FACILITY'),
  }
  return {
    async loadSummary(signal) { signal.throwIfAborted(); return summary },
    async suggestPlaces(query, signal) {
      signal.throwIfAborted()
      const match = normalized(query)
      if (match.length < 3) return []
      const score = (key: string) => key === match ? 0 : key.startsWith(match) ? 1 : 2
      return places.filter(({ key }) => key.includes(match))
        .sort((a, b) => score(a.key) - score(b.key) || a.key.length - b.key.length || a.place.id.localeCompare(b.place.id))
        .slice(0, 6).map(({ place }) => place)
    },
    async findCandidates(input, signal) {
      signal.throwIfAborted()
      const started = performance.now()
      const [west, south, east, north] = pack.region.bounds
      const [x, y] = input.destination
      const max = input.journey === 'home' ? 600 : 1000
      const initial = input.journey === 'home' ? 100 : 200
      const radii = [initial, initial * 2, initial * 4, max]
      const outside = x < west || x > east || y < south || y > north
      const hits = outside || input.vacantOnly ? [] : [...mapped, ...leads].flatMap(item => {
        if (input.parkingType && (item.kind === 'PARKING_FACILITY') !== (input.parkingType === 'garage')) return []
        const distanceMeters = candidateDistance(input.destination, item.osm)
        return distanceMeters <= max ? [{ ...item, distanceMeters }] : []
      }).sort((a, b) => a.distanceMeters - b.distanceMeters || a.id.localeCompare(b.id))
      const steps = radii.map(radiusMeters => ({
        radiusMeters, matchCount: hits.filter(h => h.kind !== 'RESIDENTIAL_LEAD' && h.distanceMeters <= radiusMeters).length,
      }))
      const reached = steps.findIndex(({ matchCount }) => matchCount >= 8)
      if (reached !== -1) steps.splice(reached + 1)
      const radius = steps.at(-1)!.radiusMeters
      const pool = hits.filter(({ distanceMeters }) => distanceMeters <= radius)
      const features = pool.filter(({ kind }) => kind !== 'RESIDENTIAL_LEAD')
      const streets = pool.filter(({ kind }) => kind === 'RESIDENTIAL_LEAD')
      const shortlist = [...features.slice(0, 24), ...streets.slice(0, 8)]
      const candidates: Candidate[] = shortlist.map((item, index) => ({
        ...item, rank: { position: index + 1, value: item.distanceMeters }, group: 'INCOMPLETE_DISCOVERY',
        legalEligibility: 'UNKNOWN', cost: 'UNKNOWN', vehicleFit: 'UNKNOWN', occupancy: 'UNKNOWN',
        predictedArrivalAvailability: 'UNKNOWN',
      }))
      return { started, received: performance.now(), found: {
        ranking: { mode: 'NEAREST_GEOGRAPHICALLY', criterion: 'GEOGRAPHY_METERS' }, snapshotSHA256: summary.snapshotSHA256,
        stopReason: reached === -1 ? 'RADIUS_LIMIT' : 'CANDIDATE_TARGET', targetCount: 8, resultCap: 32,
        truncated: pool.length > candidates.length, stayMinutes: input.stayMinutes,
        departureAt: input.departureAt ?? new Date().toISOString(), steps, candidates,
        nearby: { meterSpaces: 0, curbSegments: 0, streetLeads: streets.length,
          osmCurbs: features.filter(({ kind }) => kind === 'OSM_CURB').length,
          facilities: features.filter(({ kind }) => kind === 'PARKING_FACILITY').length },
      } }
    },
  }
}

export async function loadLiteSearch(url: URL) {
  const response = await fetch(url, { mode: 'same-origin', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Lite data unavailable.')
  const pack = await response.json() as Pack
  if (pack.version !== 1 || pack.region.timeZone !== 'America/Los_Angeles' || pack.places.length > 80_000 ||
      pack.leads.length > 60_000 || pack.records.length > 15_000) throw new Error('Unexpected Lite data.')
  return createLiteSearch(pack)
}
