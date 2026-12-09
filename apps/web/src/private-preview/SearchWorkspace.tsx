import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useLiteMeterFeed } from './liteMeterFeed'
import { osmRestrictionColors, osmRestrictionKey, regulationColors } from './regulationReview'
import { nearbyLiteMeters, surfaceLiteVacancies } from './liteSearch'
import { PrivateEvidenceMap, type MapPoint } from '../MapViewport'
import type { Bounds } from '../discovery/client'
import { TripModePicker, type TripMode } from '../TripModePicker'
import { SourceEvidenceDetails } from '../discovery/SourceEvidenceDetails'
import { qaStates } from './bundle'
import { demoBasemap, loadPrivateBasemap } from './basemap'
import type { StaticSearch } from './staticDemo'
import { demoCurbs, demoFacilities, demoMeters, demoReportTime } from './demoParking'
import { PlaceInput } from './PlaceInput'
import { countLoadedMeters, type MeterCounts } from './meterEvidence'
import { MeterPanel, ProviderStatus } from './MeterPanel'
import { useMeterRoute, useMeterViewport, useSearchedMeters, type MeterReceipt } from './meterClient'
import { departureInstants, localTime } from './losAngelesTime'
import { Preview } from './Preview'
import { RouteDetails } from './RouteDetails'
import { GroupedParkingCards, ParkingCard, RankedCandidates, RankingContext, RankingDiagnostics, ParkingPlan } from './RankedCandidates'
import { matchesParkingFilters, overListedStay, type ParkingFilters } from './parkingOptions'
import { navigationLinks } from './navigationLinks'
import { loadParkedCar, storeParkedCar, sweepingReminder, type ParkedCar } from './parkedCar'
import { findCandidates, loadCandidatePath, loadSummary, rankModes, send, type Candidate, type CurbCandidate, type CandidatePath, type RankMode, type RoutingLeg, type SearchInput, type SearchResult, type Summary } from './searchClient'

type Capabilities = { mapEnabled: boolean; geocoderEnabled: boolean; build?: string; demo?: boolean; beta?: boolean; betaDownload?: string; staticSearch?: StaticSearch; liteTiles?: string; liteFeedURL?: string }

export function SearchWorkspace(capabilities: Capabilities) {
  const [inspection, inspect] = useState(false)
  return inspection ? <>
    <div className="preview-navigation"><button onClick={() => inspect(false)}>Back to destination search</button></div>
    <Preview />
  </> : <DestinationSearch {...capabilities} inspect={() => inspect(true)} />
}

