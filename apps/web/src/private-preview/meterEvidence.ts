import type { MeterPoint } from '../MapViewport'

export type MeterCounts = {
  total: number
  vacant: number
  occupied: number
  freshUnknown: number
  stale: number
  missing: number
  reported: { vacant: number; occupied: number; unknown: number }
  expiresAt?: string
}

export function reportedMeterState(meter: Pick<MeterPoint, 'observedAt' | 'reported'>) {
  if (!meter.observedAt) return 'MISSING'
  if (meter.reported === 'VACANT' || meter.reported === 'OCCUPIED') return meter.reported
  return 'UNKNOWN'
}

export function countLoadedMeters(meters: MeterPoint[]): MeterCounts {
  const counts: MeterCounts = {
    total: meters.length, vacant: 0, occupied: 0, freshUnknown: 0, stale: 0, missing: 0,
    reported: { vacant: 0, occupied: 0, unknown: 0 },
  }
  for (const meter of meters) {
    switch (reportedMeterState(meter)) {
      case 'MISSING': counts.missing++; continue
      case 'VACANT': counts.reported.vacant++; break
      case 'OCCUPIED': counts.reported.occupied++; break
      case 'UNKNOWN': counts.reported.unknown++; break
    }
    switch (meter.status) {
      case 'VACANT': counts.vacant++; break
      case 'OCCUPIED': counts.occupied++; break
      case 'STALE': counts.stale++; break
      default: counts.freshUnknown++
    }
  }
  return counts
}

export function observationAge(observedAt: string | undefined, asOf: string) {
  if (!observedAt) return undefined
  const minutes = Math.floor((Date.parse(asOf) - Date.parse(observedAt)) / 60_000)
  if (!Number.isFinite(minutes) || minutes < 0) return undefined
  if (minutes === 0) return '<1 min'
  if (minutes < 60) return minutes + ' min'
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? hours + ' h ' + (minutes % 60) + ' min' : Math.floor(hours / 24) + ' d ' + (hours % 24) + ' h'
}

export function meterMarkerAppearance(meter: MeterPoint, asOf: string | undefined, knownOnly: boolean) {
  const reported = reportedMeterState(meter)
  const known = reported === 'VACANT' || reported === 'OCCUPIED'
  const age = asOf && meter.observedAt ? Date.parse(asOf) - Date.parse(meter.observedAt) : Infinity
  const fresh = (meter.status === 'VACANT' || meter.status === 'OCCUPIED') && age >= 0 && Number.isFinite(age)
  return {
    state: known ? reported : 'UNKNOWN',
    opacity: reported === 'MISSING' ? 0.8 : fresh ? 1 : age < 30 * 60_000 ? 0.66 : age < 24 * 60 * 60_000 ? 0.43 : 0.18,
    hollow: reported !== 'MISSING' && !fresh && age >= 24 * 60 * 60_000,
    visible: !knownOnly || known,
  }
}
