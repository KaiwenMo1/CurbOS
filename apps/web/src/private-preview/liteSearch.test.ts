import { expect, it } from 'vitest'
import { createLiteSearch, historicalMeterData, nearbyLiteMeters, surfaceLiteVacancies } from './liteSearch'
import { meterMarkerAppearance } from './meterEvidence'
import type { Meter } from './meterClient'
import type { Candidate, SearchInput } from './searchClient'

const signal = new AbortController().signal
const pack: Parameters<typeof createLiteSearch>[0] = {
  version: 1, region: { label: 'Synthetic Lite fixture', bounds: [-119, 33, -118, 35], timeZone: 'America/Los_Angeles' },
  sourceSHA256: 'synthetic-fixture', sourceAsOf: '2026-01-01T00:00:00Z',
  records: [
    { ref: 'way/1', street: 'Mapped curb', side: 'RIGHT', tags: {},
      geometry: { type: 'LineString', coordinates: [[-118.52, 34], [-118.48, 34]] } },
    { ref: 'node/2', street: 'Facility', point: [-118.503, 34], tags: { access: 'yes' } },
  ],
  leads: [['way/3', 'Unverified street', [-118.5, 34.002]]],
  places: [['node/4', 'Plazá', [-118.5, 34], 'Place']],
}
const search = createLiteSearch(pack)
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

it('joins a dated meter snapshot to geographic discovery without promoting any report to live occupancy', async () => {
  const capture = {
    version: 1 as const,
    capturedAt: '2026-01-03T00:00:01Z',
    inventoryAsOf: '2026-01-01T00:00:00Z',
    inventorySHA256: '0'.repeat(64), responseSHA256: '1'.repeat(64),
    meters: [
      { id: 'A', point: [-118.5, 34] as const, blockface: 'Synthetic', meterType: '', rateType: 'TOD',
        rateRange: '$1.00', timeLimit: '2HR', report: { state: 'VACANT' as const, observedAt: '2026-01-03T00:00:00Z' } },
      { id: 'B', point: [-118.5, 34.0003] as const, blockface: 'Synthetic', meterType: '', rateType: '', rateRange: '', timeLimit: '' },
    ],
  }
  const snapshotSearch = createLiteSearch(pack, capture)
  const { found } = await snapshotSearch.findCandidates(query, signal)
  expect(found.nearby.meterSpaces).toBe(2)
  expect(found.meterCounts).toMatchObject({ vacant: 0, occupied: 0, stale: 1, missing: 1, reported: { vacant: 1 } })
  const reported = found.candidates.find(({ id }) => id === 'meter:A')
  expect(reported).toMatchObject({ legalEligibility: 'UNKNOWN', predictedArrivalAvailability: 'UNKNOWN',
    meter: { timeLimit: '2HR', rateRange: '$1.00', status: 'STALE', reported: 'VACANT', observedAt: capture.meters[0].report?.observedAt } })
  expect((await snapshotSearch.findCandidates({ ...query, vacantOnly: true }, signal)).found.candidates).toEqual([])
  expect(() => historicalMeterData({ ...capture, meters: [capture.meters[0], capture.meters[0]] }, pack.region.bounds))
    .toThrow('Invalid meter inventory.')
})


it('surfaces current vacancies outside the capped shortlist but within the actual radius', () => {
  const meter = (id: string, step: number, status: Meter['status']): Meter => ({
    id, point: [0, step / 111_195], status, blockface: 'Synthetic', meterType: '', rateType: '', rateRange: '', timeLimit: '',
  })
  const shortlist: Candidate[] = Array.from({ length: 24 }, (_, i) => ({
    id: 'meter:synthetic-original-' + i, kind: 'METER_SPACE', meter: meter('synthetic-original-' + i, i, 'NO_COVERAGE'),
    occupancy: 'NO_COVERAGE', distanceMeters: i, rank: { position: i + 1 }, group: 'INCOMPLETE_DISCOVERY',
    legalEligibility: 'UNKNOWN', cost: 'UNKNOWN', vehicleFit: 'UNKNOWN', predictedArrivalAvailability: 'UNKNOWN',
  }))
  const vicinity = nearbyLiteMeters([
    meter('synthetic-near-1', 50, 'VACANT'), meter('synthetic-near-2', 80, 'VACANT'),
    meter('synthetic-stale', 55, 'STALE'), meter('synthetic-outside', 101, 'VACANT'),
  ], [0, 0], 100)
  const shown = surfaceLiteVacancies(shortlist, vicinity, 24, candidate => !candidate.id.endsWith('near-2'))
  expect(shown).toHaveLength(24)
  expect(shown.filter(candidate => candidate.occupancy === 'VACANT')).toMatchObject([
    { id: 'meter:synthetic-near-1', legalEligibility: 'UNKNOWN', predictedArrivalAvailability: 'UNKNOWN' },
  ])
  expect(shown.some(candidate => /stale|outside|near-2/.test(candidate.id))).toBe(false)
})
