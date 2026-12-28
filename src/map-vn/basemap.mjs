// This file and vietnam.json are identical in the Web and Expo repositories.
// The native WebView gets the very same style at build time. Never load a remote style first.
export const release = 'vn-33-2024-v1';
const source = 'vn-islands';
const attribution =
  '<a href="https://vanban.chinhphu.vn/?docid=212097&amp;pageid=27160">Địa danh biển đảo · BTNMT</a> · ' +
  '<a href="https://openmaptiles.org/styles/positron/">Positron (tùy chỉnh)</a>';

// Selection geometry only. Never render these polygons as boundaries or use them for routing.
// The extra water-name check catches long, clipped labels outside the two island groups.
const offshore = {
  type: 'Polygon',
  coordinates: [
    [
      [110.5, 17.9],
      [114.4, 17.9],
      [118.4, 12.4],
      [117.4, 9.4],
      [115.5, 6.5],
      [111, 6.3],
      [110.5, 17.9],
    ],
  ],
};
const waterLabels = {
  type: 'Polygon',
  coordinates: [
    [
      [109, 5],
      [119, 5],
      [119, 21],
      [109, 21],
      [109, 5],
    ],
  ],
};

function regionalLayer(layer) {
  if (layer.type !== 'symbol' && layer['source-layer'] !== 'boundary') return layer;
  // 'within' alone would let lines crossing the region through.
  const filter = ['all', layer.filter ?? true, ['>', ['distance', offshore], 0]];
  if (layer['source-layer'] === 'water_name') {
    filter.push([
      'any',
      ['!', ['in', ['get', 'class'], ['literal', ['sea', 'ocean']]]],
      ['>', ['distance', waterLabels], 0],
    ]);
  }
  const text = layer.layout?.['text-field'];
  if (!text || text[0] === 'to-string') return { ...layer, filter };
  return {
    ...layer,
    filter,
    layout: {
      ...layer.layout,
      'text-field': ['coalesce', ['get', 'name:vi'], text],
      // On a phone the full-size country name can be pushed west of the mainland
      // by the archipelago label. Keep its geographic anchor and scale only VN.
      ...(layer.id === 'label_country_1'
        ? {
            'text-variable-anchor': ['center', 'bottom', 'top'],
            'text-padding': 0,
            'text-size': [
              'interpolate',
              ['linear'],
              ['zoom'],
              1,
              9,
              4,
              ['match', ['get', 'iso_a2'], 'VN', 13, 17],
              5,
              17,
            ],
          }
        : {}),
    },
  };
}

function labels(id, kind, minzoom, size, colour, layout, extra = {}) {
  return {
    id,
    type: 'symbol',
    source,
    minzoom,
    ...extra,
    filter: ['==', ['get', 'kind'], kind],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Regular'],
      'text-size': size,
      'text-max-width': 15,
      'text-padding': 3,
      ...layout,
    },
    paint: { 'text-color': colour, 'text-halo-color': '#f6fcff', 'text-halo-width': 1.5 },
  };
}

const detail = {
  'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
  'text-radial-offset': 0.55,
};
const localLayers = [
  // Point symbols describe locations, never the area or shape of the feature.
  {
    id: 'vn-island-symbols',
    type: 'circle',
    source,
    minzoom: 3,
    filter: ['==', ['get', 'kind'], 'island'],
    paint: {
      'circle-color': '#236954',
      'circle-stroke-color': '#f8ffff',
      'circle-stroke-width': 0.7,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 1.25, 8, 2.6, 12, 3],
    },
  },
  labels('vn-banks', 'bank', 9, 11, '#36687e', { 'text-font': ['Noto Sans Italic'] }),
  labels('vn-rocks', 'rock', 9, 11, '#395c6a', {}),
  labels('vn-clusters', 'area', 7, 12, '#30596e', {}, { maxzoom: 10 }),
  labels('vn-island-names', 'island', 7, 12, '#163f36', {
    ...detail,
    // Keep the country visible in close-ups after the group label leaves the frame.
    'text-field': [
      'step',
      ['zoom'],
      ['get', 'name'],
      10,
      ['concat', ['get', 'name'], '\n(Việt Nam)'],
    ],
  }),
  labels(
    'vn-sea',
    'sea',
    3,
    ['interpolate', ['linear'], ['zoom'], 3, 11, 6, 16, 9, 21],
    '#245f82',
    { 'text-font': ['Noto Sans Italic'], 'text-letter-spacing': 0.1, 'text-allow-overlap': true },
    { maxzoom: 10 },
  ),
  labels(
    'vn-archipelagos',
    'group',
    3,
    ['interpolate', ['linear'], ['zoom'], 3, 10, 5, 13, 8, 16],
    '#134e63',
    {
      'text-font': ['Noto Sans Bold'],
      'text-line-height': 1.15,
      'text-anchor': 'top',
      'text-offset': [0, 0.7],
      'text-allow-overlap': true,
    },
    { maxzoom: 10 },
  ),
];

