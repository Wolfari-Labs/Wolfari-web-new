import type { Coordinate } from '../plan-repository';
import { haversineKm } from '../route-order-model';

/** The provinces the planner knows, by code. */
export const REGIONS = ['48', '46', '01', '22', '31', '79'] as const;
export type Region = (typeof REGIONS)[number];

const CENTRES: Record<Region, Coordinate> = {
  '48': { latitude: 16.06, longitude: 108.22 },
  '46': { latitude: 16.46, longitude: 107.59 },
  '01': { latitude: 21.03, longitude: 105.85 },
  '22': { latitude: 20.95, longitude: 107.07 },
  '31': { latitude: 20.84, longitude: 106.69 },
  '79': { latitude: 10.78, longitude: 106.7 },
};
const NEAR_KM = 90;

/** How people name these places in a trip's title; compared without accents or spaces. */
const NAMES: [Region, RegExp][] = [
  ['48', /danang|hoian|bana|sontra|nguhanhson|mykhe/],
  ['46', /hue(?!n)|langco/],
  ['22', /halong|quangninh|cotto|yentu|vandon/],
  ['31', /haiphong|catba|doson/],
  ['79', /hochiminh|saigon|tphcm|hcmc?|vungtau|cangio/],
  ['01', /hanoi|bavi|duonglam/],
];
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z]/g, '');

/** Where the trip goes: near most of its places, else named in its title. Null when unclear. */
export function regionOf(points: Coordinate[], ...texts: (string | null | undefined)[]) {
  const votes = new Map<Region, number>();
  for (const point of points) {
    const near = REGIONS.map((code) => [code, haversineKm(CENTRES[code], point)] as const).sort(
      (one, other) => one[1] - other[1],
    )[0];
    if (near && near[1] <= NEAR_KM) votes.set(near[0], (votes.get(near[0]) ?? 0) + 1);
  }
  const [most] = [...votes].sort((one, other) => other[1] - one[1]);
  if (most) return most[0];
  const words = plain(texts.filter(Boolean).join(' '));
  return NAMES.find(([, pattern]) => pattern.test(words))?.[0] ?? null;
}
