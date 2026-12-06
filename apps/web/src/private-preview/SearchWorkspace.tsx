import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PrivateEvidenceMap, type MapPoint } from '../MapViewport'
import type { Bounds } from '../discovery/client'
import { TripModePicker, type TripMode } from '../TripModePicker'
import { SourceEvidenceDetails } from '../discovery/SourceEvidenceDetails'
import { qaStates } from './bundle'
import { Preview } from './Preview'
import { CandidateTravelSummary, RouteDetails } from './RouteDetails'
import { findCandidates, loadCandidatePath, loadSummary, type Candidate, type CandidatePath, type SearchInput, type SearchResult, type Summary } from './searchClient'

export function SearchWorkspace() {
  const [inspection, inspect] = useState(false)
  return inspection ? <>
    <div className="preview-navigation"><button onClick={() => inspect(false)}>Back to destination search</button></div>
    <Preview />
  </> : <DestinationSearch inspect={() => inspect(true)} />
}

function DestinationSearch({ inspect }: { inspect(): void }) {
  const [summary, setSummary] = useState<Summary>()
  const [failed, setFailed] = useState(false)
  const [journey, setJourney] = useState<TripMode>('home')
  const [longitude, setLongitude] = useState('')
  const [latitude, setLatitude] = useState('')
  const [stay, setStay] = useState('')
  const [originLongitude, setOriginLongitude] = useState('')
  const [originLatitude, setOriginLatitude] = useState('')
  const [departure, setDeparture] = useState('')
  const [picking, setPicking] = useState<'destination' | 'origin' | null>(null)
  const [submitted, setSubmitted] = useState<SearchInput>()
  const [path, setPath] = useState<CandidatePath>()
  const [pathFailed, setPathFailed] = useState(false)
  const pendingPath = useRef<AbortController | null>(null)
  const [result, setResult] = useState<SearchResult>()
  const [selected, select] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void loadSummary(controller.signal).then((data) => {
      if (!controller.signal.aborted) setSummary(data)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => { controller.abort(); pending.current?.abort(); pendingPath.current?.abort() }
  }, [])

  useEffect(() => {
    if (!submitted || !selected || !result?.routingGraphId) return
    const controller = new AbortController()
    pendingPath.current = controller
    const pin = { candidateId: selected, snapshotSHA256: result.snapshotSHA256, routingGraphId: result.routingGraphId }
    void loadCandidatePath(submitted, pin, controller.signal).then((detail) => {
      if (controller.signal.aborted) return
      if (detail.candidateId !== pin.candidateId || detail.snapshotSHA256 !== pin.snapshotSHA256 ||
        detail.routingGraphId !== pin.routingGraphId) {
        setPathFailed(true)
        return
      }
      setPath(detail)
    }).catch(() => {
      if (!controller.signal.aborted) setPathFailed(true)
    })
    return () => controller.abort()
  }, [result, selected, submitted])

  const destination = useMemo(() => coordinates(longitude, latitude), [longitude, latitude])
  const origin = useMemo(() => coordinates(originLongitude, originLatitude), [originLongitude, originLatitude])
  const features = useMemo(() => (result?.candidates ?? summary?.overview ?? []).map(({ id, geometry, qa }) => ({
    type: 'Feature' as const, id, geometry, color: result ? qaStates[qa].color : '#6a8679',
  })), [result, summary])
  const resultBounds = useMemo<Bounds | undefined>(() => {
    if (!destination || !result?.candidates.length) return undefined
    let [west, south] = destination
    let [east, north] = destination
    const points = [...result.candidates.flatMap((candidate) => candidate.geometry.coordinates),
      ...(path?.routing.driving.geometry ?? []), ...(path?.routing.walking.geometry ?? [])]
    for (const [x, y] of points) {
      west = Math.min(west, x)
      east = Math.max(east, x)
      south = Math.min(south, y)
      north = Math.max(north, y)
    }
    return east - west <= 0.5 ? [west, south, east, north] : undefined
  }, [destination, result, path])
  const selectedCandidate = result?.candidates.find(({ id }) => id === selected)
  const last = result?.steps.at(-1)

  function resetResults() {
    pending.current?.abort()
    pendingPath.current?.abort()
    setPath(undefined)
    setPathFailed(false)
    setSubmitted(undefined)
    setWaiting(false)
    setResult(undefined)
    select('')
    setError('')
  }

  function chooseCandidate(id: string) {
    if (selected === id) return
    pendingPath.current?.abort()
    setPath(undefined)
    setPathFailed(false)
    select(id)
  }

  function pick(point: MapPoint) {
    resetResults()
    if (picking === 'origin') {
      setOriginLongitude(point[0].toFixed(7))
      setOriginLatitude(point[1].toFixed(7))
    } else {
      setLongitude(point[0].toFixed(7))
      setLatitude(point[1].toFixed(7))
    }
    setPicking(null)
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    resetResults()
    const minutes = stay === '' ? undefined : Number(stay)
    const departureMS = departure ? Date.parse(departure + 'Z') : undefined
    if (!destination || ((originLongitude || originLatitude) && !origin) ||
      (departureMS !== undefined && !Number.isFinite(departureMS)) ||
      (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080))) {
      setError('Check the coordinates, UTC departure and planned stay.')
      return
    }
    const controller = new AbortController()
    pending.current = controller
    setPicking(null)
    setWaiting(true)
    try {
      const query = { destination, journey, origin, stayMinutes: minutes,
        departureAt: departureMS === undefined ? undefined : new Date(departureMS).toISOString() }
      const found = await findCandidates(query, controller.signal)
      if (controller.signal.aborted) return
      if (found.snapshotSHA256 !== summary?.snapshotSHA256) throw new Error('The snapshot changed. Reload the search.')
      setSubmitted(query)
      setResult(found)
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Private search is unavailable.')
    } finally {
      if (!controller.signal.aborted) setWaiting(false)
    }
  }

  return <main className="private-preview search-page">
    <header className="preview-header">
      <div>
        <p className="preview-context">CurbOS / Local workspace</p>
        <h1>Find curb evidence</h1>
        <p>Explore source-reported curb segments around a destination.</p>
      </div>
      <button type="button" className="search-secondary" onClick={inspect}>Open evidence file</button>
    </header>
    {failed && <p className="preview-status" role="alert">The private search corpus is unavailable. Check the launcher and reload.</p>}
    {!summary && !failed && <p className="preview-status" role="status">Loading private search corpus…</p>}
    {summary && <>
      <section className="preview-source" aria-label="Source summary">
        <div>
          <h2>{summary.title}</h2>
          <p>{summary.kind === 'SYNTHETIC_FIXTURE' ? 'Synthetic fixture' : 'Private source Area'} · {summary.searchableCount} searchable of {summary.scopedCount} Zones · {summary.excludedCount} quarantined</p>
        </div>
        <p><strong>Conditional CRS84</strong><br />Source CRS and physical curb placement remain unverified. Legal eligibility is UNKNOWN.</p>
      </section>
      <div className="preview-workspace search-workspace">
        <div className="preview-map">
          {summary.bounds ?
            <PrivateEvidenceMap bounds={summary.bounds} evidence={{ features, onSelect: (id) => { if (result) chooseCandidate(id) } }}
              selectedId={selected} destination={{ point: destination, origin, resultBounds, picking: !!picking, onPick: pick,
                drivePath: path?.routing.driving.geometry, walkPath: path?.routing.walking.geometry }} /> :
            <p className="preview-empty">This snapshot has no searchable source geometry.</p>}
          <p className="search-map-caption" role="status">
            {picking ? `Click the map to set your ${picking}.` :
              result ? 'Map lines show the returned source segments.' :
                'Map lines provide a bounded source overview. Select a destination to search.'}
          </p>
          {summary.routingGraphId && <p className="route-legend">
            <span className="route-legend-drive">Driving</span>
            <span className="route-legend-walk">Walking</span>
            <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
          </p>}
        </div>
        <section className="discovery-panel preview-details search-controls" aria-label="Destination search">
          <form onSubmit={(event) => void search(event)}>
            <TripModePicker mode={journey} onChange={(mode) => { resetResults(); setJourney(mode) }} showDescription={false} />
            <fieldset>
              <legend>Destination</legend>
              {summary.bounds && <button type="button" aria-pressed={picking === 'destination'} onClick={() => setPicking(picking === 'destination' ? null : 'destination')}>
                {picking === 'destination' ? 'Cancel map pick' : 'Pick on map'}
              </button>}
              <div className="search-coordinates">
                <label>Longitude
                  <input type="number" min="-180" max="180" step="any" required value={longitude}
                    onChange={(event) => { resetResults(); setLongitude(event.target.value) }} />
                </label>
                <label>Latitude
                  <input type="number" min="-85" max="85" step="any" required value={latitude}
                    onChange={(event) => { resetResults(); setLatitude(event.target.value) }} />
                </label>
              </div>
            </fieldset>
            {summary.routingGraphId && <fieldset>
              <legend>Origin (optional)</legend>
              {summary.bounds && <button type="button" aria-pressed={picking === 'origin'}
                onClick={() => setPicking(picking === 'origin' ? null : 'origin')}>
                {picking === 'origin' ? 'Cancel origin pick' : 'Pick origin on map'}
              </button>}
              <div className="search-coordinates">
                <label>Origin longitude
                  <input type="number" min="-180" max="180" step="any" value={originLongitude}
                    onChange={(event) => { resetResults(); setOriginLongitude(event.target.value) }} />
                </label>
                <label>Origin latitude
                  <input type="number" min="-85" max="85" step="any" value={originLatitude}
                    onChange={(event) => { resetResults(); setOriginLatitude(event.target.value) }} />
                </label>
              </div>
              <label className="departure-time">Departure from origin (UTC)
                <input type="datetime-local" value={departure}
                  onChange={(event) => { resetResults(); setDeparture(event.target.value) }} />
              </label>
            </fieldset>}
            <label>Planned stay (minutes, optional)
              <input type="number" min="1" max="10080" step="1" value={stay}
                onChange={(event) => { resetResults(); setStay(event.target.value) }} />
            </label>
            <button type="submit" className="search-submit" disabled={waiting}>{waiting ? 'Searching…' : 'Search this destination'}</button>
          </form>
          {error && <p role="alert">{error}</p>}
          {last && result && <section className="search-results" aria-label="Search results">
            <h2>Discovery results</h2>
            <p role="status">{result.candidates.length} shown · {last.matchCount} within {last.radiusMeters.toLocaleString()} m</p>
            <p>{result.stopReason === 'CANDIDATE_TARGET' ? 'Candidate target reached.' : 'Maximum search radius reached.'}
              {result.truncated ? ` Showing the nearest ${result.resultCap}.` : ''}</p>
            {!!result.stayMinutes && <p>Planned stay {result.stayMinutes} min. Legal eligibility remains UNKNOWN.</p>}
            <p>Geographic distance to the source line.</p>
            {result.candidates.length === 0 && <p>No search candidates within the configured radius.</p>}
            <details className="search-steps"><summary>Radius steps</summary>
              <ol>{result.steps.map((step) =>
                <li key={step.radiusMeters}>{step.radiusMeters} m · {step.matchCount} candidates</li>)}</ol>
            </details>
            {selectedCandidate?.routing && <RouteDetails estimate={selectedCandidate.routing} path={path?.routing}
              waiting={!path && !pathFailed} failed={pathFailed} />}
            {selectedCandidate && <CandidateDetails candidate={selectedCandidate} source={summary} close={() => chooseCandidate('')} />}
            <CandidateGroup title="Potential Discovery" list={result.candidates.filter((c) => c.group === 'POTENTIAL_DISCOVERY')} selected={selected} onSelect={chooseCandidate} />
            <CandidateGroup title="Unverified Discovery · Incomplete evidence" list={result.candidates.filter((c) => c.group === 'INCOMPLETE_DISCOVERY')} selected={selected} onSelect={chooseCandidate} />
          </section>}
        </section>
      </div>
      <footer className="preview-provenance">
        <p><strong>Source attribution</strong> {summary.attribution}</p>
        <details>
          <summary>Snapshot and artifact provenance</summary>
          <dl>
            <dt>Search snapshot SHA-256</dt><dd><code>{summary.snapshotSHA256}</code></dd>
            {summary.routingGraphId && <><dt>Local OSRM graph</dt><dd><code>{summary.routingGraphId}</code></dd></>}
            <dt>Source Area</dt><dd>{summary.areaId}</dd>
            <dt>Captured batch</dt><dd>{summary.batchId}</dd>
            <dt>Original QA report SHA-256</dt><dd><code>{summary.reportSHA256}</code></dd>
            {summary.artifacts.map((artifact) => <div key={artifact.role}>
              <dt>{artifact.role} · {artifact.sourceAsOf}</dt>
              <dd>{artifact.reference}<br />{artifact.id}<br /><code>{artifact.sha256}</code></dd>
            </div>)}
          </dl>
        </details>
      </footer>
    </>}
  </main>
}

