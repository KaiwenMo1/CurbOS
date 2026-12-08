import { afterEach, expect, it } from 'vitest'
import { loadParkedCar, storeParkedCar, sweepingReminder } from './parkedCar'

const key = 'synthetic-parked-test'
afterEach(() => localStorage.clear())

it('stores only the selected location and accepts clearing it', () => {
  const spot = { point: [-118.4, 34.05] as const, label: 'Synthetic curb', curbId: 'osm:way/12:LEFT' }
  expect(storeParkedCar(key, spot)).toBe(true)
  expect(loadParkedCar(key)).toEqual(spot)
  expect(storeParkedCar(key)).toBe(true)
  expect(loadParkedCar(key)).toBeUndefined()
  localStorage.setItem(key, '{"point":[null,34],"label":"Malformed"}')
  expect(loadParkedCar(key)).toBeUndefined()
})

it('exports only a future valid window in UTC and omits private coordinates', () => {
  const start = '2026-12-09T08:00:00-08:00'
  const end = '2026-12-09T10:00:00-08:00'
  const now = Date.parse('2026-12-09T15:00:00Z')
  const artifact = sweepingReminder(start, end, now)
  expect(artifact).toContain('DTSTART:20261209T160000Z\r\nDTEND:20261209T180000Z')
  expect(artifact).not.toContain('LOCATION:')
  expect(sweepingReminder(start, end, Date.parse(end))).toBeUndefined()
  expect(sweepingReminder(end, start, now)).toBeUndefined()
})
