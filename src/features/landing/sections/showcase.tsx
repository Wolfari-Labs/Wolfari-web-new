import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  CalendarDays,
  CloudSun,
  FileDown,
  Languages,
  Map as MapIcon,
  MapPin,
  Plane,
  Receipt,
  Shirt,
  ShieldCheck,
  Backpack,
  UserPlus,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { WolfMark } from '@/components/brand/logo';
import { useSession } from '@/features/auth/session';
import { draftPath } from '../ask-bar';
import { Photo, Reveal, ScrollRow, type ImageName } from '../media';
import { SectionHeading } from './destinations';
import { cn } from '@/lib/utils';

const EVERYTHING: [
  (
    | 'itinerary'
    | 'map'
    | 'weather'
    | 'places'
    | 'crew'
    | 'roles'
    | 'fund'
    | 'expenses'
    | 'packing'
    | 'dress'
    | 'reminders'
    | 'prices'
    | 'export'
    | 'bilingual'
  ),
  LucideIcon,
][] = [
  ['itinerary', CalendarDays],
  ['map', MapIcon],
  ['weather', CloudSun],
  ['places', MapPin],
  ['crew', UserPlus],
  ['roles', ShieldCheck],
  ['fund', Wallet],
  ['expenses', Receipt],
  ['packing', Backpack],
  ['dress', Shirt],
  ['reminders', Bell],
  ['prices', Plane],
  ['export', FileDown],
  ['bilingual', Languages],
];

