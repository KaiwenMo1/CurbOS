import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PrivateEvidenceMap, type MapPoint } from '../MapViewport'
import type { Bounds } from '../discovery/client'
import { TripModePicker, type TripMode } from '../TripModePicker'
import { SourceEvidenceDetails } from '../discovery/SourceEvidenceDetails'
import { qaStates } from './bundle'
import { loadPrivateBasemap } from './basemap'
import { PlaceInput } from './PlaceInput'
import { MeterPanel } from './MeterPanel'
import { useMeterRoute, useMeterViewport } from './meterClient'
import { Preview } from './Preview'
import { RouteDetails } from './RouteDetails'
import { RankedCandidates, RankingContext } from './RankedCandidates'
import { findCandidates, loadCandidatePath, loadSummary, rankModes, type Candidate, type CandidatePath, type RankMode, type SearchInput, type SearchResult, type Summary } from './searchClient'

type Capabilities = { mapEnabled: boolean; geocoderEnabled: boolean }

export function SearchWorkspace(capabilities: Capabilities) {
  const [inspection, inspect] = useState(false)
  return inspection ? <>
    <div className="preview-navigation"><button onClick={() => inspect(false)}>Back to destination search</button></div>
    <Preview />
  </> : <DestinationSearch {...capabilities} inspect={() => inspect(true)} />
}

