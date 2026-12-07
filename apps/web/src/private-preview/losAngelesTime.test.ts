import { describe, expect, it } from 'vitest'
import { departureInstants, localTime } from './losAngelesTime'

describe('scheduled Los Angeles time', () => {
  it('resolves winter and summer Wall clock times to UTC instants', () => {
    expect(departureInstants('2026-12-06T08:00')).toEqual(['2026-12-06T16:00:00.000Z'])
    expect(departureInstants('2026-07-01T08:00')).toEqual(['2026-07-01T15:00:00.000Z'])
  })
  it('requires a choice in a fold and rejects nonexistent or invalid times', () => {
    const fold = departureInstants('2026-11-01T01:30')
    expect(fold).toEqual(['2026-11-01T08:30:00.000Z', '2026-11-01T09:30:00.000Z'])
    expect(fold.map(localTime)).toEqual(['Nov 1, 1:30 AM PDT', 'Nov 1, 1:30 AM PST'])
    expect(departureInstants('2026-03-08T02:30')).toEqual([])
    expect(departureInstants('2026-02-30T12:00')).toEqual([])
  })
})
