import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoaderCircle, MapPinOff } from 'lucide-react';
import type * as MapLibre from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap, Marker, StyleSpecification } from 'maplibre-gl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import type { BBox, Coordinate } from '../plan-repository';

/** A suggestion shown as a small dot (explore mode); drawn as a layer so 150 stay smooth. */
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
const LOAD_TIMEOUT = 12_000;
const VIETNAM: [number, number] = [106.5, 16.2];

type MapLib = typeof MapLibre;

function markerElement(stop: Stop) {
  const element = document.createElement('button');
  element.type = 'button';
  element.setAttribute('aria-label', `${stop.number}. ${stop.location.name}`);
  element.className = 'group/marker flex flex-col items-center';
  const pin = document.createElement('span');
  pin.className =
    'grid size-8 place-items-center rounded-full border-[3px] border-white bg-primary text-[13px] font-extrabold text-primary-foreground shadow-[0_4px_12px_rgb(0_0_0/0.25)] transition-transform group-hover/marker:scale-110';
  pin.textContent = String(stop.number);
  const label = document.createElement('span');
  label.className =
    'mt-1 max-w-36 truncate rounded-md bg-white/90 px-1.5 py-0.5 text-[11px] font-bold text-ink shadow-sm';
  label.textContent = stop.location.name;
  element.append(pin, label);
  return element;
}

function draftElement(label: string) {
  const element = document.createElement('span');
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  element.className =
    'grid size-9 place-items-center rounded-full border-[3px] border-white bg-accent text-white shadow-[0_4px_12px_rgb(0_0_0/0.3)]';
  element.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  return element;
}

