import { useEffect, useMemo, useState } from 'react'
import type { Meter } from './meterClient'
import type { StaticSearch } from './staticDemo'

const fiveMinutes = 300_000
const maxCheckAge = 180_000
const refreshInterval = 30_000
const maxResponse = 6 * 1024 * 1024

type MeterData = NonNullable<StaticSearch['meterData']>
type Report = { state: 'VACANT' | 'OCCUPIED' | 'UNKNOWN'; observedAt: string; confirmed?: boolean }
export type LiteMeterFeed = {
  version: 1
  inventorySHA256: string
  provider: 'WAITING' | 'REACHABLE' | 'UNAVAILABLE'
  checkedAt: string | null
  lastSuccessAt: string | null
  reports: Record<string, Report>
}

export function parseLiteMeterFeed(text: string, pin: string) {
  if (text.length > maxResponse) throw new Error('Unexpected LADOT response size.')
  const feed = JSON.parse(text) as LiteMeterFeed
  const checked = feed.checkedAt ? Date.parse(feed.checkedAt) : undefined
  const success = feed.lastSuccessAt ? Date.parse(feed.lastSuccessAt) : undefined
  if (feed.version !== 1 || feed.inventorySHA256 !== pin || !['WAITING', 'REACHABLE', 'UNAVAILABLE'].includes(feed.provider) ||
      (checked !== undefined && !Number.isFinite(checked)) || (success !== undefined && !Number.isFinite(success)) ||
      (success !== undefined && (checked === undefined || success > checked)) ||
      (feed.provider === 'REACHABLE' && (success === undefined || !feed.checkedAt)) ||
      (feed.provider === 'WAITING' && (feed.checkedAt !== null || feed.lastSuccessAt !== null)) ||
      !feed.reports || Array.isArray(feed.reports) || typeof feed.reports !== 'object') throw new Error('Unexpected LADOT response.')
  const entries = Object.entries(feed.reports)
  if (entries.length > 40_000 || (entries.length > 0 && success === undefined) || entries.some(([id, report]) =>
    !/^[A-Za-z0-9_-]{1,32}$/.test(id) || !report || !['VACANT', 'OCCUPIED', 'UNKNOWN'].includes(report.state) ||
    (report.confirmed !== undefined && typeof report.confirmed !== 'boolean') ||
    !Number.isFinite(Date.parse(report.observedAt)) || (success !== undefined && Date.parse(report.observedAt) > success))) {
    throw new Error('Unexpected LADOT report.')
  }
  return feed
}

export function retainLiteReports(previous: LiteMeterFeed | undefined, incoming: LiteMeterFeed,
  inventory: ReadonlySet<string>): LiteMeterFeed {
  const reports: LiteMeterFeed['reports'] = Object.create(null)
  for (const [id, prior] of Object.entries(previous?.reports ?? {})) {
    if (inventory.has(id)) reports[id] = { ...prior, confirmed: false }
  }
  for (const [id, report] of Object.entries(incoming.reports)) {
    if (!inventory.has(id)) continue
    const prior = reports[id]
    const event = Date.parse(report.observedAt)
    const priorEvent = prior ? Date.parse(prior.observedAt) : -Infinity
    if (event < priorEvent) continue
    reports[id] = prior && event === priorEvent && report.state !== prior.state
      ? { ...prior, state: 'UNKNOWN', confirmed: false } : report
  }
  return { ...incoming, reports }
}

export function blendLiteMeters(base: MeterData, feed: LiteMeterFeed | undefined, now: number, failed: boolean) {
  const checked = feed?.checkedAt ? Date.parse(feed.checkedAt) : undefined
  const lastSuccess = feed?.lastSuccessAt ? Date.parse(feed.lastSuccessAt) : undefined
  // Both provider clocks must be plausible and recent before a report can be fresh.
  const active = !failed && feed?.provider === 'REACHABLE' && checked !== undefined && lastSuccess !== undefined &&
    checked <= now && now - Math.min(checked, lastSuccess) < maxCheckAge
  let expires = active ? Math.min(checked, lastSuccess) + maxCheckAge : Infinity
  const meters = feed ? base.meters.map((meter): Meter => {
    const report = Object.hasOwn(feed.reports, meter.id) ? feed.reports[meter.id] : undefined
    if (!report) return meter
    const observed = Date.parse(report.observedAt)
    const prior = meter.observedAt ? Date.parse(meter.observedAt) : -Infinity
    if (observed < prior) return meter
    const reported = observed === prior && report.state !== meter.reported ? 'UNKNOWN' : report.state
    const fresh = active && report.confirmed === true && reported !== 'UNKNOWN' && observed <= now && now - observed < fiveMinutes
    if (fresh) expires = Math.min(expires, observed + fiveMinutes)
    return { ...meter, reported, observedAt: report.observedAt, status: fresh ? reported : 'STALE' }
  }) : base.meters
  return { meters, active, expires, checkedAt: feed?.checkedAt ?? undefined,
    view: feed?.lastSuccessAt ? { ...base.view, asOf: new Date(now).toISOString(), freshSeconds: 300 } : base.view }
}

export function useLiteMeterFeed(base: MeterData | undefined, url?: string) {
  // Scope received reports to both the requested feed and the exact static inventory.
  const pin = base?.view.inventorySHA256
  const inventory = useMemo(() => base && new Set(base.meters.map(meter => meter.id)), [base])
  const key = url && pin ? url + '|' + pin : ''
  const [received, setReceived] = useState<{ key: string; feed?: LiteMeterFeed; failed: boolean; now: number }>()
  const [tick, setTick] = useState(0)
  const current = received?.key === key ? received : undefined
  const result = useMemo(() => base ? blendLiteMeters(base, current?.feed, Math.max(current?.now ?? 0, tick),
    current?.failed ?? false) : undefined, [base, current, tick])

  useEffect(() => {
    if (!key || !url || !pin || !inventory) return
    const known = inventory
    const controller = new AbortController()
    let timer: number
    async function update() {
      try {
        const response = await fetch(url!, { credentials: 'omit', redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(7000)]) })
        if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) throw new Error()
        const feed = parseLiteMeterFeed(await response.text(), pin!)
        if (controller.signal.aborted) return
        const now = Date.now()
        setReceived(previous => {
          const prior = previous?.key === key ? previous.feed : undefined
          if (prior?.checkedAt && (!feed.checkedAt || Date.parse(feed.checkedAt) < Date.parse(prior.checkedAt))) {
            // A cached, out-of-order response cannot restore current status.
            return { key, feed: prior, failed: true, now }
          }
          return { key, feed: retainLiteReports(prior, feed, known), failed: false, now }
        })
      } catch {
        if (controller.signal.aborted) return
        const now = Date.now()
        setReceived(previous => ({ key, feed: previous?.key === key ? previous.feed : undefined, failed: true, now }))
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(() => void update(), refreshInterval)
      }
    }
    void update()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [inventory, key, pin, url])

  const expires = result?.expires
  useEffect(() => {
    if (expires === undefined || !Number.isFinite(expires)) return
    const timer = window.setTimeout(() => setTick(Date.now()), Math.max(1, expires - Date.now()))
    return () => window.clearTimeout(timer)
  }, [expires])
  return key ? { data: result, failed: current?.failed ?? false } : undefined
}
