import type { MapPoint } from '../MapViewport'

export type ParkedCar = { point: MapPoint; label: string; curbId?: string }

function decode(raw: string): ParkedCar | undefined {
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object') return undefined
  const { point, label, curbId } = value as Partial<ParkedCar>
  if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite) ||
      Math.abs(point[0]) > 180 || Math.abs(point[1]) > 85 || typeof label !== 'string' || !label || label.length > 700 ||
      (curbId !== undefined && (typeof curbId !== 'string' || !/^osm:way\/\d+:(LEFT|RIGHT)$/.test(curbId)))) return undefined
  return { point, label, curbId }
}

export function loadParkedCar(key: string) {
  try { return decode(localStorage.getItem(key) ?? 'null') } catch { return undefined }
}

export function storeParkedCar(key: string, car?: ParkedCar) {
  try {
    if (car) localStorage.setItem(key, JSON.stringify(car))
    else localStorage.removeItem(key)
    return true
  } catch { return false }
}

export function sweepingReminder(start: string, end: string, now = Date.now()) {
  const first = Date.parse(start)
  const last = Date.parse(end)
  if (!Number.isFinite(first) || !Number.isFinite(last) || first <= now || last <= first) return undefined
  const stamp = (ms: number) => new Date(ms).toISOString().split('.')[0].replace(/[-:]/g, '') + 'Z'
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CurbOS//Parking//EN', 'BEGIN:VEVENT',
    'UID:sweep-' + first + '@curbos.local', 'DTSTAMP:' + stamp(now), 'DTSTART:' + stamp(first), 'DTEND:' + stamp(last),
    'SUMMARY:Check posted street sweeping signs', 'BEGIN:VALARM', 'ACTION:DISPLAY',
    'DESCRIPTION:Check posted signs near your parked car', 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
}
