import type { Meter, MeterSnapshot } from './meterClient'
import type { OSMRestriction, RegulationReview } from './regulationReview'
import type { MapPoint } from '../MapViewport'
import { demoCurbs, demoFacilities, demoMeters, demoPlaces, demoReportTime } from './demoParking'
import type { Candidate, findCandidates, loadSummary, SearchResult, suggestPlaces } from './searchClient'

export type StaticSearch = {
  meterData?: { view: MeterSnapshot; meters: Meter[] }
  curbReview?: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>
  regulationReview?: RegulationReview
  osmRestrictions?: OSMRestriction[]
  loadSummary: typeof loadSummary
  suggestPlaces: typeof suggestPlaces
  findCandidates: typeof findCandidates
}

const summary = {
  kind: 'SYNTHETIC_FIXTURE',
  title: 'CurbOS synthetic demo',
  publisher: 'CurbOS demo',
  attribution: 'Synthetic demo · No live parking data',
  batchId: 'synthetic-demo',
  reportSHA256: '',
  snapshotSHA256: 'static-demo-v1',
  artifacts: [],
  bounds: [-0.0039, -0.0025, 0.0039, 0.0025],
  overview: [],
  scopedCount: demoCurbs.length,
  searchableCount: demoCurbs.length,
  excludedCount: 0,
} satisfies Awaited<ReturnType<typeof loadSummary>>

function distance(from: MapPoint, to: readonly number[]) {
  // The fictional map spans a few blocks at the equator.
  return Math.round(Math.hypot(from[0] - to[0], from[1] - to[1]) * 111_195)
}

export const staticDemo: StaticSearch = {
  async loadSummary(signal) {
    signal.throwIfAborted()
    return summary
  },
  async suggestPlaces(query, signal) {
    signal.throwIfAborted()
    return demoPlaces.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()))
  },
  async findCandidates(input, signal) {
    signal.throwIfAborted()
    const started = performance.now()
    const shared = {
      group: 'INCOMPLETE_DISCOVERY', legalEligibility: 'UNKNOWN', cost: 'UNKNOWN',
      vehicleFit: 'UNKNOWN', predictedArrivalAvailability: 'UNKNOWN',
    } as const
    const mapped = [...demoCurbs, ...demoFacilities].map((item) => {
      const points = item.osm.geometry?.coordinates ?? (item.osm.point ? [item.osm.point] : [])
      return { ...shared, ...item, occupancy: 'UNKNOWN' as const, rank: {},
        distanceMeters: Math.min(...points.map((point) => distance(input.destination, point))) }
    })
    const metered = demoMeters.map((meter) => ({
      ...shared, id: 'meter:' + meter.id, kind: 'METER_SPACE' as const, meter,
      occupancy: meter.status, distanceMeters: distance(input.destination, meter.point), rank: {},
    }))
    const candidates: Candidate[] = [...metered, ...mapped].sort((a, b) => a.distanceMeters - b.distanceMeters)
    const eligible = input.vacantOnly ? candidates.filter(({ occupancy }) => occupancy === 'VACANT') : candidates
    const steps = [200, 400, 600].map((radiusMeters) => ({
      radiusMeters, matchCount: eligible.filter(({ distanceMeters }) => distanceMeters <= radiusMeters).length,
    }))
    const firstTarget = steps.findIndex(({ matchCount }) => matchCount >= 4)
    if (firstTarget >= 0) steps.splice(firstTarget + 1)
    const radius = steps.at(-1)!.radiusMeters
    const counts = candidates.filter(({ distanceMeters }) => distanceMeters <= radius)
    const found: SearchResult = {
      ranking: { mode: input.rankMode, criterion: 'GEOGRAPHY_METERS' },
      snapshotSHA256: summary.snapshotSHA256,
      stopReason: firstTarget >= 0 ? 'CANDIDATE_TARGET' : 'RADIUS_LIMIT',
      targetCount: 4, resultCap: candidates.length, truncated: false,
      stayMinutes: input.stayMinutes, departureAt: input.departureAt ?? demoReportTime,
      nearby: { meterSpaces: counts.filter(({ kind }) => kind === 'METER_SPACE').length, curbSegments: 0,
        osmCurbs: counts.filter(({ kind }) => kind === 'OSM_CURB').length,
        facilities: counts.filter(({ kind }) => kind === 'PARKING_FACILITY').length },
      steps,
      candidates: eligible.filter(({ distanceMeters }) => distanceMeters <= radius).map((item, index) => ({
        ...item, rank: { position: index + 1, value: item.distanceMeters },
      })),
    }
    return { found, started, received: performance.now() }
  },
}
