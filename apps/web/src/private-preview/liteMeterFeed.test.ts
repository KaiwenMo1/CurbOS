import { describe, expect, it } from 'vitest'
import { blendLiteMeters, parseLiteMeterFeed, retainLiteReports, type LiteMeterFeed } from './liteMeterFeed'
import type { StaticSearch } from './staticDemo'
import type { Meter } from './meterClient'

const pin = '1'.repeat(64)
const station = (id: string): Meter => ({
  id, point: [0, 0], blockface: 'Synthetic fixture', meterType: '', rateType: '', rateRange: '', timeLimit: '', status: 'NO_COVERAGE',
})
const base = {
  view: { inventorySHA256: pin, inventoryAsOf: '2026-01-01T00:00:00Z',
    evidenceKind: 'LADOT', asOf: '2026-01-01T00:00:00Z', freshSeconds: 0 },
  meters: [{ ...station('Synthetic-A'), status: 'STALE', reported: 'OCCUPIED', observedAt: '2026-01-01T00:00:00Z' },
    station('Synthetic-B')],
} satisfies NonNullable<StaticSearch['meterData']>
const feed: LiteMeterFeed = {
  version: 1, inventorySHA256: pin, provider: 'REACHABLE', checkedAt: '2026-01-01T00:04:00Z',
  lastSuccessAt: '2026-01-01T00:04:00Z',
  reports: {
    'Synthetic-A': { state: 'VACANT', confirmed: true, observedAt: '2026-01-01T00:01:00Z' },
    'Synthetic-outside': { state: 'VACANT', confirmed: true, observedAt: '2026-01-01T00:02:00Z' },
  },
}
const now = Date.parse(feed.checkedAt!)

describe('Lite occupancy refresh', () => {
  it('merges only exact static IDs and keeps source clocks', () => {
    const state = blendLiteMeters(base, parseLiteMeterFeed(JSON.stringify(feed), pin), now, false)
    expect(state.meters.map(m => m.id)).toEqual(['Synthetic-A', 'Synthetic-B'])
    expect(state.meters[0]).toMatchObject({ reported: 'VACANT', status: 'VACANT', observedAt: '2026-01-01T00:01:00Z' })
    expect(state.meters[1].status).toBe('NO_COVERAGE')
    expect(state.expires).toBe(Date.parse('2026-01-01T00:06:00Z'))
  })

  it('expires at the source deadline and keeps last reports during both kinds of outage', () => {
    const providerOutage = { ...feed, provider: 'UNAVAILABLE' as const }
    for (const [input, clock, failed] of [
      [feed, now + 120_000, false],
      [providerOutage, now, false],
      [feed, now, true],
      [feed, now + 181_000, false],
      [feed, now - 1, false],
    ] as const) {
      const state = blendLiteMeters(base, input, clock, failed)
      expect(state.meters[0]).toMatchObject({ status: 'STALE', reported: 'VACANT' })
    }
    expect(blendLiteMeters(base, undefined, now, true).meters[0]).toBe(base.meters[0])
  })

  it('retains newer browser knowledge through a partial response without promoting it', () => {
    const known = new Set(base.meters.map(meter => meter.id))
    const next: LiteMeterFeed = {
      ...feed, checkedAt: '2026-01-01T00:04:10Z', lastSuccessAt: '2026-01-01T00:04:10Z',
      reports: {
        'Synthetic-B': { state: 'OCCUPIED', observedAt: '2026-01-01T00:03:00Z', confirmed: true },
      },
    }
    const retained = retainLiteReports(feed, next, known)
    const time = Date.parse(next.checkedAt!)
    expect(retained.reports['Synthetic-outside']).toBeUndefined()
    expect(blendLiteMeters(base, retained, time, false).meters).toMatchObject([
      { id: 'Synthetic-A', observedAt: '2026-01-01T00:01:00Z', status: 'STALE', reported: 'VACANT' },
      { id: 'Synthetic-B', observedAt: '2026-01-01T00:03:00Z', status: 'OCCUPIED' },
    ])

    const mixed = retainLiteReports(retained, {
      ...next,
      reports: {
        'Synthetic-A': { state: 'OCCUPIED', observedAt: '2026-01-01T00:00:59Z', confirmed: true },
        'Synthetic-B': { state: 'VACANT', observedAt: '2026-01-01T00:04:00Z', confirmed: true },
      },
    }, known)
    expect(blendLiteMeters(base, mixed, time, false).meters).toMatchObject([
      { id: 'Synthetic-A', observedAt: '2026-01-01T00:01:00Z', status: 'STALE', reported: 'VACANT' },
      { id: 'Synthetic-B', observedAt: '2026-01-01T00:04:00Z', status: 'VACANT' },
    ])
  })

  it('treats an unconfirmed record as historical even inside the five-minute window', () => {
    const retained = { ...feed, reports: { 'Synthetic-A': { ...feed.reports['Synthetic-A'], confirmed: false } } }
    expect(blendLiteMeters(base, retained, now, false).meters[0]).toMatchObject({ reported: 'VACANT', status: 'STALE' })
  })

  it('rejects an inventory pin mismatch and an invalid source timestamp', () => {
    expect(() => parseLiteMeterFeed(JSON.stringify(feed), '0'.repeat(64))).toThrow()
    const corrupt = { ...feed, reports: { 'Synthetic-A': { state: 'VACANT', observedAt: '2026-01-01T00:04:01Z' } } }
    expect(() => parseLiteMeterFeed(JSON.stringify(corrupt), pin)).toThrow()
  })

  it('suppresses a conflicting state at the exact fallback timestamp', () => {
    const conflicting = { ...feed, reports: {
      'Synthetic-A': { state: 'VACANT' as const, observedAt: '2026-01-01T00:00:00Z' },
    } }
    expect(blendLiteMeters(base, conflicting, now, false).meters[0])
      .toMatchObject({ reported: 'UNKNOWN', status: 'STALE' })
  })
})
