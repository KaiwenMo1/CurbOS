import { meterMarkerAppearance } from './private-preview/meterEvidence'
import { osmRestrictionColors, osmRestrictionKey, regulationColors, type OSMRestriction, type RegulationReview } from './private-preview/regulationReview'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { ErrorEvent as MapErrorEvent, ExpressionSpecification, GeoJSONSource, Map as LibreMap, MapLayerMouseEvent, MapMouseEvent, StyleSpecification } from 'maplibre-gl'
import labelFont from './fonts/dm-sans-latin.woff2?url'
import workerURL from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url&no-inline'
import type { Bounds, Zone } from './discovery/client'

const startupTimeoutMs = 15_000
const evidenceLayer = 'curbos-source-evidence'
const meterLayer = 'curbos-meter-points'
const garageLayer = 'curbos-garages'
const previewStyle: StyleSpecification = {
  version: 8,
  'font-faces': { 'DM Sans': labelFont },
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e9ede8' } }],
}

function permittedStyleURL(value?: string) {
  const candidate = value?.trim()
  if (!candidate || /[\\\s]/.test(candidate)) return undefined

  try {
    const url = new URL(candidate, window.location.origin)
    const sameOriginPath = candidate.startsWith('/') && !candidate.startsWith('//') &&
      url.origin === window.location.origin
    const httpsURL = /^https:\/\/[^/]/i.test(candidate) && url.protocol === 'https:'
    if ((sameOriginPath || httpsURL) && !url.username && !url.password) {
      return url.href
    }
  } catch {
    return undefined
  }
}

export type MapPoint = readonly [number, number]

type MapFeature = Pick<Zone, 'type' | 'id' | 'geometry'> & { color?: string; sideOffset?: number }

type Evidence = {
  features: MapFeature[]
  curbReview?: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>
  regulationReview?: RegulationReview
  osmRestrictions?: OSMRestriction[]
  onRegulation?(id: string): void
  permitDistricts?: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>
  garages?: { id: string; point: MapPoint }[]
  streetLeads?: { id: string; point: MapPoint }[]
  onDistrict?(district: string): void
  onBounds?(bounds: Bounds | null): void
  onSelect(id: string): void
}

export type MeterPoint = { id: string; point: MapPoint; status: 'VACANT' | 'OCCUPIED' | 'STALE' | 'UNKNOWN' | 'NO_COVERAGE'; reported?: string; observedAt?: string }

type MeterOverlay = {
  points: MeterPoint[]
  asOf?: string
  knownOnly?: boolean
  cluster?: boolean
  selected: string
  onSelect(id: string): void
}

type DestinationTool = {
  point?: MapPoint
  origin?: MapPoint
  parkingPoint?: MapPoint
  savedCar?: MapPoint
  returning?: boolean
  drivePath?: MapPoint[]
  walkPath?: MapPoint[]
  focus?: MapPoint
  resultBounds?: Bounds
  picking: boolean
  onPick(point: MapPoint): void
}

