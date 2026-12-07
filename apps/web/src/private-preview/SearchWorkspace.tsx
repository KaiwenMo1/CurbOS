import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PrivateEvidenceMap, type MapPoint } from '../MapViewport'
import type { Bounds } from '../discovery/client'
import { TripModePicker, type TripMode } from '../TripModePicker'
import { SourceEvidenceDetails } from '../discovery/SourceEvidenceDetails'
import { qaStates } from './bundle'
import { loadPrivateBasemap } from './basemap'
import { PlaceInput } from './PlaceInput'
import { countLoadedMeters, type MeterCounts } from './meterEvidence'
import { MeterPanel, ProviderStatus } from './MeterPanel'
import { useMeterExplorer, useMeterRoute, useMeterViewport, useSearchedMeters, type Meter, type MeterReceipt } from './meterClient'
import { departureInstants, localTime } from './losAngelesTime'
import { Preview } from './Preview'
import { RouteDetails } from './RouteDetails'
import { RankedCandidates, RankingContext } from './RankedCandidates'
import { findCandidates, loadCandidatePath, loadSummary, rankModes, type Candidate, type CurbCandidate, type CandidatePath, type RankMode, type SearchInput, type SearchResult, type Summary } from './searchClient'

type Capabilities = { mapEnabled: boolean; geocoderEnabled: boolean; build?: string }

export function SearchWorkspace(capabilities: Capabilities) {
  const [inspection, inspect] = useState(false)
  return inspection ? <>
    <div className="preview-navigation"><button onClick={() => inspect(false)}>Back to destination search</button></div>
    <Preview />
  </> : <DestinationSearch {...capabilities} inspect={() => inspect(true)} />
}

