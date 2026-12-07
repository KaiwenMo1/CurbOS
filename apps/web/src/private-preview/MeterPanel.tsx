import { RouteDetails } from './RouteDetails'
import { localTime } from './losAngelesTime'
import type { Meter, MeterSnapshot } from './meterClient'
import { reportedMeterState } from './meterEvidence'
import type { CandidateRouting } from './searchClient'

const labels: Record<Meter['status'], string> = {
  VACANT: 'Fresh sensor-reported vacancy',
  OCCUPIED: 'Fresh sensor-reported occupancy',
  STALE: 'Stale observation',
  NO_COVERAGE: 'No matching sensor observation',
  UNKNOWN: 'Occupancy unknown',
}

function timestamp(value?: string) {
  return value ? <time dateTime={value} title={new Date(value).toISOString()}>{localTime(value)}</time> : 'Unknown'
}

export function MeterStatus({ status }: { status: Meter['status'] }) {
  return <span className={'meter-state meter-state--' + status.toLowerCase()}>{labels[status]}</span>
}

export function MeterReport({ meter }: { meter: Meter }) {
  const state = reportedMeterState(meter)
  return <span className="meter-state">{state === 'MISSING' ? 'No matching sensor observation' : 'Last report: ' + state.toLowerCase()}</span>
}

function observationAge(observedAt: string | undefined, asOf: string) {
  if (!observedAt) return undefined
  const minutes = Math.floor((Date.parse(asOf) - Date.parse(observedAt)) / 60_000)
  if (!Number.isFinite(minutes) || minutes < 0) return undefined
  if (minutes === 0) return 'Under 1 min'
  if (minutes < 60) return minutes + ' min'
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? hours + ' h ' + (minutes % 60) + ' min' : Math.floor(hours / 24) + ' d ' + (hours % 24) + ' h'
}

export function ProviderStatus({ provider }: Pick<MeterSnapshot, 'provider'>) {
  const status = provider?.status ?? 'WAITING'
  const labels = {
    WAITING: 'Waiting for the first LADOT feed check.',
    REACHABLE: 'LADOT feed reachable.',
    PROVIDER_UNAVAILABLE: 'LADOT feed unavailable at the last check.',
    IMPORT_UNAVAILABLE: 'The local LADOT data import failed.',
    CHECK_DELAYED: 'LADOT feed check delayed.',
  }
  return <p role="status" className="search-map-caption">
    {labels[status]} {provider?.checkedAt && <>Checked {timestamp(provider.checkedAt)}.</>}
    {status !== 'REACHABLE' && provider?.lastSuccessAt && <> Last successful poll {timestamp(provider.lastSuccessAt)}.</>}
  </p>
}

export function MeterPanel({ meter, view, routing, estimate, canRoute, pending, lastReported, close }: {
  meter: Meter
  view: MeterSnapshot
  routing?: CandidateRouting
  estimate?: CandidateRouting
  canRoute: boolean
  pending: boolean
  lastReported: boolean
  close(): void
}) {
  const details = routing ?? estimate
  const age = observationAge(meter.observedAt, view.asOf)
  return <section className="meter-detail" aria-label="Selected meter">
    <header>
      <div><p>{meter.blockface || 'Metered space'}</p><h2>Space {meter.id}</h2></div>
      <button type="button" className="search-secondary" onClick={close}>Close</button>
    </header>
    <p>{lastReported ? <MeterReport meter={meter} /> : <MeterStatus status={meter.status} />}</p>
    {lastReported && <p>This view shows historical sensor reports. Current occupancy may have changed.</p>}
    <dl>
      <dt>Observed</dt><dd>{timestamp(meter.observedAt)}</dd>
      {age && <><dt>Age at last refresh</dt><dd>{age}</dd></>}
      <dt>Freshness limit</dt><dd>{Math.round(view.freshSeconds / 60 * 10) / 10} min</dd>
      <dt>Source-reported rate</dt><dd>{[meter.rateType, meter.rateRange].filter(Boolean).join(' · ') || 'Unknown'}</dd>
      <dt>Source-reported time limit</dt><dd>{meter.timeLimit || 'Unknown'}</dd>
      <dt>Charging hours</dt><dd>Unknown charging schedule</dd>
      <dt>Legal eligibility</dt><dd>UNKNOWN</dd>
      <dt>Predicted availability</dt><dd>Unavailable</dd>
    </dl>
    <p>Check posted charging hours, parking rules and availability on arrival.</p>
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
