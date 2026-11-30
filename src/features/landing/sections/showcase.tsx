import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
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
  const scroller = useScroller();
  const shown = SAMPLES.filter((sample) => filter === 'all' || sample.kinds.includes(filter));
  const choose = (key: Filter) => {
    setFilter(key);
    scroller.reset();
  };
  return (
    <section className={cn(PANEL, 'bg-cream pt-16 pb-14 sm:pt-24 sm:pb-20')}>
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
          {(['all', 'beach', 'city', 'road', 'nature'] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => choose(key)}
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
      <ScrollTrack scroller={scroller} inPanel className="mt-4">
        {shown.map((sample, index) => {
          const title = t(`landing.trips.items.${sample.id}.title`);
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
              <h3 className="mt-4 line-clamp-2 min-h-[2lh] text-lg leading-snug font-bold text-ink">
                {title}
              </h3>
              <p className="mt-1 line-clamp-2 min-h-[2lh] text-sm text-muted-foreground">
                {t(`landing.trips.items.${sample.id}.route`)}
              </p>
              <Link
                to={draftPath(title, status === 'authenticated')}
                className="mt-4 inline-flex min-h-11 w-fit items-center rounded-full border border-ink px-4 text-sm font-bold text-ink transition-colors hover:bg-ink hover:text-background"
              >
                {t('landing.trips.use')}
              </Link>
            </article>
          );
        })}
      </ScrollTrack>
      <dl className={cn(PANEL_CONTAINER, 'grid gap-8 sm:grid-cols-3')}>
        {(['free', 'one', 'lang'] as const).map((key) => (
          <Reveal key={key} className="flex flex-col border-t border-ink/15 pt-6">
            <dt className="mt-3 font-bold text-ink">{t(`landing.why.items.${key}.label`)}</dt>
            <dd className="-order-1 font-serif text-6xl leading-none text-ink">
              {t(`landing.why.items.${key}.value`)}
            </dd>
            <dd className="mt-1 text-sm text-muted-foreground">
              {t(`landing.why.items.${key}.hint`)}
            </dd>
          </Reveal>
        ))}
      </dl>
    </section>
  );
}
