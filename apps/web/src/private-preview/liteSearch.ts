import type { MapPoint } from '../MapViewport'
import type { Bounds } from '../discovery/client'
import type { StaticSearch } from './staticDemo'
import { osmRestrictionColors, osmRestrictionKey, type OSMRestriction } from './regulationReview'
import type { Candidate, OSMCandidate, Place, Summary } from './searchClient'
import type { Meter } from './meterClient'
import { countLoadedMeters } from './meterEvidence'

type MeterInventoryRow = Omit<Meter, 'status' | 'reported' | 'observedAt'>
type MeterPack = {
  version: 1
  capturedAt: string
  inventoryAsOf: string
  inventorySHA256: string
  responseSHA256: string
  meters: (MeterInventoryRow & { report?: { state: 'VACANT' | 'OCCUPIED' | 'UNKNOWN'; observedAt: string } })[]
}
type DistrictPack = {
  version: 1
  sourceAsOf: string
  records: { id: string; geometry: GeoJSON.MultiPolygon }[]
}

type Reference = [ref: string, label: string, point: MapPoint]
type Pack = {
  version: 1
  region: { label: string; bounds: Bounds; timeZone: string }
  sourceAsOf: string
  sourceSHA256: string
  records: OSMCandidate['osm'][]
  restrictions?: OSMRestriction[]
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

function inRegion([x, y]: MapPoint, [west, south, east, north]: Bounds) {
  return west <= x && x <= east && south <= y && y <= north
}

export function nearbyLiteMeters(meters: Meter[], center: MapPoint, radius: number) {
  const metersPerLongitudeDegree = 111_195 * Math.cos(center[1] * Math.PI / 180)
  return meters.flatMap(meter => {
    const distanceMeters = Math.hypot((meter.point[0] - center[0]) * metersPerLongitudeDegree,
      (meter.point[1] - center[1]) * 111_195)
    return distanceMeters <= radius ? [{ meter, distanceMeters }] : []
  })
}

export function surfaceLiteVacancies(candidates: Candidate[], nearby: ReturnType<typeof nearbyLiteMeters>,
  limit: number, matches: (candidate: Candidate) => boolean) {
  const shownIDs = new Set(candidates.map(candidate => candidate.id))
  const additions: Candidate[] = nearby.filter(({ meter }) => meter.status === 'VACANT' && !shownIDs.has('meter:' + meter.id))
    .sort((a, b) => a.distanceMeters - b.distanceMeters || a.meter.id.localeCompare(b.meter.id))
    .map(({ meter, distanceMeters }): Candidate => ({
      id: 'meter:' + meter.id, kind: 'METER_SPACE', meter, distanceMeters,
      rank: { value: distanceMeters }, group: 'INCOMPLETE_DISCOVERY', occupancy: 'VACANT',
      legalEligibility: 'UNKNOWN', cost: 'UNKNOWN', vehicleFit: 'UNKNOWN', predictedArrivalAvailability: 'UNKNOWN',
    })).filter(matches).slice(0, Math.min(3, limit))
  if (additions.length === 0) return candidates

  // Keep the visible list bounded while reserving room for current reports anywhere in the radius.
  const displaced = new Set(candidates.filter(candidate => candidate.occupancy !== 'VACANT'
    && candidate.kind !== 'RESIDENTIAL_LEAD')
    .sort((a, b) => b.distanceMeters - a.distanceMeters || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, candidates.length + additions.length - limit)).map(candidate => candidate.id))
  const kept = candidates.filter(candidate => !displaced.has(candidate.id))
  return [...kept, ...additions.slice(0, Math.max(0, limit - kept.length))]
    .sort((a, b) => a.distanceMeters - b.distanceMeters || a.id.localeCompare(b.id))
    .map((candidate, index) => ({ ...candidate, rank: { ...candidate.rank, position: index + 1 } }))
}

