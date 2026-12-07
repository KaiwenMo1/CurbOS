import { RouteDetails } from './RouteDetails'
import { localTime } from './losAngelesTime'
import type { Meter, MeterSnapshot } from './meterClient'
import type { CandidateRouting } from './searchClient'

const labels: Record<Meter['status'], string> = {
  VACANT: 'Observed vacant',
  OCCUPIED: 'Observed occupied',
  STALE: 'Stale observation',
  NO_COVERAGE: 'No observed coverage',
  UNKNOWN: 'Occupancy unknown',
}

function timestamp(value?: string) {
  return value ? <time dateTime={value} title={new Date(value).toISOString()}>{localTime(value)}</time> : 'Unknown'
}

export function MeterStatus({ status }: { status: Meter['status'] }) {
  return <span className={'meter-state meter-state--' + status.toLowerCase()}>{labels[status]}</span>
}

export function MeterPanel({ meter, view, routing, estimate, canRoute, pending, close }: {
  meter: Meter
  view: MeterSnapshot
  routing?: CandidateRouting
  estimate?: CandidateRouting
  canRoute: boolean
  pending: boolean
  close(): void
}) {
  const details = routing ?? estimate
  return <section className="meter-detail" aria-label="Selected meter">
    <header>
      <div><p>{meter.blockface || 'Metered space'}</p><h2>Space {meter.id}</h2></div>
      <button type="button" className="search-secondary" onClick={close}>Close</button>
    </header>
    <p><MeterStatus status={meter.status} /></p>
    <dl>
      <dt>Observed</dt><dd>{timestamp(meter.observedAt)}</dd>
      <dt>Freshness limit</dt><dd>{Math.round(view.freshSeconds / 60 * 10) / 10} min</dd>
      <dt>Inventory rate</dt><dd>{[meter.rateType, meter.rateRange].filter(Boolean).join(' · ') || 'Unknown'}</dd>
      <dt>Inventory time limit</dt><dd>{meter.timeLimit || 'Unknown'}</dd>
      <dt>Legal eligibility</dt><dd>UNKNOWN</dd>
    </dl>
    <p>Sensor observations describe this SpaceID. Check posted rules and current availability on arrival.</p>
    {details ? <RouteDetails estimate={details} path={routing} waiting={canRoute && pending}
      failed={canRoute && !pending && !routing} anchorLabel="Source-reported meter point" /> :
      canRoute ? <p role="status">{pending ? 'Loading selected meter routes…' : 'Meter routes unavailable.'}</p> :
        <p>Run a destination search to compare routes to this space.</p>}
    <details>
      <summary>Meter source evidence</summary>
      <p>{view.evidenceKind === 'SYNTHETIC' ? 'Synthetic test fixture' : 'LADOT Parking Meters Division · LA Express Park'}</p>
      <p>Source position is unverified. No CDS Zone association.</p>
      <p>Ingested {timestamp(meter.ingestedAt)} · Inventory as of {timestamp(view.inventoryAsOf)}</p>
      <p>Last reported state {meter.reported || 'Unknown'}</p>
      <code>{view.inventorySHA256}</code>
    </details>
  </section>
}
