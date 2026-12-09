import { expect, it } from 'vitest'
import { createLiteSearch } from './liteSearch'
import { meterMarkerAppearance } from './meterEvidence'
import type { SearchInput } from './searchClient'

const signal = new AbortController().signal
const search = createLiteSearch({
  version: 1, region: { label: 'Synthetic Lite fixture', bounds: [-119, 33, -118, 35], timeZone: 'America/Los_Angeles' },
  sourceSHA256: 'synthetic-fixture', sourceAsOf: '2026-01-01T00:00:00Z',
  records: [
    { ref: 'way/1', street: 'Mapped curb', side: 'RIGHT', tags: {},
      geometry: { type: 'LineString', coordinates: [[-118.52, 34], [-118.48, 34]] } },
    { ref: 'node/2', street: 'Facility', point: [-118.503, 34], tags: { access: 'yes' } },
  ],
  leads: [['way/3', 'Unverified street', [-118.5, 34.002]]],
  places: [['node/4', 'Plazá', [-118.5, 34], 'Place']],
})
const query: SearchInput = { destination: [-118.5, 34.0002], journey: 'home', rankMode: 'NEAREST_GEOGRAPHICALLY' }

it('matches site names and ranks tagged curbs using the closest point on their geometry', async () => {
  expect((await search.suggestPlaces('plaza', signal)).map(({ name }) => name)).toEqual(['Plazá'])
  const { found } = await search.findCandidates(query, signal)
  expect(found.candidates.map(({ kind }) => kind)).toEqual(['OSM_CURB', 'PARKING_FACILITY', 'RESIDENTIAL_LEAD'])
  expect(found.candidates[0].distanceMeters).toBeCloseTo(22.24, 1)
  expect(found.nearby.streetLeads).toBe(1)
  for (const row of found.candidates) {
    expect([row.legalEligibility, row.occupancy, row.predictedArrivalAvailability])
      .toEqual(['UNKNOWN', 'UNKNOWN', 'UNKNOWN'])
  }
})

it('applies the type before ranking and returns no vacant or out-of-region hits', async () => {
  expect((await search.findCandidates({ ...query, parkingType: 'garage' }, signal)).found.candidates.map(({ kind }) => kind))
    .toEqual(['PARKING_FACILITY'])
  expect((await search.findCandidates({ ...query, vacantOnly: true }, signal)).found.candidates).toEqual([])
  expect((await search.findCandidates({ ...query, destination: [0, 0] }, signal)).found.candidates).toEqual([])
})

it('draws a missing report differently from a faded historical report', () => {
  const asOf = '2026-01-03T00:00:00Z'
  const missing = meterMarkerAppearance({ id: 'missing', point: [0, 0], status: 'NO_COVERAGE' }, asOf, false)
  const history = meterMarkerAppearance({ id: 'older', point: [0, 0], status: 'STALE',
    reported: 'VACANT', observedAt: '2026-01-01T00:00:00Z' }, asOf, false)
  expect(missing).toMatchObject({ state: 'UNKNOWN', visible: true, hollow: false })
  expect(history).toMatchObject({ state: 'VACANT', visible: true, hollow: true })
})
