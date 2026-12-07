import { useEffect, useMemo, useState } from 'react'
import type { MeterPoint } from '../MapViewport'
import type { Bounds } from '../discovery/client'
import { send, type CandidateRouting, type SearchInput } from './searchClient'

export type Meter = MeterPoint & {
  reported?: string
  observedAt?: string
  ingestedAt?: string
  expiresAt?: string
  blockface: string
  meterType: string
  rateType: string
  rateRange: string
  timeLimit: string
}

export type MeterView = {
  inventorySHA256: string
  inventoryAsOf: string
  evidenceKind: 'LADOT' | 'SYNTHETIC'
  asOf: string
  freshSeconds: number
  truncated: boolean
  zoomIn: boolean
  meters: Meter[]
}

type MeterPath = {
  spaceId: string
  inventorySHA256: string
  routingGraphId: string
  routing: CandidateRouting
}

type Loaded = { key: string; view: MeterView; started: number; received: number }

export function useMeterViewport(enabled: boolean, bounds: Bounds | null) {
  const key = enabled ? bounds?.join(',') : undefined
  const [loaded, setLoaded] = useState<Loaded>()
  const [failed, setFailed] = useState<string>()
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!key) return
    const bounds = key.split(',').map(Number)
    const request = new AbortController()
    let timer: number
    async function refresh() {
      if (request.signal.aborted) return
      const started = performance.now()
      try {
        const view = await send<MeterView>('/private/meters', request.signal, { bounds })
        if (!request.signal.aborted) {
          setLoaded({ key: key!, view, started, received: performance.now() })
          setFailed(undefined)
        }
      } catch {
        if (!request.signal.aborted) setFailed(key)
      } finally {
        if (!request.signal.aborted) timer = window.setTimeout(() => void refresh(), 20_000)
      }
    }
    void refresh()
    return () => { request.abort(); window.clearTimeout(timer) }
  }, [key])

  const current = key && loaded?.key === key ? loaded : undefined
  const expired = useMemo(() => {
    if (!current) return undefined
    // Charge the full local request duration against freshness.
    const clock = Date.parse(current.view.asOf) + Math.max(tick, current.received) - current.started
    // tick invalidates the snapshot for the next local expiry even if polling fails.
    const meters = current.view.meters.map((meter): Meter => meter.status !== 'STALE' && meter.expiresAt &&
      Date.parse(meter.expiresAt) <= clock ? { ...meter, status: 'STALE' } : meter)
    const nextExpiry = meters.reduce((first, meter) =>
      meter.status !== 'STALE' && meter.expiresAt ? Math.min(first, Date.parse(meter.expiresAt)) : first, Infinity)
    return { meters, nextExpiry }
  }, [current, tick])

  useEffect(() => {
    if (!current || !expired || !Number.isFinite(expired.nextExpiry)) return
    const timeLeft = expired.nextExpiry - Date.parse(current.view.asOf) - (performance.now() - current.started)
    const timer = window.setTimeout(() => setTick(performance.now()), Math.max(1, timeLeft))
    return () => window.clearTimeout(timer)
  }, [current, expired])

  return { view: current?.view, meters: expired?.meters ?? [], failed: failed === key && !!key }
}

export function useMeterRoute(meter: Meter | undefined, view: MeterView | undefined, input?: SearchInput, graph?: string) {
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
      const matched = path.spaceId === spaceId && path.inventorySHA256 === pin && path.routingGraphId === graph
      setResult({ key, input, routing: matched ? path.routing : undefined })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, input })
    })
    return () => controller.abort()
  }, [spaceId, pin, input, graph, key])
  return result?.key === key && result.input === input && spaceId ? result : undefined
}
