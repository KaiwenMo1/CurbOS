import { observationAge, reportedMeterState } from './meterEvidence'
import { mappedFee, overListedStay, sourceFee } from './parkingOptions'
import type { Meter } from './meterClient'
import type { ReactNode } from 'react'
import { rankModes, type Candidate, type CandidateRank, type RankPolicy, type CandidateRouting, type OSMCandidate, type SweepingInfo } from './searchClient'

const criterionLabels: Record<RankPolicy['criterion'], string> = {
  WEIGHTED_MINUTES: 'weighted minutes',
  WALK_MINUTES: 'walking minutes',
  WALK_METERS: 'walking distance',
  DRIVE_MINUTES: 'driving minutes',
  GEOGRAPHY_METERS: 'geographic distance',
}

export function RankingContext({ policy }: { policy: RankPolicy }) {
  if (policy.criterion === 'WEIGHTED_MINUTES') {
    return <p><strong>Balanced</strong> · {policy.drivePct}% drive, {policy.walkPct}% walk. Lower weighted minutes rank higher within each evidence group.</p>
  }
  if (policy.criterion === 'WALK_MINUTES') {
    return <p><strong>{rankModes[policy.mode]}</strong> · No origin. Ranked by walking time within each evidence group.</p>
  }
  return <p><strong>{rankModes[policy.mode]}</strong> · Ranked by {criterionLabels[policy.criterion]} within each evidence group.</p>
}

function rankExplanation(rank: CandidateRank, policy: RankPolicy) {
  if (rank.value === undefined) {
    const missing = rank.missing?.map((metric) => criterionLabels[metric]).join(' and ')
    return missing ? 'Unranked · Missing ' + missing : 'Unranked'
  }
  const meters = policy.criterion === 'WALK_METERS' || policy.criterion === 'GEOGRAPHY_METERS'
  const value = meters
    ? rank.value.toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' m'
    : rank.value.toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' min'
  return '#' + rank.position + ' in group · ' + value + (policy.criterion === 'WEIGHTED_MINUTES' ? ' weighted' : '')
}

export function RankingDiagnostics({ candidates, policy }: { candidates: Candidate[]; policy: RankPolicy }) {
  return <ul>{candidates.map((candidate) => <li key={candidate.id}>
    {candidate.kind === 'METER_SPACE' ? candidate.meter.id : candidate.kind === 'CURB_SEGMENT' ? candidate.street : candidate.osm.ref} · {candidate.group} · {rankExplanation(candidate.rank, policy)}
  </li>)}</ul>
}

const sweepDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })
const sweepTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })

export function ParkingCard({ meter, street, osm, sweeping, permitDistrict, permitDistrictSourceAsOf, asOf, historical = false, streetLead, routing, distance, action, selected, onAction, onDetails, stayConflict }: {
  meter?: Meter
  street?: string
  osm?: OSMCandidate['osm']
  sweeping?: SweepingInfo
  permitDistrict?: string
  permitDistrictSourceAsOf?: string
  asOf?: string
  historical?: boolean
  streetLead?: boolean
  routing?: CandidateRouting
  distance?: number
  action?: string
  selected?: boolean
  stayConflict?: boolean
  onAction?(): void
  onDetails?(): void
}) {
  const reported = meter && reportedMeterState(meter)
  const knownReport = reported === 'VACANT' || reported === 'OCCUPIED'
  const age = asOf ? observationAge(meter?.observedAt, asOf) : undefined
  const past = historical || meter?.status === 'STALE'
  const fresh = !past && meter?.status === 'VACANT'
  const occupied = !past && meter?.status === 'OCCUPIED'
  const label = streetLead ? 'Unverified street lead · Parking unknown' : !meter ? osm?.point ? 'Mapped facility · Entrance unverified' : osm ? 'Mapped curb · ' + osm.side?.toLowerCase() + ' side' : 'Curb segment' : fresh ? 'Reported vacant' : occupied ? 'Reported occupied' :
    knownReport && past ? 'Last report: ' + reported.toLowerCase() : reported === 'MISSING' ? 'No sensor report' : 'Occupancy unknown'
  const address = meter?.blockface || osm?.street || street || 'Metered space'
  const walk = routing?.walking
  const drive = routing?.driving
  const mins = (seconds: number) => Math.ceil(seconds / 60) + ' min'
  const fee = osm && mappedFee(osm)
  const maximum = osm && (osm.maxStay || osm.tags.maxstay)
  return <article className={'parking-card' + (selected ? ' parking-card--selected' : '')}>
    <h3>{address}</h3>
    {osm?.point && (osm.tags['addr:street'] || osm.tags.operator) && <p className="parking-attributes">
      {[[osm.tags['addr:housenumber'], osm.tags['addr:street']].filter(Boolean).join(' '), osm.tags.operator].filter(Boolean).join(' · ')}
    </p>}
    <p className={'parking-state' + (fresh ? ' parking-state--fresh' : knownReport && past ? ' parking-state--last' : '')}>
      {label}{age && <> · <time dateTime={meter?.observedAt}>{age} ago</time></>}
    </p>
    {(walk?.seconds !== undefined || walk?.meters !== undefined || distance !== undefined || drive?.seconds !== undefined) &&
      <p className="parking-attributes">
        {walk?.seconds !== undefined ? `Walk ${mins(walk.seconds)}` :
          walk?.meters !== undefined ? `Walk ${Math.round(walk.meters)} m` :
            distance !== undefined ? `${Math.round(distance)} m away` : ''}
        {drive?.seconds !== undefined && <span>Drive {mins(drive.seconds)}</span>}
      </p>}
    {osm && (fee || maximum || osm.access || osm.tags.access || osm.tags.charge || osm.tags.opening_hours) && <p className="parking-attributes">
      {[fee === 'no' ? 'OSM lists no fee' : fee === 'yes' ? 'OSM lists a fee' : '',
        maximum && `Max ${maximum} listed`, osm.tags.charge && `Charge ${osm.tags.charge}`,
        osm.tags.opening_hours && `Hours ${osm.tags.opening_hours}`,
        (osm.access || osm.tags.access) && `Access ${osm.access || osm.tags.access}`].filter(Boolean).join(' · ')}
    </p>}
    {(meter?.rateRange || meter?.timeLimit) && <p className="parking-attributes">
      {[meter.rateRange, meter.timeLimit].filter(Boolean).join(' · ')} <span>Source listed</span>
    </p>}
    {stayConflict && <p className="parking-attributes sweeping-warning">Planned stay exceeds the listed maximum.</p>}
    {sweeping && <p className="parking-attributes sweeping-warning">
      {sweeping.overlapsStay && <strong>Planned stay may overlap sweeping. </strong>}
      {sweeping.nextStart && sweeping.nextEnd ? <>
        Next sweeping · <time dateTime={sweeping.nextStart}>{sweepDate.format(new Date(sweeping.nextStart))}</time>–
        <time dateTime={sweeping.nextEnd}>{sweepTime.format(new Date(sweeping.nextEnd))}</time>
      </> : sweeping.source === 'SYNTHETIC' && sweeping.condition ? `Sweeping · ${sweeping.condition}` : 'Sweeping listed · Time unverified'}
      {' · '}{sweeping.source === 'OSM' ? 'OSM · Check signs' : 'Synthetic'}
    </p>}
    {permitDistrict && <p className="parking-attributes">
      Permit restrictions may apply · {permitDistrict}{permitDistrictSourceAsOf && ` (${permitDistrictSourceAsOf.slice(0, 4)} source)`}
    </p>}
    {(action || onDetails) && <div className="parking-card-actions">
      {action && <button type="button" onClick={onAction} aria-label={action + ' · ' + address}>{action}</button>}
      {onDetails && <button type="button" onClick={onDetails}>Details</button>}
    </div>}
  </article>
}

export function GroupedParkingCards<T extends { id: string }>({ items, address, render, limit }: {
  items: T[]; address(item: T): string | undefined; render(item: T): ReactNode; limit?: number
}) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const name = address(item)?.trim().replace(/\s+/g, ' ').toLowerCase()
    const key = name ? `meter:${name}` : `candidate:${item.id}`
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return [...groups.values()].slice(0, limit ?? groups.size).map(([first, ...rest]) => <div key={first.id}>
    {render(first)}
    {!!rest.length && <details className="grouped-meters"><summary>{rest.length} more {rest.length === 1 ? 'meter' : 'meters'} at this address</summary>
      {rest.map(render)}</details>}
  </div>)
}

export function RankedCandidates({ candidates, asOf, historical, routeAvailable, selected, permitDistrictSourceAsOf, stay, onSelect }: {
  candidates: Candidate[]
  asOf?: string
  historical: boolean
  routeAvailable: boolean
  selected: string
  permitDistrictSourceAsOf?: string
  stay?: number
  onSelect(id: string): void
}) {
  return <div className="browse-results">{['POTENTIAL_DISCOVERY', 'INCOMPLETE_DISCOVERY'].flatMap((group) => {
    const compatible = candidates.filter((candidate) => candidate.group === group)
    const ordered = historical ? compatible : [
      ...compatible.filter(({ occupancy }) => occupancy === 'VACANT'),
      ...compatible.filter(({ occupancy, rank }) => occupancy !== 'VACANT' && rank.position !== undefined),
      ...compatible.filter(({ occupancy, rank }) => occupancy !== 'VACANT' && rank.position === undefined),
    ]
    return <GroupedParkingCards key={group} items={ordered} address={(candidate) => candidate.kind === 'METER_SPACE' ? candidate.meter.blockface : undefined}
      render={(candidate) => <ParkingCard key={candidate.id} asOf={asOf} historical={historical}
      streetLead={candidate.kind === 'RESIDENTIAL_LEAD'}
      meter={candidate.kind === 'METER_SPACE' ? candidate.meter : undefined}
      street={candidate.kind === 'CURB_SEGMENT' ? candidate.street : undefined}
      osm={'osm' in candidate ? candidate.osm : undefined} distance={candidate.distanceMeters}
      sweeping={candidate.sweeping} permitDistrict={candidate.permitDistrict} permitDistrictSourceAsOf={permitDistrictSourceAsOf}
      stayConflict={overListedStay(candidate, stay)}
      routing={candidate.routing} selected={candidate.id === selected}
      action={routeAvailable ? candidate.kind === 'PARKING_FACILITY' ? 'Route to map point' : 'Route' : 'Show on map'}
      onAction={() => onSelect(candidate.id)} />} />
  })}</div>
}