export function historicalMeterData(pack: MeterPack, bounds: Bounds): StaticSearch['meterData'] {
  const captured = Date.parse(pack.capturedAt)
  if (pack.version !== 1 || !Number.isFinite(captured) || !Number.isFinite(Date.parse(pack.inventoryAsOf)) ||
      Date.parse(pack.inventoryAsOf) > captured || !/^[a-f0-9]{64}$/.test(pack.inventorySHA256) ||
      !/^[a-f0-9]{64}$/.test(pack.responseSHA256) || !pack.meters.length || pack.meters.length > 40_000) {
    throw new Error('Unexpected LADOT snapshot.')
  }
  const ids = new Set<string>()
  const meters = pack.meters.flatMap(({ report, ...row }): Meter[] => {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(row.id) || ids.has(row.id) ||
        !Number.isFinite(row.point[0]) || !Number.isFinite(row.point[1])) throw new Error('Invalid meter inventory.')
    ids.add(row.id)
    if (!inRegion(row.point, bounds)) return []
    if (!report) return [{ ...row, status: 'NO_COVERAGE' }]
    const observed = Date.parse(report.observedAt)
    if (!Number.isFinite(observed) || observed > captured ||
        !['VACANT', 'OCCUPIED', 'UNKNOWN'].includes(report.state)) throw new Error('Invalid meter report.')
    return [{ ...row, status: 'STALE', reported: report.state, observedAt: report.observedAt }]
  })
  return { view: { inventorySHA256: pack.inventorySHA256, inventoryAsOf: pack.inventoryAsOf,
    evidenceKind: 'LADOT', asOf: pack.capturedAt, freshSeconds: 0 }, meters }
}

export function createLiteSearch(pack: Pack, meterPack?: MeterPack, districts?: DistrictPack,
  curbReview?: StaticSearch['curbReview'], regulationReview?: StaticSearch['regulationReview']): StaticSearch {
  const meterData = meterPack && historicalMeterData(meterPack, pack.region.bounds)
  const restrictions = pack.restrictions ?? []
  const excluded = new Set(restrictions.map(osmRestrictionKey))
  const mapped: OSMCandidate[] = pack.records.filter(osm => !osm.side || (
    !excluded.has(osmRestrictionKey({ ref: osm.ref, side: 'UNSPECIFIED' })) &&
    !excluded.has(osmRestrictionKey({ ref: osm.ref, side: osm.side as 'LEFT' | 'RIGHT' }))
  )).map(osm => {
    const side = osm.side?.toLowerCase()
    const prefix = [side, 'both'].map(side => 'parking:' + side).find(prefix =>
      osm.tags[prefix + ':restriction:reason'] === 'street_cleaning')
    return { id: 'osm:' + osm.ref + ':' + (osm.side ?? ''), kind: osm.point ? 'PARKING_FACILITY' : 'OSM_CURB',
      osm, sweeping: prefix ? { source: 'OSM', condition: osm.tags[prefix + ':restriction:conditional'] } : undefined }
  })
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
    permitDistrictSourceAsOf: districts?.sourceAsOf,
    permitDistrictMap: districts && { type: 'FeatureCollection', features: districts.records.map(({ id, geometry }) =>
      ({ type: 'Feature', geometry, properties: { district: 'PPD ' + id } })) },
    mapCurbs: mapped.filter(({ kind }) => kind === 'OSM_CURB'),
    mapFacilities: mapped.filter(({ kind }) => kind === 'PARKING_FACILITY'),
  }
  return {
    meterData, curbReview, regulationReview, osmRestrictions: restrictions,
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
      const max = input.journey === 'home' ? 600 : 1000
      const initial = input.journey === 'home' ? 100 : 200
      const radii = [initial, initial * 2, initial * 4, max]
      const outside = !inRegion(input.destination, pack.region.bounds)
      type RankedSite = (OSMCandidate | { id: string; kind: 'METER_SPACE'; meter: Meter }) & { distanceMeters: number }
      const hits: RankedSite[] = []
      if (!outside && !input.vacantOnly) {
        for (const item of [...mapped, ...leads]) {
          if (input.parkingType && (item.kind === 'PARKING_FACILITY') !== (input.parkingType === 'garage')) continue
          const distanceMeters = candidateDistance(input.destination, item.osm)
          if (distanceMeters <= max) hits.push({ ...item, distanceMeters })
        }
        if (input.parkingType !== 'garage') {
          for (const { meter, distanceMeters } of nearbyLiteMeters(meterData?.meters ?? [], input.destination, max)) {
            hits.push({ id: 'meter:' + meter.id, kind: 'METER_SPACE', meter, distanceMeters })
          }
        }
      }
      hits.sort((a, b) => a.distanceMeters - b.distanceMeters || a.id.localeCompare(b.id))
      const steps = radii.map(radiusMeters => ({
        radiusMeters, matchCount: hits.filter(h => h.kind !== 'RESIDENTIAL_LEAD' && h.distanceMeters <= radiusMeters).length,
      }))
      const reached = steps.findIndex(({ matchCount }) => matchCount >= 8)
      if (reached !== -1) steps.splice(reached + 1)
      const radius = steps.at(-1)!.radiusMeters
      const pool = hits.filter(({ distanceMeters }) => distanceMeters <= radius)
      const features = pool.filter(({ kind }) => kind === 'OSM_CURB' || kind === 'PARKING_FACILITY')
      const spaces = pool.filter((site) => site.kind === 'METER_SPACE')
      const streets = pool.filter(({ kind }) => kind === 'RESIDENTIAL_LEAD')
      const shortlist = [...pool.filter(({ kind }) => kind !== 'RESIDENTIAL_LEAD').slice(0, 24), ...streets.slice(0, 8)]
      const candidates: Candidate[] = shortlist.map((item, index) => ({
        ...item, rank: { position: index + 1, value: item.distanceMeters }, group: 'INCOMPLETE_DISCOVERY',
        legalEligibility: 'UNKNOWN', cost: 'UNKNOWN', vehicleFit: 'UNKNOWN', occupancy: 'UNKNOWN',
        predictedArrivalAvailability: 'UNKNOWN',
      }))
      return { started, received: performance.now(), found: {
        ranking: { mode: 'NEAREST_GEOGRAPHICALLY', criterion: 'GEOGRAPHY_METERS' }, snapshotSHA256: summary.snapshotSHA256,
        stopReason: reached === -1 ? 'RADIUS_LIMIT' : 'CANDIDATE_TARGET', targetCount: 8, resultCap: 32,
        truncated: pool.length > candidates.length, stayMinutes: input.stayMinutes,
        meterCounts: meterData && countLoadedMeters(spaces.map(({ meter }) => meter)),
        departureAt: input.departureAt ?? new Date().toISOString(), steps, candidates,
        nearby: { meterSpaces: spaces.length, curbSegments: 0, streetLeads: streets.length,
          osmCurbs: features.filter(({ kind }) => kind === 'OSM_CURB').length,
          facilities: features.filter(({ kind }) => kind === 'PARKING_FACILITY').length },
      } }
    },
  }
}