function DestinationSearch({ inspect, mapEnabled, geocoderEnabled, build }: Capabilities & { inspect(): void }) {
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
  const [occurrence, setOccurrence] = useState('')
  const [vacantOnly, setVacantOnly] = useState(false)
  const [initialMeters, setInitialMeters] = useState<MeterReceipt>()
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
  const [meterLayer, setMeterLayer] = useState<'occupancy' | 'reported' | 'legal'>('occupancy')
  const [selectedMeterId, setSelectedMeter] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [explorerSession, setExplorerSession] = useState<number>()
  const nextExplorerSession = useRef(0)
  const [explorerFocus, setExplorerFocus] = useState<MapPoint>()
  const metersEnabled = Boolean(summary?.meterFeed)
  const showMeters = metersEnabled && meterLayer !== 'legal'
  const lastReported = meterLayer === 'reported'
  const meterViewport = useMeterViewport(showMeters, meterBounds)
  const explorer = useMeterExplorer(metersEnabled ? explorerSession : undefined)
  const last = result?.steps.at(-1)
  const searched = useSearchedMeters(initialMeters, last && submitted ? {
    destination: submitted.destination, radiusMeters: last.radiusMeters,
  } : undefined)
  const searchMeterPin = result?.meterSnapshot
  const meterStates = useMemo(() => {
    const byID = new Map(searched.meters.map((meter) => [meter.id, meter]))
    const points = new Map(meterViewport.meters.map((meter) => [meter.id, meter]))
    if (!meterViewport.view || meterViewport.view.inventorySHA256 === searchMeterPin?.inventorySHA256) {
      const viewIsNewer = meterViewport.view && searched.view && !searched.changed &&
        Date.parse(meterViewport.view.asOf) >= Date.parse(searched.view.asOf)
      for (const [id, meter] of byID) {
        const latest = (viewIsNewer ? points.get(id) : undefined) ?? meter
        byID.set(id, latest)
        if (!searched.changed) points.set(id, latest)
      }
    }
    if (!meterViewport.view || meterViewport.view.inventorySHA256 === explorer.view?.inventorySHA256) {
      for (const meter of explorer.meters) {
        if (!points.has(meter.id) || (explorer.view && meterViewport.view &&
          Date.parse(explorer.view.asOf) > Date.parse(meterViewport.view.asOf))) points.set(meter.id, meter)
      }
    }
    return { byID, points: [...points.values()] }
  }, [meterViewport.meters, meterViewport.view, searched.meters, searched.view, searched.changed, searchMeterPin, explorer.meters, explorer.view])
  const selectedSearchMeter = meterStates.byID.get(selectedMeterId)
  const selectedMeterCandidate = result?.candidates.find((candidate) => candidate.kind === 'METER_SPACE' && candidate.meter.id === selectedMeterId)
  const viewportMeter = meterViewport.meters.find(({ id }) => id === selectedMeterId)
  const explorerMeter = explorer.meters.find(({ id }) => id === selectedMeterId)
  const selectedMeter = explorerFocus ? meterStates.points.find(({ id }) => id === selectedMeterId) :
    selectedSearchMeter ?? viewportMeter ?? explorerMeter
  const selectedMeterView = selectedMeter === viewportMeter ? meterViewport.view :
    selectedMeter === explorerMeter ? explorer.view : searched.view ?? searchMeterPin
  const meterRoute = useMeterRoute(searched.changed && selectedSearchMeter ? undefined : selectedMeter,
    selectedMeterView, submitted, result?.routingGraphId)
  const activeRoute = selectedMeter ? meterRoute?.routing : path?.routing
  const departureChoices = useMemo(() => departureInstants(departure), [departure])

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
        detail.routingGraphId !== pin.routingGraphId || detail.departureAt !== submitted.departureAt) {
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
  const curbs = useMemo(() => result?.candidates.filter((candidate) => candidate.kind === 'CURB_SEGMENT'), [result])
  const features = useMemo(() => (curbs ?? summary?.overview ?? [])
    .filter(({ id }) => !showMeters || id === selected).map(({ id, geometry, qa }) => ({
    type: 'Feature' as const, id, geometry, color: result && qa === 'REVIEW_REQUIRED' ? '#946621' : '#526573',
  })), [curbs, result, summary, showMeters, selected])
  const fittedMeterRoute = selectedSearchMeter ? meterRoute?.routing : undefined
  const resultBounds = useMemo<Bounds | undefined>(() => {
    if (!destination || !result?.candidates.length) return undefined
    let [west, south] = destination
    let [east, north] = destination
    const route = fittedMeterRoute ?? path?.routing
    const points = [...result.candidates.flatMap<readonly number[]>((candidate) => candidate.kind === 'CURB_SEGMENT' ? candidate.geometry.coordinates : [candidate.meter.point]),
      ...(route?.driving.geometry ?? []), ...(route?.walking.geometry ?? [])]
    for (const [x, y] of points) {
      west = Math.min(west, x)
      east = Math.max(east, x)
      south = Math.min(south, y)
      north = Math.max(north, y)
    }
    return east - west <= 0.5 ? [west, south, east, north] : undefined
  }, [destination, result, path, fittedMeterRoute])
  const mapBounds = summary?.bounds ?? resultBounds
  const selectedCandidate = curbs?.find(({ id }) => id === selected)
  const results = result?.candidates.map((candidate) => {
    if (candidate.kind === 'CURB_SEGMENT') return candidate
    const meter = meterStates.byID.get(candidate.meter.id) ?? { ...candidate.meter, status: 'UNKNOWN' as const }
    return { ...candidate, meter, occupancy: meter.status }
  })
  const viewportCounts = useMemo(() => countLoadedMeters(meterViewport.meters), [meterViewport.meters])
  const radiusCounts = lastReported ? searched.reportedNearby : searched.nearby
  const shown = submitted?.vacantOnly ? results?.filter(({ occupancy }) => occupancy === 'VACANT') : results

  function resetResults() {
    pending.current?.abort()
    pendingPath.current?.abort()
    setPath(undefined)
    setPathFailed(false)
    setExplorerFocus(undefined)
    setSubmitted(undefined)
    setWaiting(false)
    setResult(undefined)
    setInitialMeters(undefined)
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
    const departureAt = departureChoices.length === 2 ? departureChoices[Number(occurrence || '-1')] : departureChoices[0]
    if (departure && !departureAt) {
      setError(departureChoices.length === 2
        ? 'This time occurs twice in Los Angeles. Choose the first or second occurrence.'
        : 'Choose a valid Los Angeles time. The clock change skips some local times.')
      return
    }
    if (!destination || ((originName || originLongitude || originLatitude) && !origin) ||
      (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080))) {
      setError(!destination ? 'Choose a destination from the suggestions or the map.' :
        'Choose an origin or clear it, and check the parking duration.')
      return
    }
    void fetchResults({ destination, journey, origin, rankMode, stayMinutes: minutes,
      departureAt, vacantOnly: metersEnabled && vacantOnly })
  }

  function changeRanking(mode: RankMode) {
    setRankMode(mode)
    resetResults()
    if (submitted) void fetchResults({ ...submitted, rankMode: mode })
  }

  function changeAvailabilityFilter(onlyVacant: boolean) {
    setVacantOnly(onlyVacant)
    resetResults()
    if (submitted) void fetchResults({ ...submitted, vacantOnly: onlyVacant })
  }

  async function fetchResults(query: SearchInput) {
    const controller = new AbortController()
    pending.current = controller
    setPicking(null)
    setWaiting(true)
    try {
      const started = performance.now()
      const found = await findCandidates(query, controller.signal)
      if (controller.signal.aborted) return
      if (found.snapshotSHA256 !== summary?.snapshotSHA256) throw new Error('The snapshot changed. Reload the search.')
      if (found.ranking.mode !== query.rankMode) throw new Error('Ranking did not match the selected mode.')
      if (found.meterSnapshot) {
        setInitialMeters({ started, received: performance.now(), view: {
          ...found.meterSnapshot, nearby: found.meterCounts, truncated: false, zoomIn: false,
          meters: found.candidates.flatMap((candidate) => candidate.kind === 'METER_SPACE' ? [candidate.meter] : []),
        } })
      }
      setSubmitted({ ...query, departureAt: found.departureAt })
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
    setExplorerFocus(undefined)
    if (id) setSheetOpen(true)
  }

  function chooseVacancy(meter: Meter) {
    setMeterLayer('occupancy')
    chooseMeter(meter.id)
    setExplorerFocus([...meter.point])
    document.getElementById('trip-map')?.scrollIntoView({ block: 'nearest' })
  }

  function chooseResult(id: string) {
    const candidate = result?.candidates.find((row) => row.id === id)
    if (candidate?.kind === 'METER_SPACE') {
      if (!showMeters) setMeterLayer('occupancy')
      chooseMeter(candidate.meter.id)
    } else {
      chooseCandidate(id)
    }
  }

  return <main className={'private-preview search-page' + (metersEnabled ? ' search-page--meters' : '')}>
    <header className="search-header">
      <div>
        <p className="preview-context">CurbOS</p>
        <h1>Find parking nearby</h1>
        {build && <small className="search-build">Build <code>{build}</code></small>}
      </div>
      <button type="button" className="search-secondary" onClick={inspect}>Evidence inspector</button>
    </header>
    {failed && <p className="preview-status" role="alert">The private search corpus is unavailable. Check the launcher and reload.</p>}
    {!summary && !failed && <p className="preview-status" role="status">Loading private search corpus…</p>}
    {summary && <>
      <div className="preview-workspace search-workspace">
        <div className="preview-map search-map" id="trip-map">
          {metersEnabled && <div className="map-layer-picker" aria-label="Map layer">
            <button type="button" aria-pressed={meterLayer === 'occupancy'} onClick={() => setMeterLayer('occupancy')}>Fresh occupancy</button>
            <button type="button" aria-pressed={lastReported} onClick={() => setMeterLayer('reported')}>Last reported occupancy</button>
            <button type="button" aria-pressed={!showMeters} onClick={() => { setSelectedMeter(''); setMeterLayer('legal') }}>Legal eligibility</button>
          </div>}
          {mapBounds && (!mapEnabled || basemap || basemapFailed) ?
            <PrivateEvidenceMap bounds={mapBounds} evidence={{ features, onBounds: metersEnabled ? setMeterBounds : undefined,
                onSelect: (id) => { if (result && !showMeters) chooseCandidate(id) } }}
              meters={showMeters ? { points: meterStates.points, lastReported, selected: selectedMeterId,
                onSelect: (id) => {
                  const vacancy = explorer.meters.find((meter) => meter.id === id && meter.status === 'VACANT')
                  if (vacancy) chooseVacancy(vacancy)
                  else chooseMeter(id)
                } } : undefined}
              touchPan={metersEnabled} selectedId={selected} basemap={basemap} destination={{ point: destination, origin,
                focus: explorerFocus ?? focus, resultBounds: explorerFocus ? undefined : resultBounds, picking: !!picking,
                onPick: (point) => { if (picking) setPoint(picking, point, 'Map point selected') },
                drivePath: activeRoute?.driving.geometry, walkPath: activeRoute?.walking.geometry }} /> :
            <p className="preview-empty" role="status">{mapBounds ? 'Loading the local basemap…' : 'Choose a destination to see available source coverage.'}</p>}
          <p className="search-map-caption" role="status">
            {picking ? 'Click the map to set your ' + picking + '.' :
              showMeters ? meterViewport.failed ? 'Meter refresh unavailable. Retained observations expire on schedule.' :
                meterViewport.view?.zoomIn ? 'Zoom in to load meter points.' :
                meterViewport.view?.truncated ? 'Viewport limited to 500 meter points. Zoom in to see more.' :
                  meterViewport.view ? '' : 'Loading meter points…' :
                metersEnabled ? 'Legal eligibility is UNKNOWN. No independently verified legal coverage.' :
                  !basemap ? 'Street basemap unavailable. Source lines are shown on their own.' :
                    result ? 'Map lines show the returned curb segments.' : 'Select a destination to see nearby curb segments.'}
          </p>
          {showMeters && <>
            <div className={'meter-map-legend' + (lastReported ? ' meter-map-legend--reported' : '')}>
              {lastReported ? <><span>Last report: vacant</span><span>Last report: occupied</span><span>Missing or unknown</span></> :
                <><span>Fresh vacant</span><span>Fresh occupied</span><span>Stale, missing or unknown</span></>}
            </div>
            {meterViewport.view && !meterViewport.view.zoomIn && <MeterStatistics label="Loaded map viewport"
              counts={viewportCounts} lastReported={lastReported} />}
            {lastReported && <p className="search-map-caption">Historical reports only. Select a meter for its observation time and age.</p>}
            <ProviderStatus provider={(meterViewport.view ?? searched.view ?? explorer.view)?.provider} />
          </>}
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
          {metersEnabled && <section className="vacancy-explorer" aria-label="Regional live occupancy">
            <button type="button" className="search-secondary" aria-expanded={explorerSession !== undefined}
              onClick={() => setExplorerSession(explorerSession === undefined ? ++nextExplorerSession.current : undefined)}>
              Live Availability Explorer
            </button>
            {explorerSession !== undefined && <>
            <p>Central Los Angeles · Fresh LADOT sensor reports</p>
            {explorer.nearby ? <p role="status">{explorer.nearby.vacant} fresh vacant · {explorer.nearby.occupied} fresh occupied</p> :
              <p role="status">{explorer.failed ? 'Live totals unavailable.' : 'Waiting for fresh regional totals…'}</p>}
            {explorer.reportedNearby && <p>{explorer.reportedNearby.total - explorer.reportedNearby.missing} of {explorer.reportedNearby.total} inventory spaces have a last report.</p>}
            <ProviderStatus provider={explorer.view?.provider} />
            {explorer.view?.provider?.lastSuccessAt && <p>Last successful check {localTime(explorer.view.provider.lastSuccessAt)}.</p>}
            {explorer.failed && <p role="status">Explorer refresh unavailable. Retained reports expire on schedule.</p>}
            <ul className="search-candidates" aria-label="Fresh vacancy reports">
              {explorer.meters.filter(({ status }) => status === 'VACANT').map((meter) =>
                <li key={meter.id}><button type="button" className="candidate-card"
                  aria-pressed={selectedMeterId === meter.id} onClick={() => chooseVacancy(meter)}>
                  <strong>{meter.blockface || 'Metered space'} · {meter.id}</strong>
                  {meter.observedAt && <time dateTime={meter.observedAt}>Observed {localTime(meter.observedAt)}</time>}
                </button></li>)}
            </ul>
            {explorer.nearby?.vacant === 0 && <p>No fresh vacancy reports in this region.</p>}
            {explorer.view?.truncated && <p>Showing up to 30 of the newest reports.</p>}
            <p>Sensor reports can age out. Legal eligibility and arrival availability are unknown.</p>
            </>}
          </section>}
          {selectedMeter && selectedMeterView && <MeterPanel meter={selectedMeter} view={selectedMeterView}
            routing={meterRoute?.routing} estimate={selectedMeterCandidate?.routing} lastReported={lastReported}
            pending={!meterRoute} canRoute={Boolean(submitted && result?.routingGraphId) && !searched.changed} close={() => chooseMeter('')} />}
          {showMeters && !!meterViewport.meters.length && <details className="meter-picker">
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
              {mapBounds && <button type="button" aria-pressed={picking === 'destination'} onClick={() => togglePick('destination')}>
                {picking === 'destination' ? 'Cancel' : 'Pick on map'}</button>}
            </div>
            {summary.routingGraphId && <div className="place-row">
              <PlaceInput label="Origin (optional)" value={originName} selected={!!origin} enabled={geocoderEnabled}
                onEdit={(name) => { resetResults(); setOriginName(name); setOriginLongitude(''); setOriginLatitude('') }}
                onChoose={(place) => setPoint('origin', place.point, place.label + (place.approximate ? ' (approximate)' : ''))} />
              {mapBounds && <button type="button" aria-pressed={picking === 'origin'} onClick={() => togglePick('origin')}>
                {picking === 'origin' ? 'Cancel' : 'Pick origin on map'}</button>}
            </div>}
            <details className="search-advanced">
              <summary>{departure && departureChoices.length ? 'Scheduled time' : 'Leave now'} · {stay ? stay + ' min' : 'Any duration'}</summary>
              <div className="stay-row">
                <label>Planned stay (min)
                  <input type="number" min="1" max="10080" step="1" placeholder="Any duration" value={stay}
                    onChange={(event) => { resetResults(); setStay(event.target.value) }} />
                </label>
                <label className="departure-time">Scheduled time (Los Angeles)
                  <input type="datetime-local" value={departure}
                    onChange={(event) => { resetResults(); setDeparture(event.target.value); setOccurrence('') }} />
                </label>
              </div>
              {departureChoices.length === 2 && <label className="rank-choice">Clock-change occurrence
                <select value={occurrence} onChange={(event) => { resetResults(); setOccurrence(event.target.value) }}>
                  <option value="">Choose an occurrence</option>
                  {departureChoices.map((value, i) => <option key={value} value={i}>{i === 0 ? 'First' : 'Second'} · {localTime(value)}</option>)}
                </select>
              </label>}
              <p>Leave these blank to search now without specifying a stay. Posted time limits may apply.</p>
            </details>
            <label className="rank-choice">Rank candidates
              <select value={rankMode} disabled={waiting} onChange={(event) => changeRanking(event.target.value as RankMode)}>
                {Object.entries(rankModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
              </select>
            </label>
            {metersEnabled && <label className="rank-choice">Show parking
              <select value={vacantOnly ? 'vacant' : 'all'} disabled={waiting}
                onChange={(event) => changeAvailabilityFilter(event.target.value === 'vacant')}>
                <option value="all">All parking locations</option>
                <option value="vacant">Recently reported vacant</option>
              </select>
            </label>}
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
          <h2>Nearby parking locations</h2>
          <p>{submitted?.origin ? 'Departure' : 'Intended curb arrival'} {localTime(result.departureAt)} · {result.stayMinutes ? result.stayMinutes + ' min planned' : 'Any duration'}</p>
          <p role="status">{result.nearby.meterSpaces} nearby meter spaces · {result.nearby.curbSegments} nearby curb segments within {last.radiusMeters.toLocaleString()} m.</p>
          {metersEnabled && <>
            {searchMeterPin ? <>
              {radiusCounts ? <MeterStatistics label={'Search radius · ' + last.radiusMeters.toLocaleString() + ' m'}
                counts={radiusCounts} lastReported={lastReported} /> :
                <p role="status">Search-radius occupancy totals are awaiting refresh.</p>}
              {!lastReported && searched.nearby?.vacant === 0 &&
                <p>No fresh vacancy evidence in this radius. Other spaces may still be available.</p>}
              {!lastReported && !!searched.nearby?.vacant && !shown?.some((candidate) => candidate.occupancy === 'VACANT') &&
                <p>No fresh vacancies in the returned list. Search again for updated candidates.</p>}
              <p>{lastReported ? 'Last reported states can include old observations.' :
                'Freshness window ' + searchMeterPin.freshSeconds / 60 + ' min.'} Sensor coverage varies by space. Arrival prediction unavailable.</p>
              {searched.changed ? <p role="status">Meter inventory changed. Search again to refresh results.</p> :
                searched.failed && <p role="status">Meter refresh unavailable. Observations expire on schedule.</p>}
            </> : <p>Meter inventory is loading. Search again to include it.</p>}
          </>}
          <p>{shown?.length ?? 0} shown. Counts describe each source. Physical overlap is unverified.</p>
          <RankingContext policy={result.ranking} />
          <p>Legal eligibility is unknown.</p>
          {result.nearby.curbSegments === 0 && <p>No CDS curb segments matched this radius.</p>}
          {metersEnabled && searchMeterPin && result.nearby.meterSpaces === 0 && <p>No LADOT meter inventory matched this radius.</p>}
          {selectedCandidate?.routing && <RouteDetails estimate={selectedCandidate.routing} path={path?.routing}
            waiting={Boolean(result.routingGraphId) && !path && !pathFailed} failed={pathFailed} />}
          {selectedCandidate && <CandidateDetails candidate={selectedCandidate} source={summary} />}
          <RankedCandidates candidates={shown ?? []} policy={result.ranking} lastReported={lastReported} selected={selectedMeterId ? 'meter:' + selectedMeterId : selected} onSelect={chooseResult} />
          <details className="search-steps"><summary>Search radius details</summary>
            <p>{result.stopReason === 'CANDIDATE_TARGET' ? 'Candidate target reached.' : 'Maximum search radius reached.'}
              {result.truncated ? ' Shortlisted up to ' + result.resultCap + (submitted?.vacantOnly ? ' fresh vacancy reports.' : ' source records.') : ''}</p>
            <ol>{result.steps.map((step) =>
              <li key={step.radiusMeters}>{step.radiusMeters} m · {step.matchCount} {submitted?.vacantOnly ? 'fresh vacancy reports' : 'source records'}</li>)}</ol>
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

function CandidateDetails({ candidate, source }: { candidate: Candidate & CurbCandidate; source: Summary }) {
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


function MeterStatistics({ label, counts, lastReported }: {
  label: string
  counts: MeterCounts
  lastReported: boolean
}) {
  return <p className="search-map-caption" role="status">
    <strong>{label}</strong> · {counts.total} meter spaces<br />
    {lastReported ? <>
      Last reported · {counts.reported.vacant} vacant · {counts.reported.occupied} occupied · {counts.reported.unknown} unknown · {counts.missing} missing
    </> : <>
      {counts.vacant} fresh vacant · {counts.occupied} fresh occupied · {counts.freshUnknown} fresh unknown · {counts.stale} stale · {counts.missing} missing
    </>}
  </p>
}