function DestinationSearch({ inspect, mapEnabled, geocoderEnabled, build, demo, beta, betaDownload, staticSearch, liteTiles, liteFeedURL }: Capabilities & { inspect(): void }) {
  const [summary, setSummary] = useState<Summary>()
  const [failed, setFailed] = useState(false)
  const [journey, setJourney] = useState<TripMode>('home')
  const [rankMode, setRankMode] = useState<RankMode>(staticSearch ? 'NEAREST_GEOGRAPHICALLY' : 'BALANCED')
  const [longitude, setLongitude] = useState('')
  const [latitude, setLatitude] = useState('')
  const [stay, setStay] = useState('')
  const [originLongitude, setOriginLongitude] = useState('')
  const [originLatitude, setOriginLatitude] = useState('')
  const [destinationName, setDestinationName] = useState('')
  const [originName, setOriginName] = useState('')
  const [locationStatus, setLocationStatus] = useState('')
  const locationRequest = useRef({ id: 0 })
  const [focus, setFocus] = useState<MapPoint>()
  const [basemap, setBasemap] = useState<Awaited<ReturnType<typeof loadPrivateBasemap>>>()
  const [basemapFailed, setBasemapFailed] = useState(false)
  const [departure, setDeparture] = useState('')
  const [occurrence, setOccurrence] = useState('')
  const [initialMeters, setInitialMeters] = useState<MeterReceipt>()
  const [picking, setPicking] = useState<'destination' | 'origin' | 'walk' | null>(null)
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
  const [meterLayer, setMeterLayer] = useState<'fresh' | 'known' | 'all'>('known')
  const [layers, setLayers] = useState({ Parking: true, Curbs: true, Sweeping: true, Garages: true, Districts: false, Regulations: true })
  const [district, selectDistrict] = useState('')
  const [regulationId, selectRegulation] = useState('')
  const [reviewFocus, setReviewFocus] = useState<MapPoint>()
  const [filters, setFilters] = useState<ParkingFilters>({ price: '', kind: '', permits: false, hideSweeping: false })
  const parkedKey = demo ? 'curbos.demo.parked' : liteTiles ? 'curbos.lite.parked' : beta ? 'curbos.beta.parked' : 'curbos.private.parked'
  const [parked, setParked] = useState(() => loadParkedCar(parkedKey))
  const [parkedStatus, setParkedStatus] = useState('')
  const [walkBack, setWalkBack] = useState<RoutingLeg>()
  const pendingWalk = useRef<AbortController | null>(null)
  const [selectedMeterId, setSelectedMeter] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [routeRequested, setRouteRequested] = useState(false)
  const [meterFocus, setMeterFocus] = useState<MapPoint>()
  const diagnostics = useRef<HTMLDialogElement>(null)
  const tripOptions = useRef<HTMLDetailsElement>(null)
  const regulationReview = layers.Regulations ? staticSearch?.regulationReview : undefined
  const selectedRegulation = regulationReview?.features.find(feature => feature.id === regulationId)
  const osmRestrictions = layers.Regulations ? staticSearch?.osmRestrictions : undefined
  const selectedOSMRestriction = osmRestrictions?.find(row => osmRestrictionKey(row) === regulationId)
  const osmRestrictionCategories = useMemo(() => new Set(osmRestrictions?.flatMap(row => row.categories)), [osmRestrictions])
  const staticMeters = staticSearch?.meterData
  const liteFeed = useLiteMeterFeed(staticMeters, liteFeedURL)
  const currentLiteMeters = liteFeed?.data?.meters ?? staticMeters?.meters
  const liteMetersByID = useMemo(() => currentLiteMeters &&
    new Map(currentLiteMeters.map(meter => [meter.id, meter])), [currentLiteMeters])
  const metersEnabled = Boolean(summary?.meterFeed || staticMeters)
  const showMeters = !!(metersEnabled || demo) && layers.Parking
  const knownOnly = meterLayer !== 'all'
  const meterRegion = summary?.meterBrowseBounds
  const meterViewport = useMeterViewport(!!summary?.meterFeed && showMeters,
    knownOnly ? meterRegion ?? meterBounds : meterBounds, knownOnly ? 'known' : undefined)
  const localMeters = useMemo(() => {
    if (!currentLiteMeters) return undefined
    if (knownOnly || !meterBounds) return { points: currentLiteMeters.filter(m => !!m.observedAt), limited: false }
    const points = currentLiteMeters.filter(({ point }) => containsPoint(meterBounds, point))
    if (points.length <= 1500) return { points, limited: false }
    return { points: points.filter(m => !!m.observedAt), limited: true }
  }, [currentLiteMeters, knownOnly, meterBounds])
  const visibleMeterData = localMeters?.points ?? (demo ? demoMeters : meterViewport.meters)
  const meterAsOf = staticMeters ? new Date().toISOString() : demo ? demoReportTime : meterViewport.asOf
  const last = result?.steps.at(-1)
  const searched = useSearchedMeters(initialMeters, last && submitted ? {
    destination: submitted.destination, radiusMeters: last.radiusMeters,
  } : undefined)
  const searchMeterPin = result?.meterSnapshot
  const meterStates = useMemo(() => {
    const byID = new Map(searched.meters.map((meter) => [meter.id, meter]))
    const points = new Map(visibleMeterData.map((meter) => [meter.id, meter]))
    if (!meterViewport.view || meterViewport.view.inventorySHA256 === searchMeterPin?.inventorySHA256) {
      const viewIsNewer = meterViewport.view && searched.view && !searched.changed &&
        Date.parse(meterViewport.view.asOf) >= Date.parse(searched.view.asOf)
      for (const [id, meter] of byID) {
        const omittedFromNewView = viewIsNewer && knownOnly && meterRegion && !meterViewport.view?.truncated &&
          !meterViewport.view?.zoomIn && containsPoint(meterRegion, meter.point)
        const latest = (viewIsNewer ? points.get(id) : undefined) ?? (omittedFromNewView ? {
          ...meter, status: 'UNKNOWN' as const, reported: undefined, observedAt: undefined, ingestedAt: undefined, expiresAt: undefined,
        } : meter)
        byID.set(id, latest)
        if (!searched.changed && !knownOnly) points.set(id, latest)
      }
    }
    return { byID, points: [...points.values()].filter(({ status }) => meterLayer !== 'fresh' || status === 'VACANT' || status === 'OCCUPIED') }
  }, [visibleMeterData, meterViewport.view, searched.meters, searched.view, searched.changed, searchMeterPin, knownOnly, meterLayer, meterRegion])
  const selectedSearchMeter = meterStates.byID.get(selectedMeterId)
  const selectedMeterCandidate = result?.candidates.find((candidate) => candidate.kind === 'METER_SPACE' && candidate.meter.id === selectedMeterId)
  const viewportMeter = liteMetersByID?.get(selectedMeterId) ?? visibleMeterData.find(({ id }) => id === selectedMeterId)
  const selectedMeter = selectedSearchMeter ?? viewportMeter
  const selectedMeterView = liteFeed?.data?.view ?? staticMeters?.view ?? (selectedSearchMeter ? searched.view ?? searchMeterPin : viewportMeter ? meterViewport.view : undefined)
  const selectedMeterTime = selectedSearchMeter ? searched.asOf : meterAsOf
  const meterRoute = useMeterRoute(!routeRequested || (searched.changed && selectedSearchMeter) ? undefined : selectedMeter,
    selectedMeterView, submitted, result?.routingGraphId)
  const activeRoute = selectedMeter ? meterRoute?.routing : path?.routing
  const departureChoices = useMemo(() => departureInstants(departure), [departure])

  useEffect(() => {
    if (!mapEnabled || demo) return
    let mounted = true
    void loadPrivateBasemap(liteTiles).then((style) => { if (mounted) setBasemap(style) })
      .catch(() => { if (mounted) setBasemapFailed(true) })
    return () => { mounted = false }
  }, [demo, liteTiles, mapEnabled])

  useEffect(() => {
    const controller = new AbortController()
    void (staticSearch?.loadSummary ?? loadSummary)(controller.signal).then((data) => {
      if (!controller.signal.aborted) setSummary(data)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    const location = locationRequest.current
    return () => { location.id++; controller.abort(); pending.current?.abort(); pendingPath.current?.abort(); pendingWalk.current?.abort() }
  }, [staticSearch])

  useEffect(() => {
    if (!routeRequested || !submitted || !selected || !result?.routingGraphId) return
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
  }, [result, routeRequested, selected, submitted])

  const destination = useMemo(() => coordinates(longitude, latitude), [longitude, latitude])
  const origin = useMemo(() => coordinates(originLongitude, originLatitude), [originLongitude, originLatitude])
  const mapCurbs = demo ? demoCurbs : summary?.mapCurbs
  const mapFacilities = demo ? demoFacilities : summary?.mapFacilities
  const features = useMemo(() => {
    const curbLines = new Map<string, { id: string; geometry: CurbCandidate['geometry']; color: string; sideOffset?: number }>()
    if (layers.Curbs) {
      const sourceLines = result?.candidates.filter((candidate) => candidate.kind === 'CURB_SEGMENT') ?? summary?.overview ?? []
      for (const { id, geometry } of sourceLines) curbLines.set(id, { id, geometry, color: '#526573' })
    }
    for (const candidate of [...(mapCurbs ?? []), ...(result?.candidates ?? [])]) {
      if (candidate.kind !== 'OSM_CURB' || !candidate.osm.geometry) continue
      const sweeping = layers.Sweeping && candidate.sweeping
      if (layers.Curbs || sweeping) curbLines.set(candidate.id, { id: candidate.id,
        geometry: candidate.osm.geometry, color: sweeping ? '#bf611c' : '#286395',
        sideOffset: candidate.osm.side === 'LEFT' ? -2.5 : candidate.osm.side === 'RIGHT' ? 2.5 : 0 })
    }
    return [...curbLines.values()].map((feature) => ({ type: 'Feature' as const, ...feature }))
  }, [layers.Curbs, layers.Sweeping, mapCurbs, result, summary])
  const garages = useMemo(() => {
    if (!layers.Garages) return []
    const points = new Map<string, MapPoint>()
    for (const candidate of [...(mapFacilities ?? []), ...(result?.candidates ?? [])]) {
      if (candidate.kind === 'PARKING_FACILITY' && candidate.osm.point) points.set(candidate.id, candidate.osm.point)
    }
    return [...points].map(([id, point]) => ({ id, point }))
  }, [layers.Garages, mapFacilities, result])
  const fittedMeterRoute = meterRoute?.routing
  const resultBounds = useMemo<Bounds | undefined>(() => {
    if (!destination || !result?.candidates.length) return undefined
    let [west, south] = destination
    let [east, north] = destination
    const route = fittedMeterRoute ?? path?.routing
    const points = [...result.candidates.flatMap<readonly number[]>((candidate) => candidate.kind === 'CURB_SEGMENT' ? candidate.geometry.coordinates :
        candidate.kind === 'METER_SPACE' ? [candidate.meter.point] : candidate.osm.geometry?.coordinates ??
          (candidate.osm.point ? [candidate.osm.point] : [])),
      ...(route?.driving.geometry ?? []), ...(route?.walking.geometry ?? [])]
    for (const [x, y] of points) {
      west = Math.min(west, x)
      east = Math.max(east, x)
      south = Math.min(south, y)
      north = Math.max(north, y)
    }
    return east - west <= 0.5 ? [west, south, east, north] : undefined
  }, [destination, result, path, fittedMeterRoute])
  const mapBounds = (mapEnabled ? summary?.mapBounds ?? summary?.meterBrowseBounds : undefined) ?? summary?.bounds ?? resultBounds
  const selectedCandidate = result?.candidates.find(({ id }) => id === selected)
  const selectedMapCandidate = mapCurbs?.find(({ id }) => id === selected) ?? mapFacilities?.find(({ id }) => id === selected)
  const selectedOSM = selectedCandidate && 'osm' in selectedCandidate ? selectedCandidate.osm : selectedMapCandidate?.osm
  const selectedCurb = selectedCandidate?.kind === 'CURB_SEGMENT' ? selectedCandidate : undefined
  const districtNames = [...new Set(summary?.permitDistrictMap?.features.flatMap(({ properties }) =>
    typeof properties?.district === 'string' ? [properties.district] : []) ?? [])].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }))
  const selectedIsLead = selectedCandidate?.kind === 'RESIDENTIAL_LEAD'
  const selectedFacility = (selectedCandidate ?? selectedMapCandidate)?.kind === 'PARKING_FACILITY'
  const selectedLine = selectedOSM?.geometry?.coordinates ?? selectedCurb?.geometry.coordinates
  const linePoint = selectedLine?.[Math.floor(selectedLine.length / 2)]
  const streetLeads = useMemo(() => result?.candidates.flatMap(candidate => candidate.kind === 'RESIDENTIAL_LEAD' && candidate.osm.point ? [{ id: candidate.id, point: candidate.osm.point }] : []) ?? [], [result])
  const parkingPoint: MapPoint | undefined = selectedMeter?.point ?? selectedCandidate?.routing?.anchor ?? selectedOSM?.point ??
    (linePoint?.length === 2 ? [linePoint[0], linePoint[1]] : undefined)
  const parkedSweeping = parked?.curbId ? mapCurbs?.find(({ id }) => id === parked.curbId)?.sweeping : undefined
  const activeFilters = Number(!!filters.price) + Number(!!filters.kind) + Number(filters.permits) + Number(filters.hideSweeping)
  const results = result?.candidates.map((candidate) => {
    if (candidate.kind !== 'METER_SPACE' || (staticSearch && !liteMetersByID)) return candidate
    const updated = liteMetersByID?.get(candidate.meter.id)
    if (updated) return { ...candidate, meter: updated, occupancy: updated.status }
    const meter = meterStates.byID.get(candidate.meter.id) ?? { ...candidate.meter, status: 'UNKNOWN' as const }
    return { ...candidate, meter, occupancy: meter.status }
  })
  const viewportCounts = useMemo(() => countLoadedMeters(meterViewport.meters), [meterViewport.meters])
  const liteRadius = last?.radiusMeters
  const liteSpaces = result?.nearby.meterSpaces
  const liteNearby = useMemo(() => currentLiteMeters && submitted && liteRadius && liteSpaces
    ? nearbyLiteMeters(currentLiteMeters, submitted.destination, liteRadius) : undefined,
  [currentLiteMeters, submitted, liteRadius, liteSpaces])
  const liteCounts = useMemo(() => liteNearby && countLoadedMeters(liteNearby.map(row => row.meter)), [liteNearby])
  const radiusCounts = staticMeters ? liteCounts ?? result?.meterCounts : searched.nearby
  const filtered = results?.filter((candidate) => (!submitted?.vacantOnly || candidate.occupancy === 'VACANT') && matchesParkingFilters(candidate, filters))
  const shown = filtered && liteNearby && result
    ? surfaceLiteVacancies(filtered, liteNearby, result.resultCap, (candidate) => matchesParkingFilters(candidate, filters))
    : filtered
  const inView = useMemo(() => meterBounds && showMeters ? meterStates.points.filter(({ point }) =>
    containsPoint(meterBounds, point)).slice(0, 60) : [],
  [meterBounds, meterStates.points, showMeters])
  const hasSweeping = !!(mapCurbs?.some(({ sweeping }) => sweeping) || result?.candidates.some(({ sweeping }) => sweeping))
  const mapStatus = picking ? picking === 'walk' ? 'Tap your walking start.' : 'Tap the map to set your ' + picking + '.' :
    !showMeters ? '' : localMeters ? localMeters.limited ? 'Zoom in to see all meter points' : '' : meterViewport.failed ? 'Meter updates unavailable' :
      !demo && !meterViewport.view ? 'Loading parking reports…' :
        meterViewport.view?.zoomIn ? 'Zoom in to see all locations' : ''
  const canRoute = Boolean(submitted && result?.routingGraphId && (selectedMeter || selectedCandidate)) &&
    (!selectedSearchMeter || !searched.changed)
  const emptyResults = activeFilters ? 'No shortlisted options match these filters.' : submitted?.vacantOnly
    ? 'No fresh vacancy reports for this search. Try All locations.'
    : 'No parking locations covered by these sources in this search.'

  function resetResults() {
    locationRequest.current.id++
    setLocationStatus('')
    pending.current?.abort()
    pendingPath.current?.abort()
    pendingWalk.current?.abort()
    setWalkBack(undefined)
    setPath(undefined)
    setPathFailed(false)
    setMeterFocus(undefined)
    setRouteRequested(false)
    setSubmitted(undefined)
    setWaiting(false)
    setResult(undefined)
    setInitialMeters(undefined)
    select('')
    setSelectedMeter('')
    setError('')
  }

  function chooseCandidate(id: string, route = false) {
    setReviewFocus(undefined)
    setRouteRequested(route)
    setMeterFocus(undefined)
    if (selected === id) return
    pendingPath.current?.abort()
    setPath(undefined)
    setPathFailed(false)
    select(id)
    if (id) setSelectedMeter('')
  }

  function setPoint(which: 'destination' | 'origin', point: MapPoint, name: string) {
    setReviewFocus(undefined)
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

  function useLocation() {
    if (!navigator.geolocation) {
      setLocationStatus('Location is unavailable. Enter an origin or pick one on the map.')
      return
    }
    const request = ++locationRequest.current.id
    setLocationStatus('Waiting for location permission…')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== locationRequest.current.id) return
      const { longitude, latitude } = coords
      if (!Number.isFinite(longitude) || Math.abs(longitude) > 180 || !Number.isFinite(latitude) || Math.abs(latitude) > 85) {
        setLocationStatus('That location is outside the supported map.')
        return
      }
      setPoint('origin', [longitude, latitude], 'Current location')
      setLocationStatus('Origin set for this search.')
    }, (error) => {
      if (request !== locationRequest.current.id) return
      setLocationStatus(error.code === 1 ? 'Location permission was denied. Enter an address or pick on the map.' :
        'Could not determine your location. Enter an address or pick on the map.')
    }, { maximumAge: 0, timeout: 10000 })
  }

  function togglePick(which: 'destination' | 'origin') {
    locationRequest.current.id++
    setLocationStatus('')
    const next = picking === which ? null : which
    setPicking(next)
    if (next) setSheetOpen(false)
    if (next && tripOptions.current) tripOptions.current.open = false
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
    if (tripOptions.current) tripOptions.current.open = false
    void fetchResults({ destination, journey, origin, rankMode, stayMinutes: minutes, parkingType: filters.kind || undefined,
      departureAt, vacantOnly: metersEnabled && !staticMeters && meterLayer === 'fresh' })
  }

  function changeRanking(mode: RankMode) {
    setRankMode(mode)
    resetResults()
    if (submitted) void fetchResults({ ...submitted, rankMode: mode })
  }

  function changeAvailabilityFilter(layer: typeof meterLayer) {
    setMeterLayer(layer)
    if (metersEnabled && submitted && Boolean(submitted.vacantOnly) !== (layer === 'fresh')) {
      resetResults()
      void fetchResults({ ...submitted, vacantOnly: layer === 'fresh' })
    } else {
      chooseMeter('')
    }
  }

  async function fetchResults(query: SearchInput) {
    const controller = new AbortController()
    pending.current = controller
    setPicking(null)
    setWaiting(true)
    try {
      const { found, started, received } = await (staticSearch?.findCandidates ?? findCandidates)(query, controller.signal)
      if (controller.signal.aborted) return
      if (found.snapshotSHA256 !== summary?.snapshotSHA256) throw new Error('The snapshot changed. Reload the search.')
      if (found.ranking.mode !== query.rankMode) throw new Error('Ranking did not match the selected mode.')
      if (found.meterSnapshot) {
        setInitialMeters({ started, received, view: {
          ...found.meterSnapshot, nearby: found.meterCounts, truncated: false, zoomIn: false,
          meters: found.candidates.flatMap((candidate) => candidate.kind === 'METER_SPACE' ? [candidate.meter] : []),
        } })
      }
      setSubmitted({ ...query, departureAt: found.departureAt })
      setResult(found)
      setSheetOpen(true)
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Private search is unavailable.')
    } finally {
      if (!controller.signal.aborted) setWaiting(false)
    }
  }

  function chooseMeter(id: string, route = false, center?: MapPoint) {
    chooseCandidate('', route)
    setSelectedMeter(id)
    setMeterFocus(center)
    if (id) setSheetOpen(false)
  }

  function viewRegulations(westwood: boolean) {
    const feature = regulationReview?.features.find(row => (row.properties.group === 'FIELD_UNKNOWN') === westwood)
    if (!feature) return
    const line = feature.geometry.type === 'LineString' ? feature.geometry.coordinates : feature.geometry.coordinates[0]
    const [longitude, latitude] = line[0]
    selectRegulation('')
    setReviewFocus([longitude, latitude])
  }

  function chooseResult(id: string) {
    const candidate = shown?.find((row) => row.id === id)
    if (candidate?.kind === 'METER_SPACE') chooseMeter(candidate.meter.id, true, candidate.meter.point)
    else chooseCandidate(id, true)
    setSheetOpen(false)
  }

  function pickRoute() {
    if (!submitted && selectedMeter) {
      setPoint('destination', selectedMeter.point, selectedMeter.blockface || 'Map point selected')
      return
    }
    setRouteRequested(true)
    setSheetOpen(false)
  }

  function updateParked(car?: ParkedCar) {
    if (!storeParkedCar(parkedKey, car)) { setParkedStatus('Browser storage is unavailable.'); return }
    pendingWalk.current?.abort()
    setWalkBack(undefined)
    setParked(car)
    setParkedStatus(car ? 'Saved on this browser.' : 'Saved location cleared.')
  }

  function saveSelection() {
    if (!parkingPoint) return
    const curbId = !demo && (selectedCandidate ?? selectedMapCandidate)?.kind === 'OSM_CURB' ? selected : undefined
    updateParked({ point: parkingPoint, label: (selectedMeter?.blockface || selectedOSM?.street || selectedCurb?.street || 'Saved parking').slice(0, 700), curbId })
    setSheetOpen(true)
  }

  async function routeToParked(from: MapPoint) {
    if (!parked || !summary?.routingGraphId) return
    pendingWalk.current?.abort()
    const controller = new AbortController()
    pendingWalk.current = controller
    setPicking(null)
    setWalkBack(undefined)
    setParkedStatus('Finding walking directions…')
    try {
      const route = await send<RoutingLeg>('/private/walk-back', controller.signal, { from, to: parked.point })
      if (controller.signal.aborted) return
      if (!route.geometry?.length) { setParkedStatus('A local walking route is unavailable.'); setSheetOpen(true); return }
      setWalkBack(route)
      setParkedStatus(route.seconds === undefined ? 'Walking route on map.' : `${Math.max(1, Math.ceil(route.seconds / 60))} min walk to saved parking.`)
      setSheetOpen(false)
    } catch {
      if (!controller.signal.aborted) { setParkedStatus('A local walking route is unavailable.'); setSheetOpen(true) }
    }
  }

  function saveReminder() {
    const content = parkedSweeping?.nextStart && parkedSweeping.nextEnd && sweepingReminder(parkedSweeping.nextStart, parkedSweeping.nextEnd)
    if (!content) { setParkedStatus('No upcoming supported sweeping window.'); return }
    const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'curbos-sweeping.ics'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const walkPoints = walkBack?.geometry
  const walkBounds = useMemo(() => walkPoints?.reduce<Bounds>((bounds, [lon, lat]) => [Math.min(bounds[0], lon), Math.min(bounds[1], lat),
    Math.max(bounds[2], lon), Math.max(bounds[3], lat)], [180, 85, -180, -85]), [walkPoints])

  return <main className="private-preview search-page">
    {failed && <p className="preview-status" role="alert">The private search corpus is unavailable. Check the launcher and reload.</p>}
    {!summary && !failed && <p className="preview-status" role="status">Loading private search corpus…</p>}
    {summary && <>
      <div className="search-workspace">
        <section className="search-map" id="trip-map" aria-label="Parking map">
          {mapBounds && (!mapEnabled || demo || basemap || basemapFailed) ?
            <PrivateEvidenceMap bounds={mapBounds} evidence={{ features, garages, streetLeads, onDistrict: selectDistrict, permitDistricts: layers.Districts ? summary.permitDistrictMap : undefined, curbReview: staticSearch?.curbReview,
              regulationReview, osmRestrictions, onRegulation: selectRegulation,
              onBounds: metersEnabled || demo ? setMeterBounds : undefined,
              onSelect: (id) => { if (!picking && (result?.candidates.some((candidate) => candidate.id === id) ||
                mapCurbs?.some((candidate) => candidate.id === id) || mapFacilities?.some((candidate) => candidate.id === id))) chooseCandidate(id) } }}
              meters={showMeters ? { points: meterStates.points, asOf: meterAsOf, knownOnly, cluster: knownOnly,
                selected: selectedMeterId, onSelect: chooseMeter } : undefined}
              touchPan selectedId={selected} basemap={demo ? demoBasemap : basemap} destination={{ point: destination, origin,
                focus: reviewFocus ?? meterFocus ?? focus, parkingPoint: selectedOSM?.point, savedCar: parked?.point,
                resultBounds: reviewFocus ? undefined : walkBounds ?? (meterFocus && !activeRoute ? undefined : resultBounds), picking: !!picking,
                onPick: (point) => { if (picking === 'walk') void routeToParked(point); else if (picking) setPoint(picking, point, 'Map point selected') },
                drivePath: walkPoints ? undefined : activeRoute?.driving.geometry, walkPath: walkPoints ?? activeRoute?.walking.geometry,
                returning: !!walkPoints }} /> :
            <p className="preview-empty" role="status">{mapBounds ? 'Loading the local map…' : 'Choose a destination to see parking.'}</p>}
          <div className="map-tools">
            <div className="map-layers" role="group" aria-label="Map layers">
              {(Object.keys(layers) as (keyof typeof layers)[]).map((layer) => {
                if ((layer === 'Regulations' && !staticSearch?.regulationReview && !staticSearch?.osmRestrictions?.length) || (layer === 'Districts' && !summary.permitDistrictMap?.features.length) ||
                    (liteTiles && ((layer === 'Parking' && !staticMeters) || (layer === 'Sweeping' && !hasSweeping)))) return null
                const available = layer === 'Parking' ? metersEnabled || demo : layer === 'Sweeping' ? hasSweeping :
                  layer === 'Garages' ? !!(mapFacilities?.length || result?.nearby.facilities) : true
                return <button key={layer} type="button" disabled={!available} aria-pressed={!!available && layers[layer]}
                  onClick={() => { if (layer === 'Regulations') setReviewFocus(undefined); setLayers((previous) => ({ ...previous, [layer]: !previous[layer] })) }}>{layer === 'Districts' ? 'Permits' : layer}</button>
              })}
            </div>
            {showMeters && <div className="map-legend" role="group" aria-label="Last reported occupancy legend">
              <strong>{liteFeed?.data?.active ? 'Sensor reports' : 'Last reported'}</strong><span className="legend-vacant">Vacant</span><span className="legend-occupied">Occupied</span>
              <span className="legend-older">Older report</span>
              {meterLayer === 'all' && <span className="legend-missing">No report</span>}
              <span className="legend-note">Availability may change</span>
            </div>}
            <div className="map-legend map-feature-legend" aria-label="Parking feature legend">
              {layers.Curbs && <span className="legend-curb">Mapped curb</span>}
              {layers.Sweeping && hasSweeping && <span className="legend-sweep">Sweeping</span>}
              {layers.Garages && !!mapFacilities?.length && <span className="legend-facility">Facility</span>}
              {staticSearch?.curbReview && <><span className="legend-physical-curb">City curb · 2014 imagery</span><span className="legend-driveway">Mapped driveway</span></>}
              {!!streetLeads.length && <span className="legend-lead">Unverified street lead</span>}
              {layers.Districts && !!districtNames.length && <span className="legend-district">Historical permit district</span>}
            </div>
            {!!osmRestrictions?.length && <section className="district-inspector regulation-inspector" aria-label="OSM street restrictions">
              <strong>OSM street restrictions</strong>
              <p>Source tags · {summary.osmSourceAsOf?.slice(0, 10)}. Check posted signs.</p>
              <details>
                <summary>Line legend</summary>
                <div className="regulation-legend">
                  {Object.entries(osmRestrictionColors).map(([code, entry]) =>
                    osmRestrictionCategories.has(code as keyof typeof osmRestrictionColors) &&
                    <span key={code} style={{ borderColor: entry.color }}>{entry.label}</span>)}
                </div>
                <p>Dashed lines have a condition or unknown side. Offset lines show the tagged street side.</p>
              </details>
              {selectedOSMRestriction && <div className="regulation-details">
                <p><strong>{selectedOSMRestriction.street}</strong> · {selectedOSMRestriction.categories.map(value => osmRestrictionColors[value].label).join(' · ')}</p>
                <p>{selectedOSMRestriction.side === 'UNSPECIFIED' ? 'Side unspecified' : `${selectedOSMRestriction.side.toLowerCase()} of OSM way direction`}
                  {selectedOSMRestriction.conditional && ' · See source conditions'}. Paint unobserved.</p>
                <details><summary>Original tags</summary>
                  <p><a href={'https://www.openstreetmap.org/' + selectedOSMRestriction.ref}>OSM {selectedOSMRestriction.ref}</a></p>
                  <pre>{Object.entries(selectedOSMRestriction.tags).map(([key, value]) => `${key} = ${value}`).join('\n')}</pre>
                </details>
                <button type="button" onClick={() => selectRegulation('')}>Close OSM evidence</button>
              </div>}
            </section>}
            {regulationReview && <section className="district-inspector regulation-inspector" aria-label="Private curb regulations">
              <strong>LADOT source regulations · {regulationReview.sourceAsOf.slice(0, 10)}</strong>
              <div className="map-layers" aria-label="Regulation review areas">
                {!!regulationReview.coverage.Downtown.mappedZones && <button type="button" onClick={() => viewRegulations(false)}>Downtown</button>}
                {!!regulationReview.coverage.Westwood.fieldLeads && <button type="button" onClick={() => viewRegulations(true)}>Westwood</button>}
              </div>
              <div className="regulation-legend">
                {Object.entries(regulationColors).map(([code, entry]) => (code !== 'FIELD_UNKNOWN' || !!regulationReview.coverage.Westwood.fieldLeads) &&
                  <span key={code} style={{ borderColor: entry.color }}>{entry.label}</span>)}
              </div>
              <p>{regulationReview.coverage.Downtown.mappedZones.toLocaleString()} Downtown source zones · {regulationReview.coverage.Westwood.mappedZones} Westwood CDS zones.</p>
              <p>Dashed lines need review. Paint and current restrictions are unverified.</p>
              {selectedRegulation && <div className="regulation-details">
                {selectedRegulation.properties.group === 'FIELD_UNKNOWN' ?
                  <p>City curb boundary · {selectedRegulation.properties.imageryYear} imagery. Signs, paint and current curb side unknown.</p> : <>
                    <p><strong>{selectedRegulation.properties.street}</strong> · {selectedRegulation.properties.categories?.map(value => regulationColors[value].label).join(' · ')}</p>
                    <p>Source side {selectedRegulation.properties.side} · {selectedRegulation.properties.qa === 'EXCLUDED' ? 'Excluded from parking search' : 'Source evidence only'}</p>
                    <details><summary>Source policies and QA</summary>
                      <p>DS13 Zone {selectedRegulation.id}</p>
                      <p>{selectedRegulation.properties.qaReasons?.join(', ')}</p>
                      {selectedRegulation.properties.policyIds?.map(id => <pre key={id}>{JSON.stringify(regulationReview.policies[id], null, 2)}</pre>)}
                    </details>
                  </>}
                <button type="button" onClick={() => selectRegulation('')}>Close evidence</button>
              </div>}
            </section>}
            {layers.Districts && !!districtNames.length && <div className="district-inspector">
              <label>Permit district <select value={district} onChange={event => selectDistrict(event.target.value)}>
                <option value="">Pick on the map or select</option>
                {districtNames.map(name => <option key={name} value={name}>{name}</option>)}
              </select></label>
              {district && <p>Source boundary · LADOT {summary.permitDistrictSourceAsOf?.slice(0, 10)}. Posted restrictions vary by street. Check the signs.</p>}
            </div>}
            {walkBack && !picking ? <p className="map-status" role="status" aria-label="Walking route">{parkedStatus}</p> :
              mapStatus && <p className="map-status" role="status">{mapStatus}</p>}
          </div>
          {(selectedMeter || selectedCandidate || selectedMapCandidate) && <div className="map-parking-card" aria-label="Selected parking" role="region">
            <button type="button" className="selection-close" aria-label="Close parking details" onClick={() => chooseMeter('')}>×</button>
            <ParkingCard meter={selectedMeter} street={selectedCurb?.street} osm={selectedOSM} streetLead={selectedIsLead}
              asOf={selectedMeterTime} sweeping={selectedCandidate?.sweeping ?? selectedMapCandidate?.sweeping}
              permitDistrict={selectedCandidate?.permitDistrict} permitDistrictSourceAsOf={summary.permitDistrictSourceAsOf}
              stayConflict={!!selectedCandidate && overListedStay(selectedCandidate, result?.stayMinutes)}
              routing={activeRoute ?? selectedMeterCandidate?.routing ?? selectedCandidate?.routing}
              distance={selectedMeterCandidate?.distanceMeters ?? selectedCandidate?.distanceMeters ??
                liteNearby?.find(({ meter }) => meter.id === selectedMeterId)?.distanceMeters}
              action={canRoute ? (routeRequested ? undefined : selectedFacility ? 'Route to map point' : 'Show route') : !submitted && selectedMeter ? 'Use as destination' : undefined}
              onAction={pickRoute} onDetails={() => diagnostics.current?.showModal()} />
            {parkingPoint && <button type="button" className="save-parked-button" onClick={saveSelection}>I parked here</button>}
            {!demo && parkingPoint && <div className="parking-navigation" aria-label="Open selected parking in a maps app">
              {navigationLinks(parkingPoint).map(([provider, url]) =>
                <a key={provider} href={url} target="_blank" rel="noopener noreferrer">{provider}</a>)}
            </div>}
            <p className="selection-route-status">Rules unverified{!demo && ' · Arrival availability unknown'}</p>
            {routeRequested && canRoute && <p className="selection-route-status" role="status">
              {activeRoute?.driving.geometry || activeRoute?.walking.geometry ? selectedFacility ? 'Route to mapped reference point' : 'Route on map' :
                pathFailed || meterRoute ? 'Route unavailable' : 'Finding route…'}
            </p>}
          </div>}
          <div className="map-attribution">
            {beta || liteTiles ? <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors · ODbL</a> : summary.kind === 'REAL_SOURCE' ?
              <button type="button" onClick={() => diagnostics.current?.showModal()}>LADOT CDS · Campos et al. · CC BY 4.0</button> :
              <span>{summary.attribution}</span>}
            {betaDownload && <a href={betaDownload}>Download OSM data</a>}
            {staticMeters ? <a href="https://data.lacity.org/d/e7h6-4a3e">LADOT · LA ExpressPark</a> :
              metersEnabled && summary.kind === 'REAL_SOURCE' && <span> · LADOT meters</span>}
            {regulationReview && <a href="https://doi.org/10.48321/D1JQ1J" title={regulationReview.attribution}>LADOT Code the Curb · CC BY 4.0</a>}
            {(staticSearch?.curbReview || !!regulationReview?.coverage.Westwood.fieldLeads) && <span>City of LA Bureau of Engineering · Local review</span>}
            {!demo && !beta && !liteTiles && (mapEnabled || geocoderEnabled || summary.routingGraphId || summary.osmSourceSHA256) &&
              <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>}
          </div>
        </section>

        <aside className="trip-sidebar" aria-label="Parking planner">
          <div className="planner-top">
            <header className="search-header">
              <h1 aria-label="Find parking nearby">Curb<span>OS</span></h1>
              {demo && <span className="demo-label">Synthetic demo</span>}
              {beta && <span className="demo-label">Map beta</span>}
              {liteTiles && <span className="demo-label">Greater LA Lite</span>}
              <button type="button" className="planner-details" onClick={() => diagnostics.current?.showModal()}>Diagnostics</button>
            </header>
            <form className="search-controls" onSubmit={search} aria-label="Destination search">
              <PlaceInput label="Destination" suggest={staticSearch?.suggestPlaces} value={destinationName} selected={!!destination} enabled={geocoderEnabled}
                onEdit={(name) => { resetResults(); setDestinationName(name); setLongitude(''); setLatitude(''); setFocus(undefined) }}
                onChoose={(place) => setPoint('destination', place.point, place.label + (place.approximate ? ' (approximate)' : ''))} />
              <TripModePicker mode={journey} onChange={(mode) => { resetResults(); setJourney(mode) }} showDescription={false} />
              <div className="search-action-row">
                <details className="search-advanced" ref={tripOptions}>
                  <summary>{departure && departureChoices.length ? 'Scheduled' : demo && staticSearch ? 'Sample time' : 'Leave now'} · {stay ? stay + ' min' : 'Any duration'}</summary>
                  <div className="search-options">
                    {summary.routingGraphId && <PlaceInput label="Origin (optional)" value={originName} selected={!!origin}
                      enabled={geocoderEnabled}
                      onEdit={(name) => { resetResults(); setOriginName(name); setOriginLongitude(''); setOriginLatitude('') }}
                      onChoose={(place) => setPoint('origin', place.point, place.label + (place.approximate ? ' (approximate)' : ''))} />}
                    {!demo && summary.routingGraphId && <>
                      <button type="button" className="locate-origin" onClick={useLocation}>Use my location for origin</button>
                      {locationStatus && <small role="status">{locationStatus}</small>}
                    </>}
                    <label>Scheduled time (Los Angeles)
                      <input type="datetime-local" value={departure}
                        onChange={(event) => { resetResults(); setDeparture(event.target.value); setOccurrence('') }} />
                    </label>
                    {departureChoices.length === 2 && <label>Clock-change occurrence
                      <select value={occurrence} onChange={(event) => { resetResults(); setOccurrence(event.target.value) }}>
                        <option value="">Choose an occurrence</option>
                        {departureChoices.map((value, i) => <option key={value} value={i}>{i === 0 ? 'First' : 'Second'} · {localTime(value)}</option>)}
                      </select>
                    </label>}
                    <div className="search-coordinates">
                      <label>Planned stay (min)
                        <input type="number" min="1" max="10080" step="1" placeholder="Any duration" value={stay}
                          onChange={(event) => { resetResults(); setStay(event.target.value) }} />
                      </label>
                      {!staticSearch && <label>Sort results
                        <select value={rankMode} disabled={waiting} onChange={(event) => changeRanking(event.target.value as RankMode)}>
                          {Object.entries(rankModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
                        </select>
                      </label>}
                    </div>
                    <label>Parking type <select value={filters.kind} disabled={waiting} onChange={(event) => {
                      const kind = event.target.value as ParkingFilters['kind']
                      setFilters({ ...filters, kind })
                      if (submitted) { resetResults(); void fetchResults({ ...submitted, parkingType: kind || undefined }) }
                    }}>
                      <option value="">Any type</option><option value="street">Street</option><option value="garage">Garage / lot</option>
                    </select></label>
                    {mapBounds && <div className="search-option-actions">
                      <button type="button" aria-pressed={picking === 'destination'} onClick={() => togglePick('destination')}>{picking === 'destination' ? 'Cancel' : 'Pick destination on map'}</button>
                      {summary.routingGraphId && <button type="button" aria-pressed={picking === 'origin'} onClick={() => togglePick('origin')}>{picking === 'origin' ? 'Cancel' : 'Pick origin on map'}</button>}
                    </div>}
                    <details className="coordinate-options"><summary>Enter coordinates manually</summary>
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
                  </div>
                </details>
                <button type="submit" className="search-submit" disabled={waiting}>{waiting ? 'Searching…' : 'Search'}</button>
              </div>
            </form>
            {(metersEnabled || demo) && <div className="parking-filter" role="group" aria-label="Parking availability">
              <button type="button" aria-pressed={meterLayer === 'known'} disabled={waiting} onClick={() => changeAvailabilityFilter('known')}>Last reported</button>
              {!staticMeters && <button type="button" aria-pressed={meterLayer === 'fresh'} disabled={waiting} onClick={() => changeAvailabilityFilter('fresh')}>Fresh only</button>}
              <button type="button" aria-pressed={meterLayer === 'all'} disabled={waiting} onClick={() => changeAvailabilityFilter('all')}>All locations</button>
            </div>}
            {error && <p className="planner-error" role="alert">{error}</p>}
          </div>

          <section className={'results-sheet' + (sheetOpen ? ' results-sheet--open' : '')} aria-label="Search results">
            <button type="button" className="mobile-sheet-toggle" aria-expanded={sheetOpen}
              onClick={() => setSheetOpen(!sheetOpen)}>{result ? 'Search results' : 'Parking in view'}</button>
            <div className="sheet-content">
              <h2>{result ? 'Nearby parking' : 'Parking in view'}</h2>
              {(parked || parkedStatus) && <section className="saved-car" aria-label="Saved parking">
                {parked && <>
                  <h3>Saved parking</h3><p>{parked.label}</p>
                  {parkedSweeping?.nextStart && <p>Next listed sweeping · {localTime(parkedSweeping.nextStart)}</p>}
                  <div>
                    <button type="button" onClick={() => { setWalkBack(undefined); chooseMeter('', false, parked.point); setSheetOpen(false) }}>Show car</button>
                    {summary.routingGraphId && <button type="button" onClick={() => { setPicking('walk'); setSheetOpen(false) }}>Walk back</button>}
                    {parkedSweeping?.nextStart && <button type="button" onClick={saveReminder}>Calendar reminder</button>}
                    <button type="button" onClick={() => updateParked()}>Clear car</button>
                  </div>
                </>}
                {parkedStatus && <p role="status">{parkedStatus}</p>}
              </section>}
              {staticMeters ? <p className="sheet-note">
                {liteFeed?.data?.active && liteFeed.data.checkedAt ? <>
                  LADOT checked <time dateTime={liteFeed.data.checkedAt}>{localTime(liteFeed.data.checkedAt)}</time>.
                </> : liteFeed?.data?.checkedAt ? 'Automatic updates delayed · showing last reports.' : <>
                  LADOT snapshot <time dateTime={staticMeters.view.asOf}>{localTime(staticMeters.view.asOf)}</time>.
                  {liteFeed?.failed && ' Automatic updates unavailable.'}
                </>}
                {' '}Check availability on arrival.
                {result && last && <> {result.nearby.meterSpaces} meter spaces within {last.radiusMeters} m.</>}
                {liteFeed?.data?.active && liteCounts && result && <> {liteCounts.vacant} fresh vacancy reports within this radius.</>}
              </p> : liteTiles && <p className="sheet-note">Mapped options and street leads. No meter snapshot in this build.</p>}
              {result && <details className="result-filters">
                <summary>Filters{activeFilters ? ` · ${activeFilters}` : ''}</summary>
                <div>
                  <label>Price <select value={filters.price} onChange={(event) => setFilters({ ...filters, price: event.target.value as ParkingFilters['price'] })}>
                    <option value="">Any price</option><option value="no">Source-listed free</option><option value="yes">Source-listed paid</option>
                  </select></label>
                  <label><input type="checkbox" checked={filters.permits} disabled={!summary.permitDistrictSourceAsOf}
                    onChange={(event) => setFilters({ ...filters, permits: event.target.checked })} />Permit district hints</label>
                  <label><input type="checkbox" checked={filters.hideSweeping} disabled={!result.stayMinutes}
                    onChange={(event) => setFilters({ ...filters, hideSweeping: event.target.checked })} />Hide sweeping conflicts</label>
                </div>
              </details>}
              {shown && <ParkingPlan candidates={shown} journey={journey} stay={result?.stayMinutes} onSelect={chooseResult} />}
              {result ? <>
                {shown?.length ? <RankedCandidates candidates={shown} historical={false}
                  asOf={staticMeters ? meterAsOf : searched.asOf ?? searchMeterPin?.asOf} selected={selectedMeterId ? 'meter:' + selectedMeterId : selected}
                  routeAvailable={Boolean(result.routingGraphId)}
                  permitDistrictSourceAsOf={summary.permitDistrictSourceAsOf} stay={result.stayMinutes}
                  onSelect={chooseResult} /> : <p className="sheet-note" role="status">{emptyResults}</p>}
                {searched.changed && <p className="sheet-note" role="status">Meter inventory changed. Search again.</p>}
              </> : <div className="browse-results">
                <GroupedParkingCards items={inView} address={(meter) => meter.blockface} limit={12} render={(meter) =>
                  <ParkingCard key={meter.id} meter={meter} asOf={meterAsOf}
                    action="Show on map" onAction={() => { chooseMeter(meter.id, false, meter.point); setSheetOpen(false) }} />} />
                {!inView.length &&
                  <p className="sheet-note">{mapStatus || 'Choose a destination or explore the map.'}</p>}
              </div>}
            </div>
            <p className="rules-note">{demo && staticSearch ? 'Fictional map and fixed sample reports.' : 'Rules unverified · Check signs on arrival'}</p>
          </section>
        </aside>
      </div>
      <dialog className="planner-diagnostics" ref={diagnostics} aria-labelledby="diagnostics-title">
        <header>
          <h2 id="diagnostics-title">Diagnostics</h2>
          <form method="dialog"><button>Close</button></form>
        </header>
        {!staticSearch && !beta && !liteTiles && <button type="button" onClick={inspect}>Evidence inspector</button>}
        {demo && staticSearch && <p>Sample observations are frozen at {localTime(demoReportTime)}. Routes and live observations are unavailable in this demo.</p>}
        {build && <p>Build <code>{build}</code></p>}
        {liteTiles && betaDownload && <p><a href="./demo/">Open synthetic demo</a></p>}
        {metersEnabled && <>
          {!staticMeters && <ProviderStatus provider={(meterViewport.view ?? searched.view)?.provider} />}
          {meterViewport.view && <MeterStatistics label={knownOnly ? 'Regional map reports' : 'Loaded map points'}
            counts={viewportCounts} lastReported={meterLayer !== 'fresh'} />}
          {radiusCounts && last && <MeterStatistics label={'Search radius · ' + last.radiusMeters.toLocaleString() + ' m'}
            counts={radiusCounts} lastReported={!!staticMeters && !liteFeed?.data?.active} />}
        </>}
        {result && last && <section aria-label="Search diagnostics">
          <h3>Destination search</h3>
          <p>{submitted?.origin ? 'Departure' : 'Intended curb arrival'} {localTime(result.departureAt)} · {result.stayMinutes ? result.stayMinutes + ' min planned' : 'Any duration'}</p>
          <p>{result.nearby.meterSpaces} nearby meter spaces · {result.nearby.curbSegments} nearby curb segments within {last.radiusMeters.toLocaleString()} m.</p>
          <p>{result.nearby.osmCurbs ?? 0} {demo && staticSearch ? 'sample' : 'OSM'} curb sides · {result.nearby.facilities ?? 0} mapped facilities{liteTiles && ' · ' + (result.nearby.streetLeads ?? 0) + ' unverified street leads'}</p>
          <p>{shown?.length ?? 0} shown. Counts describe each source. Physical overlap is unverified.</p>
          <RankingContext policy={result.ranking} />
          <RankingDiagnostics candidates={shown ?? []} policy={result.ranking} />
          <h3>Search radius details</h3>
          <p>{result.stopReason === 'CANDIDATE_TARGET' ? 'Candidate target reached.' : 'Maximum search radius reached.'}
            {result.truncated ? ' Shortlisted up to ' + result.resultCap + ' records.' : ''}</p>
          <ol>{result.steps.map((step) => <li key={step.radiusMeters}>{step.radiusMeters} m · {step.matchCount} matches</li>)}</ol>
        </section>}
        {selectedMeter && selectedMeterView && <MeterPanel meter={selectedMeter} view={selectedMeterView}
          routing={meterRoute?.routing} estimate={selectedMeterCandidate?.routing} lastReported={selectedMeter.status === 'STALE' || (!!staticMeters && !liteFeed?.data?.active)}
          snapshot={!!staticMeters && !liteFeed?.data?.view.freshSeconds}
          pending={!meterRoute} canRoute={canRoute && routeRequested} close={() => diagnostics.current?.close()} />}
        {selectedCandidate?.routing && <RouteDetails estimate={selectedCandidate.routing} path={path?.routing}
          waiting={canRoute && routeRequested && !path && !pathFailed} failed={pathFailed} />}
        {selectedCurb && <CandidateDetails candidate={selectedCurb} source={summary} />}
        {selectedOSM && <section aria-label={demo ? 'Synthetic source evidence' : 'OpenStreetMap evidence'}>
          <h3>{demo ? 'Synthetic source evidence' : 'OpenStreetMap evidence'}</h3>
          <p>{selectedOSM.ref} · {selectedOSM.side ?? 'Facility map anchor'} · {summary.osmSourceAsOf}</p>
          <p>Way geometry describes the mapped street, with physical curb placement and legal rules unverified.</p>
          <dl>{Object.entries(selectedOSM.tags).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        </section>}
        <section aria-label="Source coverage and provenance">
          <h3>Source coverage and provenance</h3>
          <p>{summary.title}</p>
          <p>{summary.attribution}</p>
          <p>{summary.kind === 'SYNTHETIC_FIXTURE' ? 'Synthetic fixture' : summary.datasetWide ? 'Private source snapshot' : 'Private source Area'} · {summary.searchableCount} searchable of {summary.scopedCount} Zones · {summary.excludedCount} quarantined</p>
          <p>Conditional CRS84. Source CRS and physical curb placement remain unverified.</p>
          <dl>
            <dt>Search snapshot SHA-256</dt><dd><code>{summary.snapshotSHA256}</code></dd>
            {summary.osmSourceSHA256 && <><dt>OpenStreetMap PBF SHA-256 · {summary.osmSourceAsOf}</dt>
              <dd><code>{summary.osmSourceSHA256}</code> · <a href="https://www.openstreetmap.org/copyright">OpenStreetMap ODbL</a></dd></>}
            {summary.routingGraphId && <><dt>Local OSRM graph</dt><dd><code>{summary.routingGraphId}</code></dd></>}
            {summary.areaId && <><dt>Source Area</dt><dd>{summary.areaId}</dd></>}
            <dt>Captured batch</dt><dd>{summary.batchId}</dd>
            <dt>Original QA report SHA-256</dt><dd><code>{summary.reportSHA256}</code></dd>
            {summary.artifacts.map((artifact) => <div key={artifact.role}>
              <dt>{artifact.role} · {artifact.sourceAsOf}</dt>
              <dd>{artifact.reference}<br />{artifact.id}<br /><code>{artifact.sha256}</code></dd>
            </div>)}
          </dl>
        </section>
      </dialog>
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

function containsPoint([west, south, east, north]: Bounds, [x, y]: MapPoint) {
  return x >= west && y >= south && x <= east && y <= north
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
