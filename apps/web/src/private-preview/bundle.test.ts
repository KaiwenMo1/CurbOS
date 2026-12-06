import { describe, expect, it } from 'vitest'
import { maxBundleBytes, parseBundle, readBundle } from './bundle'

const reasons = ['SOURCE_CRS_UNDECLARED']
const a = {
  role: 'zones', sha256: 'a'.repeat(64), sourceAsOf: '2026-01-01T00:00:00Z', reference: 'Synthetic',
}
const zone = {
  type: 'Feature', id: '00000000-0000-4000-8000-000000000001',
  geometry: { type: 'LineString', coordinates: [[0, 0], [0.001, 0]] },
  properties: {
    street: 'Synthetic Street', side: 'LEFT', roadReference: null, sourceIndex: 0,
    policyIds: ['00000000-0000-4000-8000-000000000002'],
    policyStatus: 'COMPLETE', qa: 'ACCEPTED', originalQA: 'REVIEW_REQUIRED', reasons: [], originalReasons: reasons,
  },
}
const fixture = {
  type: 'FeatureCollection',
  metadata: {
    version: 1, kind: 'SYNTHETIC_FIXTURE', publisher: 'Synthetic', title: 'Synthetic corridor',
    attribution: 'Synthetic fixture', displayCrs: 'CRS84_CONDITIONAL', crsEvidence: 'Synthetic coordinates',
    qaReportSha256: 'b'.repeat(64), artifacts: [a, { ...a, role: 'policies' }],
  },
  features: [zone],
}

describe('private preview bundles', () => {
  it('keeps the source coordinates and original QA separate from conditional QA', () => {
    const parsed = parseBundle(fixture)
    expect(parsed.bounds).toEqual([0, 0, 0.001, 0])
    expect(parsed.features[0]).toEqual(zone)
  })

  it('limits size before reading file bytes', async () => {
    await expect(readBundle(new File([new Uint8Array(maxBundleBytes + 1)], 'synthetic.json')))
      .rejects.toThrow('256 KiB')
  })

  it('rejects extra executable or publication fields, duplicate IDs and invalid provenance', () => {
    expect(() => parseBundle({ ...fixture, style: 'https://synthetic.invalid' })).toThrow()
    expect(() => parseBundle({ ...fixture, features: [zone, zone] })).toThrow('Zone IDs must be unique')
    expect(() => parseBundle({ ...fixture, metadata: { ...fixture.metadata, artifacts: [a, a] } })).toThrow()
    const invalid = { ...a, sourceAsOf: '2026-02-30T00:00:00Z' }
    expect(() => parseBundle({ ...fixture, metadata: { ...fixture.metadata, artifacts: [invalid, { ...a, role: 'policies' }] } })).toThrow()
  })

  it.each([
    [[0, 0], [Infinity, 0]],
    [[0, 0], [0, 86]],
    [[0, 0], [0, 0]],
    [[0, 0], [0.251, 0]],
  ])('rejects an invalid or excessively broad corridor', (...coordinates) => {
    expect(() => parseBundle({ ...fixture, features: [{ ...zone, geometry: { ...zone.geometry, coordinates } }] })).toThrow()
  })

  it('fails closed on an inconsistent conditional QA disposition', () => {
    expect(() => parseBundle({ ...fixture, features: [{
      ...zone, properties: { ...zone.properties, policyStatus: 'INCOMPLETE' },
    }] })).toThrow()
  })
})
