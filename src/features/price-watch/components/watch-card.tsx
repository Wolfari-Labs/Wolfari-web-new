import { useTranslation } from 'react-i18next';
import { ChartLine, Pause, Pencil, Play, Plane, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatDay, formatMoment, formatMomentLong, money } from '../format';
import { isBelow, isLive, type Abilities } from '../price-watch-model';
import type { PriceWatch, WatchCommand } from '../price-watch-repository';
import { useObservations } from '../queries';
import { CheckLine, CompareBadge, StatusBadge } from './check-status';

const CABINS = { ECONOMY: 1, PREMIUM_ECONOMY: 1, BUSINESS: 1, FIRST: 1 };

/** Route and dates as one line, e.g. "20 thg 12, 2026 · Một chiều · 1 người lớn · Phổ thông". */
export function WatchFacts({ watch }: { watch: PriceWatch }) {
  const { t, i18n } = useTranslation();
  const query = watch.normalized_query;
  const { adults, children, infants } = query.passengers;
  const cabin = query.cabin_class as keyof typeof CABINS | null;
  const facts = [
    query.return_date
      ? `${formatDay(query.departure_date, i18n.language)} – ${formatDay(query.return_date, i18n.language)}`
      : formatDay(query.departure_date, i18n.language),
    t(`priceWatch.journey.${query.journey_type}`),
    [
      t('priceWatch.people.adults', { count: adults }),
      children ? t('priceWatch.people.children', { count: children }) : null,
      infants ? t('priceWatch.people.infants', { count: infants }) : null,
    ]
      .filter(Boolean)
      .join(', '),
    cabin && cabin in CABINS ? t(`priceWatch.cabin.${cabin}`) : null,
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

export function WatchCard({
  watch,
  creator,
  timeZone,
  allowed,
  reason,
  selected,
  busy,
  historyId,
  onHistory,
  onEdit,
  onCommand,
}: {
  watch: PriceWatch;
  /** null when the current member made it. */
  creator: string | null;
  timeZone: string;
  allowed: Abilities;
  reason: string | null;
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
  const when = (value: string) => formatMoment(value, timeZone, i18n.language);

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
        <header className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
          <span className="row-span-2 grid size-10 shrink-0 place-items-center rounded-2xl bg-info-soft text-info sm:row-span-1">
            <Plane className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3
              id={titleId}
              className="text-lg font-extrabold tracking-[-0.02em] text-ink tabular-nums"
            >
              <Route watch={watch} />
            </h3>
            <WatchFacts watch={watch} />
          </div>
          <div className="col-start-2 sm:col-start-3">
            <StatusBadge status={watch.status} />
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-surface-muted p-3">
          <div className="grid content-start gap-1">
            <dt className="text-xs font-semibold text-muted-foreground">
              {t('priceWatch.card.latest')}
            </dt>
            <dd className="grid justify-items-start gap-1">
              {observations.isPending ? (
                <Skeleton className="h-7 w-28" />
              ) : observations.isError ? (
                <span className="text-sm text-muted-foreground">
                  {t('priceWatch.card.priceError')}
                </span>
              ) : latest ? (
                <>
                  <span className="text-xl font-extrabold text-ink">
                    {money(latest.price, i18n.language)}
                  </span>
                  <CompareBadge below={isBelow(latest.price, watch.threshold_price)} />
                  <span className="text-xs text-muted-foreground">
                    {t('priceWatch.card.observedAt', { time: when(latest.observed_at) })}
                  </span>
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
            <dd className="grid gap-1">
              <span className="text-xl font-extrabold text-ink">
                {money(watch.threshold_price, i18n.language)}
              </span>
              {watch.last_alert_price && watch.last_alert_at && (
                <span className="text-xs text-muted-foreground">
                  {t('priceWatch.card.lastAlert', {
                    price: money(watch.last_alert_price, i18n.language),
                    time: when(watch.last_alert_at),
                  })}
                </span>
              )}
            </dd>
          </div>
        </dl>

        {first && <CheckLine check={first.check} watch={watch} timeZone={timeZone} compact />}

        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>
            {creator === null
              ? t('priceWatch.card.byYou')
              : t('priceWatch.card.byMember', { name: creator })}
          </span>
          <span>
            {t(live ? 'priceWatch.card.stopsAt' : 'priceWatch.card.stoppedAt', {
              time: formatMomentLong(
                live ? watch.expires_at : watch.updated_at,
                timeZone,
                i18n.language,
              ),
            })}
          </span>
          <span>
            {t('priceWatch.source', {
              name: t(`priceWatch.providers.${watch.normalized_query.provider}`),
            })}
          </span>
        </p>

        {reason && <p className="text-[13px] text-muted-foreground">{reason}</p>}

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={selected ? 'secondary' : 'outline'}
            aria-controls={historyId}
            aria-pressed={selected}
            aria-describedby={titleId}
            onClick={onHistory}
          >
            <ChartLine aria-hidden="true" />
            {t(selected ? 'priceWatch.card.viewing' : 'priceWatch.card.history')}
          </Button>
          {allowed.edit && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-describedby={titleId}
              onClick={onEdit}
            >
              <Pencil aria-hidden="true" />
              {t('priceWatch.card.edit')}
            </Button>
          )}
          {allowed.pause && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-describedby={titleId}
              onClick={() => onCommand('pause')}
            >
              <Pause aria-hidden="true" />
              {t('priceWatch.card.pause')}
            </Button>
          )}
          {allowed.resume && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              aria-describedby={titleId}
              onClick={() => onCommand('resume')}
            >
              <Play aria-hidden="true" />
              {t('priceWatch.card.resume')}
            </Button>
          )}
          {allowed.stop && (
            <Button
              size="sm"
              variant="ghost"
              className="text-danger hover:bg-danger-soft"
              disabled={busy}
              aria-describedby={titleId}
              onClick={() => onCommand('stop')}
            >
              <Square aria-hidden="true" />
              {t('priceWatch.card.stop')}
            </Button>
          )}
        </div>
      </article>
    </li>
  );
}
