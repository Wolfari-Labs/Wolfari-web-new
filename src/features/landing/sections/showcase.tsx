import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Languages, Plane, ShieldCheck, UserPlus, type LucideIcon } from 'lucide-react';
import {
  Backpack,
  Bell,
  CalendarDays,
  CloudSun,
  FileDown,
  Map as MapIcon,
  MapPin,
  Receipt,
  Route as RouteIcon,
  Shirt,
  Users,
  Wallet,
} from '@/components/brand/icons';
import { CONTAINER, PANEL, PANEL_CONTAINER } from '@/components/layout/page-grid';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger, DialogClose } from '@/components/ui/dialog';
import { sampleItinerary, type SampleId } from '@/features/trips/sample-itineraries';
import { useSession } from '@/features/auth/session';
import { cn } from '@/lib/utils';
import { draftPath } from '../trip-name-bar';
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
      <Facts />
    </section>
  );
}

const FACTS = ['samples', 'languages', 'free'] as const;

function Facts() {
  const { t } = useTranslation();
  return (
    <ul className="mt-16 grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-3">
      {FACTS.map((key) => (
        <li key={key} className="border-t border-border pt-6">
          <p className="font-serif text-5xl leading-none text-ink sm:text-6xl">
            {t(`landing.why.items.${key}.value`, { n: SAMPLES.length })}
          </p>
          <p className="mt-3 text-lg font-bold text-ink">{t(`landing.why.items.${key}.label`)}</p>
          <p className="text-muted-foreground">{t(`landing.why.items.${key}.hint`)}</p>
        </li>
      ))}
    </ul>
  );
}

type Filter = 'all' | 'beach' | 'city' | 'road' | 'nature';
type Point = readonly [number, number];

/**
 * Smooth route through every stop (Catmull-Rom turned into cubic Béziers), in a 200×200 viewBox.
 * Stops stay between y 40 and 125 so the line clears the chips at the top and the title below.
 */
function routePath(points: readonly Point[]) {
  const at = (index: number) => points[Math.max(0, Math.min(points.length - 1, index))] ?? [0, 0];
  const [startX, startY] = at(0);
  let d = `M${startX} ${startY}`;
  for (let index = 0; index < points.length - 1; index++) {
    const [x0, y0] = at(index - 1);
    const [x1, y1] = at(index);
    const [x2, y2] = at(index + 1);
    const [x3, y3] = at(index + 2);
    const c1 = [x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6].map((n) => n.toFixed(1));
    const c2 = [x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6].map((n) => n.toFixed(1));
    d += ` C${c1.join(' ')} ${c2.join(' ')} ${x2} ${y2}`;
  }
  return d;
}

/** Card artwork and filter categories. The preview and import use the same itinerary. */
const SAMPLES: {
  id: SampleId;
  image: ImageName;
  kinds: Filter[];
  stops: readonly Point[];
}[] = [
  {
    id: 'hagiang',
    image: 'hagiang',
    kinds: ['road', 'nature'],
    stops: [
      [38, 122],
      [58, 80],
      [78, 83],
      [96, 96],
      [124, 56],
      [166, 70],
    ],
  },
  {
    id: 'northern',
    image: 'ninhbinh-canoe',
    kinds: ['city', 'nature'],
    stops: [
      [156, 48],
      [112, 66],
      [136, 100],
      [102, 110],
      [72, 118],
    ],
  },
  {
    id: 'central',
    image: 'danang',
    kinds: ['beach', 'city'],
    stops: [
      [58, 46],
      [83, 52],
      [100, 70],
      [80, 102],
      [111, 110],
      [142, 120],
    ],
  },
  {
    id: 'halong',
    image: 'halong-drone',
    kinds: ['beach', 'nature'],
    stops: [
      [42, 72],
      [88, 50],
      [128, 86],
      [162, 118],
    ],
  },
  {
    id: 'dalat',
    image: 'dalat',
    kinds: ['nature'],
    stops: [
      [52, 112],
      [73, 84],
      [104, 66],
      [160, 90],
    ],
  },
  {
    id: 'phuquoc',
    image: 'phuquoc',
    kinds: ['beach'],
    stops: [
      [124, 44],
      [95, 47],
      [70, 64],
      [98, 100],
      [154, 116],
    ],
  },
];

