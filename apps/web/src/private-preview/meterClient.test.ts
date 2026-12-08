import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useMeterViewport, useSearchedMeters, type MeterView } from './meterClient'
import { send } from './searchClient'
import { countLoadedMeters, meterMarkerAppearance } from './meterEvidence'

vi.mock(import('./searchClient'), async (original) => ({ ...await original(), send: vi.fn() }))

afterEach(() => {
  vi.resetAllMocks()
  vi.useRealTimers()
})

describe('private meter viewport', () => {
  it('keeps known last-reported colors at every age and hides no-report markers by default', () => {
    const at = '2026-01-02T01:30:00Z'
    const meter = { id: 'synthetic', point: [-118.25, 34.05] as const }
    const fresh = meterMarkerAppearance({ ...meter, status: 'VACANT', reported: 'VACANT', observedAt: '2026-01-02T01:27:00Z' }, at, true)
    const recent = meterMarkerAppearance({ ...meter, status: 'STALE', reported: 'VACANT', observedAt: '2026-01-02T01:20:00Z' }, at, true)
    const old = meterMarkerAppearance({ ...meter, status: 'STALE', reported: 'OCCUPIED', observedAt: '2026-01-01T00:00:00Z' }, at, true)
    expect(fresh).toMatchObject({ state: 'VACANT', opacity: 1, visible: true })
    expect(recent).toMatchObject({ state: 'VACANT', hollow: false, visible: true })
    expect(recent.opacity).toBeLessThan(fresh.opacity)
    expect(old).toMatchObject({ state: 'OCCUPIED', hollow: true, visible: true })
    expect(meterMarkerAppearance({ ...meter, status: 'NO_COVERAGE' }, at, true).visible).toBe(false)
  })

  it('splits a stale historical vacancy from unknown and missing reports', () => {
    const observedAt = '2026-01-01T00:00:00Z'
    const meter = { id: 'synthetic', point: [-118.25, 34.05] as const }
    expect(countLoadedMeters([
      { ...meter, status: 'STALE', observedAt, reported: 'VACANT' },
      { ...meter, status: 'OCCUPIED', observedAt, reported: 'OCCUPIED' },
      { ...meter, status: 'UNKNOWN', observedAt, reported: 'UNKNOWN' },
      { ...meter, status: 'UNKNOWN' },
    ])).toEqual({ total: 4, vacant: 0, occupied: 1, freshUnknown: 1, stale: 1, missing: 1,
      reported: { vacant: 1, occupied: 1, unknown: 1 } })
  })

  it.each(['viewport', 'search', 'fresh'])('expires retained %s vacancy when a later refresh is unavailable', async (channel) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const view: MeterView = {
      inventorySHA256: 'a'.repeat(64), inventoryAsOf: '2026-01-01T00:00:00Z',
      evidenceKind: 'SYNTHETIC', asOf: '2026-01-01T00:00:00Z', freshSeconds: 60,
      truncated: false, zoomIn: false,
      nearby: { total: 3, vacant: 1, occupied: 0, freshUnknown: 0, stale: 0, missing: 2, reported: { vacant: 1, occupied: 0, unknown: 0 }, expiresAt: '2026-01-01T00:00:21Z' },
      meters: [{
        id: 'test-space', point: [-118.25, 34.05], status: 'VACANT', reported: 'VACANT',
        expiresAt: '2026-01-01T00:00:21Z', blockface: '', meterType: '', rateType: '', rateRange: '', timeLimit: '',
      }],
    }
    vi.mocked(send).mockResolvedValueOnce(view).mockRejectedValue(new Error('refresh unavailable'))
    const { result, unmount } = renderHook(channel === 'viewport'
      ? () => useMeterViewport(true, [-118.26, 34.04, -118.24, 34.06])
      : channel === 'fresh' ? () => useMeterViewport(true, [-118.26, 34.04, -118.24, 34.06], 'fresh')
        : () => useSearchedMeters({ view, started: 0, received: 0 }, { destination: [-118.25, 34.05], radiusMeters: 100 }))
    await act(async () => {})
    expect(result.current.meters[0]?.status).toBe('VACANT')
    expect(result.current.nearby?.vacant).toBe(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
    expect(result.current.failed).toBe(true)
    expect(result.current.meters[0]?.status).toBe('VACANT')
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
    expect(result.current.meters[0]).toMatchObject({ status: 'STALE', reported: 'VACANT' })
    expect(result.current.nearby).toBeUndefined()
    expect(result.current.reportedNearby?.reported.vacant).toBe(1)
    unmount()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('refreshes radius totals after a search returns no meter candidates', async () => {
    const view: MeterView = {
      inventorySHA256: 'a'.repeat(64), inventoryAsOf: '2026-01-01T00:00:00Z',
      evidenceKind: 'SYNTHETIC', asOf: '2026-01-01T00:00:00Z', freshSeconds: 300,
      truncated: false, zoomIn: false, meters: [],
      nearby: { total: 2, vacant: 0, occupied: 0, freshUnknown: 0, stale: 0, missing: 2, reported: { vacant: 0, occupied: 0, unknown: 0 } },
    }
    vi.mocked(send).mockResolvedValueOnce({ ...view, nearby: { ...view.nearby!, vacant: 1, missing: 1, reported: { vacant: 1, occupied: 0, unknown: 0 } } })
    const { result } = renderHook(() => useSearchedMeters({ view, started: 0, received: 0 },
      { destination: [-118.25, 34.05], radiusMeters: 600 }))
    await act(async () => {})
    expect(send).toHaveBeenCalledWith('/private/meters', expect.any(AbortSignal), {
      inventorySHA256: view.inventorySHA256, destination: [-118.25, 34.05], radiusMeters: 600, spaceIds: [],
    })
    expect(result.current.nearby?.vacant).toBe(1)
    expect(result.current.meters).toEqual([])
  })

  it('drops an older report at the one-hour display limit during a failed refresh', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    vi.mocked(send).mockResolvedValueOnce({
      inventorySHA256: 'a'.repeat(64), inventoryAsOf: '2026-01-01T00:00:00Z',
      evidenceKind: 'SYNTHETIC', asOf: '2026-01-01T01:00:00Z', freshSeconds: 300, truncated: false, zoomIn: false, displayWindowSeconds: 3600,
      meters: [{
        id: 'old', point: [-118.25, 34.05], status: 'STALE', reported: 'VACANT', observedAt: '2026-01-01T00:00:21Z',
        blockface: '', meterType: '', rateType: '', rateRange: '', timeLimit: '',
      }],
    }).mockRejectedValue(new Error('refresh unavailable'))
    const { result } = renderHook(() => useMeterViewport(true, [-118.26, 34.04, -118.24, 34.06], 'recent'))
    await act(async () => {})
    expect(result.current.meters[0]?.status).toBe('STALE')
    await act(async () => { await vi.advanceTimersByTimeAsync(21_000) })
    expect(result.current.failed).toBe(true)
    expect(result.current.meters).toEqual([])
  })
})
