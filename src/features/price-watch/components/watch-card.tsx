import { useTranslation } from 'react-i18next';
import { ChartLine, Pause, Play, Plane, Square } from 'lucide-react';
import { Pencil } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatDay, money } from '../format';
import { isBelow, isLive, type Abilities } from '../price-watch-model';
import type { PriceWatch, WatchCommand } from '../price-watch-repository';
import { useObservations } from '../queries';
import { BelowBadge, CheckNotice, StatusBadge } from './check-status';

const CABINS = { ECONOMY: 1, PREMIUM_ECONOMY: 1, BUSINESS: 1, FIRST: 1 };

/**
 * Dates and journey as one line, e.g. "20 thg 12, 2026 · Một chiều". Passengers and cabin appear
 * only when they differ from the usual one adult in economy.
 */
export function WatchFacts({ watch }: { watch: PriceWatch }) {
  const { t, i18n } = useTranslation();
  const query = watch.normalized_query;
  const { adults, children, infants } = query.passengers;
  const cabin = query.cabin_class as keyof typeof CABINS | null;
  const usualPeople = adults === 1 && !children && !infants;
  const facts = [
    query.return_date
      ? `${formatDay(query.departure_date, i18n.language)} – ${formatDay(query.return_date, i18n.language)}`
      : formatDay(query.departure_date, i18n.language),
    t(`priceWatch.journey.${query.journey_type}`),
    usualPeople
      ? null
      : [
          t('priceWatch.people.adults', { count: adults }),
          children ? t('priceWatch.people.children', { count: children }) : null,
          infants ? t('priceWatch.people.infants', { count: infants }) : null,
        ]
          .filter(Boolean)
          .join(', '),
    cabin && cabin in CABINS && cabin !== 'ECONOMY' ? t(`priceWatch.cabin.${cabin}`) : null,
  ].filter(Boolean);
  return <p className="text-[13px] text-muted-foreground">{facts.join(' · ')}</p>;
}

/** The route as "SGN → DAD", read as "SGN đến DAD". */
export function Route({ watch, className }: { watch: PriceWatch; className?: string }) {
  const { t } = useTranslation();
  const { origin, destination } = watch.normalized_query;
  return (
    <span className={className}>
      <span aria-hidden="true" className="inline-flex items-center gap-1.5">
        {origin}
        <span>→</span>
        {destination}
      </span>
      <span className="sr-only">{`${origin} ${t('priceWatch.to')} ${destination}`}</span>
    </span>
  );
}

/** Icon-only card action; the label is its accessible name and tooltip. */
function IconAction({
  icon: Icon,
  label,
  danger,
  titleId,
  disabled,
  onClick,
}: {
  icon: typeof Pencil;
  label: string;
  danger?: boolean;
  titleId: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={label}
      title={label}
      aria-describedby={titleId}
      disabled={disabled}
      onClick={onClick}
      className={cn('size-10', danger && 'text-danger hover:bg-danger-soft')}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}

/** One watch: route, when, status, the latest fare against the alert price, and its actions. */
export function WatchCard({
  watch,
  allowed,
  selected,
  busy,
  historyId,
  onHistory,
  onEdit,
  onCommand,
}: {
  watch: PriceWatch;
  allowed: Abilities;
  selected: boolean;
  busy: boolean;
  historyId: string;
  onHistory: () => void;
  onEdit: () => void;
  onCommand: (command: WatchCommand) => void;
}) {
  const { t, i18n } = useTranslation();
  const observations = useObservations(watch);
  const first = observations.data?.pages[0];
  const latest = first?.items[0];
  const titleId = `watch-${watch.id}`;
  const live = isLive(watch);

  return (
    <li>
      <article
        aria-labelledby={titleId}
        className={cn(
          'grid gap-3 rounded-[22px] border border-border bg-surface p-4 transition-colors sm:p-5',
          selected && 'border-primary/60 ring-2 ring-primary/15',
          !live && 'bg-surface-muted/60',
        )}
      >
        <header className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-info-soft text-info">
            <Plane className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h3
              id={titleId}
              className="text-lg font-extrabold tracking-[-0.02em] text-ink tabular-nums"
            >
              <Route watch={watch} />
            </h3>
            <WatchFacts watch={watch} />
            {/* On phones the status sits under the route so the date line has room. */}
            <span className="mt-1.5 flex sm:hidden">
              <StatusBadge status={watch.status} />
            </span>
          </div>
          <span className="hidden sm:flex">
            <StatusBadge status={watch.status} />
          </span>
        </header>

        <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-surface-muted p-3">
          <div className="grid content-start gap-1">
            <dt className="text-xs font-semibold text-muted-foreground">
              {t('priceWatch.card.latest')}
            </dt>
            <dd className="flex flex-wrap items-center gap-2">
              {observations.isPending ? (
                <Skeleton className="h-7 w-28" />
              ) : observations.isError ? (
                <span className="text-sm text-muted-foreground">
                  {t('priceWatch.card.priceError')}
                </span>
              ) : latest ? (
                <>
                  <span className="text-xl font-extrabold text-ink tabular-nums">
                    {money(latest.price, i18n.language)}
                  </span>
                  {isBelow(latest.price, watch.threshold_price) && <BelowBadge />}
                </>
              ) : (
                <span className="text-sm font-semibold text-muted-foreground">
                  {t('priceWatch.card.noPrice')}
                </span>
              )}
            </dd>
          </div>
          <div className="grid content-start gap-1">
            <dt className="text-xs font-semibold text-muted-foreground">
              {t('priceWatch.card.threshold')}
            </dt>
            <dd className="text-xl font-extrabold text-ink tabular-nums">
              {money(watch.threshold_price, i18n.language)}
            </dd>
          </div>
        </dl>

        {first && <CheckNotice check={first.check} watch={watch} />}

        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant={selected ? 'secondary' : 'outline'}
            aria-controls={historyId}
            aria-pressed={selected}
            aria-describedby={titleId}
            onClick={onHistory}
          >
            <ChartLine aria-hidden="true" />
            {t('priceWatch.card.history')}
          </Button>
          <span className="ml-auto flex items-center gap-0.5">
            {allowed.edit && (
              <IconAction
                icon={Pencil}
                label={t('priceWatch.card.edit')}
                titleId={titleId}
                disabled={busy}
                onClick={onEdit}
              />
            )}
            {allowed.pause && (
              <IconAction
                icon={Pause}
                label={t('priceWatch.card.pause')}
                titleId={titleId}
                disabled={busy}
                onClick={() => onCommand('pause')}
              />
            )}
            {allowed.resume && (
              <IconAction
                icon={Play}
                label={t('priceWatch.card.resume')}
                titleId={titleId}
                disabled={busy}
                onClick={() => onCommand('resume')}
              />
            )}
            {allowed.stop && (
              <IconAction
                icon={Square}
                label={t('priceWatch.card.stop')}
                danger
                titleId={titleId}
                disabled={busy}
                onClick={() => onCommand('stop')}
              />
            )}
          </span>
        </div>
      </article>
    </li>
  );
}