function DestinationSearch({ inspect, mapEnabled, geocoderEnabled }: Capabilities & { inspect(): void }) {
  const [summary, setSummary] = useState<Summary>()
  const [failed, setFailed] = useState(false)
  const [journey, setJourney] = useState<TripMode>('home')
  const [rankMode, setRankMode] = useState<RankMode>('BALANCED')
  const [longitude, setLongitude] = useState('')
  const [latitude, setLatitude] = useState('')
  const [stay, setStay] = useState('')
  const [originLongitude, setOriginLongitude] = useState('')
  const [originLatitude, setOriginLatitude] = useState('')
  const [destinationName, setDestinationName] = useState('')
  const [originName, setOriginName] = useState('')
  const [focus, setFocus] = useState<MapPoint>()
  const [basemap, setBasemap] = useState<Awaited<ReturnType<typeof loadPrivateBasemap>>>()
  const [basemapFailed, setBasemapFailed] = useState(false)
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
  const [meterBounds, setMeterBounds] = useState<Bounds | null>(null)
  const [meterLayer, setMeterLayer] = useState<'occupancy' | 'legal'>('occupancy')
  const [selectedMeterId, setSelectedMeter] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const metersEnabled = Boolean(summary?.meterFeed)
  const showOccupancy = metersEnabled && meterLayer === 'occupancy'
  const meterViewport = useMeterViewport(showOccupancy, meterBounds)
  const selectedMeter = meterViewport.meters.find(({ id }) => id === selectedMeterId)
  const meterRoute = useMeterRoute(selectedMeter, meterViewport.view, submitted, result?.routingGraphId)
  const activeRoute = selectedMeter ? meterRoute?.routing : path?.routing

  useEffect(() => {
    if (!mapEnabled) return
    let mounted = true
    void loadPrivateBasemap().then((style) => { if (mounted) setBasemap(style) })
      .catch(() => { if (mounted) setBasemapFailed(true) })
    return () => { mounted = false }
  }, [mapEnabled])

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
  const features = useMemo(() => (result?.candidates ?? summary?.overview ?? [])
    .filter(({ id }) => !showOccupancy || id === selected).map(({ id, geometry, qa }) => ({
    type: 'Feature' as const, id, geometry, color: result && qa === 'REVIEW_REQUIRED' ? '#946621' : '#526573',
  })), [result, summary, showOccupancy, selected])
  const resultBounds = useMemo<Bounds | undefined>(() => {
    if (!destination || !result?.candidates.length) return undefined
    let [west, south] = destination
    let [east, north] = destination
    const points = [...(result?.candidates.flatMap((candidate) => candidate.geometry.coordinates) ?? []),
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
    setSelectedMeter('')
    setError('')
  }

  function chooseCandidate(id: string) {
    if (selected === id) return
    pendingPath.current?.abort()
    setPath(undefined)
    setPathFailed(false)
    select(id)
    if (id) { setSelectedMeter(''); setSheetOpen(true) }
  }

  function setPoint(which: 'destination' | 'origin', point: MapPoint, name: string) {
    resetResults()
    if (which === 'origin') {
      setOriginLongitude(String(point[0]))
      setOriginLatitude(String(point[1]))
      setOriginName(name)
    } else {
      setLongitude(String(point[0]))
      setLatitude(String(point[1]))
      setDestinationName(name)
      setFocus(point)
    }
    setPicking(null)
  }

  function togglePick(which: 'destination' | 'origin') {
    const next = picking === which ? null : which
    setPicking(next)
    if (next) setSheetOpen(false)
    if (next) document.getElementById('trip-map')?.scrollIntoView({ block: 'nearest' })
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    resetResults()
    const minutes = stay === '' ? undefined : Number(stay)
    const departureMS = departure ? Date.parse(departure + 'Z') : undefined
    if (!destination || ((originName || originLongitude || originLatitude) && !origin) ||
      (departureMS !== undefined && !Number.isFinite(departureMS)) ||
      (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080))) {
      setError(!destination ? 'Choose a destination from the suggestions or the map.' :
        'Choose an origin or clear it, and check the UTC departure and planned stay.')
      return
    }
    void fetchResults({ destination, journey, origin, rankMode, stayMinutes: minutes,
      departureAt: departureMS === undefined ? undefined : new Date(departureMS).toISOString() })
  }

  function changeRanking(mode: RankMode) {
    setRankMode(mode)
    resetResults()
    if (submitted) void fetchResults({ ...submitted, rankMode: mode })
  }

  async function fetchResults(query: SearchInput) {
    const controller = new AbortController()
    pending.current = controller
    setPicking(null)
    setWaiting(true)
    try {
      const found = await findCandidates(query, controller.signal)
      if (controller.signal.aborted) return
      if (found.snapshotSHA256 !== summary?.snapshotSHA256) throw new Error('The snapshot changed. Reload the search.')
      if (found.ranking.mode !== query.rankMode) throw new Error('Ranking did not match the selected mode.')
      setSubmitted(query)
      setResult(found)
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Private search is unavailable.')
    } finally {
      if (!controller.signal.aborted) setWaiting(false)
    }
  }

  function chooseMeter(id: string) {
    chooseCandidate('')
    setSelectedMeter(id)
    if (id) setSheetOpen(true)
  }

  return <main className={'private-preview search-page' + (metersEnabled ? ' search-page--meters' : '')}>
    <header className="search-header">
      <div>
        <p className="preview-context">CurbOS</p>
        <h1>Find parking nearby</h1>
      </div>
      <button type="button" className="search-secondary" onClick={inspect}>Evidence inspector</button>
    </header>
    {failed && <p className="preview-status" role="alert">The private search corpus is unavailable. Check the launcher and reload.</p>}
    {!summary && !failed && <p className="preview-status" role="status">Loading private search corpus…</p>}
    {summary && <>
      <div className="preview-workspace search-workspace">
        <div className="preview-map search-map" id="trip-map">
          {metersEnabled && <div className="map-layer-picker" aria-label="Map layer">
            <button type="button" aria-pressed={showOccupancy} onClick={() => setMeterLayer('occupancy')}>Meter occupancy</button>
            <button type="button" aria-pressed={!showOccupancy} onClick={() => { setSelectedMeter(''); setMeterLayer('legal') }}>Legal eligibility</button>
          </div>}
          {summary.bounds && (!mapEnabled || basemap || basemapFailed) ?
            <PrivateEvidenceMap bounds={summary.bounds} evidence={{ features, onBounds: metersEnabled ? setMeterBounds : undefined,
                onSelect: (id) => { if (result && !showOccupancy) chooseCandidate(id) } }}
              meters={showOccupancy ? { points: meterViewport.meters, selected: selectedMeterId, onSelect: chooseMeter } : undefined}
              touchPan={metersEnabled} selectedId={selected} basemap={basemap} destination={{ point: destination, origin, focus, resultBounds, picking: !!picking,
                onPick: (point) => { if (picking) setPoint(picking, point, 'Map point selected') },
                drivePath: activeRoute?.driving.geometry, walkPath: activeRoute?.walking.geometry }} /> :
            <p className="preview-empty" role="status">{summary.bounds ? 'Loading the local basemap…' : 'No searchable curb geometry.'}</p>}
          <p className="search-map-caption" role="status">
            {picking ? 'Click the map to set your ' + picking + '.' :
              showOccupancy ? meterViewport.failed ? 'Meter refresh unavailable. Retained observations expire on schedule.' :
                meterViewport.view?.zoomIn ? 'Zoom in to load meter points.' :
                meterViewport.view?.truncated ? 'Showing 500 nearby meter points. Zoom in to see more.' :
                meterViewport.view ? meterViewport.meters.length + ' source-reported meter points in view.' : 'Loading meter points…' :
                metersEnabled ? 'Legal eligibility is UNKNOWN. No independently verified legal coverage.' :
                  !basemap ? 'Street basemap unavailable. Source lines are shown on their own.' :
                    result ? 'Map lines show the returned curb segments.' : 'Select a destination to see nearby curb segments.'}
          </p>
          {showOccupancy && <div className="meter-map-legend">
            <span>Fresh vacant</span><span>Fresh occupied</span><span>Stale or unknown</span>
          </div>}
          {(mapEnabled || geocoderEnabled || summary.routingGraphId) && <p className="route-legend">
            {summary.routingGraphId && <><span className="route-legend-drive">Driving</span>
              <span className="route-legend-walk">Walking</span></>}
            <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
          </p>}
          <p className="search-attribution">{summary.attribution}</p>
        </div>
        <div className={'trip-sidebar' + (sheetOpen ? ' trip-sidebar--open' : '')}>
          {metersEnabled && <button type="button" className="mobile-sheet-toggle" aria-expanded={sheetOpen}
            onClick={() => setSheetOpen((open) => !open)}>{sheetOpen ? 'Show map' : 'Plan trip and see results'}</button>}
        <section className="discovery-panel preview-details search-controls" aria-label="Destination search">
          {selectedMeter && meterViewport.view && <MeterPanel meter={selectedMeter} view={meterViewport.view}
            routing={meterRoute?.routing} pending={!meterRoute} canRoute={Boolean(submitted && result?.routingGraphId)} close={() => chooseMeter('')} />}
          {showOccupancy && !!meterViewport.meters.length && <details className="meter-picker">
            <summary>Select a meter by SpaceID</summary>
            <select aria-label="Visible parking spaces" value={selectedMeterId} onChange={(event) => chooseMeter(event.target.value)}>
              <option value="">Choose a space</option>
              {meterViewport.meters.map((meter) => <option key={meter.id} value={meter.id}>{meter.id} · {meter.blockface}</option>)}
            </select>
          </details>}
          <form onSubmit={search}>
            <TripModePicker mode={journey} onChange={(mode) => { resetResults(); setJourney(mode) }} showDescription={false} />
            <div className="place-row">
              <PlaceInput label="Destination" value={destinationName} selected={!!destination} enabled={geocoderEnabled}
                onEdit={(name) => { resetResults(); setDestinationName(name); setLongitude(''); setLatitude(''); setFocus(undefined) }}
                onChoose={(place) => setPoint('destination', place.point, place.label + (place.approximate ? ' (approximate)' : ''))} />
              {summary.bounds && <button type="button" aria-pressed={picking === 'destination'} onClick={() => togglePick('destination')}>
                {picking === 'destination' ? 'Cancel' : 'Pick on map'}</button>}
            </div>
            {summary.routingGraphId && <div className="place-row">
              <PlaceInput label="Origin (optional)" value={originName} selected={!!origin} enabled={geocoderEnabled}
                onEdit={(name) => { resetResults(); setOriginName(name); setOriginLongitude(''); setOriginLatitude('') }}
                onChoose={(place) => setPoint('origin', place.point, place.label + (place.approximate ? ' (approximate)' : ''))} />
              {summary.bounds && <button type="button" aria-pressed={picking === 'origin'} onClick={() => togglePick('origin')}>
                {picking === 'origin' ? 'Cancel' : 'Pick origin on map'}</button>}
            </div>}
            <div className="stay-row">
              <label>Planned stay (min)
                <input type="number" min="1" max="10080" step="1" value={stay}
                  onChange={(event) => { resetResults(); setStay(event.target.value) }} />
              </label>
              {summary.routingGraphId &&
                <label className="departure-time">Departure from origin (UTC)
                  <input type="datetime-local" value={departure}
                    onChange={(event) => { resetResults(); setDeparture(event.target.value) }} />
                </label>}
            </div>
            <label className="rank-choice">Rank candidates
              <select value={rankMode} disabled={waiting} onChange={(event) => changeRanking(event.target.value as RankMode)}>
                {Object.entries(rankModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
              </select>
            </label>
            <button type="submit" className="search-submit" disabled={waiting}>{waiting ? 'Searching…' : 'Search this destination'}</button>
            <details className="search-advanced">
              <summary>Enter coordinates manually</summary>
              <div className="search-coordinates">
                <label>Longitude<input type="number" min="-180" max="180" step="any" value={longitude}
                  onChange={(event) => { resetResults(); setDestinationName(''); setFocus(undefined); setLongitude(event.target.value) }} /></label>
                <label>Latitude<input type="number" min="-85" max="85" step="any" value={latitude}
                  onChange={(event) => { resetResults(); setDestinationName(''); setFocus(undefined); setLatitude(event.target.value) }} /></label>
                {summary.routingGraphId && <>
                  <label>Origin longitude<input type="number" min="-180" max="180" step="any" value={originLongitude}
                    onChange={(event) => { resetResults(); setOriginName(''); setOriginLongitude(event.target.value) }} /></label>
                  <label>Origin latitude<input type="number" min="-85" max="85" step="any" value={originLatitude}
                    onChange={(event) => { resetResults(); setOriginName(''); setOriginLatitude(event.target.value) }} /></label>
                </>}
              </div>
            </details>
          </form>
          {error && <p role="alert">{error}</p>}
        </section>
        {last && result && <section className="search-results" aria-label="Search results">
          <h2>Nearby curb segments</h2>
          <p role="status">{result.candidates.length} shown · {last.matchCount} within {last.radiusMeters.toLocaleString()} m</p>
          <RankingContext policy={result.ranking} />
          <p>Ranking covers only the retrieved curb segments. Legal eligibility is unknown.</p>
          {result.candidates.length === 0 && <p>No search candidates within the configured radius.</p>}
          {selectedCandidate?.routing && <RouteDetails estimate={selectedCandidate.routing} path={path?.routing}
            waiting={!path && !pathFailed} failed={pathFailed} />}
          {selectedCandidate && <CandidateDetails candidate={selectedCandidate} source={summary} />}
          <RankedCandidates candidates={result.candidates} policy={result.ranking} selected={selected} onSelect={chooseCandidate} />
          <details className="search-steps"><summary>Search radius details</summary>
            <p>{result.stopReason === 'CANDIDATE_TARGET' ? 'Candidate target reached.' : 'Maximum search radius reached.'}
              {result.truncated ? ' Showing the nearest ' + result.resultCap + '.' : ''}</p>
            <ol>{result.steps.map((step) =>
              <li key={step.radiusMeters}>{step.radiusMeters} m · {step.matchCount} candidates</li>)}</ol>
          </details>
        </section>}
        </div>
      </div>
      <footer className="preview-provenance">
        <details>
          <summary>Source coverage and provenance</summary>
          <h2>{summary.title}</h2>
          <p>{summary.kind === 'SYNTHETIC_FIXTURE' ? 'Synthetic fixture' : summary.datasetWide ? 'Private source snapshot' : 'Private source Area'} · {summary.searchableCount} searchable of {summary.scopedCount} Zones · {summary.excludedCount} quarantined</p>
          <p>Conditional CRS84. Source CRS and physical curb placement remain unverified.</p>
          <dl>
            <dt>Search snapshot SHA-256</dt><dd><code>{summary.snapshotSHA256}</code></dd>
            {summary.routingGraphId && <><dt>Local OSRM graph</dt><dd><code>{summary.routingGraphId}</code></dd></>}
            {summary.areaId && <><dt>Source Area</dt><dd>{summary.areaId}</dd></>}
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

function CandidateDetails({ candidate, source }: { candidate: Candidate; source: Summary }) {
  return <details className="evidence-detail" key={candidate.id}>
    <summary>Source segment details</summary>
    <section aria-label="Source segment details">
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
  </details>
}

function coordinates(longitude: string, latitude: string): MapPoint | undefined {
  const point = [Number(longitude), Number(latitude)] as const
  return longitude && latitude && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 85 ? point : undefined
}
