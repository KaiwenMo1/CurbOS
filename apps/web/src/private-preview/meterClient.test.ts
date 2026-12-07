import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useMeterViewport, type MeterView } from './meterClient'
import { send } from './searchClient'

vi.mock('./searchClient', () => ({ send: vi.fn() }))

afterEach(() => {
  vi.resetAllMocks()
  vi.useRealTimers()
})

describe('private meter viewport', () => {
  it('expires retained vacancy when a later refresh is unavailable', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const view: MeterView = {
      inventorySHA256: 'a'.repeat(64), inventoryAsOf: '2026-01-01T00:00:00Z',
      evidenceKind: 'SYNTHETIC', asOf: '2026-01-01T00:00:00Z', freshSeconds: 60,
      truncated: false, zoomIn: false,
      meters: [{
        id: 'test-space', point: [-118.25, 34.05], status: 'VACANT', reported: 'VACANT',
        expiresAt: '2026-01-01T00:00:21Z', blockface: '', meterType: '', rateType: '', rateRange: '', timeLimit: '',
      }],
    }
    vi.mocked(send).mockResolvedValueOnce(view).mockRejectedValue(new Error('refresh unavailable'))
    const { result, unmount } = renderHook(() => useMeterViewport(true, [-118.26, 34.04, -118.24, 34.06]))
    await act(async () => {})
    expect(result.current.meters[0]?.status).toBe('VACANT')
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
    expect(result.current.failed).toBe(true)
    expect(result.current.meters[0]?.status).toBe('VACANT')
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
    expect(result.current.meters[0]).toMatchObject({ status: 'STALE', reported: 'VACANT' })
    unmount()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(send).toHaveBeenCalledTimes(2)
  })
})
