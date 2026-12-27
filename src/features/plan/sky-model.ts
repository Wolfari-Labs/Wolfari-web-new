import type { BrandIconName } from '@/components/brand/brand-icons';
import { skyTone } from '@/lib/clock';
import type { Activity } from './plan-repository';
import type { Visit } from './schedule-model';

/** Activities without a time: no sky, just a quiet grey. */
const PLAIN = '#e8eceb';

/** The sky from one moment to another, top to bottom, starting from the colour above it. */
export function skySweep(start: number | null, end: number, above: number | null = null) {
  if (start === null)
    return above === null ? PLAIN : `linear-gradient(${skyTone(above)}, ${PLAIN} 36%)`;
  const stops: string[] = [];
  if (above !== null && above < start) stops.push(skyTone(above), skyTone((above + start) / 2));
  const steps = Math.max(1, Math.ceil((end - start) / 40));
  for (let step = 0; step <= steps; step += 1)
    stops.push(skyTone(start + ((end - start) * step) / steps));
  return `linear-gradient(${stops.join(', ')})`;
}

export type SkyDecoration = 'dawn' | 'day' | 'noon' | 'dusk' | 'night';
export function skyDecoration(start: number | null): SkyDecoration | null {
  if (start === null) return null;
  if (start < 300 || start >= 1140) return 'night';
  if (start < 450) return 'dawn';
  if (start < 630 || (start >= 780 && start < 930)) return 'day';
  return start < 1020 ? 'noon' : 'dusk';
}

export interface SkyLook {
  sky: string;
  /** The sky while travelling here, when there is a journey to show. */
  journey: string | null;
  decoration: SkyDecoration | null;
}

/** One continuous ribbon of sky for a day: each activity starts where the one before it ended. */
export function skyLooks(list: Visit[], hasJourney: (id: string) => boolean): Map<string, SkyLook> {
  const looks = new Map<string, SkyLook>();
  let above: number | null = null;
  for (const visit of list) {
    const { id, start } = visit;
    const end: number = start === null ? 0 : start + visit.length;
    const journey = hasJourney(id);
    looks.set(id, {
      sky: skySweep(start, end, journey && start !== null ? null : above),
      journey: journey
        ? start === null
          ? above === null
            ? PLAIN
            : skyTone(above)
          : skySweep(Math.min(above ?? start, start), start)
        : null,
      decoration: skyDecoration(start),
    });
    above = start === null ? null : end;
  }
  return looks;
}

export type ActivityArtName =
  | 'food'
  | 'bag'
  | 'sea'
  | 'cable'
  | 'boat'
  | 'lantern'
  | 'fire'
  | Extract<BrandIconName, 'hotel' | 'car' | 'camera' | 'compass' | 'ticket' | 'pin'>;

const word = (words: string) => new RegExp(`(^|[^\\p{L}])(${words})(?=$|[^\\p{L}])`, 'u');
/** First match wins: lunch by the sea is still lunch. */
const TITLES: [ActivityArtName, RegExp][] = [
  [
    'food',
    word(
      'ăn|uống|cà phê|nhà hàng|hải sản|phở|bún|bánh|cơm|cafe|coffee|breakfast|brunch|lunch|dinner|restaurant|food|eat',
    ),
  ],
  ['cable', word('cáp treo|cable car|gondola')],
  ['boat', word('thúng|thuyền|du thuyền|chèo|kayak|boat|cruise|ferry|rowing')],
  ['lantern', word('đèn|đèn lồng|hoa đăng|lanterns?')],
  ['fire', word('lửa|pháo hoa|fireworks?|fire')],
  ['sea', word('biển|tắm|bơi|lặn|beach|swim|swimming|snorkell?ing|diving')],
  ['hotel', word('khách sạn|nhận phòng|trả phòng|homestay|hotel|check[- ]?in|check[- ]?out')],
  ['bag', word('mua|quà|shopping|market|souvenirs?')],
  ['car', word('sân bay|xe|taxi|airport|bus|drive')],
  ['camera', word('chụp ảnh|photos?')],
];
const TYPES: Record<string, ActivityArtName> = {
  FOOD: 'food',
  PICNIC: 'food',
  SWIMMING: 'sea',
  BEACH: 'sea',
  PHOTO: 'camera',
  WALKING: 'compass',
  HIKING: 'compass',
  OUTDOOR: 'compass',
  ENTERTAINMENT: 'ticket',
  RESORT: 'hotel',
};
/** The type somebody chose says it best; the title fills in for the general ones. */
const GENERAL = new Set(['OTHER', 'SIGHTSEEING', 'CULTURE', 'ENTERTAINMENT', 'OUTDOOR']);

export function activityArt({
  activity_type: type,
  title,
}: Pick<Activity, 'activity_type' | 'title'>): ActivityArtName {
  const byType = TYPES[type];
  if (byType && !GENERAL.has(type)) return byType;
  const text = title.normalize('NFC').toLowerCase();
  return TITLES.find(([, pattern]) => pattern.test(text))?.[0] ?? byType ?? 'pin';
}