export function vietnamStyle(data) {
  const { version, base, places } = data;
  // A synchronous drift check for a mixed/stale bundle. Tests also pin the finished style's SHA-256.
  const json = JSON.stringify(data);
  let checksum = 0;
  for (let i = 0; i < json.length; i++)
    checksum = (Math.imul(checksum, 31) + json.charCodeAt(i)) | 0;
  if (
    checksum !== 890874919 ||
    version !== release ||
    places.length !== 183 ||
    base.layers.length !== 55 ||
    base.sources.openmaptiles.url !== 'https://tiles.openfreemap.org/planet' ||
    base.layers.some((l) => l.type === 'raster' || (l.source && l.source !== 'openmaptiles'))
  )
    throw new Error('Unexpected basemap release');

  const features = places.map(([id, name, kind, lon, lat], i) => {
    if (
      id !== (i < 50 ? 'HS' + (i + 1) : 'TS' + (i - 49)) ||
      !name ||
      !(lon > 110 && lon < 118 && lat > 6 && lat < 18)
    )
      throw new Error('Invalid gazetteer entry');
    return {
      type: 'Feature',
      properties: { id, kind, name: kind === 'group' ? name + '\n(Việt Nam)' : name },
      geometry: { type: 'Point', coordinates: [lon, lat] },
    };
  });
  // Typographic anchor only. It is not a geographic extent or an administrative feature.
  features.push({
    type: 'Feature',
    properties: { kind: 'sea', name: 'Biển Đông' },
    geometry: { type: 'Point', coordinates: [113.7, 13.15] },
  });
  return {
    ...base,
    metadata: { 'wolfari:release': release },
    sources: {
      openmaptiles: { ...base.sources.openmaptiles },
      [source]: { type: 'geojson', attribution, data: { type: 'FeatureCollection', features } },
    },
    layers: [...base.layers.map(regionalLayer), ...localLayers],
  };
}

// A local GeoJSON tile (or a route) never means the online basemap is ready.
// Allow isolated tile loss after startup, but surface persistent loss and critical source errors.
export function watchBasemap(map, ready, unavailable) {
  let loaded = false;
  let stopped = false;
  let failures = 0;
  let timer = setTimeout(fail, 12000);
  function fail() {
    if (stopped) return;
    stop();
    unavailable();
  }
  function load() {
    if (stopped || loaded) return;
    clearTimeout(timer);
    loaded = true;
    ready();
  }
  function error(event) {
    if (stopped || event.sourceId === 'route' || event.sourceId === 'points') return;
    if (
      !loaded ||
      event.sourceId === 'vn-islands' ||
      /glyph|font|sprite/i.test(String(event.error))
    ) {
      fail();
    } else if (++failures === 3) {
      timer = setTimeout(fail, 6000);
    }
  }
  function data(event) {
    if (loaded && event.sourceId === 'openmaptiles' && event.tile?.state === 'loaded') {
      failures = 0;
      clearTimeout(timer);
    }
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
    map.off('load', load);
    map.off('error', error);
    map.off('sourcedata', data);
    map.off('webglcontextlost', fail);
  }
  map.on('load', load);
  map.on('error', error);
  map.on('sourcedata', data);
  map.on('webglcontextlost', fail);
  return stop;
}
