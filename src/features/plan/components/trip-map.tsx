import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  LoaderCircle,
  MapPinOff,
  Maximize,
  Minimize,
  Plus,
  Minus,
  Scan,
  ZoomIn,
} from 'lucide-react';
import type * as MapLibre from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap, Marker, StyleSpecification } from 'maplibre-gl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import { detailOffset, groupMapPoints, tripFrame, type MapRouteStatus } from '../map-model';
import type { BBox, Coordinate, RouteCredit } from '../plan-repository';
import { CreditLinks } from './route-mode';

/** One catalogue suggestion, separate from numbered itinerary stops. */
export interface MapPoint {
  id: string;
  name: string;
  coordinate: Coordinate;
}

/** Free vector tiles from OpenFreeMap (OpenStreetMap data), no key needed. */
const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    openstreetmap: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: [{ id: 'openstreetmap', type: 'raster', source: 'openstreetmap' }],
};
/** Both basemaps link here themselves, so a route's own credit to it is not repeated. */
const BASEMAP_CREDIT = 'https://www.openstreetmap.org/copyright';
const LOAD_TIMEOUT = 12_000;
const ROUTE_WAIT_MS = 350;

// Keep the provider's labels, boundaries and zoom-dependent detail on the light basemap.
const landscape = {
  water: '#b9deef',
  park: '#d9edd8',
  landcover_wood: '#c0dfc8',
};
const roads = {
  waterway: '#8ac6df',
  highway_major_casing: '#c7c8bd',
  highway_major_inner: '#fffdf3',
  highway_motorway_casing: '#dbbd86',
  highway_motorway_inner: '#ffedbc',
};

type MapLib = typeof MapLibre;

/** Retained only by the current itinerary page when its map is hidden. */
export type TripCamera = {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
};

// Wait for a measurable canvas and give the initial road geometry a short head start.
// Once opened, the gate stays open even when queries refetch or the layout changes.
function useMapStart(container: RefObject<HTMLDivElement | null>, pending: boolean) {
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const node = container.current;
    if (started || !node) return;
    let observer: ResizeObserver | undefined;
    const measure = () => {
      if (node.clientWidth && node.clientHeight) {
        observer?.disconnect();
        setStarted(true);
      } else if (!observer && typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure);
        observer.observe(node);
      }
    };
    const timer = pending ? window.setTimeout(measure, ROUTE_WAIT_MS) : undefined;
    const frame = pending ? undefined : requestAnimationFrame(measure);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [container, pending, started]);
  return started;
}

function markerNumbers(stop: Stop) {
  return stop.visitNumbers?.join(', ') ?? String(stop.number);
}

function markerElement(stop: Stop) {
  const element = document.createElement('button');
  element.type = 'button';
  const numbers = markerNumbers(stop);
  element.setAttribute('aria-label', `${numbers}. ${stop.location.name}`);
  element.className = 'group/marker flex flex-col items-center hover:z-10 focus-visible:z-10';
  const pin = document.createElement('span');
  pin.className =
    'grid h-8 min-w-8 max-w-28 place-items-center rounded-full border-[3px] border-white bg-primary px-1 text-[13px] font-extrabold whitespace-nowrap text-primary-foreground shadow-[0_4px_12px_rgb(0_0_0/0.25)] transition-transform group-hover/marker:scale-110';
  pin.textContent = numbers;
  if ((stop.visitNumbers?.length ?? 0) > 1) {
    pin.textContent =
      numbers.length > 12 ? numbers.slice(0, numbers.lastIndexOf(',', 10)) + '…' : numbers;
    element.title = element.getAttribute('aria-label') ?? '';
  }
  const label = document.createElement('span');
  label.className =
    'pointer-events-none absolute top-full left-1/2 mt-1 max-w-36 -translate-x-1/2 truncate rounded-md bg-surface/90 px-1.5 py-0.5 text-[11px] font-bold text-ink shadow-sm group-hover/marker:opacity-100 group-focus-visible/marker:opacity-100 group-aria-pressed/marker:opacity-100';
  label.textContent = stop.location.name;
  element.append(pin, label);
  return element;
}

