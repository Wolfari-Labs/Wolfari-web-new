import type { Activity, Coordinate } from './plan-repository';

/** Straight-line distance in kilometres. */
export function haversineKm(from: Coordinate, to: Coordinate) {
  const rad = (value: number) => (value * Math.PI) / 180;
  const dLat = rad(to.latitude - from.latitude);
  const dLon = rad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/** Total straight-line length of a path through `points`, in kilometres. */
export function pathKm(points: Coordinate[]) {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    if (from && to) total += haversineKm(from, to);
  }
  return total;
}

/** Every order of `items` (Heap's algorithm), starting with the given one. */
function* permutations<T>(items: T[]): Generator<T[]> {
  const list = [...items];
  const counters = list.map(() => 0);
  yield [...list];
  let index = 1;
  while (index < list.length) {
    const counter = counters[index] ?? 0;
    if (counter < index) {
      const swap = index % 2 === 0 ? 0 : counter;
      const first = list[swap];
      const second = list[index];
      if (first !== undefined && second !== undefined) {
        list[swap] = second;
        list[index] = first;
      }
      yield [...list];
      counters[index] = counter + 1;
      index = 1;
    } else {
      counters[index] = 0;
      index += 1;
    }
  }
}

/** Nearest stop next, then 2-opt swaps until nothing shortens the path. For longer days. */
function greedy<T>(start: T, rest: T[], point: (item: T) => Coordinate) {
  const path = [start];
  const left = [...rest];
  while (left.length) {
    const last = point(path[path.length - 1] ?? start);
    let best = 0;
    left.forEach((item, index) => {
      const chosen = left[best];
      if (chosen && haversineKm(last, point(item)) < haversineKm(last, point(chosen))) best = index;
    });
    path.push(...left.splice(best, 1));
  }
  let improved = true;
  while (improved) {
    improved = false;
    for (let from = 1; from < path.length - 1; from += 1)
      for (let to = from + 1; to < path.length; to += 1) {
        const candidate = [...path.slice(0, from), ...path.slice(from, to + 1).reverse()];
        candidate.push(...path.slice(to + 1));
        if (pathKm(candidate.map(point)) < pathKm(path.map(point)) - 1e-9) {
          path.splice(0, path.length, ...candidate);
          improved = true;
        }
      }
  }
  return path;
}

export interface OrderSuggestion<Item = Activity> {
  /** The day's activities in the suggested order. */
  order: Item[];
  /** Straight-line kilometres through the day's places, now and in the suggested order. */
  currentKm: number;
  suggestedKm: number;
  /** The places visited, in each order (for asking the route service for real distances). */
  currentPoints: Coordinate[];
  suggestedPoints: Coordinate[];
}

/** Suggest only when it saves at least this much, so small reshuffles are not offered. */
const MIN_SAVING_KM = 0.5;
const MIN_SAVING_SHARE = 0.1;

/**
 * A shorter order for one day's activities that have a place: the first one stays first (often the
 * hotel or breakfast), the others are reordered to shorten the straight-line path between places.
 * Activities without a place keep their slot. Returns null when nothing worth suggesting.
 */
export function suggestDayOrder<Item extends { id: string } = Activity>(
  day: Item[],
  pointOf: (activity: Item) => Coordinate | null,
): OrderSuggestion<Item> | null {
  const located = day.flatMap((activity) => {
    const point = pointOf(activity);
    return point ? [{ activity, point }] : [];
  });
  const [first, ...rest] = located;
  if (!first || rest.length < 2) return null;
  type Stop = (typeof located)[number];
  const point = (stop: Stop) => stop.point;
  const currentKm = pathKm(located.map(point));
  let best = located;
  let bestKm = currentKm;
  if (rest.length <= 7) {
    for (const candidate of permutations(rest)) {
      const km = pathKm([first, ...candidate].map(point));
      if (km < bestKm - 1e-9) {
        best = [first, ...candidate];
        bestKm = km;
      }
    }
  } else {
    const path = greedy(first, rest, point);
    const km = pathKm(path.map(point));
    if (km < bestKm - 1e-9) {
      best = path;
      bestKm = km;
    }
  }
  const saving = currentKm - bestKm;
  if (saving < MIN_SAVING_KM || saving < currentKm * MIN_SAVING_SHARE) return null;
  const queue = best.map((stop) => stop.activity);
  const placed = new Set(queue.map((activity) => activity.id));
  return {
    order: day.map((activity) =>
      placed.has(activity.id) ? (queue.shift() ?? activity) : activity,
    ),
    currentKm,
    suggestedKm: bestKm,
    currentPoints: located.map(point),
    suggestedPoints: best.map(point),
  };
}
