import type { CandidateRouting, RoutingLeg } from './searchClient'
import { localTime } from './losAngelesTime'

function travelDuration(seconds: number) {
  return seconds === 0 ? '0 min' : `${Math.ceil(seconds / 60)} min`
}

function travelDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`
}

export function CandidateTravelSummary({ routing }: { routing?: CandidateRouting }) {
  const drive = routing?.driving
  const walk = routing?.walking
  return <span className="candidate-travel">
    <span>Drive <strong>{travelEstimate(drive) ?? 'UNKNOWN'}</strong></span>
    <span>Walk <strong>{travelEstimate(walk) ?? 'UNKNOWN'}</strong></span>
    {(routing?.estimatedParkingAt || routing?.estimatedParkingEnd) && <span className="candidate-stay">
      {routing.estimatedParkingAt && <>{drive?.reason === 'ORIGIN_REQUIRED' ? 'Intended arrival' : 'Estimated arrival'} {time(routing.estimatedParkingAt)}</>}
      {routing.estimatedParkingEnd && <> · End {time(routing.estimatedParkingEnd)}</>}
    </span>}
  </span>
}

function travelEstimate(leg?: RoutingLeg) {
  if (leg?.seconds === undefined || leg.meters === undefined) return undefined
  return travelDuration(leg.seconds) + ' · ' + travelDistance(leg.meters)
}

function explanation(reason?: string) {
  switch (reason) {
    case 'ORIGIN_REQUIRED': return 'Add an origin for a driving estimate.'
    case 'NO_SNAP_WITHIN_LIMIT': return 'No routing-network point passed the 35 m snap limit.'
    case 'UNREACHABLE': return 'The local graph returned no path.'
    case 'ROUTING_DEADLINE': return 'The local graph timed out.'
    default: return 'The local graph could not supply this leg.'
  }
}

function time(value?: string) {
  return value ? <time dateTime={value} title={new Date(value).toISOString()}>{localTime(value)}</time> : 'UNKNOWN'
}

function point(p: readonly [number, number]) {
  return p.map((value) => value.toFixed(6)).join(', ')
}

function LegDetail({ leg, drive }: { leg: RoutingLeg; drive: boolean }) {
  return <>
    <dt>{drive ? 'Driving' : 'Walking'}</dt>
    <dd>{travelEstimate(leg) ?? `UNKNOWN. ${explanation(leg.reason)}`}</dd>
  </>
}

function SnapDetail({ leg, drive }: { leg: RoutingLeg; drive: boolean }) {
  const candidate = drive ? leg.to : leg.from
  const other = drive ? leg.from : leg.to
  return <>
    {candidate && <>
      <dt>{drive ? 'Driving snap at curb' : 'Walking snap at curb'}</dt>
      <dd>{point(candidate.point)} · {candidate.meters.toFixed(1)} m from anchor</dd>
    </>}
    {other && <>
      <dt>{drive ? 'Origin snap' : 'Destination snap'}</dt>
      <dd>{point(other.point)} · {other.meters.toFixed(1)} m</dd>
    </>}
  </>
}

export function RouteDetails({ estimate, path, waiting, failed, anchorLabel = "Source line midpoint" }: {
  estimate: CandidateRouting
  path?: CandidateRouting
  waiting: boolean
  failed: boolean
  anchorLabel?: string
}) {
  return <section className="route-details" aria-label="Routing details">
    <h3>Static routing estimates</h3>
    <p>Physical curb access is unverified.</p>
    {waiting && <p role="status">Loading selected route lines…</p>}
    {failed && <p role="status">Selected route lines are unavailable.</p>}
    <dl>
      <LegDetail leg={estimate.driving} drive />
      <LegDetail leg={estimate.walking} drive={false} />
      <dt>{estimate.driving.reason === 'ORIGIN_REQUIRED' ? 'Intended curb arrival' : 'Estimated curb arrival'}</dt><dd>{time(estimate.estimatedParkingAt)}</dd>
      {estimate.estimatedParkingEnd && <><dt>Planned parking ends</dt><dd>{time(estimate.estimatedParkingEnd)}</dd></>}
    </dl>
    {path && <p>{path.driving.geometry ? 'Driving route drawn. ' : `Driving geometry UNKNOWN. ${explanation(path.driving.reason)} `}
      {path.walking.geometry ? 'Walking route drawn.' : `Walking geometry UNKNOWN. ${explanation(path.walking.reason)}`}</p>}
    <details>
      <summary>Routing anchor and snaps</summary>
      <dl>
        <dt>{anchorLabel}</dt><dd>{point(estimate.anchor)}</dd>
        <SnapDetail leg={estimate.driving} drive />
        <SnapDetail leg={estimate.walking} drive={false} />
      </dl>
    </details>
  </section>
}
