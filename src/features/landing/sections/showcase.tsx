import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Backpack,
  Bell,
  CalendarDays,
  CloudSun,
  FileDown,
  Languages,
  Map as MapIcon,
  MapPin,
  Plane,
  Receipt,
  Route as RouteIcon,
  Shirt,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { WolfMark } from '@/components/brand/logo';
import { CONTAINER, PANEL, PANEL_CONTAINER } from '@/components/layout/page-grid';
import { useSession } from '@/features/auth/session';
import { cn } from '@/lib/utils';
import { draftPath } from '../ask-bar';
import { Photo, Reveal, ScrollButtons, ScrollTrack, useScroller, type ImageName } from '../media';
import { SectionHeading } from '../section-heading';
import { FRAME, STRAIGHTEN_IN_GROUP, tilt } from '../tilt';
import { DESTINATION_COUNT } from './destinations';

type ItemKey =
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
  | 'bilingual';

/** Every feature, grouped by the job it helps with; `href` points at its spotlight on this page. */
const GROUPS: {
  id: 'plan' | 'crew' | 'money' | 'trip';
  icon: LucideIcon;
  tone: string;
  items: [ItemKey, LucideIcon, string?][];
}[] = [
  {
    id: 'plan',
    icon: CalendarDays,
    tone: 'bg-primary-soft text-primary-soft-foreground',
    items: [
      ['itinerary', CalendarDays, '#step-plan'],
      ['map', MapIcon],
      ['weather', CloudSun],
      ['places', MapPin, '#step-discover'],
    ],
  },
  {
    id: 'crew',
    icon: Users,
    tone: 'bg-info-soft text-info',
    items: [
      ['crew', UserPlus, '#step-crew'],
      ['roles', ShieldCheck],
      ['reminders', Bell],
      ['bilingual', Languages],
    ],
  },
  {
    id: 'money',
    icon: Wallet,
    tone: 'bg-accent-soft text-accent-soft-foreground',
    items: [
      ['fund', Wallet, '#fund'],
      ['expenses', Receipt, '#fund'],
      ['prices', Plane, '#price-watch'],
    ],
  },
  {
    id: 'trip',
    icon: Backpack,
    tone: 'bg-sun-soft text-sun-soft-foreground',
    items: [
      ['packing', Backpack, '#step-go'],
      ['dress', Shirt],
      ['export', FileDown, '#export'],
    ],
  },
];

