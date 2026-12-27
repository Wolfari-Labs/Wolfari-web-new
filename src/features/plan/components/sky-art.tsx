import { BRAND_ICONS } from '@/components/brand/brand-icons';
import type { HourKind } from '@/features/weather/hourly';
import type { WeatherKind } from '@/features/weather/weather-format';
import { cn } from '@/lib/utils';
import skyCloud from '../assets/sky-cloud.svg';
import skyRain from '../assets/sky-rain.svg';
import skySoft from '../assets/sky-soft.svg';
import skySun from '../assets/sky-sun.svg';
import type { ActivityArtName, SkyDecoration } from '../sky-model';

/** Drawings for activities the brand set has no icon for (same 48-unit grid and colours). */
const OWN = {
  bag: '<path d="M18 15v-4a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v4" fill="none" stroke="#0B6763" stroke-width="3.2"/><rect x="7" y="15" width="34" height="26" rx="7" fill="#F28A21"/><path d="M16 15v26M32 15v26" fill="none" stroke="#FFFFFF" stroke-width="2.6"/><circle cx="24" cy="28" r="4" fill="#F7B52C"/>',
  sea: '<circle cx="33" cy="15" r="8.5" fill="#F7B52C"/><path d="M4 27c4-4.6 9-4.6 13.3 0s9.3 4.6 13.4 0 9.3-4.6 13.3 0v9a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#3BA5E3"/><path d="M4 35c4-4 9-4 13.3 0s9.3 4 13.4 0 9.3-4 13.3 0v1a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#2CCFD3"/>',
  cable:
    '<path d="M3 44c5-10 12-12 18-5 7-9 17-8 24 5z" fill="#6CB33F"/><path d="M4 13 44 6M24 9.5V18" fill="none" stroke="#0B6763" stroke-width="3"/><rect x="10" y="17" width="28" height="19" rx="6" fill="#F28A21"/><path d="M14.5 21.5h7.5v7h-7.5zM26 21.5h7.5v7H26z" fill="#FFFFFF"/>',
  boat: '<path d="M37 5 27 24" fill="none" stroke="#0B6763" stroke-width="3.2"/><path d="M6 21h36c0 10-7 16-18 16S6 31 6 21z" fill="#F28A21"/><path d="M11.5 27.5h25" fill="none" stroke="#F7B52C" stroke-width="3"/><path d="M4 38c4-3.6 9-3.6 13.3 0s9.3 3.6 13.4 0 9.3-3.6 13.3 0" fill="none" stroke="#3BA5E3" stroke-width="4"/>',
  lantern:
    '<path d="M24 3v6M24 38v7" fill="none" stroke="#0B6763" stroke-width="3"/><ellipse cx="24" cy="23.5" rx="16" ry="13" fill="#E8622A"/><ellipse cx="24" cy="23.5" rx="7" ry="13" fill="#F7B52C"/><rect x="17" y="8" width="14" height="4.5" rx="2" fill="#0B6763"/><rect x="17" y="34.5" width="14" height="4.5" rx="2" fill="#0B6763"/>',
  fire: '<path d="M25 4c1 8 13 13 13 25a14 14 0 0 1-28 0c0-7 4-10 6-15 3 2 4 4 4.5 7C24 17 26 11 25 4z" fill="#E8622A"/><path d="M25 22c1 5 6 6 6 12a7 7 0 0 1-14 0c0-4 2-5 3-8 1.5 1 2 2 2.5 3 1.5-2 2.5-4 2.5-7z" fill="#F7B52C"/>',
} as const;