export function TripMap({
  stops,
  route,
  showRoute,
  activeId,
  onSelect,
  points = [],
  activePointId = null,
  onSelectPoint,
  onViewChange,
  draftPin = null,
  onMapClick,
  className,
}: {
  stops: Stop[];
  /** Road geometry between consecutive stops; straight lines fill legs that are not loaded. */
  route: (Coordinate[] | null | undefined)[];
  showRoute: boolean;
  activeId: string | null;
  onSelect: (locationId: string) => void;
  points?: MapPoint[];
  activePointId?: string | null;
  onSelectPoint?: (id: string) => void;
  /** The visible frame after the map settles (load, pan, zoom). */
  onViewChange?: (bbox: BBox) => void;
  /** A new pin not saved yet, drawn as a marker. */
  draftPin?: Coordinate | null;
  /** When set, a click on the map reports its coordinates (placing a pin). */
  onMapClick?: (point: Coordinate) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const lib = useRef<MapLib | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const draft = useRef<Marker | null>(null);
  /** Whether the canvas currently shows the pin-placing cursor. */
  const crosshair = useRef(false);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [basemap, setBasemap] = useState<'vector' | 'raster'>('vector');
  const select = useRef(onSelect);
  const selectPoint = useRef(onSelectPoint);
  const viewChange = useRef(onViewChange);
  const mapClick = useRef(onMapClick);
  useEffect(() => {
    select.current = onSelect;
    selectPoint.current = onSelectPoint;
    viewChange.current = onViewChange;
    mapClick.current = onMapClick;
  });

  useEffect(() => {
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
          center: VIETNAM,
          zoom: 4.6,
          attributionControl: { compact: true },
        });
        created = instance;
        instance.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        instance.on('load', () => {
          if (cancelled || failed || ready) return;
          ready = true;
          window.clearTimeout(timeout);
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
              'circle-radius': ['case', ['boolean', ['get', 'active'], false], 9, 6],
              'circle-color': ['case', ['boolean', ['get', 'active'], false], '#e2603f', '#ffffff'],
              'circle-stroke-color': '#e2603f',
              'circle-stroke-width': 2.5,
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
          const report = () => {
            if (cancelled) return;
            const bounds = instance.getBounds();
            viewChange.current?.([
              bounds.getWest(),
              bounds.getSouth(),
              bounds.getEast(),
              bounds.getNorth(),
            ]);
          };
          instance.on('moveend', report);
          if (!cancelled) {
            map.current = instance;
            setState('ready');
            report();
          }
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
      draft.current = null;
      crosshair.current = false;
    };
  }, [basemap]);

  // Placing a pin: a crosshair cursor while the map waits for a click, and the unsaved pin.
  const placing = Boolean(onMapClick);
  useEffect(() => {
    const instance = map.current;
    if (state !== 'ready' || !instance || crosshair.current === placing) return;
    crosshair.current = placing;
    instance.getCanvas().style.cursor = placing ? 'crosshair' : '';
  }, [state, placing]);
  const draftKey = draftPin ? `${draftPin.latitude},${draftPin.longitude}` : '';
  useEffect(() => {
    const instance = map.current;
    const maplibre = lib.current;
    draft.current?.remove();
    draft.current = null;
    if (state !== 'ready' || !instance || !maplibre || !draftPin) return;
    draft.current = new maplibre.Marker({ element: draftElement(t('planTools.pin.draft')) })
      .setLngLat([draftPin.longitude, draftPin.latitude])
      .addTo(instance);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- draftKey captures the pin
  }, [state, draftKey]);

  // Markers follow the stops; the view fits them when the set of stops changes.
  const stopKey = stops.map((stop) => `${stop.location.id}:${stop.number}`).join('|');
  useEffect(() => {
    const instance = map.current;
    const maplibre = lib.current;
    if (state !== 'ready' || !instance || !maplibre) return;
    for (const marker of markers.current.values()) marker.remove();
    markers.current.clear();
    const located = stops.flatMap((stop) =>
      stop.coordinate
        ? [
            {
              stop,
              point: [stop.coordinate.longitude, stop.coordinate.latitude] as [number, number],
            },
          ]
        : [],
    );
    for (const { stop, point } of located) {
      const element = markerElement(stop);
      element.addEventListener('click', () => select.current(stop.location.id));
      const marker = new maplibre.Marker({ element, anchor: 'top', offset: [0, -16] })
        .setLngLat(point)
        .addTo(instance);
      markers.current.set(stop.location.id, marker);
    }
    const [only] = located;
    if (located.length === 1 && only) instance.easeTo({ center: only.point, zoom: 12 });
    else if (located.length > 1) {
      const bounds = new maplibre.LngLatBounds();
      for (const { point } of located) bounds.extend(point);
      instance.fitBounds(bounds, { padding: 80, maxZoom: 13, duration: 600 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stopKey captures the stop set
  }, [state, stopKey]);

  useEffect(() => {
    for (const [id, marker] of markers.current) {
      const pin = marker.getElement().firstElementChild;
      pin?.classList.toggle('bg-accent', id === activeId);
      pin?.classList.toggle('bg-primary', id !== activeId);
      pin?.classList.toggle('scale-125', id === activeId);
    }
    const stop = stops.find((item) => item.location.id === activeId);
    if (stop?.coordinate && map.current)
      map.current.easeTo({
        center: [stop.coordinate.longitude, stop.coordinate.latitude],
        duration: 500,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to the active stop
  }, [activeId, state]);

  const routeKey = JSON.stringify([showRoute, route.map((leg) => leg?.length ?? 0), stopKey]);
  useEffect(() => {
    if (state !== 'ready') return;
    const source = map.current?.getSource('route') as GeoJSONSource | undefined;
    if (!source) return;
    const features = showRoute
      ? stops.slice(1).flatMap((stop, index) => {
          const from = stops[index]?.coordinate;
          const to = stop.coordinate;
          if (!from || !to) return [];
          const line = route[index] ?? [from, to];
          return [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: {
                type: 'LineString' as const,
                coordinates: line.map((point) => [point.longitude, point.latitude]),
              },
            },
          ];
        })
      : [];
    source.setData({ type: 'FeatureCollection', features });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- routeKey captures the inputs
  }, [state, routeKey]);

  const pointKey = JSON.stringify([points.map((point) => point.id), activePointId]);
  useEffect(() => {
    if (state !== 'ready') return;
    const source = map.current?.getSource('points') as GeoJSONSource | undefined;
    if (!source) return;
    source.setData({
      type: 'FeatureCollection',
      features: points.map((point) => ({
        type: 'Feature' as const,
        properties: { id: point.id, name: point.name, active: point.id === activePointId },
        geometry: {
          type: 'Point' as const,
          coordinates: [point.coordinate.longitude, point.coordinate.latitude],
        },
      })),
    });
    const active = points.find((point) => point.id === activePointId);
    if (active && map.current)
      map.current.easeTo({
        center: [active.coordinate.longitude, active.coordinate.latitude],
        duration: 500,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pointKey captures the inputs
  }, [state, pointKey]);

  return (
    <div className={cn('relative overflow-hidden bg-surface-muted', className)}>
      <div ref={container} className="h-full w-full" />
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
          </span>
        </div>
      )}
    </div>
  );
}