/** A place not on the route yet. With `action`, its "+" is a button that adds it. */
function draftElement(label: string, named: boolean, action?: string) {
  const element = document.createElement(action ? 'button' : 'span');
  if (element instanceof HTMLButtonElement) {
    element.type = 'button';
    element.title = action ?? '';
  } else element.setAttribute('role', 'img');
  element.setAttribute('aria-label', action ?? label);
  element.className = 'group/marker grid size-9 hover:z-10 focus-visible:z-10';
  const pin = document.createElement('span');
  pin.className =
    'grid place-items-center rounded-full border-[3px] border-white bg-accent text-white shadow-[0_4px_12px_rgb(0_0_0/0.3)]';
  if (action)
    pin.className +=
      ' transition-transform group-hover/marker:scale-110 group-active/marker:scale-95';
  pin.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  element.append(pin);
  if (named) {
    const name = document.createElement('span');
    name.className =
      'pointer-events-none absolute top-full left-1/2 mt-1 max-w-36 -translate-x-1/2 truncate rounded-md bg-surface/90 px-1.5 py-0.5 text-[11px] font-bold text-ink shadow-sm';
    name.textContent = label;
    element.append(name);
  }
  return element;
}

/** The map's corner takes HTML, so names and links are escaped by the DOM first. */
function creditHtml(credits: RouteCredit[]) {
  return credits
    .filter((credit) => credit.url !== BASEMAP_CREDIT)
    .map((credit) => {
      const element = document.createElement(credit.url ? 'a' : 'span');
      if (element instanceof HTMLAnchorElement && credit.url) {
        element.href = credit.url;
        element.target = '_blank';
        element.rel = 'noreferrer';
      }
      element.textContent = credit.text;
      return element.outerHTML;
    })
    .join(' | ');
}

function visibleFrame(instance: MapLibreMap): BBox {
  const bounds = instance.getBounds();
  return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
}

type Choice = { kind: 'place' | 'stop'; ids: string[] };

