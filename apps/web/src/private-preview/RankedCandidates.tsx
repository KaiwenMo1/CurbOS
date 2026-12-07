import { CandidateTravelSummary } from './RouteDetails'
import { MeterReport, MeterStatus } from './MeterPanel'
import { rankModes, type Candidate, type CandidateRank, type RankPolicy } from './searchClient'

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

export function RankedCandidates({ candidates, policy, selected, lastReported = false, onSelect }: {
  candidates: Candidate[]
  policy: RankPolicy
  selected: string
  lastReported?: boolean
  onSelect(id: string): void
}) {
  const groups = [
    { key: 'POTENTIAL_DISCOVERY', title: 'Potential Discovery' },
    { key: 'INCOMPLETE_DISCOVERY', title: 'Unverified Discovery · Incomplete evidence' },
  ]
  return groups.map(({ key, title }) => {
    const group = candidates.filter((candidate) => candidate.group === key)
    const vacant = lastReported ? [] : group.filter(({ occupancy }) => occupancy === 'VACANT')
    const ranked = group.filter(({ occupancy, rank }) => (lastReported || occupancy !== 'VACANT') && rank.position !== undefined)
    const incomplete = group.filter(({ occupancy, rank }) => (lastReported || occupancy !== 'VACANT') && rank.position === undefined)
    if (!group.length) return null
    return <section className="candidate-group" key={key} aria-label={title}>
      <h3>{title}</h3>
      {!!vacant.length && <>
        <h4>Recently reported vacant</h4>
        <CandidateList list={vacant} policy={policy} selected={selected} lastReported={lastReported} onSelect={onSelect} />
      </>}
      {!!ranked.length && <CandidateList list={ranked} policy={policy} selected={selected} lastReported={lastReported} onSelect={onSelect} />}
      {!!incomplete.length && <>
        <h4>Incomplete ranking</h4>
        <CandidateList list={incomplete} policy={policy} selected={selected} lastReported={lastReported} onSelect={onSelect} />
      </>}
    </section>
  })
}

function CandidateList({ list, policy, selected, lastReported, onSelect }: {
  list: Candidate[]
  policy: RankPolicy
  selected: string
  lastReported: boolean
  onSelect(id: string): void
}) {
  return <ul className="search-candidates">
    {list.map((candidate) => <li key={candidate.id}>
      <button type="button" className="candidate-card" aria-pressed={candidate.id === selected} onClick={() => onSelect(candidate.id)}>
        <span className="candidate-title">
          <strong>{candidate.kind === 'METER_SPACE'
            ? (candidate.meter.blockface || 'Metered space') + ' · ' + candidate.meter.id : candidate.street}</strong>
          <span>{Math.round(candidate.distanceMeters).toLocaleString()} m to {candidate.kind === 'METER_SPACE' ? 'meter point' : 'source line'}</span>
        </span>
        {candidate.kind === 'METER_SPACE' ?
          (lastReported ? <MeterReport meter={candidate.meter} /> : <MeterStatus status={candidate.occupancy} />) :
          <span>CDS curb segment</span>}
        <span className="candidate-order">{rankExplanation(candidate.rank, policy)}</span>
        <CandidateTravelSummary routing={candidate.routing} />
        <span className="candidate-legal">Legal eligibility {candidate.legalEligibility}</span>
      </button>
    </li>)}
  </ul>
}
