import type { Candidate, OSMCandidate } from './searchClient'

export function mappedFee(osm: OSMCandidate['osm']) {
  if (!osm.point) return osm.fee
  if (osm.tags['fee:conditional'] || osm.tags['access:conditional'] || (osm.tags.fee === 'no' && osm.tags.charge)) return undefined
  return osm.tags.fee === 'no' || osm.tags.fee === 'yes' ? osm.tags.fee : undefined
}

export function sourceFee(candidate: Candidate) {
  if ('osm' in candidate) return mappedFee(candidate.osm)
  if (candidate.kind === 'METER_SPACE' && /^\$[0-9]+(?:\.[0-9]{2})?\s*(?:-\s*\$[0-9]+(?:\.[0-9]{2})?\s*)?$/.test(candidate.meter.rateRange.trim()) &&
      Number(candidate.meter.rateRange.trim().slice(1).split(/\s|-/)[0]) > 0) return 'yes'
  return undefined
}

function listedMinutes(value: string) {
  const duration = /^([1-9]\d{0,3}(?:\.\d{1,2})?)\s*(minutes?|mins?|m|hours?|hrs?|h)$/i.exec(value.trim())
  if (!duration) return undefined
  return Number(duration[1]) * (duration[2].toLowerCase().startsWith('h') ? 60 : 1)
}

export function overListedStay(candidate: Candidate, stay: number | undefined) {
  if (!stay) return false
  const maximum = 'osm' in candidate ? candidate.osm.maxStay || candidate.osm.tags.maxstay :
    candidate.kind === 'METER_SPACE' ? candidate.meter.timeLimit : undefined
  if (!maximum) return false
  if ('osm' in candidate && Object.keys(candidate.osm.tags).some((key) => key.includes('maxstay:conditional'))) return false
  const minutes = listedMinutes(maximum)
  return minutes !== undefined && stay > minutes
}

export type ParkingFilters = { price: '' | 'no' | 'yes'; kind: '' | 'street' | 'garage'; permits: boolean; hideSweeping: boolean }

export function matchesParkingFilters(candidate: Candidate, filters: ParkingFilters) {
  return (!filters.price || sourceFee(candidate) === filters.price) &&
    (!filters.kind || (filters.kind === 'garage') === (candidate.kind === 'PARKING_FACILITY')) &&
    (!filters.permits || !!candidate.permitDistrict) && (!filters.hideSweeping || !candidate.sweeping?.overlapsStay)
}
