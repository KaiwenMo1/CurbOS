import { useEffect, useMemo, useState } from 'react'
import type { MapPoint, MeterPoint } from '../MapViewport'
import type { Bounds } from '../discovery/client'
import type { MeterCounts } from './meterEvidence'
import { PrivateSearchError, send, type CandidateRouting, type SearchInput } from './searchClient'

export type Meter = MeterPoint & {
  ingestedAt?: string
  expiresAt?: string
  blockface: string
  meterType: string
  rateType: string
  rateRange: string
  timeLimit: string
}

export type MeterSnapshot = {
  inventorySHA256: string
  inventoryAsOf: string
  evidenceKind: 'LADOT' | 'SYNTHETIC'
  asOf: string
  freshSeconds: number
  provider?: {
    status: 'WAITING' | 'REACHABLE' | 'PROVIDER_UNAVAILABLE' | 'IMPORT_UNAVAILABLE' | 'CHECK_DELAYED'
    checkedAt?: string
    lastSuccessAt?: string
  }
}

export type MeterView = MeterSnapshot & {
  nearby?: MeterCounts
  truncated: boolean
  zoomIn: boolean
  meters: Meter[]
  displayWindowSeconds?: number
}

type SearchArea = { destination: MapPoint; radiusMeters: number }

type MeterPath = {
  spaceId: string
  inventorySHA256: string
  routingGraphId: string
  departureAt: string
  routing: CandidateRouting
}

export type MeterReceipt = { view: MeterView; started: number; received: number }
type Loaded = MeterReceipt & { key: string }
const emptyMeters: Meter[] = []

export function useMeterViewport(enabled: boolean, bounds: Bounds | null, display?: 'fresh' | 'recent' | 'reports') {
  return useMeterView(enabled && bounds ? JSON.stringify({ bounds, display }) : undefined)
}

export function useSearchedMeters(initial: MeterReceipt | undefined, area?: SearchArea) {
  const key = initial && area ? JSON.stringify({
    inventorySHA256: initial.view.inventorySHA256, spaceIds: initial.view.meters.map(({ id }) => id),
    ...area,
  }) : undefined
  return useMeterView(key, initial)
}

function useMeterView(key?: string, initial?: MeterReceipt) {
  const [loaded, setLoaded] = useState<Loaded>()
  const [failed, setFailed] = useState<string>()
  const [invalidated, setInvalidated] = useState<{ key: string; started: number }>()
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!key) return
    const input: unknown = JSON.parse(key)
    const request = new AbortController()
    let timer: number
    async function refresh() {
      if (request.signal.aborted) return
      const started = performance.now()
      try {
        const view = await send<MeterView>('/private/meters', request.signal, input)
        if (!request.signal.aborted) {
          setLoaded({ key: key!, view, started, received: performance.now() })
          setFailed(undefined)
          setInvalidated(undefined)
        }
      } catch (error) {
        if (!request.signal.aborted) {
          setFailed(key)
          if (error instanceof PrivateSearchError && error.status === 409 && key) setInvalidated({ key, started })
        }
      } finally {
        if (!request.signal.aborted) timer = window.setTimeout(() => void refresh(), 20_000)
      }
    }
    void refresh()
    return () => { request.abort(); window.clearTimeout(timer) }
  }, [key])

  const matching = key && loaded?.key === key ? loaded : undefined
  const current = matching && (!initial || matching.started >= initial.started) ? matching : initial
  const changed = Boolean(key && invalidated?.key === key && (!initial || invalidated.started >= initial.started))
  const expired = useMemo(() => {
    if (!current) return undefined
    // Charge the full local request duration against freshness.
    const clock = Date.parse(current.view.asOf) + Math.max(tick, current.received) - current.started
    // tick invalidates the snapshot for the next local expiry even if polling fails.
    const displayTime = (current.view.displayWindowSeconds ?? 0) * 1000
    const meters = current.view.meters.map((meter): Meter => {
      if (changed) return { ...meter, status: 'UNKNOWN', reported: undefined, observedAt: undefined,
        ingestedAt: undefined, expiresAt: undefined }
      return meter.status !== 'STALE' && meter.expiresAt && Date.parse(meter.expiresAt) <= clock
        ? { ...meter, status: 'STALE' } : meter
    }).filter((meter) => !displayTime || (meter.observedAt && Date.parse(meter.observedAt) + displayTime > clock))
    const nextExpiry = meters.reduce((first, meter) => {
      const reportEnd = displayTime && meter.observedAt ? Date.parse(meter.observedAt) + displayTime : Infinity
      const freshEnd = meter.status !== 'STALE' && meter.expiresAt ? Date.parse(meter.expiresAt) : Infinity
      return Math.min(first, reportEnd, freshEnd)
    }, Infinity)
    const counts = current.view.nearby
    const countsExpiry = counts?.expiresAt ? Date.parse(counts.expiresAt) : Infinity
    const nearby = !changed && countsExpiry > clock ? counts : undefined
    return { meters, nearby, asOf: new Date(clock).toISOString(), reportedNearby: changed ? undefined : counts,
      nextExpiry: nearby ? Math.min(nextExpiry, countsExpiry) : nextExpiry }
  }, [current, changed, tick])

  useEffect(() => {
    if (!current || !expired || !Number.isFinite(expired.nextExpiry)) return
    const timeLeft = expired.nextExpiry - Date.parse(current.view.asOf) - (performance.now() - current.started)
    const timer = window.setTimeout(() => setTick(performance.now()), Math.max(1, timeLeft))
    return () => window.clearTimeout(timer)
  }, [current, expired])

  return { view: current?.view, asOf: expired?.asOf, meters: expired?.meters ?? emptyMeters,
    nearby: expired?.nearby, reportedNearby: expired?.reportedNearby, failed: failed === key && !!key, changed }
}

export function useMeterRoute(meter: Meter | undefined, view: MeterSnapshot | undefined, input?: SearchInput, graph?: string) {
  const [result, setResult] = useState<{ input: SearchInput; key: string; routing?: CandidateRouting }>()
  const spaceId = meter?.id
  const pin = view?.inventorySHA256
  const key = spaceId + '/' + pin + '/' + graph
  useEffect(() => {
    if (!spaceId || !pin || !input || !graph) return
    const controller = new AbortController()
    void send<MeterPath>('/private/meter-route', controller.signal,
      { ...input, spaceId, inventorySHA256: pin, routingGraphId: graph }).then((path) => {
      if (controller.signal.aborted) return
      const matched = path.spaceId === spaceId && path.inventorySHA256 === pin && path.routingGraphId === graph &&
        path.departureAt === input.departureAt
      setResult({ key, input, routing: matched ? path.routing : undefined })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, input })
    })
    return () => controller.abort()
  }, [spaceId, pin, input, graph, key])
  return result?.key === key && result.input === input && spaceId ? result : undefined
}
