import type { MapPoint } from '../MapViewport'
import type { Bounds, Zone } from '../discovery/client'
import type { TripMode } from '../TripModePicker'
import type { qaStates } from './bundle'
import type { MeterCounts } from './meterEvidence'
import type { Meter, MeterSnapshot } from './meterClient'

type OverviewLine = {
  id: string
  geometry: Zone['geometry']
  qa: keyof typeof qaStates
}

export type Summary = {
  kind: 'REAL_SOURCE' | 'SYNTHETIC_FIXTURE' | 'OSM_BETA' | 'OSM_LITE'
  title: string
  publisher: string
  attribution: string
  areaId?: string
  datasetWide?: boolean
  meterFeed?: boolean
  meterBrowseBounds?: Bounds
  osmSourceAsOf?: string
  osmSourceSHA256?: string
  permitDistrictSourceAsOf?: string
  permitDistrictMap?: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>
  batchId: string
  reportSHA256: string
  snapshotSHA256: string
  artifacts: { role: string; id: string; sha256: string; sourceAsOf: string; reference: string }[]
  routingGraphId?: string
  bounds: Bounds | null
  mapBounds?: Bounds
  overview: OverviewLine[]
  mapCurbs?: OSMCandidate[]
  mapFacilities?: OSMCandidate[]
  scopedCount: number
  searchableCount: number
  excludedCount: number
}

export const rankModes = {
  BALANCED: 'Balanced',
  SHORTEST_WALK: 'Shortest walk',
  FASTEST_DRIVE: 'Fastest drive',
  NEAREST_GEOGRAPHICALLY: 'Nearest geographically',
} as const

export type RankMode = keyof typeof rankModes
type RankCriterion = 'WEIGHTED_MINUTES' | 'WALK_MINUTES' | 'WALK_METERS' | 'DRIVE_MINUTES' | 'GEOGRAPHY_METERS'

export type RankPolicy = {
  mode: RankMode
  criterion: RankCriterion
  drivePct?: number
  walkPct?: number
}

export type CandidateRank = {
  position?: number
  value?: number
  missing?: RankCriterion[]
}

export type CurbCandidate = OverviewLine & {
  kind: 'CURB_SEGMENT'
  street: string
  side: string
  roadReference: string | null
  sourceIndex: number
  policyStatus: string
  policyParseStatus: string
  policyIds: string[]
  reasons: string[]
  originalQA: string
  originalReasons: string[]
}

export type SweepingInfo = {
  source: 'OSM' | 'SYNTHETIC'
  condition?: string
  nextStart?: string
  nextEnd?: string
  overlapsStay?: boolean
}

export type OSMCandidate = {
  kind: 'OSM_CURB' | 'PARKING_FACILITY' | 'RESIDENTIAL_LEAD'
  id: string
  sweeping?: SweepingInfo
  osm: {
    ref: string
    street: string
    side?: string
    geometry?: Zone['geometry']
    point?: MapPoint
    fee?: 'yes' | 'no'
    access?: string
    maxStay?: string
    orientation?: string
    tags: Record<string, string>
  }
}

export type Candidate = (CurbCandidate | OSMCandidate | { id: string; kind: 'METER_SPACE'; meter: Meter }) & {
  rank: CandidateRank
  distanceMeters: number
  group: 'POTENTIAL_DISCOVERY' | 'INCOMPLETE_DISCOVERY'
  legalEligibility: 'UNKNOWN'
  cost: 'UNKNOWN'
  vehicleFit: 'UNKNOWN'
  occupancy: Meter['status']
  predictedArrivalAvailability: 'UNKNOWN'
  permitDistrict?: string
  sweeping?: SweepingInfo
  routing?: CandidateRouting
}

export type SearchResult = {
  ranking: RankPolicy
  snapshotSHA256: string
  stopReason: 'CANDIDATE_TARGET' | 'RADIUS_LIMIT'
  targetCount: number
  resultCap: number
  truncated: boolean
  stayMinutes?: number
  departureAt: string
  nearby: { meterSpaces: number; curbSegments: number; osmCurbs?: number; facilities?: number; streetLeads?: number }
  meterSnapshot?: MeterSnapshot
  meterCounts?: MeterCounts
  steps: { radiusMeters: number; matchCount: number }[]
  candidates: Candidate[]
  routingGraphId?: string
}

export class PrivateSearchError extends Error {
  constructor(readonly status: number) {
    super(status === 400 ? 'Check the destination, time, and duration.' : 'Private search is unavailable.')
  }
}

export async function send<T>(path: string, signal: AbortSignal, body?: unknown): Promise<T> {
  const endpoint = document.getElementById('root')?.hasAttribute('data-beta')
    ? path.replace(/^\/private\//, '/beta/')
    : path
  const response = await fetch(endpoint, {
    signal, cache: 'no-store', mode: 'same-origin', credentials: 'omit', redirect: 'error',
    headers: { 'X-CurbOS-Private-Search': '1', ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }),
  })
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('application/json')) {
    throw new PrivateSearchError(response.status)
  }
  return response.json() as Promise<T>
}

export function loadSummary(signal: AbortSignal) {
  return send<Summary>('/private/corpus', signal)
}

export type Place = {
  id: string
  name: string
  label: string
  point: MapPoint
  kind: 'Address' | 'Street' | 'Place'
  approximate: boolean
}

export function suggestPlaces(query: string, signal: AbortSignal) {
  return send<Place[]>('/private/places', signal, { query })
}

export type SearchInput = {
  destination: MapPoint
  journey: TripMode
  rankMode: RankMode
  vacantOnly?: boolean
  parkingType?: 'street' | 'garage'
  stayMinutes?: number
  origin?: MapPoint
  departureAt?: string
}

type Snap = { point: MapPoint; meters: number }

export type RoutingLeg = {
  status: 'STATIC_ESTIMATE' | 'UNKNOWN'
  reason?: string
  from?: Snap
  to?: Snap
  seconds?: number
  meters?: number
  geometry?: MapPoint[]
}

export type CandidateRouting = {
  anchor: MapPoint
  curbAccess: 'UNVERIFIED'
  driving: RoutingLeg
  walking: RoutingLeg
  estimatedParkingAt?: string
  estimatedParkingEnd?: string
}

export type CandidatePath = {
  candidateId: string
  snapshotSHA256: string
  routingGraphId: string
  departureAt: string
  routing: CandidateRouting
}

export async function findCandidates(input: SearchInput, signal: AbortSignal) {
  const started = performance.now()
  const found = await send<SearchResult>('/private/search', signal, input)
  return { found, started, received: performance.now() }
}

export function loadCandidatePath(input: SearchInput, selection: Pick<CandidatePath, 'candidateId' | 'snapshotSHA256' | 'routingGraphId'>, signal: AbortSignal) {
  return send<CandidatePath>('/private/route', signal, { ...input, ...selection })
}
