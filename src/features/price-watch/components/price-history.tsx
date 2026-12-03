import { useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { ChartLine, Minus, Table2, TrendingDown, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { compactMoney, formatMoment, money } from '../format';
import { isBelow, routeOf } from '../price-watch-model';
import type { PriceWatch } from '../price-watch-repository';
import { useObservations } from '../queries';
import { summarize, type ChartPoint } from '../chart-model';
import { PriceChart } from './price-chart';
import { Route, WatchFacts } from './watch-card';

type View = 'chart' | 'table';
const DAY = 86_400_000;

/**
 * Fare history of one watch's current query: a chart of the observed prices against the alert
 * price, or the same data as a table. Older pages load on demand.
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
  const summary = summarize(points);
  const percent = new Intl.NumberFormat(intlLocale(language), {
    style: 'percent',
    maximumFractionDigits: summary && Math.abs(summary.change) < 0.1 ? 1 : 0,
    signDisplay: 'exceptZero',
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
      <header className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <p id={`${id}-eyebrow`} className="sr-only">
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
        </div>
        {items.length > 0 && (
          <div
            role="group"
            aria-label={t('priceWatch.history.views')}
            className="inline-flex shrink-0 gap-0.5 rounded-xl bg-surface-muted p-0.5"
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
                title={t(`priceWatch.history.${option}`)}
                onClick={() => setView(option)}
                className={cn(
                  'grid size-8 place-items-center rounded-[10px] text-muted-foreground transition-colors hover:text-foreground',
                  view === option && 'bg-surface text-foreground shadow-sm',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                <span className="sr-only">{t(`priceWatch.history.${option}`)}</span>
              </button>
            ))}
          </div>
        )}
      </header>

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
          {summary && (
            <dl className="grid grid-cols-3 divide-x divide-border rounded-2xl bg-surface-muted py-2.5">
              {(
                [
                  ['low', t('priceWatch.history.low'), summary.low.priceLabel, null],
                  ['high', t('priceWatch.history.high'), summary.high.priceLabel, null],
                  [
                    'change',
                    t('priceWatch.history.since', { date: short.format(summary.first.at) }),
                    percent.format(summary.change),
                    summary.change < 0 ? TrendingDown : summary.change > 0 ? TrendingUp : Minus,
                  ],
                ] as const
              ).map(([key, name, value, Icon]) => (
                <div key={key} className="grid min-w-0 gap-0.5 px-2.5 sm:px-4">
                  <dt className="truncate text-xs text-muted-foreground">{name}</dt>
                  <dd className="flex items-center gap-1 text-sm font-extrabold whitespace-nowrap text-foreground sm:text-base">
                    {Icon && (
                      <Icon
                        className={cn(
                          'size-4 shrink-0',
                          summary.change < 0
                            ? 'text-success'
                            : summary.change > 0
                              ? 'text-danger'
                              : 'text-muted-foreground',
                        )}
                        aria-hidden="true"
                      />
                    )}
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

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
