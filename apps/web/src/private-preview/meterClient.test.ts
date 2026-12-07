import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useMeterViewport, useSearchedMeters, type MeterView } from './meterClient'
import { send } from './searchClient'

vi.mock(import('./searchClient'), async (original) => ({ ...await original(), send: vi.fn() }))

afterEach(() => {
  vi.resetAllMocks()
  vi.useRealTimers()
})

describe('private meter viewport', () => {
  it.each(['viewport', 'search'])('expires retained %s vacancy when a later refresh is unavailable', async (channel) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const view: MeterView = {
      inventorySHA256: 'a'.repeat(64), inventoryAsOf: '2026-01-01T00:00:00Z',
      evidenceKind: 'SYNTHETIC', asOf: '2026-01-01T00:00:00Z', freshSeconds: 60,
      truncated: false, zoomIn: false,
      nearby: { total: 3, vacant: 1, occupied: 0, expiresAt: '2026-01-01T00:00:21Z' },
      meters: [{
        id: 'test-space', point: [-118.25, 34.05], status: 'VACANT', reported: 'VACANT',
        expiresAt: '2026-01-01T00:00:21Z', blockface: '', meterType: '', rateType: '', rateRange: '', timeLimit: '',
      }],
    }
    vi.mocked(send).mockResolvedValueOnce(view).mockRejectedValue(new Error('refresh unavailable'))
    const { result, unmount } = renderHook(channel === 'viewport'
      ? () => useMeterViewport(true, [-118.26, 34.04, -118.24, 34.06])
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
    unmount()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('refreshes radius totals after a search returns no meter candidates', async () => {
    const view: MeterView = {
      inventorySHA256: 'a'.repeat(64), inventoryAsOf: '2026-01-01T00:00:00Z',
      evidenceKind: 'SYNTHETIC', asOf: '2026-01-01T00:00:00Z', freshSeconds: 300,
      truncated: false, zoomIn: false, meters: [],
      nearby: { total: 2, vacant: 0, occupied: 0 },
    }
    vi.mocked(send).mockResolvedValueOnce({ ...view, nearby: { total: 2, vacant: 1, occupied: 0 } })
    const { result } = renderHook(() => useSearchedMeters({ view, started: 0, received: 0 },
      { destination: [-118.25, 34.05], radiusMeters: 600 }))
    await act(async () => {})
    expect(send).toHaveBeenCalledWith('/private/meters', expect.any(AbortSignal), {
      inventorySHA256: view.inventorySHA256, destination: [-118.25, 34.05], radiusMeters: 600, spaceIds: [],
    })
    expect(result.current.nearby?.vacant).toBe(1)
    expect(result.current.meters).toEqual([])
  })
})