async function loadJSON<T>(base: URL, file: string): Promise<T> {
  const response = await fetch(new URL(file, base), { mode: 'same-origin', credentials: 'omit', redirect: 'error',
    signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Lite data unavailable.')
  return response.json() as Promise<T>
}

export async function loadLiteSearch(url: URL, meters = false, permits = false, cityReview = false, regulations = false) {
  const [pack, meterPack, districtPack, curbReview, regulationReview] = await Promise.all([
    loadJSON<Pack>(url, 'parking.json'), meters ? loadJSON<MeterPack>(url, 'meters.json') : undefined,
    permits ? loadJSON<DistrictPack>(url, 'permit-districts.json') : undefined,
    cityReview ? loadJSON<NonNullable<StaticSearch['curbReview']>>(url, 'curb-review.geojson') : undefined,
    regulations ? loadJSON<NonNullable<StaticSearch['regulationReview']>>(url, 'regulation-review.geojson') : undefined,
  ])
  if (pack.version !== 1 || pack.region.timeZone !== 'America/Los_Angeles' || pack.places.length > 80_000 ||
      pack.leads.length > 60_000 || pack.records.length > 15_000) throw new Error('Unexpected Lite data.')
  const restrictions = pack.restrictions ?? []
  const ids = new Set(restrictions.map(osmRestrictionKey))
  if (restrictions.length > 15_000 || ids.size !== restrictions.length || restrictions.some(row =>
    !/^way\/[1-9][0-9]{0,18}$/.test(row.ref) || !['LEFT', 'RIGHT', 'UNSPECIFIED'].includes(row.side) ||
    row.geometry.type !== 'LineString' || row.geometry.coordinates.length < 2 || row.geometry.coordinates.length > 512 ||
    row.geometry.coordinates.some(point => point.length !== 2 || !point.every(Number.isFinite) ||
      Math.abs(point[0]) > 180 || Math.abs(point[1]) > 85) ||
    !row.categories.length || row.categories.some(category => !Object.hasOwn(osmRestrictionColors, category)))) {
    throw new Error('Unexpected OSM restriction data.')
  }
  if (districtPack && (districtPack.version !== 1 || districtPack.records.length > 1000 ||
      !Number.isFinite(Date.parse(districtPack.sourceAsOf)))) throw new Error('Unexpected district data.')
  if (regulationReview && (regulationReview.visibility !== 'PRIVATE_REVIEW' ||
      regulationReview.type !== 'FeatureCollection' || regulationReview.features.length > 25_008 ||
      !Number.isFinite(Date.parse(regulationReview.sourceAsOf)))) throw new Error('Unexpected curb evidence data.')
  return createLiteSearch(pack, meterPack, districtPack, curbReview, regulationReview)
}
