export const regulationColors = {
  NO_PARKING: { label: 'No parking', color: '#9c399d' },
  NO_STOPPING: { label: 'No stopping', color: '#59288a' },
  NO_STANDING: { label: 'No standing', color: '#3457a1' },
  LOADING: { label: 'Loading', color: '#007d83' },
  FIELD_UNKNOWN: { label: 'Westwood field lead', color: '#484f56' },
} as const

type Category = keyof typeof regulationColors

type RegulationProperties = {
  class: Category
  group: 'SOURCE_ONLY' | 'UNRESOLVED' | 'FIELD_UNKNOWN'
  categories?: Category[]
  street?: string
  side?: string
  qa?: string
  qaReasons?: string[]
  policyIds?: string[]
  imageryYear?: number
}

export type RegulationReview = GeoJSON.FeatureCollection<GeoJSON.LineString | GeoJSON.MultiLineString, RegulationProperties> & {
  visibility: 'PRIVATE_REVIEW'
  sourceAsOf: string
  attribution: string
  policies: Record<string, unknown>
  coverage: Record<'Downtown' | 'Westwood', { mappedZones: number; fieldLeads: number }>
}

export const osmRestrictionColors = {
  NO_STOPPING: regulationColors.NO_STOPPING,
  NO_PARKING: regulationColors.NO_PARKING,
  NO_STANDING: regulationColors.NO_STANDING,
  LOADING: regulationColors.LOADING,
  FIRE_LANE: { label: 'Fire lane', color: '#923f22' },
  PRIVATE: { label: 'Private access', color: '#5d5b61' },
} as const

export type OSMRestriction = {
  ref: string
  street: string
  side: 'LEFT' | 'RIGHT' | 'UNSPECIFIED'
  geometry: GeoJSON.LineString
  categories: (keyof typeof osmRestrictionColors)[]
  conditional: boolean
  tags: Record<string, string>
}

export function osmRestrictionKey(row: Pick<OSMRestriction, 'ref' | 'side'>) {
  return 'osm-rule:' + row.ref + ':' + row.side
}