function CandidateGroup({ title, list, selected, onSelect }: {
  title: string
  list: Candidate[]
  selected: string
  onSelect(id: string): void
}) {
  if (list.length === 0) return null
  return <>
    <h3>{title}</h3>
    <ul className="search-candidates">
      {list.map((candidate) => <li key={candidate.id}>
        <button type="button" aria-pressed={candidate.id === selected} onClick={() => onSelect(candidate.id)}>
          <span>{candidate.street}<small>{candidate.id.slice(0, 8)}</small>
            {candidate.routing && <CandidateTravelSummary routing={candidate.routing} />}
          </span>
          <strong>{Math.round(candidate.distanceMeters).toLocaleString()} m</strong>
        </button>
      </li>)}
    </ul>
  </>
}

function CandidateDetails({ candidate, source, close }: { candidate: Candidate; source: Summary; close(): void }) {
  return <section className="evidence-detail" aria-label="Source segment details">
    <header className="evidence-detail-header"><h3>Source segment details</h3><button onClick={close}>Close details</button></header>
    <SourceEvidenceDetails id={candidate.id} publisher={source.publisher}
      sourceAsOf={source.artifacts.find(({ role }) => role === 'zones')?.sourceAsOf ?? null}
      side={candidate.side} roadReference={candidate.roadReference} policyStatus={candidate.policyStatus}
      policyIds={candidate.policyIds} qaCodes={candidate.reasons}>
      <dt>Policy structural parsing</dt><dd>{candidate.policyParseStatus}</dd>
      <dt>Structural QA</dt><dd>{qaStates[candidate.qa].label}</dd>
      <dt>Original QA</dt><dd>{candidate.originalQA}</dd>
      <dt>Original QA reasons</dt><dd>{candidate.originalReasons.join(', ') || 'None recorded'}</dd>
      <dt>Source record index</dt><dd>{candidate.sourceIndex}</dd>
      <dt>Cost</dt><dd>{candidate.cost}</dd>
      <dt>Vehicle fit</dt><dd>{candidate.vehicleFit}</dd>
      <dt>Predicted arrival availability</dt><dd>{candidate.predictedArrivalAvailability}</dd>
    </SourceEvidenceDetails>
  </section>
}

function coordinates(longitude: string, latitude: string): MapPoint | undefined {
  const point = [Number(longitude), Number(latitude)] as const
  return longitude && latitude && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 85 ? point : undefined
}
