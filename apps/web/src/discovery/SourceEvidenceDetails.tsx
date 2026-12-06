import type { ReactNode } from 'react'

export function SourceEvidenceDetails({ id, publisher, sourceAsOf, side, roadReference, policyStatus, policyIds, qaCodes, children }: {
  id: string
  publisher: string
  sourceAsOf: string | null
  side: string
  roadReference: string | null
  policyStatus: string
  policyIds: string[]
  qaCodes: string[]
  children?: ReactNode
}) {
  return <>
    <dl>
      <dt>Publisher</dt><dd>{publisher}</dd>
      <dt>Source Zone ID</dt><dd>{id}</dd>
      <dt>Source as of</dt><dd>{sourceAsOf ?? 'Unknown'}</dd>
      <dt>Geometry provenance</dt><dd>SOURCE_REPORTED</dd>
      <dt>Curb placement</dt><dd>UNVERIFIED</dd>
      <dt>Street side</dt><dd>{side}</dd>
      <dt>Road reference</dt><dd>{roadReference ?? 'Unknown'}</dd>
      <dt>Policy reference status</dt><dd>{policyStatus}</dd>
      <dt>Parking legality</dt><dd>UNKNOWN</dd>
      <dt>Occupancy</dt><dd>UNKNOWN</dd>
      <dt>Availability</dt><dd>UNKNOWN</dd>
      {children}
    </dl>
    {policyIds.length > 0 && <>
      <h4>Source Policy references</h4>
      <ul>{policyIds.map((policy, index) => <li key={`${policy}:${index}`}>{policy}</li>)}</ul>
    </>}
    {qaCodes.length > 0 && <>
      <h4>Source evidence warnings</h4>
      <ul>{qaCodes.map((code) => <li key={code}>{code}</li>)}</ul>
    </>}
  </>
}
