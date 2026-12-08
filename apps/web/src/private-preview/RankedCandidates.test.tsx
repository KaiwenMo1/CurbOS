import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ParkingPlan, RankedCandidates } from './RankedCandidates'
import type { Candidate } from './searchClient'

const common = {
  rank: {}, distanceMeters: 100, group: 'POTENTIAL_DISCOVERY', legalEligibility: 'UNKNOWN',
  cost: 'UNKNOWN', vehicleFit: 'UNKNOWN', predictedArrivalAvailability: 'UNKNOWN',
} as const

function meter(id: string, status: 'VACANT' | 'OCCUPIED'): Candidate {
  return { ...common, id, kind: 'METER_SPACE', occupancy: status, meter: {
    id, status, reported: status, point: [0, 0], blockface: id, meterType: '', rateType: '', rateRange: '', timeLimit: '',
  } }
}

function curb(street: string): Candidate {
  return { ...common, id: street, kind: 'OSM_CURB', occupancy: 'UNKNOWN', osm: {
    ref: 'way/1', street, side: 'LEFT', tags: { highway: 'residential' },
  } }
}

afterEach(cleanup)

it('offers uncertain streets to try when a closer meter is reported occupied', () => {
  const candidates = [meter('Occupied Avenue', 'OCCUPIED'), curb('Oak Street'), curb('Cedar Street')]
  const onSelect = vi.fn()
  render(<>
    <ParkingPlan candidates={candidates} journey="out" onSelect={onSelect} />
    <RankedCandidates candidates={candidates} historical={false} routeAvailable selected="" onSelect={onSelect} />
  </>)
  const plan = within(screen.getByRole('region', { name: 'Parking plan' }))
  fireEvent.click(plan.getByRole('button', { name: 'Try first Oak Street' }))
  fireEvent.click(plan.getByRole('button', { name: 'Also try Cedar Street' }))
  expect(onSelect.mock.calls).toEqual([['Oak Street'], ['Cedar Street']])
  expect(plan.queryByText('Occupied Avenue')).toBeNull()
  expect(screen.getByText('Reported occupied')).toBeVisible()
})

it('keeps a fresh vacant meter and omits occupied backups in both journeys', () => {
  const candidates = [meter('Vacancy Avenue', 'VACANT'), meter('Occupied Avenue', 'OCCUPIED')]
  const onSelect = vi.fn()
  const { rerender } = render(<ParkingPlan candidates={candidates} journey="home" onSelect={onSelect} />)
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Start here Vacancy Avenue'])
  rerender(<ParkingPlan candidates={candidates} journey="out" onSelect={onSelect} />)
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Start here Vacancy Avenue'])
  rerender(<ParkingPlan candidates={candidates.slice(1)} journey="out" onSelect={onSelect} />)
  expect(screen.queryByRole('region', { name: 'Parking plan' })).toBeNull()
})

it('labels a facility routing reference as a map point with an unverified entrance', () => {
  const facility: Candidate = { ...common, id: 'lot', kind: 'PARKING_FACILITY', occupancy: 'UNKNOWN', osm: {
    ref: 'node/2', street: 'Map Lot', point: [0, 0], tags: {},
  } }
  const onSelect = vi.fn()
  render(<RankedCandidates candidates={[facility]} historical={false} routeAvailable selected="" onSelect={onSelect} />)
  expect(screen.getByText('Mapped facility · Entrance unverified')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Route to map point · Map Lot' }))
  expect(onSelect).toHaveBeenCalledWith('lot')
})