export function TripMap({
  stops,
  route,
  routeStatus,
  credits = [],
  fitKey = 'initial',
  controlsRef,
  cameraRef,
  showRoute,
  activeId,
  focusId = activeId,
  detailOpen = false,
  onSelect,
  points = [],
  activePointId = null,
  onSelectPoint,
  onViewChange,
  draftPin = null,
  draftLabel,
  onAddDraft,
  fullscreen = false,
  onToggleFullscreen,
  onMapClick,
  className,
}: {
  stops: Stop[];
  /** Road geometry follows visits, not the list of unique markers. Never invent a missing leg. */
  route: (Coordinate[] | null | undefined)[];
  routeStatus?: MapRouteStatus[];
  /** Whom the route service credits; the map names them in its corner. */
  credits?: RouteCredit[];
  /** Only an explicit day change should re-fit an already framed map. */
  fitKey?: string;
  controlsRef?: RefObject<HTMLDivElement | null>;
  cameraRef?: RefObject<TripCamera | null>;
  showRoute: boolean;
  activeId: string | null;
  /** A list hover may highlight a marker without moving the user's camera. */
  focusId?: string | null;
  detailOpen?: boolean;
  onSelect: (locationId: string) => void;
  points?: MapPoint[];
  activePointId?: string | null;
  onSelectPoint?: (id: string) => void;
  /** The visible frame after the map settles (load, pan, zoom). */
  onViewChange?: (bbox: BBox, reason?: 'initial' | 'selection' | 'move') => void;
  /** A place not on the route yet: a new pin, or one picked for an activity being added. */
  draftPin?: Coordinate | null;
  draftLabel?: string;
  /** When set, the "+" of a named draft pin can be pressed to put the place on the plan. */
  onAddDraft?: () => void;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  /** When set, a click on the map reports its coordinates (placing a pin). */
  onMapClick?: (point: Coordinate) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const started = useMapStart(container, showRoute && Boolean(routeStatus?.includes('loading')));
  const map = useRef<MapLibreMap | null>(null);
  const lib = useRef<MapLib | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const groupedPins = useRef(new Map<string, string[]>());
  const draft = useRef<Marker | null>(null);
  const framed = useRef<string | null>(null);
  const lastRoute = useRef<(Coordinate[] | null | undefined)[] | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  /** Whether the canvas currently shows the pin-placing cursor. */
  const crosshair = useRef(false);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [basemap, setBasemap] = useState<'vector' | 'raster'>('vector');
  const select = useRef(onSelect);
  const selectPoint = useRef(onSelectPoint);
  const viewChange = useRef(onViewChange);
  const mapClick = useRef(onMapClick);
  const addDraft = useRef(onAddDraft);
  const focus = useRef({ focusId, activePointId, detailOpen });
  useEffect(() => {
    select.current = onSelect;
    selectPoint.current = onSelectPoint;
    viewChange.current = onViewChange;
    mapClick.current = onMapClick;
    addDraft.current = onAddDraft;
  });

  function frameFor(node: HTMLDivElement) {
    const controls = controlsRef?.current;
    return tripFrame(
      stops,
      showRoute ? route : [],
      routeStatus,
      node.clientWidth,
      node.clientHeight,
      controls ? controls.getBoundingClientRect().bottom - node.getBoundingClientRect().top : 0,
    );
  }
  const readFrame = useEffectEvent(frameFor);
  const initialView = useEffectEvent((node: HTMLDivElement) => {
    framed.current = fitKey;
    return cameraRef?.current ?? readFrame(node);
  });

  useEffect(() => {
    if (!started) return;
    let cancelled = false;
    let ready = false;
    let failed = false;
    // MapLibre creates a Map before its style exists. Hold the loading instance locally
    // for cleanup and only expose it to the update effects once both sources exist.
    let created: MapLibreMap | undefined;
    const fail = () => {
      if (cancelled || ready || failed) return;
      failed = true;
      window.clearTimeout(timeout);
      if (basemap === 'vector') setBasemap('raster');
      else setState('failed');
    };
    const timeout = window.setTimeout(fail, LOAD_TIMEOUT);
    void (async () => {
      try {
        const maplibre = await import('maplibre-gl');
        await import('maplibre-gl/dist/maplibre-gl.css');
        if (cancelled || failed || !container.current) return;
        lib.current = maplibre;
        const instance = new maplibre.Map({
          container: container.current,
          style: basemap === 'vector' ? STYLE : FALLBACK_STYLE,
          // MapLibre fits these bounds before requesting tiles for the first frame.
          ...initialView(container.current),
          // The corner is added below, once the map is in view.
          attributionControl: false,
        });
        created = instance;
        instance.on('load', () => {
          if (cancelled || failed || ready) return;
          ready = true;
          window.clearTimeout(timeout);
          if (basemap === 'vector') {
            for (const [id, colour] of Object.entries(landscape)) {
              if (instance.getLayer(id)?.type === 'fill')
                instance.setPaintProperty(id, 'fill-color', colour);
            }
            for (const [id, colour] of Object.entries(roads)) {
              if (instance.getLayer(id)?.type === 'line')
                instance.setPaintProperty(id, 'line-color', colour);
            }
          }
          instance.addSource('route', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
          instance.addLayer({
            id: 'route-casing',
            type: 'line',
            source: 'route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#ffffff', 'line-width': 7 },
          });
          instance.addLayer({
            id: 'route',
            type: 'line',
            source: 'route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#0c7560', 'line-width': 3.5 },
          });
          instance.addSource('points', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
          instance.addLayer({
            id: 'points',
            type: 'circle',
            source: 'points',
            paint: {
              'circle-radius': ['case', ['boolean', ['get', 'active'], false], 19, 5],
              'circle-color': '#ce4b2d',
              'circle-opacity': ['case', ['boolean', ['get', 'active'], false], 0.22, 0.35],
            },
          });
          instance.on('click', 'points', (event) => {
            const id = event.features?.[0]?.properties?.id;
            if (typeof id === 'string') selectPoint.current?.(id);
          });
          instance.on('mouseenter', 'points', () => {
            instance.getCanvas().style.cursor = 'pointer';
          });
          instance.on('mouseleave', 'points', () => {
            instance.getCanvas().style.cursor = mapClick.current ? 'crosshair' : '';
          });
          instance.on('click', (event) => {
            mapClick.current?.({ latitude: event.lngLat.lat, longitude: event.lngLat.lng });
          });
          map.current = instance;
          setState('ready');
        });
        instance.on('error', fail);
      } catch {
        fail();
      }
    })();
    const placed = markers.current;
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      if (map.current === created) map.current = null;
      created?.remove();
      placed.clear();
      framed.current = null;
      lastRoute.current = null;
      draft.current = null;
      crosshair.current = false;
    };
  }, [basemap, started]);

  // Placing a pin: a crosshair cursor while the map waits for a click, and the unsaved pin.
  const placing = Boolean(onMapClick);
  useEffect(() => {
    const instance = map.current;
    if (state !== 'ready' || !instance || crosshair.current === placing) return;
    crosshair.current = placing;
    instance.getCanvas().style.cursor = placing ? 'crosshair' : '';
  }, [state, placing]);
  const draftAction =
    draftLabel && onAddDraft ? t('planTools.pin.addToDay', { name: draftLabel }) : undefined;
  const draftKey = draftPin
    ? `${draftPin.latitude},${draftPin.longitude},${draftLabel},${draftAction}`
    : '';
  useEffect(() => {
    const instance = map.current;
    const maplibre = lib.current;
    draft.current?.remove();
    draft.current = null;
    if (state !== 'ready' || !instance || !maplibre || !draftPin) return;
    const element = draftElement(
      draftLabel ?? t('planTools.pin.draft'),
      Boolean(draftLabel),
      draftAction,
    );
    if (draftAction)
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        addDraft.current?.();
      });
    draft.current = new maplibre.Marker({ element })
      .setLngLat([draftPin.longitude, draftPin.latitude])
      .addTo(instance);
    const [west, south, east, north] = visibleFrame(instance);
    if (
      draftPin.longitude < west ||
      draftPin.longitude > east ||
      draftPin.latitude < south ||
      draftPin.latitude > north
    )
      instance.easeTo(
        { center: [draftPin.longitude, draftPin.latitude], duration: 500 },
        { selectedByUser: true },
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- draftKey captures the pin and its name
  }, [state, draftKey]);

  // Kept while the next routes load, so the corner is not rebuilt on every change of day.
  const [sources, setSources] = useState('');
  const latestSources = creditHtml(credits);
  if (latestSources && latestSources !== sources) setSources(latestSources);
  useEffect(() => {
    const instance = map.current;
    const maplibre = lib.current;
    if (state !== 'ready' || !instance || !maplibre) return;
    const corner = new maplibre.AttributionControl({ compact: true, customAttribution: sources });
    instance.addControl(corner);
    return () => {
      if (map.current === instance) instance.removeControl(corner);
    };
  }, [state, sources]);

  const updateHighlight = useEffectEvent(() => {
    for (const [id, marker] of markers.current) {
      const element = marker.getElement();
      const pin = element.firstElementChild;
      const selected =
        id === activeId || Boolean(activeId && groupedPins.current.get(id)?.includes(activeId));
      element.style.zIndex = selected ? '2' : '';
      element.setAttribute('aria-pressed', String(selected));
      pin?.classList.toggle('bg-accent', selected);
      pin?.classList.toggle('bg-primary', !selected);
      pin?.classList.toggle('scale-125', selected);
    }
  });

  // Rebuild the numbered markers only when something visible has actually changed.
  const stopKey = JSON.stringify(
    stops.map((stop) => [
      stop.location.id,
      stop.location.name,
      markerNumbers(stop),
      stop.coordinate,
    ]),
  );
  useEffect(() => {
    const instance = map.current;
    const maplibre = lib.current;
    if (state !== 'ready' || !instance || !maplibre) return;
    for (const marker of markers.current.values()) marker.remove();
    markers.current.clear();
    const groups = groupedPins.current;
    const located = stops.flatMap((stop) => {
      const coordinate = stop.coordinate;
      if (!coordinate) return [];
      const point: [number, number] = [coordinate.longitude, coordinate.latitude];
      const element = markerElement(stop);
      const pin = element.children[0] as HTMLElement;
      const label = element.children[1] as HTMLElement;
      const numbers = pin.textContent;
      const name = element.getAttribute('aria-label') ?? stop.location.name;
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        const ids = groups.get(stop.location.id);
        if (ids) setChoice({ kind: 'stop', ids });
        else select.current(stop.location.id);
      });
      const marker = new maplibre.Marker({ element, anchor: 'top', offset: [0, -16] })
        .setLngLat(point)
        .addTo(instance);
      markers.current.set(stop.location.id, marker);
      return [{ stop, point, coordinate, element, pin, label, numbers, name }];
    });
    // Positions relative to each other are stable while panning. Recheck only on scale,
    // orientation or size changes. Reuse DOM markers and never move the camera here.
    const layout = () => {
      if (map.current !== instance) return;
      groups.clear();
      const radius = located[0]?.pin.offsetHeight ?? 0;
      const clusters = groupMapPoints(
        located,
        (c) => instance.project([c.longitude, c.latitude]),
        radius > 0 ? radius + 8 : 0,
      );
      const shown = clusters.flatMap((cluster) => {
        const first = cluster[0];
        if (!first) return [];
        for (const item of cluster) item.element.style.display = item === first ? '' : 'none';
        const many = cluster.length > 1;
        if (many)
          groups.set(
            first.stop.location.id,
            cluster.map((item) => item.stop.location.id),
          );
        first.pin.textContent = many
          ? t('tripMap.controls.count', { count: cluster.length })
          : first.numbers;
        first.pin.classList.toggle('rounded-xl', many);
        first.pin.classList.toggle('rounded-full', !many);
        const name = many
          ? t('tripMap.cluster', { count: cluster.length }) +
            ' · ' +
            cluster.map((item) => item.name).join(', ')
          : first.name;
        first.element.setAttribute('aria-label', name);
        first.element.title = name;
        first.label.textContent = many ? '' : first.stop.location.name;
        first.label.hidden = many;
        return [first];
      });
      // Read all dimensions before writing visibility. Labels never cover a pin. Hover,
      // keyboard focus or a list highlight can still reveal the suppressed labels.
      const bounds = shown.map((item) => {
        const { x, y } = instance.project(item.point);
        return {
          x,
          y,
          pin: item.pin.offsetWidth / 2,
          width: item.label.offsetWidth / 2,
          height: item.label.offsetHeight,
        };
      });
      const visible: typeof bounds = [];
      const hidden = bounds.map((box) => {
        if (
          bounds.some(
            (other) =>
              Math.abs(box.x - other.x) < box.width + other.pin + 2 &&
              other.y > box.y + 2 &&
              other.y < box.y + box.height + 38,
          )
        )
          return true;
        if (
          visible.some(
            (other) =>
              Math.abs(box.x - other.x) < box.width + other.width + 3 &&
              Math.abs(box.y - other.y) < Math.max(box.height, other.height) + 2,
          )
        )
          return true;
        visible.push(box);
        return false;
      });
      shown.forEach((item, index) => item.label.classList.toggle('opacity-0', hidden[index]));
      updateHighlight();
    };
    layout();
    if (located.length < 2) return;
    const events = ['zoomend', 'rotateend', 'pitchend', 'resize'] as const;
    for (const name of events) instance.on(name, layout);
    return () => {
      for (const name of events) instance.off(name, layout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stopKey captures marker geometry, identity and label
  }, [state, stopKey, t]);

  useEffect(() => {
    const instance = map.current;
    const node = container.current;
    if (state !== 'ready' || !instance || !node || framed.current === fitKey) return;
    // A deliberate day change is separate from the initial fit. Empty days keep the current view.
    framed.current = fitKey;
    if (!markers.current.size) return;
    const { bounds, fitBoundsOptions } = readFrame(node);
    instance.fitBounds(bounds, { ...fitBoundsOptions, duration: 0 });
  }, [state, fitKey]);

  useEffect(() => {
    const instance = map.current;
    if (state !== 'ready' || !instance) return;
    // MapLibre observes container resizes, including sidebar changes, and emits moveend.
    const report = (reason: 'initial' | 'selection' | 'move') => {
      if (instance !== map.current) return;
      if (cameraRef) {
        cameraRef.current = {
          center: instance.getCenter().toArray(),
          zoom: instance.getZoom(),
          bearing: instance.getBearing(),
          pitch: instance.getPitch(),
        };
      }
      viewChange.current?.(visibleFrame(instance), reason);
    };
    report('initial');
    let resizing = false;
    const resize = () => {
      resizing = true;
      queueMicrotask(() => {
        resizing = false;
      });
    };
    const moved = (event: MapLibre.MapLibreEvent) =>
      report(resizing || 'selectedByUser' in event ? 'selection' : 'move');
    instance.on('resize', resize);
    instance.on('moveend', moved);
    return () => {
      instance.off('moveend', moved);
      instance.off('resize', resize);
    };
  }, [state, cameraRef]);

  useEffect(() => {
    updateHighlight();
  }, [activeId, state, stopKey, fitKey]);

  useEffect(() => {
    if (state !== 'ready') return;
    const previous = focus.current;
    focus.current = { focusId, activePointId, detailOpen };
    if (
      previous.focusId === focusId &&
      previous.activePointId === activePointId &&
      previous.detailOpen === detailOpen
    )
      return;
    const stop = stops.find((item) => item.location.id === focusId);
    const point = points.find((item) => item.id === activePointId);
    const coordinate = stop?.coordinate ?? point?.coordinate;
    if (coordinate && map.current && container.current) {
      // Opening the detail card can change the sheet height before ResizeObserver runs.
      map.current.resize();
      map.current.easeTo(
        {
          center: [coordinate.longitude, coordinate.latitude],
          offset: detailOpen
            ? detailOffset(container.current.clientWidth, container.current.clientHeight)
            : [0, 0],
          duration: 500,
        },
        { selectedByUser: true },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new selection may recenter the view
  }, [focusId, activePointId, detailOpen, state]);

  useEffect(() => {
    if (state !== 'ready') return;
    const source = map.current?.getSource('route') as GeoJSONSource | undefined;
    if (!source) return;
    // React Query keeps unchanged geometry references stable. Never hash full polylines on pan.
    const legs = showRoute
      ? route.map((leg, i) => (routeStatus?.[i] && routeStatus[i] !== 'ok' ? null : leg))
      : [];
    const previous = lastRoute.current;
    if (previous?.length === legs.length && legs.every((leg, i) => leg === previous[i])) return;
    lastRoute.current = legs;
    const features = legs.flatMap((line) =>
      !line || line.length < 2
        ? []
        : [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: {
                type: 'LineString' as const,
                coordinates: line.map((point) => [point.longitude, point.latitude]),
              },
            },
          ],
    );
    source.setData({ type: 'FeatureCollection', features });
  }, [state, showRoute, route, routeStatus]);

  const pointKey = JSON.stringify([points, activePointId]);
  useEffect(() => {
    const instance = map.current;
    const maplibre = lib.current;
    if (state !== 'ready' || !instance || !maplibre) return;
    const source = instance.getSource('points') as GeoJSONSource | undefined;
    if (!source) return;
    const clusters: Marker[] = [];
    const clear = () => {
      for (const marker of clusters.splice(0)) marker.remove();
    };
    const update = () => {
      if (map.current !== instance) return;
      clear();
      // Clickable count buttons work with both vector and raster styles, even without label glyphs.
      const groups =
        points.length < 2
          ? points.map((point) => [point])
          : groupMapPoints(points, (c) => instance.project([c.longitude, c.latitude]));
      const single = groups.flatMap((group) => {
        const first = group[0];
        if (!first) return group;
        if (group.length < 2) {
          const active = first.id === activePointId;
          const element = document.createElement('button');
          element.type = 'button';
          element.title = first.name;
          element.setAttribute('aria-label', first.name);
          element.setAttribute('aria-pressed', String(active));
          element.className = 'group/hit grid size-10 place-items-center focus-visible:z-10';
          const pin = document.createElement('span');
          pin.className = cn(
            'grid -rotate-45 place-items-center rounded-full rounded-bl-sm border-2 border-white shadow-md transition-transform group-hover/hit:scale-110',
            active ? 'size-8 bg-accent ring-2 ring-white/60' : 'size-6 bg-accent',
          );
          const dot = document.createElement('span');
          dot.className = 'size-2 rounded-full bg-white';
          pin.append(dot);
          const label = document.createElement('span');
          label.className = cn(
            'pointer-events-none absolute bottom-full left-1/2 max-w-40 -translate-x-1/2 truncate rounded-lg bg-surface px-2 py-1 text-xs font-bold text-ink shadow-sm',
            !active && 'opacity-0 group-hover/hit:opacity-100 group-focus-visible/hit:opacity-100',
          );
          label.textContent = first.name;
          element.append(pin, label);
          element.addEventListener('click', (event) => {
            event.stopPropagation();
            selectPoint.current?.(first.id);
          });
          if (active) element.style.zIndex = '3';
          const location = instance.project([
            first.coordinate.longitude,
            first.coordinate.latitude,
          ]);
          const overStop = stops.some(({ coordinate }) => {
            if (!coordinate) return false;
            const saved = instance.project([coordinate.longitude, coordinate.latitude]);
            return Math.abs(saved.x - location.x) < 32 && Math.abs(saved.y - location.y) < 28;
          });
          clusters.push(
            new maplibre.Marker({ element, offset: [0, overStop ? -36 : -13] })
              .setLngLat([first.coordinate.longitude, first.coordinate.latitude])
              .addTo(instance),
          );
          return group;
        }
        const selected = group.find((point) => point.id === activePointId);
        const element = document.createElement('button');
        element.type = 'button';
        element.textContent = t('tripMap.controls.count', { count: group.length });
        element.className = cn(
          'grid h-8 place-items-center rounded-xl border-2 border-white bg-accent px-2 text-xs font-bold whitespace-nowrap text-white shadow-md',
          selected && 'ring-2 ring-primary ring-offset-2',
        );
        if (selected) element.setAttribute('aria-current', 'location');
        element.setAttribute('aria-label', t('tripMap.cluster', { count: group.length }));
        const { longitude, latitude } = (selected ?? first).coordinate;
        element.addEventListener('click', (event) => {
          event.stopPropagation();
          if (
            instance.getZoom() >= instance.getMaxZoom() - 0.1 ||
            group.every(({ coordinate: c }) => c.longitude === longitude && c.latitude === latitude)
          ) {
            setChoice({ kind: 'place', ids: group.map((item) => item.id) });
          } else {
            const bounds = new maplibre.LngLatBounds();
            for (const { coordinate: c } of group) bounds.extend([c.longitude, c.latitude]);
            instance.fitBounds(bounds, { padding: 80, duration: 350 });
          }
        });
        clusters.push(
          new maplibre.Marker({ element }).setLngLat([longitude, latitude]).addTo(instance),
        );
        return [];
      });
      source.setData({
        type: 'FeatureCollection',
        features: single.map((point) => ({
          type: 'Feature' as const,
          properties: { id: point.id, name: point.name, active: point.id === activePointId },
          geometry: {
            type: 'Point' as const,
            coordinates: [point.coordinate.longitude, point.coordinate.latitude],
          },
        })),
      });
    };
    update();
    if (points.length > 1 || (points.length && stops.length)) instance.on('zoomend', update);
    return () => {
      if (points.length > 1 || (points.length && stops.length)) instance.off('zoomend', update);
      clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pointKey includes every visible field
  }, [state, pointKey, stopKey, t]);

  const choices =
    choice?.kind === 'stop'
      ? stops
          .filter((stop) => choice.ids.includes(stop.location.id))
          .map((stop) => ({
            id: stop.location.id,
            name: `${markerNumbers(stop)}. ${stop.location.name}`,
          }))
      : points.filter((point) => choice?.ids.includes(point.id));
  const routeNotices = [...new Set(showRoute ? routeStatus : [])].filter(
    (status) => status !== 'ok',
  );
  const selectedCoordinate =
    points.find((point) => point.id === activePointId)?.coordinate ??
    stops.find((stop) => stop.location.id === focusId)?.coordinate;
  function fitRoute() {
    if (!container.current) return;
    const { bounds, fitBoundsOptions } = frameFor(container.current);
    map.current?.fitBounds(bounds, { ...fitBoundsOptions, duration: 350 });
  }
  function zoomToPlace() {
    const node = container.current;
    const instance = map.current;
    if (!instance || !node || !selectedCoordinate) return;
    instance.easeTo(
      {
        center: [selectedCoordinate.longitude, selectedCoordinate.latitude],
        zoom: Math.min(instance.getMaxZoom(), Math.max(instance.getZoom() + 1, 16)),
        offset: detailOpen ? detailOffset(node.clientWidth, node.clientHeight) : [0, 0],
        duration: 350,
      },
      { selectedByUser: true },
    );
  }

  return (
    <div className={cn('relative overflow-hidden bg-surface-muted', className)}>
      <div ref={container} className="isolate h-full w-full" />
      {(onToggleFullscreen || state === 'ready') && (
        <div className="absolute top-3 right-3 z-[1] grid max-h-[calc(100%-3.5rem)] divide-y divide-border overflow-y-auto rounded-2xl border border-border bg-surface/95 shadow-sm backdrop-blur">
          {onToggleFullscreen && (
            <MapButton
              label={t(fullscreen ? 'tripMap.controls.collapse' : 'tripMap.controls.expand')}
              icon={fullscreen ? Minimize : Maximize}
              onClick={onToggleFullscreen}
            />
          )}
          {state === 'ready' && (
            <>
              <MapButton
                label={t('tripMap.controls.zoomIn')}
                icon={Plus}
                onClick={() => map.current?.zoomIn()}
              />
              <MapButton
                label={t('tripMap.controls.zoomOut')}
                icon={Minus}
                onClick={() => map.current?.zoomOut()}
              />
              {stops.some((stop) => stop.coordinate) && (
                <MapButton label={t('tripMap.controls.fit')} icon={Scan} onClick={fitRoute} />
              )}
              {selectedCoordinate && (
                <MapButton label={t('tripMap.controls.near')} icon={ZoomIn} onClick={zoomToPlace} />
              )}
            </>
          )}
        </div>
      )}
      {state === 'ready' && routeNotices.length > 0 && (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-4 bottom-7 rounded-xl bg-surface/95 px-3 py-2 text-xs font-semibold text-ink shadow-sm"
        >
          {routeNotices.map((status) => t(`tripMap.legs.${status}`)).join(' ')}
        </p>
      )}
      {choice && choices.length > 1 && (
        <div className="absolute inset-x-4 bottom-5 z-20 grid max-h-[70%] gap-1 overflow-y-auto rounded-2xl border border-border bg-surface p-3 shadow-pop sm:right-auto sm:w-72">
          <Button size="sm" variant="ghost" onClick={() => setChoice(null)}>
            {t('common.close')}
          </Button>
          {choices.map((item) => (
            <button
              key={item.id}
              className="rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-muted"
              type="button"
              onClick={() => {
                if (choice.kind === 'stop') onSelect(item.id);
                else onSelectPoint?.(item.id);
                setChoice(null);
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
      {state === 'loading' && (
        <div
          role="status"
          className="absolute inset-0 grid place-items-center bg-surface-muted text-sm text-muted-foreground"
        >
          <span className="grid justify-items-center gap-2">
            <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
            {t('common.loading')}
          </span>
        </div>
      )}
      {state === 'failed' && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted-foreground">
          <span className="grid justify-items-center gap-2">
            <MapPinOff className="size-6" aria-hidden="true" />
            {t('itinerary.map.unavailable')}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setState('loading');
                setBasemap('vector');
              }}
            >
              {t('common.retry')}
            </Button>
            {credits.length > 0 && (
              <span className="text-xs">
                <CreditLinks credits={credits} />
              </span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}

function MapButton({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: typeof Plus;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-9 place-items-center text-ink transition-colors hover:bg-primary-soft hover:text-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
    >
      <Icon className="size-[18px]" aria-hidden="true" />
    </button>
  );
}
