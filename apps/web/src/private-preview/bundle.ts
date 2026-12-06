import type { Bounds, Zone } from '../discovery/client'

export const maxBundleBytes = 256 * 1024
export const qaStates = {
  ACCEPTED: { label: 'Structurally accepted', color: '#08796b' },
  REVIEW_REQUIRED: { label: 'Incomplete evidence', color: '#996000' },
  EXCLUDED: { label: 'Quarantined', color: '#b03d35' },
} as const

type QA = keyof typeof qaStates
type Role = 'zones' | 'policies' | 'areas'
type Artifact = { role: Role; sha256: string; sourceAsOf: string; reference: string }
type PreviewFeature = Pick<Zone, 'type' | 'id' | 'geometry'> & {
  properties: {
    street: string
    side: string
    roadReference: string | null
    sourceIndex: number
    policyIds: string[]
    policyStatus: 'COMPLETE' | 'INCOMPLETE'
    qa: QA
    originalQA: QA
    reasons: string[]
    originalReasons: string[]
  }
}

type PrivateBundle = {
  metadata: {
    kind: 'REAL_SOURCE' | 'SYNTHETIC_FIXTURE'
    publisher: string
    title: string
    attribution: string
    displayCrs: 'CRS84_CONDITIONAL'
    crsEvidence: string
    qaReportSha256: string
    artifacts: Artifact[]
  }
  features: PreviewFeature[]
  bounds: Bounds
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const digest = /^[0-9a-f]{64}$/
const reasonCode = /^[A-Z][A-Z0-9_]{0,79}$/

function invalid(message: string): never {
  throw new Error(message)
}

function record(value: unknown, keys: string, message: string): Record<string, unknown> {
  const expected = keys.split(' ')
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    Object.keys(value).length !== expected.length || expected.some((key) => !Object.hasOwn(value, key))) {
    invalid(message)
  }
  return value as Record<string, unknown>
}

function text(value: unknown, limit: number, message: string, pattern?: RegExp): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > limit ||
    [...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
    (pattern && !pattern.test(value))) invalid(message)
  return value
}

function oneOf<T extends string>(value: unknown, choices: readonly T[], message: string): T {
  return choices.find((choice) => value === choice) ?? invalid(message)
}

function list<T>(value: unknown, min: number, max: number, parse: (item: unknown) => T, message: string): T[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) invalid(message)
  return value.map(parse)
}

