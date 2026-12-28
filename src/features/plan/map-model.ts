import { activityDate, dayOrder, type Stop } from './itinerary-model';
import { isApiError } from '@/lib/api/client';
import {
  MAX_BBOX_SPAN,
  type BBox,
  type Coordinate,
  type RouteCredit,
  type RouteResult,
} from './plan-repository';

/** Everyone the route service credits in its answers, each once. */
export const routeCredits = (results: (RouteResult | null | undefined)[]): RouteCredit[] => [
  ...new Map(
    results.flatMap((result) => result?.credits ?? []).map((credit) => [credit.text, credit]),
  ).values(),
];

/** Browsing without a name is limited to two degrees per side. */
export const tooWide = ([west, south, east, north]: BBox) =>
  east - west > MAX_BBOX_SPAN || north - south > MAX_BBOX_SPAN;

/** Round outwards at transport precision. Never let zoom collapse a dimension to zero. */
export function searchFrame(view: BBox | null, named = false): BBox | null {
  if (!view || !view.every(Number.isFinite) || (!named && tooWide(view))) return null;
  const [west, south, east, north] = view;
  if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north)
    return null;
  for (const scale of [1e7, 1e8]) {
    const frame: BBox = [
      Math.floor(west * scale) / scale,
      Math.floor(south * scale) / scale,
      Math.ceil(east * scale) / scale,
      Math.ceil(north * scale) / scale,
    ];
    if (frame[0] < frame[2] && frame[1] < frame[3] && (named || !tooWide(frame))) return frame;
  }
  // The outward expansion of a view exactly at the two-degree limit can exceed it.
  const rounded = view.map((n) => Number(n.toFixed(8))) as BBox;
  return rounded[0] < rounded[2] && rounded[1] < rounded[3] && (named || !tooWide(rounded))
    ? rounded
    : null;
}

export function inFrame(frame: BBox, point: Coordinate) {
  return (
    point.longitude >= frame[0] &&
    point.longitude <= frame[2] &&
    point.latitude >= frame[1] &&
    point.latitude <= frame[3]
  );
}

export function mapRouteStatus(leg: {
  data?: RouteResult | null;
  isError: boolean;
  isLoading: boolean;
  error: unknown;
}) {
  if (leg.isLoading) return 'loading';
  if (leg.isError) {
    if (isApiError(leg.error) && leg.error.status === 429) return 'limited';
    if (isApiError(leg.error) && leg.error.status === 503) return 'unavailable';
    return 'failed';
  }
  if (!leg.data) return 'missing';
  return leg.data.leg ? 'ok' : 'noRoute';
}
export type MapRouteStatus = ReturnType<typeof mapRouteStatus>;

/** Frame saved pins and confirmed roads, never the suggestions fetched from that frame. */
export function tripFrame(
  stops: readonly Pick<Stop, 'coordinate'>[],
  route: readonly (Coordinate[] | null | undefined)[],
  status: readonly MapRouteStatus[] | undefined,
  width: number,
  height: number,
  controlsBottom: number,
) {
  let west = Infinity,
    south = Infinity,
    east = -Infinity,
    north = -Infinity;
  function include({ latitude, longitude }: Coordinate) {
    if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return;
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  for (const stop of stops) if (stop.coordinate) include(stop.coordinate);
  route.forEach((line, i) => {
    if (line && line.length >= 2 && (!status?.[i] || status[i] === 'ok')) line.forEach(include);
  });

  // Include both archipelagos only in the empty national view. A real trip always fits its own pins.
  const empty = west === Infinity;
  const bounds: BBox = empty ? [102, 6.5, 117.5, 23.5] : [west, south, east, north];
  // Labels are up to 144px wide. Allow for the pin above its anchor, the actual number of
  // toolbar rows and the attribution below. Always leave usable space on short screens.
  const side = Math.min(empty ? 24 : 80, width * 0.28);
  const top = Math.min(Math.max(empty ? 24 : 52, controlsBottom + 26), height * 0.55);
  const bottom = Math.min(empty ? 40 : 84, height * 0.3);
  return {
    bounds,
    fitBoundsOptions: {
      padding: { top, bottom, left: side, right: side },
      maxZoom: west === east && south === north ? 13 : 16,
    },
  };
}

/** Leave the selected marker clear of the bottom-left detail card and the top controls.
 * Use the actual map dimensions, which can be narrow even on desktop with the sidebar open.
 */
export function detailOffset(width: number, height: number): [number, number] {
  if (!width || !height) return [0, 0];
  // The card is at most 384px wide with a 12px inset inside the canvas.
  if (width >= 600) return [180, 0];
  // On narrower maps the card uses at most half the panel, reserving room above for controls.
  const cardHeight = Math.max(96, Math.min((height + 24) / 2, height + 24 - 224));
  const cardTop = height - 32 - cardHeight;
  const y = Math.min(height / 2, Math.max(60, (Math.min(96, cardTop / 2) + cardTop) / 2 - 8));
  return [0, Math.round(y - height / 2)];
}

/** At most ten suggestions. Work in pixels so the same tap target works at every latitude. */
export function groupMapPoints<T extends { coordinate: Coordinate }>(
  points: T[],
  project: (point: Coordinate) => { x: number; y: number },
  radius = 40,
) {
  const groups: { x: number; y: number; items: T[] }[] = [];
  for (const point of points) {
    const { x, y } = project(point.coordinate);
    const near = groups.find((group) => Math.hypot(group.x - x, group.y - y) < radius);
    if (near) near.items.push(point);
    else groups.push({ x, y, items: [point] });
  }
  return groups.map((group) => group.items);
}

/** Stops with an activity on `date`, in that day's order (by their first activity). */
export function stopsOnDay(stops: Stop[], date: string, timeZone: string) {
  const order = dayOrder(
    stops.flatMap((stop) =>
      stop.activities.filter((activity) => activityDate(activity, timeZone) === date),
    ),
  ).map((activity) => activity.id);
  const first = (stop: Stop) =>
    Math.min(
      ...stop.activities.map((activity) => order.indexOf(activity.id)).filter((at) => at >= 0),
    );
  return stops
    .filter((stop) => stop.dates.includes(date))
    .sort((one, other) => first(one) - first(other));
}

/** Toggle pill used over and beside the maps. */
export const pill =
  'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors';
export const pillState = (active: boolean) =>
  active
    ? 'border-primary bg-primary-soft text-primary-soft-foreground'
    : 'border-border bg-surface text-muted-foreground hover:bg-surface-muted hover:text-foreground';