const FILTERS = ['all', 'beach', 'city', 'road', 'nature'] as const;

/** The route drawn over a trip photo: start ring, a dot per stop, and a highlighted end. */
function RouteLine({ stops }: { stops: readonly Point[] }) {
  const d = routePath(stops);
  const first = stops[0];
  const last = stops[stops.length - 1];
  return (
    <svg viewBox="0 0 200 200" className="absolute inset-0 size-full" aria-hidden="true">
      <path d={d} fill="none" stroke="rgb(0 0 0 / 0.28)" strokeWidth="5" strokeLinecap="round" />
      <path
        d={d}
        fill="none"
        stroke="#fff"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {stops.slice(1, -1).map(([x, y]) => (
        <circle
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          r="3.6"
          fill="#fff"
          stroke="rgb(0 0 0 / 0.25)"
          strokeWidth="1"
        />
      ))}
      {first && (
        <circle
          cx={first[0]}
          cy={first[1]}
          r="5.5"
          fill="rgb(0 0 0 / 0.2)"
          stroke="#fff"
          strokeWidth="2.5"
        />
      )}
      {last && (
        <g>
          <circle cx={last[0]} cy={last[1]} r="7" fill="#fff" />
          <circle cx={last[0]} cy={last[1]} r="3" fill="var(--primary)" />
        </g>
      )}
    </svg>
  );
}

export function SampleTrips() {
  const { t, i18n } = useTranslation();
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
          const itinerary = sampleItinerary(sample.id, i18n.language);
          if (!itinerary) return null;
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
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/5 to-black/30" />
                <RouteLine stops={sample.stops} />
                <span className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-full bg-white/90 px-2.5 py-1 text-xs font-bold text-[#1b1f24]">
                  <MapPin className="size-3.5" aria-hidden="true" />
                  {t('landing.trips.stops', { count: itinerary.stops })}
                </span>
                <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-xs font-bold text-[#1b1f24]">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  {t('landing.trips.days', { count: itinerary.days.length })}
                </span>
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <p className="flex flex-wrap items-center gap-x-2 text-xs font-bold tracking-[0.12em] text-white/80 uppercase">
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
                  {t(`landing.trips.items.${sample.id}.route`)}
                </span>
              </p>
              <Dialog>
                <DialogTrigger asChild>
                  <Button
                    variant="outline"
                    aria-label={t('landing.trips.previewNamed', { title })}
                    className="mt-4 w-fit border-ink text-sm font-bold text-ink hover:bg-ink hover:text-background"
                  >
                    {t('landing.trips.preview')}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </DialogTrigger>
                <DialogContent
                  title={title}
                  description={t('landing.trips.previewHint')}
                  className="sm:w-[min(92vw,36rem)]"
                >
                  <ol className="grid gap-4">
                    {itinerary.days.map((visits, day) => (
                      <li key={day} className="flex items-start gap-3">
                        <span className="shrink-0 rounded-full bg-primary-soft px-3 py-1 text-sm font-bold text-primary-soft-foreground">
                          {t('landing.trips.day', { n: day + 1 })}
                        </span>
                        <ol className="grid min-w-0 gap-3 border-l border-border pl-4">
                          {visits.map((stop) => (
                            <li key={stop.name}>
                              <h4 className="font-bold text-ink">{stop.name}</h4>
                              <p className="text-sm text-muted-foreground">{stop.title}</p>
                            </li>
                          ))}
                        </ol>
                      </li>
                    ))}
                  </ol>
                  <div className="mt-5 border-t border-border pt-4">
                    <DialogClose asChild>
                      <Button asChild className="w-full">
                        <Link to={draftPath(title, status === 'authenticated', sample.id)}>
                          {t('landing.trips.use')}
                          <ArrowRight aria-hidden="true" />
                        </Link>
                      </Button>
                    </DialogClose>
                  </div>
                </DialogContent>
              </Dialog>
            </article>
          );
        })}
      </ScrollTrack>
    </section>
  );
}