export function Everything() {
  const { t } = useTranslation();
  return (
    <section className={cn(CONTAINER, 'py-24 sm:py-32')}>
      <Reveal>
        <SectionHeading
          eyebrow={t('landing.everything.eyebrow')}
          lead={t('landing.everything.title')}
          body={t('landing.everything.body')}
        />
      </Reveal>
      <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {GROUPS.map(({ id, icon: GroupIcon, tone, items }, index) => (
          <li key={id}>
            <Reveal delay={index * 70} className="h-full">
              <div className="flex h-full flex-col rounded-[1.75rem] border border-border bg-surface p-6 shadow-card">
                <span
                  className={cn(
                    'inline-flex size-12 items-center justify-center rounded-2xl',
                    tone,
                  )}
                >
                  <GroupIcon className="size-6" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-xl font-extrabold tracking-tight text-ink">
                  {t(`landing.everything.groups.${id}`)}
                </h3>
                <ul className="mt-4 grid gap-1">
                  {items.map(([key, Icon, href]) => {
                    const label = (
                      <>
                        <Icon
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        {t(`landing.everything.items.${key}`)}
                      </>
                    );
                    return (
                      <li key={key}>
                        {href ? (
                          <a
                            href={href}
                            className="-mx-2 flex min-h-10 items-center gap-2.5 rounded-xl px-2 font-medium transition-colors hover:bg-surface-muted"
                          >
                            {label}
                          </a>
                        ) : (
                          <span className="flex min-h-10 items-center gap-2.5 font-medium">
                            {label}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
      <Facts />
    </section>
  );
}

/**
 * Plain facts about the product, counted from the content on this page so they stay true (no
 * invented usage numbers).
 */
function Facts() {
  const { t } = useTranslation();
  const features = GROUPS.reduce((total, group) => total + group.items.length, 0);
  const facts = [
    ['free', t('landing.why.items.free.value')],
    ['features', String(features)],
    ['destinations', String(DESTINATION_COUNT)],
    ['samples', String(SAMPLES.length)],
  ] as const;
  return (
    <ul className="mt-16 grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4">
      {facts.map(([key, value]) => (
        <li key={key} className="border-t border-border pt-6">
          <p className="font-serif text-5xl leading-none text-ink sm:text-6xl">{value}</p>
          <p className="mt-3 font-bold text-ink">{t(`landing.why.items.${key}.label`)}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {t(`landing.why.items.${key}.hint`)}
          </p>
        </li>
      ))}
    </ul>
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

const FILTERS = ['all', 'beach', 'city', 'road', 'nature'] as const;
/** Keeps the decorative route in the upper part of the photo, clear of the title. */
const lift = ([x, y]: Point): Point => [x, 18 + y * 0.5];

export function SampleTrips() {
  const { t } = useTranslation();
  const { status } = useSession();
  const [filter, setFilter] = useState<Filter>('all');
  const scroller = useScroller();
  const matches = (key: Filter) =>
    SAMPLES.filter((sample) => key === 'all' || sample.kinds.includes(key));
  const shown = matches(filter);
  const choose = (key: Filter) => {
    setFilter(key);
    scroller.reset();
  };
  return (
    <section className={cn(PANEL, 'bg-cream pt-16 pb-12 sm:pt-24 sm:pb-16')}>
      <div className={PANEL_CONTAINER}>
        <Reveal>
          <SectionHeading
            eyebrow={t('landing.trips.eyebrow')}
            lead={t('landing.trips.titleLead')}
            accent={t('landing.trips.titleAccent')}
            body={t('landing.trips.body')}
            actions={
              <ScrollButtons
                scroller={scroller}
                previousLabel={t('landing.trips.previous')}
                nextLabel={t('landing.trips.next')}
              />
            }
          />
        </Reveal>
        <div
          role="group"
          aria-label={t('landing.trips.filterLabel')}
          className="mt-8 flex flex-wrap gap-2"
        >
          {FILTERS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => choose(key)}
              className={cn(
                'inline-flex min-h-11 items-center gap-2 rounded-full border pr-2 pl-4 text-sm font-semibold transition-colors',
                filter === key
                  ? 'border-ink bg-ink text-background'
                  : 'border-border bg-surface text-foreground hover:bg-surface-muted',
              )}
            >
              {t(`landing.trips.filters.${key}`)}
              <span
                className={cn(
                  'inline-flex min-w-7 justify-center rounded-full px-1.5 py-0.5 text-xs font-bold',
                  filter === key ? 'bg-background/20' : 'bg-surface-muted text-muted-foreground',
                )}
              >
                {matches(key).length}
              </span>
            </button>
          ))}
        </div>
      </div>
      <ScrollTrack scroller={scroller} inPanel className="mt-4">
        {shown.map((sample, index) => {
          const title = t(`landing.trips.items.${sample.id}.title`);
          const [from, via, to] = sample.route.map(lift) as [Point, Point, Point];
          return (
            <article
              key={sample.id}
              className="group flex w-[17rem] shrink-0 snap-start flex-col sm:w-[19rem]"
            >
              <div
                className={cn(
                  'relative aspect-[4/5] overflow-hidden rounded-[1.75rem] border-[6px]',
                  FRAME,
                  STRAIGHTEN_IN_GROUP,
                  tilt(index),
                )}
              >
                <Photo name={sample.image} sizes="304px" className="absolute inset-0 size-full" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/5 to-black/30" />
                <svg
                  viewBox="0 0 200 200"
                  className="absolute inset-0 size-full"
                  aria-hidden="true"
                >
                  <path
                    d={routePath(from, via, to)}
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray="1 6"
                  />
                  {[from, to].map(([x, y]) => (
                    <circle key={`${x}-${y}`} cx={x} cy={y} r="4.5" fill="#fff" />
                  ))}
                </svg>
                <span className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-full bg-white/90 py-1 pr-3 pl-1 text-xs font-bold text-[#1b1f24]">
                  <WolfMark className="size-6 rounded-full" />
                  {t('landing.trips.by')}
                </span>
                <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-xs font-bold text-[#1b1f24]">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  {t('landing.trips.days', { count: sample.days })}
                </span>
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <p className="text-xs font-bold tracking-[0.12em] text-white/80 uppercase">
                    {t(`landing.trips.filters.${sample.kinds[0] ?? 'all'}`)}
                  </p>
                  <h3 className="mt-1 text-xl leading-tight font-extrabold tracking-tight text-balance">
                    {title}
                  </h3>
                </div>
              </div>
              <p className="mt-4 flex gap-2 text-sm text-muted-foreground">
                <RouteIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="line-clamp-2 min-h-[2lh]">
                  <span className="font-semibold text-ink">
                    {t('landing.trips.stops', { count: sample.stops })}:
                  </span>{' '}
                  {t(`landing.trips.items.${sample.id}.route`)}
                </span>
              </p>
              <Link
                to={draftPath(title, status === 'authenticated')}
                className="mt-4 inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-ink px-4 text-sm font-bold text-ink transition-colors hover:bg-ink hover:text-background"
              >
                {t('landing.trips.use')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </article>
          );
        })}
      </ScrollTrack>
    </section>
  );
}
