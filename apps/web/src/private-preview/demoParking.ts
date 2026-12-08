import type { Meter } from './meterClient'
import type { Place, OSMCandidate } from './searchClient'

const asOf = Date.parse('2026-12-07T17:00:00Z')
export const demoReportTime = new Date(asOf).toISOString()

const reports = [
  [[-0.00246, 0.00125], 'VACANT', 2],
  [[-0.00147, 0.00112], 'OCCUPIED', 4],
  [[-0.00148, -0.00045], 'VACANT', 18],
  [[0.00002, 0.00143], 'VACANT', 70],
  [[0.00117, -0.00021], 'OCCUPIED', 280],
  [[0.00188, 0.00124], 'VACANT', 1680],
] as const

export const demoMeters: Meter[] = reports.map(([point, reported, age], index) => ({
  point, reported, id: 'demo-report-' + index, status: age < 5 ? reported : 'STALE',
  observedAt: new Date(asOf - age * 60_000).toISOString(),
  blockface: ['Demo Oak Avenue', 'Demo Cedar Walk', 'Demo Cedar Walk', 'Demo Maple Street', 'Demo Birch Way', 'Demo Birch Way'][index],
  meterType: '', rateType: '', rateRange: '', timeLimit: '',
}))

export const demoCurbs: OSMCandidate[] = [
  { kind: 'OSM_CURB', id: 'demo-curb-blue', osm: { ref: 'demo-curb-1', street: 'Demo Oak Avenue', side: 'LEFT',
    geometry: { type: 'LineString', coordinates: [[-0.0025, -0.0012], [-0.0025, 0.00055]] }, tags: {} } },
  { kind: 'OSM_CURB', id: 'demo-curb-sweeping', osm: { ref: 'demo-curb-2', street: 'Demo Maple Street', side: 'RIGHT',
    geometry: { type: 'LineString', coordinates: [[-0.00052, 0.0014], [0.00155, 0.0014]] }, tags: {} },
  sweeping: { source: 'SYNTHETIC', condition: 'Tuesday, 8–10 AM' } },
]

export const demoFacilities: OSMCandidate[] = [
  { kind: 'PARKING_FACILITY', id: 'demo-garage', osm: { ref: 'demo-facility-1', street: 'Demo Library Garage',
    point: [-0.00195, -0.00043], access: 'public', tags: {} } },
]

export const demoPlaces: Place[] = [
  { id: 'demo-library', name: 'Demo Library', point: [0, 0.00038] },
  { id: 'demo-coffee', name: 'Demo Coffee', point: [0.0008, -0.00045] },
  { id: 'demo-home', name: 'Demo Home', point: [-0.0012, 0.001] },
].map(({ id, name, point }) => ({ id, name, label: name, kind: 'Place', approximate: false, point: point as [number, number] }))