function MapCanvas({ style, evidence, initialBounds, selectedId, destination, meters, touchPan }: {
  style: string | StyleSpecification
  evidence?: Evidence
  initialBounds?: Bounds
  selectedId?: string | null
  destination?: DestinationTool
  meters?: MeterOverlay
  touchPan?: boolean
}) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LibreMap | undefined>(undefined)
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [failedFeatures, setFailedFeatures] = useState<MapFeature[]>()
  const sourceVersion = useRef(0)
  const discoveryEnabled = Boolean(evidence)
  const features = evidence?.features
  const publishBounds = useEffectEvent((bounds: Bounds | null) => evidence?.onBounds?.(bounds))
  const selectFeature = useEffectEvent((id: string) => {
    if (!destination?.picking) evidence?.onSelect(id)
  })
  const selectLead = useEffectEvent((event: MapLayerMouseEvent) => {
    const ref = event.features?.[0]?.properties.ref
    if (!destination?.picking && typeof ref === 'string') evidence?.onSelect(ref)
  })
  const selectDistrict = useEffectEvent((event: MapLayerMouseEvent) => {
    const district = event.features?.[0]?.properties.district
    if (!destination?.picking && typeof district === 'string') evidence?.onDistrict?.(district)
  })
  const pickPoint = useEffectEvent((event: MapMouseEvent) => {
    if (!destination?.picking) return
    const { lng, lat } = event.lngLat.wrap()
    if (Math.abs(lat) <= 85) destination.onPick([lng, lat])
  })
  const selectMeter = useEffectEvent((event: MapLayerMouseEvent) => {
    if (destination?.picking) return
    const first = event.features?.[0]
    if (typeof first?.id !== 'string' || first.geometry.type !== 'Point') return
    const [x, y] = first.geometry.coordinates
    // Separate SpaceIDs can share an exact location. Repeated taps cycle those reports.
    const matches = [...new Set((event.features ?? []).flatMap(({ id, geometry }) =>
      typeof id === 'string' && geometry.type === 'Point' && geometry.coordinates[0] === x && geometry.coordinates[1] === y ? [id] : [],
    ))].sort()
    const index = matches.indexOf(meters?.selected ?? '')
    meters?.onSelect(matches[(index + 1) % matches.length])
  })
  const expandCluster = useEffectEvent((event: MapLayerMouseEvent, source: string) => {
    if (destination?.picking) return
    const map = mapRef.current
    const feature = event.features?.[0]
    const id = feature?.properties.cluster_id
    if (!map || typeof id !== 'number' || feature?.geometry.type !== 'Point') return
    const [lng, lat] = feature.geometry.coordinates
    void map.getSource<GeoJSONSource>(source)?.getClusterExpansionZoom(id).then((zoom) => {
      if (mapRef.current === map) map.easeTo({ center: [lng, lat], zoom, duration: 200 })
    }).catch(() => { /* Cluster can disappear on refresh. */ })
  })
  const showMeters = meters !== undefined
  const meterPoints = meters?.points
  const meterAsOf = meters?.asOf
  const knownMetersOnly = meters?.knownOnly ?? false
  const selectedMeter = meters?.selected
  const clusterMeters = meters?.cluster ?? false
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || status !== 'ready' || !showMeters) return
    const clusters = meterLayer + '-clusters'
    const counts = meterLayer + '-counts'
    map.addSource(meterLayer, { type: 'geojson', promoteId: 'space_id', cluster: clusterMeters,
      clusterMaxZoom: 14, clusterRadius: 36, clusterProperties: {
        vacant_count: ['+', ['case', ['==', ['get', 'state'], 'VACANT'], 1, 0]],
      }, data: { type: 'FeatureCollection', features: [] } })
    if (clusterMeters) {
      map.addLayer({
        id: clusters, source: meterLayer, type: 'circle', filter: ['has', 'point_count'],
        paint: { 'circle-color': ['case', ['==', ['get', 'vacant_count'], 0], '#aa3531',
          ['==', ['get', 'vacant_count'], ['get', 'point_count']], '#13745a', '#47576a'], 'circle-radius': 16,
          'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
      })
      map.addLayer({
        id: counts, source: meterLayer, type: 'symbol', filter: ['has', 'point_count'],
        layout: { 'text-field': ['to-string', ['get', 'point_count']], 'text-font': ['DM Sans'], 'text-size': 13, 'text-allow-overlap': true },
        paint: { 'text-color': '#fff' },
      })
    }
    map.addLayer({
      id: meterLayer, source: meterLayer, type: 'circle',
      filter: ['!', ['has', 'point_count']],
      layout: { 'circle-sort-key': ['case', ['get', 'selected'], 2, ['get', 'opacity']] },
      paint: {
        'circle-radius': ['case', ['get', 'selected'], 10, 5.5],
        'circle-color': ['match', ['get', 'state'], 'VACANT', '#087c4f', 'OCCUPIED', '#b73036', '#646f78'],
        'circle-opacity': ['case', ['get', 'hollow'], 0, ['get', 'opacity']],
        'circle-stroke-color': ['case', ['get', 'selected'], '#132820', ['get', 'hollow'],
          ['match', ['get', 'state'], 'VACANT', '#48896b', 'OCCUPIED', '#b26364', '#646f78'], '#fff'],
        'circle-stroke-width': ['case', ['get', 'hollow'], 1.5, 1],
      },
    })
    const onClick = (event: MapLayerMouseEvent) => selectMeter(event)
    const onCluster = (event: MapLayerMouseEvent) => expandCluster(event, meterLayer)
    map.on('click', meterLayer, onClick)
    if (clusterMeters) map.on('click', clusters, onCluster)
    return () => {
      if (mapRef.current !== map) return
      map.off('click', meterLayer, onClick)
      if (clusterMeters) map.off('click', clusters, onCluster)
      if (map.getLayer(meterLayer)) map.removeLayer(meterLayer)
      if (map.getLayer(counts)) map.removeLayer(counts)
      if (map.getLayer(clusters)) map.removeLayer(clusters)
      if (map.getSource(meterLayer)) map.removeSource(meterLayer)
    }
  }, [status, showMeters, clusterMeters])
  useLayoutEffect(() => {
    if (!meterPoints || status !== 'ready') return
    const source = mapRef.current?.getSource<GeoJSONSource>(meterLayer)
    if (!source) return
    source.setData({
      type: 'FeatureCollection',
      features: meterPoints.flatMap((meter) => {
        const { visible, ...appearance } = meterMarkerAppearance(meter, meterAsOf, knownMetersOnly)
        return visible ? [{
          type: 'Feature', geometry: { type: 'Point', coordinates: [...meter.point] },
          properties: { space_id: meter.id, selected: meter.id === selectedMeter, ...appearance },
        }] : []
      }),
    })
  }, [status, meterPoints, selectedMeter, meterAsOf, knownMetersOnly, clusterMeters])
  const garages = evidence?.garages
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || status !== 'ready' || !garages?.length) return
    const label = garageLayer + '-label'
    const clusters = garageLayer + '-clusters'
    map.addSource(garageLayer, { type: 'geojson', promoteId: 'garage_id', cluster: true,
      clusterMaxZoom: 14, clusterRadius: 47, data: {
      type: 'FeatureCollection', features: garages.map(({ id, point }) => ({ type: 'Feature',
        geometry: { type: 'Point', coordinates: [...point] }, properties: { garage_id: id },
      })),
    } })
    map.addLayer({ id: garageLayer, source: garageLayer, type: 'circle', filter: ['!', ['has', 'point_count']],
      paint: { 'circle-color': '#244965', 'circle-radius': 9, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.4 },
    })
    map.addLayer({ id: clusters, source: garageLayer, type: 'circle', filter: ['has', 'point_count'],
      paint: { 'circle-color': '#244965', 'circle-radius': 12, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.4 },
    })
    map.addLayer({ id: label, source: garageLayer, type: 'symbol',
      layout: { 'text-field': 'P', 'text-font': ['DM Sans'], 'text-size': 11, 'text-allow-overlap': true },
      paint: { 'text-color': '#fff' },
    })
    const onGarage = (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.id
      if (typeof id === 'string') selectFeature(id)
    }
    const onCluster = (event: MapLayerMouseEvent) => expandCluster(event, garageLayer)
    map.on('click', garageLayer, onGarage)
    map.on('click', clusters, onCluster)
    return () => {
      if (mapRef.current !== map) return
      map.off('click', garageLayer, onGarage)
      map.off('click', clusters, onCluster)
      map.removeLayer(label)
      map.removeLayer(clusters)
      map.removeLayer(garageLayer)
      map.removeSource(garageLayer)
    }
  }, [status, garages])
  const point = destination?.point
  const districts = evidence?.permitDistricts
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || status !== 'ready' || !districts?.features.length) return
    const id = 'curbos-permit-districts'
    map.addSource(id, { type: 'geojson', data: districts })
    map.addLayer({ id, source: id, type: 'fill', paint: { 'fill-color': '#78539e', 'fill-opacity': 0.14,
      'fill-outline-color': '#78539e' } }, map.getLayer(evidenceLayer) ? evidenceLayer : undefined)
    const onClick = (event: MapLayerMouseEvent) => selectDistrict(event)
    map.on('click', id, onClick)
    return () => {
      if (mapRef.current !== map) return
      map.off('click', id, onClick)
      map.removeLayer(id)
      map.removeSource(id)
    }
  }, [districts, status])
  const curbReview = evidence?.curbReview
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || status !== 'ready' || !curbReview?.features.length) return
    const id = 'curbos-city-curb-review'
    map.addSource(id, { type: 'geojson', data: curbReview })
    const color: ExpressionSpecification = ['match', ['get', 'kind'], 'driveway', '#6e55a0', '#a05200']
    map.addLayer({ id: id + '-fill', source: id, type: 'fill', paint: { 'fill-color': [...color], 'fill-opacity': 0.35 } })
    map.addLayer({ id, source: id, type: 'line', paint: { 'line-color': [...color], 'line-width': 1.4 } })
    return () => {
      if (mapRef.current !== map) return
      map.removeLayer(id)
      map.removeLayer(id + '-fill')
      map.removeSource(id)
    }
  }, [curbReview, status])
  const regulationReview = evidence?.regulationReview
  const osmRestrictions = evidence?.osmRestrictions
  const selectRegulation = useEffectEvent((event: MapLayerMouseEvent) => {
    const id = event.features?.[0]?.properties.reviewId
    if (!destination?.picking && typeof id === 'string') evidence?.onRegulation?.(id)
  })
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || status !== 'ready' || (!regulationReview?.features.length && !osmRestrictions?.length)) return
    const id = 'curbos-source-regulations'
    const dashed = id + '-unresolved'
    const features: GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString>[] = [
      ...(regulationReview?.features.map(row => ({
        type: 'Feature' as const, geometry: row.geometry,
        properties: { reviewId: row.id, color: regulationColors[row.properties.class].color,
          dashed: row.properties.qa !== 'ACCEPTED', offset: 0 },
      })) ?? []),
      ...(osmRestrictions?.map(row => ({
        type: 'Feature' as const, geometry: row.geometry,
        properties: { reviewId: osmRestrictionKey(row), color: osmRestrictionColors[row.categories[0]].color,
          dashed: row.conditional || row.side === 'UNSPECIFIED', offset: row.side === 'LEFT' ? -4 : row.side === 'RIGHT' ? 4 : 0 },
      })) ?? []),
    ]
    map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features } })
    const paint = {
      'line-color': ['get', 'color'] as ExpressionSpecification,
      'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 4, 19, 6] as ExpressionSpecification,
      'line-offset': ['interpolate', ['linear'], ['zoom'], 12, 0, 17, ['number', ['get', 'offset'], 0]] as ExpressionSpecification,
    }
    map.addLayer({ id, type: 'line', source: id, filter: ['==', ['get', 'dashed'], false], paint })
    map.addLayer({ id: dashed, type: 'line', source: id, filter: ['==', ['get', 'dashed'], true],
      paint: { ...paint, 'line-dasharray': [1.5, 1] } })
    const onClick = (event: MapLayerMouseEvent) => selectRegulation(event)
    map.on('click', [id, dashed], onClick)
    return () => {
      if (mapRef.current !== map) return
      map.off('click', [id, dashed], onClick)
      map.removeLayer(dashed)
      map.removeLayer(id)
      map.removeSource(id)
    }
  }, [regulationReview, osmRestrictions, status])
  const streetLeads = evidence?.streetLeads
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || status !== 'ready' || !streetLeads?.length) return
    const id = 'curbos-street-leads'
    map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection',
      features: streetLeads.map(({ id: ref, point }) => ({ type: 'Feature',
        geometry: { type: 'Point', coordinates: [...point] }, properties: { ref } })),
    } })
    map.addLayer({ id, source: id, type: 'circle', paint: { 'circle-radius': 5,
      'circle-color': '#fff9ed', 'circle-stroke-color': '#70582a', 'circle-stroke-width': 2 } })
    const onClick = (event: MapLayerMouseEvent) => selectLead(event)
    map.on('click', id, onClick)
    return () => {
      if (mapRef.current !== map) return
      map.off('click', id, onClick)
      map.removeLayer(id)
      map.removeSource(id)
    }
  }, [status, streetLeads])
  const focus = destination?.focus
  const resultBounds = destination?.resultBounds
  useLayoutEffect(() => {
    if (status !== 'ready' || !resultBounds) return
    const [west, south, east, north] = resultBounds
    mapRef.current?.fitBounds([west, south, east, north], { padding: 48, maxZoom: 18, duration: 0 })
  }, [resultBounds, status])
  useLayoutEffect(() => {
    if (status === 'ready' && focus && !resultBounds) {
      mapRef.current?.jumpTo({ center: [...focus], zoom: 16 })
    }
  }, [focus, resultBounds, status])
  const origin = destination?.origin
  const parkingPoint = destination?.parkingPoint
  const savedCar = destination?.savedCar
  const drivePath = destination?.drivePath
  const walkPath = destination?.walkPath
  const returning = destination?.returning
  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || status !== 'ready') return
    const layers: string[] = []
    for (const [id, path, color] of [['curbos-drive', drivePath, '#1557a0'], ['curbos-walk', walkPath, returning ? '#58398e' : '#a35417']] as const) {
      if (!path?.length) continue
      map.addSource(id, { type: 'geojson', data: { type: 'LineString', coordinates: path.map((coordinate) => [...coordinate]) } })
      map.addLayer({ id, source: id, type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': color, 'line-width': 5, ...(id === 'curbos-walk' && { 'line-dasharray': [1.5, 1.5] }) },
      })
      layers.push(id)
    }
    for (const [id, location, color] of [['curbos-destination', point, '#172d25'], ['curbos-origin', origin, '#1557a0'],
      ['curbos-facility', parkingPoint, '#795629'], ['curbos-saved-car', savedCar, '#58398e']] as const) {
      if (!location) continue
      map.addSource(id, { type: 'geojson', data: { type: 'Point', coordinates: [...location] } })
      map.addLayer({ id, source: id, type: 'circle',
        paint: { 'circle-color': color, 'circle-radius': 7, 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' } })
      layers.push(id)
    }
    return () => {
      if (mapRef.current !== map) return
      for (const id of layers) {
        if (map.getLayer(id)) map.removeLayer(id)
        if (map.getSource(id)) map.removeSource(id)
      }
    }
  }, [point, origin, parkingPoint, savedCar, drivePath, walkPath, returning, status])

  useLayoutEffect(() => {
    const map = mapRef.current
    if (!map || status !== 'ready' || !features?.length) return

    // Each view gets its own worker source. Remove the previous layer before
    // paint so MapLibre cannot substitute old tiles while the next source loads.
    const source = `${evidenceLayer}-${++sourceVersion.current}`
    let current = true
    let added = false
    try {
      map.addSource(source, { type: 'geojson', promoteId: 'source_zone_id', data: {
        type: 'FeatureCollection', features: features.map(({ type, id, geometry, color, sideOffset }) =>
          ({ type, geometry, properties: { source_zone_id: id, ...(sideOffset && { sideOffset }), ...(color && { color }) } })),
      } })
      added = true
      map.addLayer({ id: evidenceLayer, source, type: 'line',
        layout: { 'line-cap': 'round' }, paint: {
          'line-color': initialBounds ? ['to-color', ['get', 'color']] : '#64728c', 'line-width': initialBounds ? 2 : 4,
          ...(initialBounds && { 'line-offset': ['interpolate', ['linear'], ['zoom'], 12, 0, 17, ['number', ['get', 'sideOffset'], 0]] }),
        },
      })
    } catch {
      queueMicrotask(() => { if (current) setFailedFeatures(features) })
    }
    return () => {
      current = false
      if (mapRef.current !== map || !added) return
      if (map.getLayer(evidenceLayer)) map.removeLayer(evidenceLayer)
      if (map.getSource(source)) map.removeSource(source)
    }
  }, [features, initialBounds, status])

  useLayoutEffect(() => {
    const map = mapRef.current
    if (selectedId === undefined || !map?.getLayer(evidenceLayer)) return
    map.setPaintProperty(evidenceLayer, 'line-width', ['case', ['==', ['id'], selectedId ?? ''], 5, 2])
    // A replacement geometry source recreates the layer even if selection stays the same.
  }, [features, selectedId, status])

  useEffect(() => {
    const element = container.current
    if (!element) return

    let stopped = false
    let loaded = false
    let map: LibreMap | undefined
    const startupTimeout = window.setTimeout(markUnavailable, startupTimeoutMs)

    function removeMap() {
      const activeMap = map
      if (!activeMap) return

      map = undefined
      mapRef.current = undefined
      if (initialBounds) activeMap.off('click', onPick)
      activeMap.off('load', onLoad)
      activeMap.off('error', onError)
      activeMap.off('webglcontextlost', markUnavailable)
      if (discoveryEnabled && loaded) {
        activeMap.off('moveend', onBounds)
        activeMap.off('resize', onBounds)
        activeMap.off('click', evidenceLayer, onSelect)
        publishBounds(null)
      }
      activeMap.remove()
    }

    function markUnavailable() {
      if (stopped) return

      stopped = true
      window.clearTimeout(startupTimeout)
      setStatus('unavailable')
      // Let MapLibre finish dispatching the event before removing the map.
      queueMicrotask(removeMap)
    }

    function onLoad() {
      if (stopped || loaded || !map) return

      loaded = true
      window.clearTimeout(startupTimeout)
      if (discoveryEnabled) {
        try {
          if (map.getLayer(evidenceLayer)) throw new Error('Reserved evidence layer already exists')
          map.on('moveend', onBounds)
          map.on('resize', onBounds)
          map.on('click', evidenceLayer, onSelect)
          onBounds()
        } catch {
          markUnavailable()
          return
        }
      }
      if (initialBounds) map.on('click', onPick)
      mapRef.current = map
      setStatus('ready')
    }

    function onBounds() {
      const bounds = map?.getBounds()
      if (bounds) publishBounds([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()])
    }

    function onPick(event: MapMouseEvent) { pickPoint(event) }

    function onSelect(event: MapLayerMouseEvent) {
      const id = event.features?.[0]?.id
      if (typeof id === 'string') selectFeature(id)
    }

    function onError({ error }: MapErrorEvent) {
      // MapLibre 6.19 reports worker failure through its generic map error event.
      if (!loaded || error.message.startsWith('Worker failed to load.')) markUnavailable()
    }

    async function startMap(target: HTMLDivElement) {
      try {
        const [{ Map, NavigationControl, setWorkerUrl }] = await Promise.all([
          import('maplibre-gl'),
          import('maplibre-gl/dist/maplibre-gl.css'),
        ])
        if (stopped) return

        // Vite serves the worker as a same-origin asset with its own build hash.
        setWorkerUrl(workerURL)
        map = new Map({
          container: target,
          style,
          cooperativeGestures: !touchPan,
          ...(initialBounds && {
            attributionControl: false,
            bounds: [...initialBounds] as [number, number, number, number],
            fitBoundsOptions: { padding: 48, maxZoom: 18, duration: 0 },
          }),
        })
        map.on('load', onLoad)
        map.on('error', onError)
        map.on('webglcontextlost', markUnavailable)
        map.addControl(new NavigationControl({ showCompass: false }))
      } catch {
        markUnavailable()
      }
    }

    void startMap(element)
    return () => {
      stopped = true
      window.clearTimeout(startupTimeout)
      removeMap()
    }
  }, [discoveryEnabled, initialBounds, style, touchPan])

  return (
    <>
      <div className={`map-canvas${destination?.picking ? ' map-canvas--picking' : ''}`} ref={container} inert={status !== 'ready'} />
      <div className="map-message" role="status">
        {status === 'loading' && <p>{initialBounds ? 'Loading source map…' : 'Loading basemap…'}</p>}
        {status === 'ready' && failedFeatures && failedFeatures === features && <p>Map evidence layer unavailable. Use the source segment selector.</p>}
        {status === 'unavailable' && (
          <>
            <span className="map-symbol" aria-hidden="true" />
            <p>Map rendering unavailable</p>
            <p>Check browser WebGL support and the configured map source, then reload.</p>
          </>
        )}
      </div>
    </>
  )
}

export function MapViewport({ styleURL, evidence }: { styleURL?: string; evidence?: Evidence }) {
  const style = permittedStyleURL(styleURL)

  return (
    <section className="map-viewport" aria-label="Map viewport">
      {style ? (
        <MapCanvas key={style} style={style} evidence={evidence} />
      ) : (
        <div className="map-message">
          <span className="map-symbol" aria-hidden="true" />
          <p>Basemap not configured</p>
          <p>Set an approved map style to show streets.</p>
        </div>
      )}
    </section>
  )
}

export function PrivateEvidenceMap({ bounds, evidence, selectedId, destination, basemap, meters, touchPan }: {
  bounds: Bounds
  evidence: Evidence
  selectedId: string | null
  destination?: DestinationTool
  basemap?: StyleSpecification
  meters?: MeterOverlay
  touchPan?: boolean
}) {
  return <section className="map-viewport" aria-label="Private source map">
    <MapCanvas style={basemap ?? previewStyle} evidence={evidence} initialBounds={bounds} selectedId={selectedId} destination={destination} meters={meters} touchPan={touchPan} />
  </section>
}
