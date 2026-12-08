import type { ImageName } from '@/features/landing/media';

/**
 * Trip ideas for Discover, behind the `discover` flag. The backend has no catalogue of
 * destinations, so this is a fixed, hand-written list: best months, usual length and a rough
 * cost per person are guidance only. The texts live in the `discover` locale area.
 */
export type Theme = 'sea' | 'mountains' | 'heritage' | 'city';
export const THEMES: Theme[] = ['sea', 'mountains', 'heritage', 'city'];

export interface TripIdea {
  id:
    | 'halong'
    | 'hoian'
    | 'hagiang'
    | 'dalat'
    | 'ninhbinh'
    | 'phuquoc'
    | 'hue'
    | 'danang'
    | 'caobang'
    | 'hanoi'
    | 'saigon';
  image: ImageName;
  theme: Theme;
  /** Usual trip length. */
  days: number;
  /** Months (1–12) with the best weather or the main season. */
  bestMonths: number[];
  /** Rough cost per person in VND, travel to the place not included. */
  costPerPerson: number;
}

export const IDEAS: TripIdea[] = [
  {
    id: 'halong',
    image: 'halong',
    theme: 'sea',
    days: 2,
    bestMonths: [3, 4, 5, 9, 10, 11],
    costPerPerson: 2_500_000,
  },
  {
    id: 'hoian',
    image: 'hoian',
    theme: 'heritage',
    days: 3,
    bestMonths: [2, 3, 4, 5],
    costPerPerson: 3_000_000,
  },
  {
    id: 'hagiang',
    image: 'hagiang',
    theme: 'mountains',
    days: 4,
    bestMonths: [9, 10, 11, 12],
    costPerPerson: 3_500_000,
  },
  {
    id: 'dalat',
    image: 'dalat',
    theme: 'mountains',
    days: 3,
    bestMonths: [11, 12, 1, 2, 3],
    costPerPerson: 2_800_000,
  },
  {
    id: 'ninhbinh',
    image: 'ninhbinh',
    theme: 'heritage',
    days: 2,
    bestMonths: [1, 2, 3, 5, 6],
    costPerPerson: 1_800_000,
  },
  {
    id: 'phuquoc',
    image: 'phuquoc',
    theme: 'sea',
    days: 4,
    bestMonths: [11, 12, 1, 2, 3, 4],
    costPerPerson: 5_500_000,
  },
  {
    id: 'hue',
    image: 'hue',
    theme: 'heritage',
    days: 3,
    bestMonths: [1, 2, 3, 4],
    costPerPerson: 2_500_000,
  },
  {
    id: 'danang',
    image: 'danang',
    theme: 'sea',
    days: 3,
    bestMonths: [3, 4, 5, 6, 7, 8],
    costPerPerson: 3_500_000,
  },
  {
    id: 'caobang',
    image: 'caobang',
    theme: 'mountains',
    days: 3,
    bestMonths: [9, 10, 11],
    costPerPerson: 3_000_000,
  },
  {
    id: 'hanoi',
    image: 'hanoi',
    theme: 'city',
    days: 2,
    bestMonths: [9, 10, 11, 12],
    costPerPerson: 2_000_000,
  },
  {
    id: 'saigon',
    image: 'saigon',
    theme: 'city',
    days: 2,
    bestMonths: [12, 1, 2, 3, 4],
    costPerPerson: 2_500_000,
  },
];

export const inSeason = (idea: TripIdea, month: number) => idea.bestMonths.includes(month);

/**
 * The best months as runs, wrapping over the new year: [11, 12, 1, 2, 3] is one run 11–3, and
 * [3, 4, 5, 9, 10, 11] is 3–5 and 9–11. Runs start from the earliest month.
 */
export function seasonRanges(months: number[]): [number, number][] {
  const set = new Set(months);
  if (set.size >= 12) return [[1, 12]];
  const next = (month: number) => (month % 12) + 1;
  const previous = (month: number) => ((month + 10) % 12) + 1;
  return [...set]
    .filter((month) => !set.has(previous(month)))
    .sort((a, b) => a - b)
    .map((start) => {
      let end = start;
      while (set.has(next(end))) end = next(end);
      return [start, end];
    });
}

/** "3–5, 9–11" in Vietnamese, "Mar–May, Sep–Nov" in English. */
export function formatSeason(months: number[], language: string) {
  const name = (month: number) =>
    language.startsWith('vi')
      ? String(month)
      : new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(
          new Date(Date.UTC(2026, month - 1, 1)),
        );
  return seasonRanges(months)
    .map(([start, end]) => (start === end ? name(start) : `${name(start)}–${name(end)}`))
    .join(', ');
}

/** In-season ideas first, the list order otherwise. */
export function sortForMonth(ideas: TripIdea[], month: number) {
  return [...ideas].sort((a, b) => Number(inSeason(b, month)) - Number(inSeason(a, month)));
}
