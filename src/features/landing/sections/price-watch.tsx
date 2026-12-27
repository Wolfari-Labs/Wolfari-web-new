import { useTranslation } from 'react-i18next';
import { ArrowDown, ChartLine, Plane } from 'lucide-react';
import { BellRing, CalendarDays, Info, Route } from '@/components/brand/icons';
import { CONTAINER } from '@/components/layout/page-grid';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Photo, Reveal } from '../media';
import { FeatureLine, SectionHeading } from '../section-heading';

const FEATURES = [
  ['route', Route, 'bg-info-soft text-info'],
  ['history', ChartLine, 'bg-primary-soft text-primary-soft-foreground'],
  ['alert', BellRing, 'bg-sun-soft text-sun-soft-foreground'],
] as const;

export function PriceWatchSpotlight() {
  const { t } = useTranslation();
  return (
    <section id="price-watch" className={cn(CONTAINER, 'scroll-mt-24 py-24 sm:py-32')}>
      <Reveal>
        <SectionHeading
          eyebrow={t('landing.prices.eyebrow')}
          lead={t('landing.prices.titleLead')}
          accent={t('landing.prices.titleAccent')}
          body={t('landing.prices.body')}
        />
      </Reveal>
      <div className="mt-14 grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
        <Reveal className="lg:col-span-7">
          <FareBoard />
        </Reveal>
        <div className="lg:col-span-5">
          <ul className="grid gap-7">
            {FEATURES.map(([key, Icon, tone]) => (
              <FeatureLine
                key={key}
                tone={tone}
                icon={<Icon />}
                title={t(`landing.prices.features.${key}.title`)}
                body={t(`landing.prices.features.${key}.body`)}
              />
            ))}
          </ul>
          <p className="mt-9 flex gap-2.5 rounded-2xl border border-border bg-surface-muted p-4 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
            {t('landing.prices.note')}
          </p>
        </div>
      </div>
    </section>
  );
}

/** Sample observations (thousand VND), one per check; only the latest is under the threshold. */
const FARES = [1890, 1850, 1920, 1780, 1820, 1700, 1740, 1660, 1610, 1640, 1580, 1600, 1540, 1390];
const THRESHOLD = 1500;
const CHART = { width: 520, height: 170, top: 14, bottom: 14, left: 8, right: 14 };
const LOW = 1300;
const HIGH = 2000;
const x = (index: number) =>
  CHART.left + (index * (CHART.width - CHART.left - CHART.right)) / (FARES.length - 1);
const y = (fare: number) =>
  CHART.top + ((HIGH - fare) / (HIGH - LOW)) * (CHART.height - CHART.top - CHART.bottom);

function FareChart() {
  const line = FARES.map((fare, index) => `${index ? 'L' : 'M'}${x(index)} ${y(fare)}`).join(' ');
  const baseline = CHART.height - CHART.bottom;
  const area = `${line} L${x(FARES.length - 1)} ${baseline} L${x(0)} ${baseline} Z`;
  const last = FARES.length - 1;
  return (
    <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} className="w-full overflow-visible">
      <defs>
        <linearGradient id="fare-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--primary)" stopOpacity="0.22" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[1800, 1600, 1400].map((fare) => (
        <line
          key={fare}
          x1={CHART.left}
          x2={CHART.width - CHART.right}
          y1={y(fare)}
          y2={y(fare)}
          stroke="var(--border)"
          strokeWidth="1"
        />
      ))}
      <path d={area} fill="url(#fare-area)" />
      <path
        d={line}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <line
        x1={CHART.left}
        x2={CHART.width - CHART.right}
        y1={y(THRESHOLD)}
        y2={y(THRESHOLD)}
        stroke="var(--muted-foreground)"
        strokeWidth="1.5"
        strokeDasharray="6 6"
      />
      <circle
        cx={x(last)}
        cy={y(FARES[last] ?? THRESHOLD)}
        r="7"
        fill="var(--primary)"
        stroke="var(--surface)"
        strokeWidth="3"
      />
    </svg>
  );
}

/** Illustrative watch with sample data (decorative; the text column says the same). */
function FareBoard() {
  const { t, i18n } = useTranslation();
  const vnd = (thousands: number) => formatVnd(thousands * 1000, i18n.language);
  return (
    <div
      aria-hidden="true"
      className="relative isolate overflow-hidden rounded-[2.5rem] p-4 text-foreground sm:p-8"
    >
      <Photo
        name="phuquoc"
        sizes="(min-width: 1024px) 40rem, 100vw"
        className="absolute inset-0 -z-10 size-full"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/5 via-black/10 to-black/45" />
      <div className="ml-auto flex max-w-[19rem] items-start gap-3 rounded-2xl bg-surface p-3.5 shadow-pop">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-sun-soft text-sun-soft-foreground">
          <BellRing className="size-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm leading-snug font-bold text-ink">
            {t('landing.prices.mock.alertTitle')}
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {t('landing.prices.mock.alertBody')}
          </span>
        </span>
      </div>
      <div className="mt-4 rounded-[1.75rem] bg-surface p-5 shadow-pop sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-2xl font-black tracking-tight text-ink">
              {t('landing.prices.mock.origin')}
              <Plane className="size-5 shrink-0 text-primary" />
              {t('landing.prices.mock.destination')}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{t('landing.prices.mock.meta')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-bold">
              <CalendarDays className="size-3.5 text-muted-foreground" />
              {t('landing.prices.mock.date')}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success">
              <span className="size-1.5 rounded-full bg-current" />
              {t('landing.prices.mock.watching')}
            </span>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">{t('landing.prices.mock.latest')}</p>
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-[2.25rem] leading-tight font-black tracking-tight text-ink tabular-nums">
                {vnd(FARES[FARES.length - 1] ?? THRESHOLD)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success">
                <ArrowDown className="size-3.5" />
                {t('landing.prices.mock.below')}
              </span>
            </p>
          </div>
          <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <svg viewBox="0 0 24 4" className="h-1 w-6">
              <line
                x1="0"
                x2="24"
                y1="2"
                y2="2"
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray="4 4"
              />
            </svg>
            {t('landing.prices.mock.threshold', { amount: vnd(THRESHOLD) })}
          </p>
        </div>
        <div className="mt-4">
          <FareChart />
          <div className="mt-1 flex justify-between text-xs text-muted-foreground">
            <span>{t('landing.prices.mock.from')}</span>
            <span>{t('landing.prices.mock.to')}</span>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <span className="text-sm font-semibold text-muted-foreground">
            {t('landing.prices.mock.checks', { count: FARES.length })}
          </span>
          <span className="flex gap-2">
            <span className="inline-flex min-h-9 items-center rounded-full border border-border px-3.5 text-sm font-bold">
              {t('landing.prices.mock.pause')}
            </span>
            <span className="inline-flex min-h-9 items-center rounded-full border border-border px-3.5 text-sm font-bold text-danger">
              {t('landing.prices.mock.stop')}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