export function ParkingPlan({ candidates, journey, stay, onSelect }: {
  candidates: Candidate[]
  journey: 'home' | 'out'
  stay?: number
  onSelect(id: string): void
}) {
  const streets = candidates.filter((candidate) => candidate.kind !== 'PARKING_FACILITY' && candidate.kind !== 'RESIDENTIAL_LEAD' &&
    (candidate.kind !== 'METER_SPACE' || candidate.meter.status !== 'OCCUPIED') &&
    (!('osm' in candidate) || !candidate.osm.access || ['yes', 'public', 'permissive'].includes(candidate.osm.access)))
  const conflicts = (candidate: Candidate) => candidate.sweeping?.overlapsStay || overListedStay(candidate, stay)
  const withoutConflict = streets.filter((candidate) => !conflicts(candidate))
  const preferred = withoutConflict.length ? withoutConflict : streets
  const lowestCost = preferred.find((candidate) => candidate.kind === 'OSM_CURB' && candidate.osm.fee === 'no' && !candidate.osm.maxStay)
  const residential = preferred.find((candidate) => candidate.kind === 'OSM_CURB' && candidate.osm.tags.highway === 'residential')
  const primary = (journey === 'home' ? lowestCost ?? residential : preferred.find(({ occupancy }) => occupancy === 'VACANT')) ?? preferred[0]
  const name = (candidate: Candidate) => 'osm' in candidate ? candidate.osm.street :
    candidate.kind === 'CURB_SEGMENT' ? candidate.street : candidate.meter.blockface || 'Metered space'
  const isBackup = (candidate: Candidate) => primary && candidate.id !== primary.id && name(candidate) !== name(primary)
  const backup = withoutConflict.find(isBackup) ?? streets.find(isBackup)
  const facilities = candidates.filter((candidate) => {
    if (candidate.kind !== 'PARKING_FACILITY') return false
    const { access, tags } = candidate.osm
    const admitted = ['yes', 'public', 'permissive']
    const vehicleAccess = tags.motorcar ?? tags.motor_vehicle ?? tags.vehicle
    return admitted.includes(access || tags.access) &&
      (!vehicleAccess || admitted.includes(vehicleAccess)) &&
      !['access:conditional', 'vehicle:conditional', 'motor_vehicle:conditional', 'motorcar:conditional'].some((key) => tags[key])
  })
  const facility = facilities.find((candidate) => !conflicts(candidate)) ?? facilities[0]
  const reason = (candidate: Candidate) => {
    if (candidate.sweeping?.overlapsStay) return 'Sweeping overlap'
    if (overListedStay(candidate, stay)) return 'Exceeds listed maximum'
    if (candidate.kind === 'METER_SPACE' && candidate.meter.status === 'VACANT') return 'Fresh vacancy report'
    if (sourceFee(candidate) === 'no') return 'Source lists no fee'
    if (candidate.kind === 'PARKING_FACILITY') return 'Source lists public access'
    if (candidate.kind === 'OSM_CURB' && candidate.osm.tags.highway === 'residential') return 'Mapped residential curb'
    const walk = candidate.routing?.walking.seconds
    return walk !== undefined ? `${Math.max(1, Math.ceil(walk / 60))} min walk estimate` : 'Nearby street option'
  }
  if (!primary && !facility) return null
  return <section className="parking-plan" aria-label="Parking plan">
    <h3>Parking plan</h3>
    {([[primary?.occupancy === 'VACANT' ? 'Start here' : 'Try first', primary],
      [backup?.occupancy === 'VACANT' ? 'Backup' : 'Also try', backup], ['Facility', facility]] as const).map(([label, candidate]) => candidate &&
      <button key={candidate.id} type="button" onClick={() => onSelect(candidate.id)}><span>{label}</span> {name(candidate)}
        <small>{reason(candidate)}</small></button>)}
  </section>
}
