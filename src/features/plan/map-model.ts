import { activityDate, dayOrder, type Stop } from './itinerary-model';
import { MAX_BBOX_SPAN, type BBox, type Coordinate } from './plan-repository';

/** A frame around the trip's places (padded), used to explore before the map reports its own. */
export function frameAround(points: Coordinate[]): BBox | null {
  if (!points.length) return null;
  const lats = points.map((point) => point.latitude);
  const lons = points.map((point) => point.longitude);
  const pad = 0.05;
  return [
    Math.min(...lons) - pad,
    Math.min(...lats) - pad,
    Math.max(...lons) + pad,
    Math.max(...lats) + pad,
  ];
}

/** The places search refuses frames over 2 degrees a side. */
export const tooWide = ([west, south, east, north]: BBox) =>
  east - west > MAX_BBOX_SPAN || north - south > MAX_BBOX_SPAN;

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