export function Everything() {
  const { t } = useTranslation();
  return (
    <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
      <Reveal>
        <SectionHeading
          eyebrow={t('landing.everything.eyebrow')}
          lead={t('landing.everything.title')}
        />
      </Reveal>
      <ul className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {EVERYTHING.map(([key, Icon], index) => (
          <li key={key}>
            <Reveal delay={(index % 4) * 60}>
              <div className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="font-semibold">{t(`landing.everything.items.${key}`)}</span>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Filter = 'all' | 'beach' | 'city' | 'road' | 'nature';
type SampleId = 'hagiang' | 'northern' | 'central' | 'halong' | 'dalat' | 'phuquoc';
type Point = readonly [number, number];
/** Decorative route line over each photo (viewBox 200×200) from `from` to `to`. */
function routePath(from: Point, via: Point, to: Point) {
  return `M${from[0]} ${from[1]} Q ${via[0]} ${via[1]} ${to[0]} ${to[1]}`;
}
const SAMPLES: {
  id: SampleId;
  image: ImageName;
  days: number;
  stops: number;
  kinds: Filter[];
  route: readonly [Point, Point, Point];
}[] = [
  {
    id: 'hagiang',
    image: 'hagiang',
    days: 4,
    stops: 5,
    kinds: ['road', 'nature'],
    route: [
      [30, 150],
      [70, 40],
      [185, 25],
    ],
  },
  {
    id: 'northern',
    image: 'ninhbinh-canoe',
    days: 3,
    stops: 4,
    kinds: ['city', 'nature'],
    route: [
      [40, 40],
      [160, 60],
      [180, 160],
    ],
  },
  {
    id: 'central',
    image: 'danang',
    days: 5,
    stops: 4,
    kinds: ['beach', 'city'],
    route: [
      [150, 30],
      [190, 140],
      [40, 170],
    ],
  },
  {
    id: 'halong',
    image: 'halong-drone',
    days: 2,
    stops: 4,
    kinds: ['beach', 'nature'],
    route: [
      [30, 60],
      [140, 40],
      [175, 160],
    ],
  },
  {
    id: 'dalat',
    image: 'dalat',
    days: 3,
    stops: 3,
    kinds: ['nature'],
    route: [
      [40, 160],
      [80, 50],
      [180, 30],
    ],
  },
  {
    id: 'phuquoc',
    image: 'phuquoc',
    days: 4,
    stops: 4,
    kinds: ['beach'],
    route: [
      [100, 20],
      [30, 110],
      [130, 175],
    ],
  },
];

export function SampleTrips() {
  const { t } = useTranslation();
  const { status } = useSession();
  const [filter, setFilter] = useState<Filter>('all');
  const shown = SAMPLES.filter((sample) => filter === 'all' || sample.kinds.includes(filter));
  return (
    <section className="mx-2 overflow-hidden rounded-[2.5rem] bg-cream py-16 sm:mx-4 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal>
          <SectionHeading
            eyebrow={t('landing.trips.eyebrow')}
            lead={t('landing.trips.titleLead')}
            accent={t('landing.trips.titleAccent')}
            body={t('landing.trips.body')}
          />
        </Reveal>
        <div
          role="group"
          aria-label={t('landing.trips.filterLabel')}
          className="mt-8 flex flex-wrap gap-2"
        >
          {(['all', 'beach', 'city', 'road', 'nature'] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                'min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors',
                filter === key
                  ? 'border-ink bg-ink text-background'
                  : 'border-border bg-surface text-foreground hover:bg-surface-muted',
              )}
            >
              {t(`landing.trips.filters.${key}`)}
            </button>
          ))}
        </div>
      </div>
      <ScrollRow
        previousLabel={t('landing.destinations.previous')}
        nextLabel={t('landing.destinations.next')}
        className="mt-4"
      >
        {shown.map((sample) => {
          const title = t(`landing.trips.items.${sample.id}.title`);
          return (
            <article key={sample.id} className="w-[17rem] shrink-0 snap-start sm:w-[19rem]">
              <div className="relative aspect-[4/5] overflow-hidden rounded-[1.75rem] shadow-pop">
                <Photo name={sample.image} sizes="304px" className="absolute inset-0 size-full" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/30" />
                <span className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-full bg-white/90 py-1 pr-3 pl-1 text-xs font-bold text-[#1b1f24]">
                  <WolfMark className="size-6 rounded-full" />
                  {t('landing.trips.by')}
                </span>
                <svg
                  viewBox="0 0 200 200"
                  className="absolute inset-0 size-full"
                  aria-hidden="true"
                >
                  <path
                    d={routePath(...sample.route)}
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    opacity="0.9"
                  />
                  {[sample.route[0], sample.route[2]].map(([x, y]) => (
                    <circle
                      key={`${x}-${y}`}
                      cx={x}
                      cy={y}
                      r="5"
                      fill="none"
                      stroke="#fff"
                      strokeWidth="2.5"
                    />
                  ))}
                </svg>
                <p className="absolute bottom-4 left-4 text-white">
                  <span className="sr-only">
                    {t('landing.trips.summary', { days: sample.days, stops: sample.stops })}
                  </span>
                  <span aria-hidden="true" className="block text-4xl leading-none font-black">
                    {sample.days}
                  </span>
                  <span aria-hidden="true" className="text-sm font-semibold">
                    {t('landing.trips.unit', { stops: sample.stops })}
                  </span>
                </p>
              </div>
              <h3 className="mt-4 text-lg leading-snug font-bold text-ink">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t(`landing.trips.items.${sample.id}.route`)}
              </p>
              <Link
                to={draftPath(title, status === 'authenticated')}
                className="mt-3 inline-flex min-h-11 items-center rounded-full border border-ink px-4 text-sm font-bold text-ink transition-colors hover:bg-ink hover:text-background"
              >
                {t('landing.trips.use')}
              </Link>
            </article>
          );
        })}
      </ScrollRow>
      <div className="mx-auto grid max-w-5xl gap-8 px-4 pt-6 text-center sm:grid-cols-3 sm:px-6">
        {(['free', 'one', 'lang'] as const).map((key) => (
          <Reveal key={key}>
            <p className="font-serif text-6xl text-ink">{t(`landing.why.items.${key}.value`)}</p>
            <p className="mt-2 font-bold text-ink">{t(`landing.why.items.${key}.label`)}</p>
            <p className="text-sm text-muted-foreground">{t(`landing.why.items.${key}.hint`)}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