function artifact(value: unknown): Artifact {
  const message = 'Artifact provenance is incomplete or invalid.'
  const a = record(value, 'role sha256 sourceAsOf reference', message)
  const sourceAsOf = text(a.sourceAsOf, 20, message, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
  const clock = new Date(sourceAsOf)
  if (!Number.isFinite(clock.getTime()) || clock.toISOString().replace('.000Z', 'Z') !== sourceAsOf) invalid(message)
  return {
    role: oneOf(a.role, ['zones', 'policies', 'areas'], message),
    sha256: text(a.sha256, 64, message, digest), sourceAsOf,
    reference: text(a.reference, 384, message),
  }
}

function feature(value: unknown): PreviewFeature {
  const message = 'A Zone has invalid geometry, identity or QA metadata.'
  const f = record(value, 'type id geometry properties', message)
  const geometry = record(f.geometry, 'type coordinates', message)
  const p = record(f.properties, 'street side roadReference sourceIndex policyIds policyStatus qa originalQA reasons originalReasons', message)
  if (f.type !== 'Feature' || geometry.type !== 'LineString' ||
    typeof p.sourceIndex !== 'number' || !Number.isSafeInteger(p.sourceIndex) || p.sourceIndex < 0) invalid(message)
  const coordinates = list(geometry.coordinates, 2, 512, (point): [number, number] => {
    if (!Array.isArray(point) || point.length !== 2 ||
      typeof point[0] !== 'number' || !Number.isFinite(point[0]) || Math.abs(point[0]) > 180 ||
      typeof point[1] !== 'number' || !Number.isFinite(point[1]) || Math.abs(point[1]) > 85) invalid(message)
    return [point[0], point[1]]
  }, message)
  if (coordinates.every(([x, y]) => x === coordinates[0][0] && y === coordinates[0][1])) invalid(message)
  const codes = (value: unknown) => list(value, 0, 32, (code) => text(code, 80, message, reasonCode), message)
  const states = ['ACCEPTED', 'REVIEW_REQUIRED', 'EXCLUDED'] as const
  const qa = oneOf(p.qa, states, message)
  const originalQA = oneOf(p.originalQA, states, message)
  const reasons = codes(p.reasons)
  const originalReasons = codes(p.originalReasons)
  if ((qa !== 'ACCEPTED' && !reasons.length) || (originalQA !== 'ACCEPTED' && !originalReasons.length) ||
    (originalQA === 'EXCLUDED' && qa !== 'EXCLUDED') || (p.policyStatus === 'INCOMPLETE' && qa === 'ACCEPTED')) invalid(message)
  return {
    type: 'Feature', id: text(f.id, 36, message, uuid), geometry: { type: 'LineString', coordinates },
    properties: {
      street: text(p.street, 160, message), side: oneOf(p.side, ['LEFT', 'RIGHT', 'UNKNOWN'], message),
      roadReference: p.roadReference === null ? null : text(p.roadReference, 160, message),
      sourceIndex: p.sourceIndex, policyStatus: oneOf(p.policyStatus, ['COMPLETE', 'INCOMPLETE'], message),
      policyIds: list(p.policyIds, 0, 64, (id) => text(id, 36, message, uuid), message),
      qa, originalQA, reasons, originalReasons,
    },
  }
}

export function parseBundle(value: unknown): PrivateBundle {
  const message = 'Choose a version 1 private source-evidence bundle.'
  const root = record(value, 'type metadata features', message)
  const m = record(root.metadata, 'version kind publisher title attribution displayCrs crsEvidence qaReportSha256 artifacts', message)
  if (root.type !== 'FeatureCollection' || m.version !== 1 || m.displayCrs !== 'CRS84_CONDITIONAL') invalid(message)
  const artifacts = list(m.artifacts, 2, 3, artifact, 'Zone and Policy provenance are required.')
  const roles = new Set(artifacts.map(({ role }) => role))
  if (roles.size !== artifacts.length || !roles.has('zones') || !roles.has('policies')) invalid('Artifact roles must be unique and include Zones and Policies.')
  const features = list(root.features, 1, 64, feature, 'The bundle must contain between 1 and 64 Zones.')
  if (new Set(features.map(({ id }) => id)).size !== features.length) invalid('Zone IDs must be unique.')
  const bounds: [number, number, number, number] = [180, 85, -180, -85]
  for (const f of features) for (const [x, y] of f.geometry.coordinates) {
    bounds[0] = Math.min(bounds[0], x)
    bounds[1] = Math.min(bounds[1], y)
    bounds[2] = Math.max(bounds[2], x)
    bounds[3] = Math.max(bounds[3], y)
  }
  if (bounds[2] - bounds[0] > 0.25 || bounds[3] - bounds[1] > 0.25) invalid('The preview is limited to a 0.25° corridor.')
  return {
    metadata: {
      kind: oneOf(m.kind, ['REAL_SOURCE', 'SYNTHETIC_FIXTURE'], message),
      publisher: text(m.publisher, 160, message), title: text(m.title, 160, message),
      attribution: text(m.attribution, 512, message), displayCrs: m.displayCrs,
      crsEvidence: text(m.crsEvidence, 512, message), qaReportSha256: text(m.qaReportSha256, 64, message, digest),
      artifacts,
    },
    bounds, features,
  }
}

export async function readBundle(file: File): Promise<PrivateBundle> {
  if (!file.size || file.size > maxBundleBytes) invalid('Choose a bundle no larger than 256 KiB.')
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
  } catch {
    invalid('The file is not valid UTF-8 JSON.')
  }
  return parseBundle(value)
}
