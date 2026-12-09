import type { StyleSpecification } from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import labelFont from '../fonts/dm-sans-latin.woff2?url'

export async function loadPrivateBasemap(tileURL?: string): Promise<StyleSpecification> {
  const { addProtocol } = await import('maplibre-gl')
  addProtocol('pmtiles', new Protocol().tile)

  const namespace = document.getElementById('root')?.hasAttribute('data-beta') ? '/beta' : '/private'
  // Fixed source and font paths keep every map asset on the private loopback server.
  return {
    version: 8,
    'font-faces': { 'DM Sans': new URL(labelFont, location.origin).href },
    sources: {
      osm: { type: 'vector', url: 'pmtiles://' + (tileURL ?? location.origin + namespace + '/basemap.pmtiles') },
    },
    layers: [
      { id: 'base', type: 'background', paint: { 'background-color': '#ebe9e0' } },
      { id: 'parks', type: 'fill', source: 'osm', 'source-layer': 'park', paint: { 'fill-color': '#cadcc3' } },
      { id: 'water', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': '#bfd8db' } },
      { id: 'buildings', type: 'fill', source: 'osm', 'source-layer': 'building', minzoom: 13,
        paint: { 'fill-color': '#d9d1c3', 'fill-outline-color': '#cdc3b2' } },
      { id: 'road-outlines', type: 'line', source: 'osm', 'source-layer': 'transportation',
        filter: ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry', 'path']]]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#cecabd', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 17, 13, 19, 25] } },
      { id: 'roads', type: 'line', source: 'osm', 'source-layer': 'transportation',
        filter: ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry']]]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#ead4a1', 'path', '#c6b98d', '#faf9f4'],
          'line-width': ['interpolate', ['linear'], ['zoom'],
            10, 0.6, 17, ['match', ['get', 'class'], ['path', 'service'], 3, 10], 19, 21],
        } },
      { id: 'road-labels', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 12,
        filter: ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry', 'path']]]],
        layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['get', 'name:latin'],
          'text-size': 13, 'text-font': ['DM Sans'], 'text-max-angle': 30 },
        paint: { 'text-color': '#504e43', 'text-halo-color': '#faf9f4', 'text-halo-width': 1.4 } },
      { id: 'area-labels', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 9, maxzoom: 14,
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'suburb', 'neighbourhood']]],
        layout: { 'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']], 'text-font': ['DM Sans'],
          'text-size': 13, 'text-padding': 9 },
        paint: { 'text-color': '#3e5445', 'text-halo-color': '#faf9f4', 'text-halo-width': 1.3 } },
      { id: 'places', type: 'symbol', source: 'osm', 'source-layer': 'poi', minzoom: 14,
        filter: ['in', ['get', 'class'], ['literal', ['attraction', 'college', 'hospital', 'library', 'marketplace',
          'museum', 'park', 'railway', 'school', 'stadium', 'theatre', 'townhall', 'university']]],
        layout: { 'text-field': ['get', 'name:latin'], 'text-size': 12,
          'text-font': ['DM Sans'], 'text-max-width': 10, 'text-padding': 4, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
        paint: { 'text-color': '#326150', 'text-halo-color': '#f4f3ec', 'text-halo-width': 1.5 } },
    ],
  }
}

export const demoBasemap: StyleSpecification = {
  version: 8,
  'font-faces': { 'DM Sans': labelFont },
  sources: {
    streets: { type: 'geojson', data: { type: 'MultiLineString', coordinates: [
      ...[-0.0025, -0.0015, -0.0006, 0.0002, 0.001, 0.0019].map(x => [[x, -0.0025], [x, 0.0025]]),
      ...[-0.0022, -0.001, -0.0002, 0.00065, 0.0014, 0.0022].map(y => [[-0.0039, y], [0.0039, y]]),
    ] } },
    park: { type: 'geojson', data: { type: 'Polygon', coordinates: [[
      [0.00025, 0.0007], [0.00095, 0.0007], [0.00095, 0.00135], [0.00025, 0.00135], [0.00025, 0.0007],
    ]] } },
  },
  layers: [
    { id: 'ground', type: 'background', paint: { 'background-color': '#e9e9dc' } },
    { id: 'park', source: 'park', type: 'fill', paint: { 'fill-color': '#b8d7b8' } },
    { id: 'streets', source: 'streets', type: 'line', paint: { 'line-color': '#fbfcf5', 'line-width': 8 } },
  ],
}
