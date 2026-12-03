import { useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { ChartLine, Table2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { compactMoney, formatMoment, money } from '../format';
import { isBelow, routeOf } from '../price-watch-model';
import type { Observation, PriceWatch } from '../price-watch-repository';
import { useObservations } from '../queries';
import { CheckLine, CompareBadge } from './check-status';
import type { ChartPoint } from '../chart-model';
import { PriceChart } from './price-chart';
import { Route, WatchFacts } from './watch-card';

type View = 'chart' | 'table';
const DAY = 86_400_000;

const KINDS = ['FLIGHT_SEARCH', 'CACHED_REFERENCE'] as const;
const FRESHNESS = ['FRESH_REFERENCE', 'STALE', 'UNKNOWN'] as const;
const CABINS = ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'] as const;
const known = <T extends string>(list: readonly T[], value: string): value is T =>
  (list as readonly string[]).includes(value);

/** Fare details the source sent with one observation; only the ones present are shown. */
function FareMeta({ observation, timeZone }: { observation: Observation; timeZone: string }) {
  const { t, i18n } = useTranslation();
  const meta = observation.fare_metadata;
  const when = (value: string) =>
    Number.isFinite(Date.parse(value)) ? formatMoment(value, timeZone, i18n.language) : value;
  const rows: [string, string][] = [];
  if (meta.carrier_code) rows.push([t('priceWatch.history.meta.carrier'), meta.carrier_code]);
  if (meta.fare_class)
    rows.push([
      t('priceWatch.history.meta.fareClass'),
      known(CABINS, meta.fare_class) ? t(`priceWatch.cabin.${meta.fare_class}`) : meta.fare_class,
    ]);
  if (meta.baggage_summary) rows.push([t('priceWatch.history.meta.baggage'), meta.baggage_summary]);
  if (meta.data_kind)
    rows.push([
      t('priceWatch.history.meta.kind'),
      known(KINDS, meta.data_kind)
        ? t(`priceWatch.history.kinds.${meta.data_kind}`)
        : meta.data_kind,
    ]);
  if (meta.source_freshness)
    rows.push([
      t('priceWatch.history.meta.freshness'),
      known(FRESHNESS, meta.source_freshness)
        ? t(`priceWatch.history.freshness.${meta.source_freshness}`)
        : meta.source_freshness,
    ]);
  if (meta.provider_found_at)
    rows.push([t('priceWatch.history.meta.foundAt'), when(meta.provider_found_at)]);
  if (meta.provider_expires_at)
    rows.push([t('priceWatch.history.meta.expiresAt'), when(meta.provider_expires_at)]);
  if (meta.provider_fare_id)
    rows.push([t('priceWatch.history.meta.fareId'), meta.provider_fare_id.slice(0, 16)]);
  if (rows.length === 0) return null;
  return (
    <dl className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
      {rows.map(([term, value]) => (
        <div
          key={term}
          className="inline-flex max-w-full gap-1 rounded-full bg-surface-muted px-2.5 py-1"
        >
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="truncate font-semibold text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Fare history of one watch's current query: the latest check, a chart of the observed prices
 * against the alert price (or the same data as a table), and every observation with its source
 * details. Older pages load on demand; the chart and table show what has been loaded.
 */
export function PriceHistory({
  watch,
  timeZone,
  id,
  headingRef,
}: {
  watch: PriceWatch;
  timeZone: string;
  id: string;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const { t, i18n } = useTranslation();
  const observations = useObservations(watch);
  const [view, setView] = useState<View>('chart');
  const pages = observations.data?.pages ?? [];
  const items = [
    ...new Map(pages.flatMap((page) => page.items).map((item) => [item.id, item])).values(),
  ];
  const check = pages[0]?.check;
  const route = routeOf(watch);
  const language = i18n.language;
  const when = (value: string | number) => formatMoment(value, timeZone, language);
  const compare = (below: boolean) => t(below ? 'priceWatch.card.below' : 'priceWatch.card.above');
  const points: ChartPoint[] = items
    .map((item) => ({
      id: item.id,
      at: Date.parse(item.observed_at),
      price: Number(item.price),
      priceLabel: money(item.price, language),
      timeLabel: when(item.observed_at),
      below: isBelow(item.price, watch.threshold_price),
    }))
    .sort((a, b) => a.at - b.at);
  const short = new Intl.DateTimeFormat(intlLocale(language), {
    day: 'numeric',
    month: 'numeric',
    timeZone,
  });
  const clock = new Intl.DateTimeFormat(intlLocale(language), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });

  return (
    <section
      id={id}
      aria-labelledby={`${id}-eyebrow ${id}-title`}
      className="grid gap-4 rounded-[22px] border border-border bg-surface p-4 sm:p-5"
    >
      <header className="grid gap-1">
        <p
          id={`${id}-eyebrow`}
          className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase"
        >
          {t('priceWatch.history.title')}
        </p>
        <h2
          id={`${id}-title`}
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-extrabold tracking-[-0.02em] text-ink outline-none"
        >
          <Route watch={watch} />
        </h2>
        <WatchFacts watch={watch} />
      </header>

      {check && <CheckLine check={check} watch={watch} timeZone={timeZone} />}

      {observations.isPending ? (
        <Skeleton className="h-60 rounded-xl" />
      ) : observations.isError && items.length === 0 ? (
        <ErrorState error={observations.error} onRetry={() => void observations.refetch()} />
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-input px-4 py-8 text-center text-sm text-muted-foreground">
          {t('priceWatch.history.empty')}
          {check?.lastCheckStatus === 'PENDING' && watch.status === 'ACTIVE' && (
            <> {t('priceWatch.history.emptyPending')}</>
          )}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {t('priceWatch.history.loaded', { count: items.length })}
            </p>
            <div
              role="group"
              aria-label={t('priceWatch.history.views')}
              className="inline-flex gap-1 rounded-2xl border border-border bg-surface p-1"
            >
              {(
                [
                  ['chart', ChartLine],
                  ['table', Table2],
                ] as const
              ).map(([option, Icon]) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={view === option}
                  onClick={() => setView(option)}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold text-muted-foreground hover:text-foreground',
                    view === option &&
                      'bg-primary-soft text-primary-soft-foreground hover:text-primary-soft-foreground',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {t(`priceWatch.history.${option}`)}
                </button>
              ))}
            </div>
          </div>

          {view === 'chart' ? (
            <PriceChart
              points={points}
              threshold={Number(watch.threshold_price)}
              thresholdLabel={t('priceWatch.history.thresholdLine', {
                price: money(watch.threshold_price, language),
              })}
              label={t('priceWatch.history.chartLabel', { route })}
              hint={t('priceWatch.history.chartHint')}
              dimmed={observations.isFetching && !observations.isFetchingNextPage}
              compare={compare}
              axis={(value) => compactMoney(value, language)}
              tick={(at, span) => (span >= 2 * DAY ? short.format(at) : clock.format(at))}
            />
          ) : (
            <div
              role="region"
              aria-label={t('priceWatch.history.tableCaption', { route })}
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users need focus here to scroll a long table.
              tabIndex={0}
              className="max-h-80 overflow-auto rounded-xl border border-border"
            >
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  {t('priceWatch.history.tableCaption', { route })}
                </caption>
                <thead className="sticky top-0 bg-surface-muted text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      {t('priceWatch.history.columns.observed')}
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-semibold">
                      {t('priceWatch.history.columns.price')}
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      {t('priceWatch.history.columns.compare')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...points].reverse().map((point) => (
                    <tr key={point.id} className="border-t border-border">
                      <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                        {point.timeLabel}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums">
                        {point.priceLabel}
                      </td>
                      <td className="px-3 py-2">{compare(point.below)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid gap-2">
            <h3 className="text-sm font-bold text-ink">{t('priceWatch.history.list')}</h3>
            <div
              role="region"
              aria-label={t('priceWatch.history.list')}
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users need focus here to scroll a long list.
              tabIndex={0}
              className="max-h-[28rem] overflow-y-auto pr-1"
            >
              <ul className="grid gap-2">
                {items.map((item) => (
                  <li key={item.id} className="rounded-2xl border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-base font-extrabold text-ink tabular-nums">
                        {money(item.price, language)}
                      </span>
                      <CompareBadge below={isBelow(item.price, watch.threshold_price)} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t('priceWatch.history.observed', { time: when(item.observed_at) })} ·{' '}
                      {t('priceWatch.history.fetched', { time: when(item.fetched_at) })} ·{' '}
                      {known(
                        ['MOCK_FLIGHT', 'TRAVELPAYOUTS_CACHE', 'SEARCHAPI_GOOGLE_FLIGHTS'] as const,
                        item.provider,
                      )
                        ? t(`priceWatch.providers.${item.provider}`)
                        : item.provider}
                    </p>
                    <FareMeta observation={item} timeZone={timeZone} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}

      {observations.isError && items.length > 0 && (
        <p role="alert" className="text-sm text-danger">
          {t('priceWatch.history.loadError')}
        </p>
      )}
      {observations.hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          loading={observations.isFetchingNextPage}
          onClick={() => void observations.fetchNextPage()}
        >
          {t('priceWatch.history.loadMore')}
        </Button>
      )}
    </section>
  );
}
