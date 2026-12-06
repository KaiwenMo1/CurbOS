import type { MapPoint } from '../MapViewport'
import type { Bounds, Zone } from '../discovery/client'
import type { TripMode } from '../TripModePicker'
import type { qaStates } from './bundle'

type OverviewLine = {
  id: string
  geometry: Zone['geometry']
  qa: keyof typeof qaStates
}

export type Summary = {
  kind: 'REAL_SOURCE' | 'SYNTHETIC_FIXTURE'
  title: string
  publisher: string
  attribution: string
  areaId: string
  batchId: string
  reportSHA256: string
  snapshotSHA256: string
  artifacts: { role: string; id: string; sha256: string; sourceAsOf: string; reference: string }[]
  bounds: Bounds | null
  overview: OverviewLine[]
  scopedCount: number
  searchableCount: number
  excludedCount: number
}

export type Candidate = OverviewLine & {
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
  distanceMeters: number
  group: 'POTENTIAL_DISCOVERY' | 'INCOMPLETE_DISCOVERY'
  legalEligibility: 'UNKNOWN'
  cost: 'UNKNOWN'
  vehicleFit: 'UNKNOWN'
  occupancy: 'UNKNOWN'
  predictedArrivalAvailability: 'UNKNOWN'
}

export type SearchResult = {
  snapshotSHA256: string
  stopReason: 'CANDIDATE_TARGET' | 'RADIUS_LIMIT'
  targetCount: number
  resultCap: number
  truncated: boolean
  stayMinutes?: number
  steps: { radiusMeters: number; matchCount: number }[]
  candidates: Candidate[]
}

async function send<T>(path: string, signal: AbortSignal, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    signal, cache: 'no-store', mode: 'same-origin', credentials: 'omit', redirect: 'error',
    headers: { 'X-CurbOS-Private-Search': '1', ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }),
  })
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('application/json')) {
    throw new Error(response.status === 400 ? 'Check the destination and stay duration.' : 'Private search is unavailable.')
  }
  return response.json() as Promise<T>
}

export function loadSummary(signal: AbortSignal) {
  return send<Summary>('/private/corpus', signal)
}

export function findCandidates(destination: MapPoint, journey: TripMode, stayMinutes: number | undefined, signal: AbortSignal) {
  return send<SearchResult>('/private/search', signal, { destination, journey, stayMinutes })
}