const WEATHER = {
  sun: '<path d="M24 5v4M24 39v4M5 24h4M39 24h4M10.6 10.6l2.8 2.8M34.6 34.6l2.8 2.8M10.6 37.4l2.8-2.8M34.6 13.4l2.8-2.8" fill="none" stroke="#F7B52C" stroke-width="3.2"/><circle cx="24" cy="24" r="10" fill="#F7B52C"/>',
  cloud:
    '<path d="M17 4v3M4 17h3M7.8 7.8l2.1 2.1M26.2 7.8l-2.1 2.1" fill="none" stroke="#F7B52C" stroke-width="2.8"/><circle cx="17" cy="17" r="7.5" fill="#F7B52C"/><path d="M14 41a8 8 0 0 1-.6-16 11 11 0 0 1 21.1-1.5A9 9 0 0 1 35 41z" fill="#FFFFFF" stroke="#3BA5E3" stroke-width="3"/>',
  rain: '<path d="M15 31a8.5 8.5 0 0 1-.6-17 11.5 11.5 0 0 1 22-1.5A9.3 9.3 0 0 1 36 31z" fill="#FFFFFF" stroke="#3BA5E3" stroke-width="3"/><path d="M16 37l-2 5M25 37l-2 5M34 37l-2 5" fill="none" stroke="#3BA5E3" stroke-width="3"/>',
  night:
    '<path d="M31 7.5A17.5 17.5 0 1 0 41.5 31 14.5 14.5 0 0 1 31 7.5z" fill="#8F9BE3"/><path d="M39 9l1.5 3.6L44 14l-3.5 1.4L39 19l-1.5-3.6L34 14l3.5-1.4z" fill="#8F9BE3"/>',
  cloudNight:
    '<path d="M20 5A12 12 0 1 0 29.500 20 10 10 0 0 1 20 5z" fill="#8F9BE3"/><path d="M14 41a8 8 0 0 1-.6-16 11 11 0 0 1 21.1-1.5A9 9 0 0 1 35 41z" fill="#FFFFFF" stroke="#3BA5E3" stroke-width="3"/>',
} as const;

/** Small white shapes on the sky ribbon: the sun coming up, clouds, the moon. */
const DECORATIONS: Record<SkyDecoration, string> = {
  dawn: '<circle cx="86" cy="22" r="27" fill="#fff" opacity=".26"/><circle cx="86" cy="22" r="16" fill="#fff" opacity=".5"/>',
  day: '<path d="M56 14a7 7 0 0 1 13-3 6 6 0 0 1 9 5 5 5 0 0 1 0 10H57a6 6 0 0 1-1-12z" fill="#fff" opacity=".66"/>',
  noon: '<path d="M9 71a6 6 0 0 1 11-2.5 5 5 0 0 1 8 4 4.5 4.5 0 0 1 0 9H10a5.5 5.5 0 0 1-1-10.5z" fill="#fff" opacity=".66"/>',
  dusk: '<circle cx="66" cy="74" r="26" fill="#fff" opacity=".26"/><circle cx="66" cy="74" r="15" fill="#fff" opacity=".45"/>',
  night:
    '<path d="M70 12a9 9 0 1 0 6 15 10 10 0 0 1-6-15z" fill="#fff" opacity=".8"/><g fill="#fff"><circle cx="14" cy="16" r="1.6"/><circle cx="26" cy="74" r="1.3"/><circle cx="74" cy="66" r="1.7"/><circle cx="12" cy="58" r="1.1"/><circle cx="40" cy="12" r="1.2"/></g>',
};

/** Every picture here is decorative: the text beside it always says the same thing. */
function Drawing({
  markup,
  size = 48,
  className,
}: {
  markup: string;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={cn('shrink-0', className)}
      // Static markup from this file and the bundled icon set, never user input.
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

export function ActivityArt({ name, className }: { name: ActivityArtName; className?: string }) {
  return (
    <Drawing
      markup={
        name in OWN ? OWN[name as keyof typeof OWN] : BRAND_ICONS[name as keyof typeof BRAND_ICONS]
      }
      className={className}
    />
  );
}

export function WeatherArt({ kind, className }: { kind: WeatherKind; className?: string }) {
  const art = kind === 'rain' || kind === 'rained' ? 'rain' : kind === 'sun' ? 'sun' : 'cloud';
  return <Drawing markup={WEATHER[art]} className={className} />;
}

export function HourArt({ kind, className }: { kind: HourKind; className?: string }) {
  return <Drawing markup={WEATHER[kind]} className={className} />;
}

export function SkyArt({ decoration }: { decoration: SkyDecoration | null }) {
  return decoration ? <Drawing markup={DECORATIONS[decoration]} size={88} /> : null;
}

const SKIES: Record<WeatherKind, string> = {
  sun: skySun,
  cloud: skyCloud,
  rain: skyRain,
  rained: skyRain,
  dry: skyCloud,
};

/** The wide picture behind a day's name. Without a forecast it promises nothing: a plain soft sky. */
export function SkyPicture({ kind }: { kind: WeatherKind | null }) {
  return (
    <img src={kind ? SKIES[kind] : skySoft} alt="" draggable={false} data-sky={kind ?? 'none'} />
  );
}
