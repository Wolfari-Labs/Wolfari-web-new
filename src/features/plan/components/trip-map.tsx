import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPinOff } from 'lucide-react';
import type * as MapLibre from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import type { Coordinate } from '../plan-repository';

/** Free vector tiles from OpenFreeMap (OpenStreetMap data), no key needed. */
const STYLE = 'https://tiles.openfreemap.org/styles/positron';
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

export function TripMap({
  stops,
  route,
  showRoute,
  activeId,
  onSelect,
  className,
}: {
  stops: Stop[];
  /** Road geometry between consecutive stops; straight lines fill legs that are not loaded. */
  route: (Coordinate[] | null | undefined)[];
  showRoute: boolean;
  activeId: string | null;
  onSelect: (locationId: string) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const lib = useRef<MapLib | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const maplibre = await import('maplibre-gl');
        await import('maplibre-gl/dist/maplibre-gl.css');
        if (cancelled || !container.current) return;
        lib.current = maplibre;
        const instance = new maplibre.Map({
          container: container.current,
          style: STYLE,
          center: VIETNAM,
          zoom: 4.6,
          attributionControl: { compact: true },
        });
        instance.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        instance.on('load', () => {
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
          if (!cancelled) setState('ready');
        });
        instance.on('error', (event) => {
          // A missing tile is not fatal; only a style that never loads is.
          if (!instance.isStyleLoaded() && !cancelled && event.error?.message?.includes('style'))
            setState('failed');
        });
        map.current = instance;
      } catch {
        if (!cancelled) setState('failed');
      }
    })();
    const placed = markers.current;
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      placed.clear();
    };
  }, []);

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
    const source = map.current?.getSource('route') as GeoJSONSource | undefined;
    if (state !== 'ready' || !source) return;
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

  return (
    <div className={cn('relative overflow-hidden bg-surface-muted', className)}>
      <div ref={container} className="absolute inset-0" />
      {state === 'loading' && (
        <div className="absolute inset-0 animate-pulse bg-surface-muted" aria-hidden="true" />
      )}
      {state === 'failed' && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted-foreground">
          <span className="grid justify-items-center gap-2">
            <MapPinOff className="size-6" aria-hidden="true" />
            {t('itinerary.map.unavailable')}
          </span>
        </div>
      )}
    </div>
  );
}
