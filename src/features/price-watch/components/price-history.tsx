import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChartLine, Minus, Table2, TrendingDown, TrendingUp } from 'lucide-react';
import { BellRing } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Glide } from '@/components/ui/glide';
import { EmptyRow, ErrorState } from '@/components/ui/states';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { compactMoney, formatMoment, money } from '../format';
import type { Airports } from '../airports';
import { isBelow, routeOf } from '../price-watch-model';
import type { PriceWatch } from '../price-watch-repository';
import { useObservations } from '../queries';
import { summarize, type ChartPoint } from '../chart-model';
import { PriceChart } from './price-chart';

type View = 'chart' | 'table';
const DAY = 86_400_000;

/**
 * Fare history of one watch's current query: a chart of the observed prices against the alert
 * price, or the same data as a table. Older pages load on demand.
 */
export function PriceHistory({
  airports,
  watch,
  timeZone,
}: {
  airports: Airports;
  watch: PriceWatch;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const observations = useObservations(watch);
  const [view, setView] = useState<View>('chart');
  const pages = observations.data?.pages ?? [];
  const items = [
    ...new Map(pages.flatMap((page) => page.items).map((item) => [item.id, item])).values(),
  ];
  const check = pages[0]?.check;
  const route = routeOf(watch, airports);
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

  const figures = [
    ...(summary
      ? ([
          ['low', t('priceWatch.history.low'), summary.low.priceLabel, null],
          ['high', t('priceWatch.history.high'), summary.high.priceLabel, null],
          [
            'change',
            t('priceWatch.history.since', { date: short.format(summary.first.at) }),
            percent.format(summary.change),
            summary.change < 0 ? TrendingDown : summary.change > 0 ? TrendingUp : Minus,
          ],
        ] as const)
      : []),
  ];

  return (
    <section
      aria-label={`${t('priceWatch.history.title')} ${routeOf(watch, airports, t('priceWatch.to'))}`}
      className="grid min-w-0 gap-4"
    >
      <div className="flex items-start justify-between gap-3">
        <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:flex sm:min-h-9 sm:flex-wrap sm:items-center">
          <div className="flex items-center gap-1.5">
            <dt className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <BellRing className="size-4 text-accent" aria-hidden="true" />
              {t('priceWatch.card.threshold')}
            </dt>
            <dd className="font-bold whitespace-nowrap text-ink tabular-nums">
              {money(watch.threshold_price, language)}
            </dd>
          </div>
          {figures.map(([key, name, value, Icon]) => (
            <div key={key} className="flex items-center gap-1.5">
              <dt className="text-[13px] text-muted-foreground">{name}</dt>
              <dd className="flex items-center gap-1 font-bold whitespace-nowrap text-ink tabular-nums">
                {Icon && (
                  <Icon
                    className={cn(
                      'size-4 shrink-0',
                      Icon === TrendingDown
                        ? 'text-success'
                        : Icon === TrendingUp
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
        {items.length > 0 && (
          <div
            role="group"
            aria-label={t('priceWatch.history.views')}
            className="relative isolate inline-flex shrink-0 gap-0.5 rounded-xl bg-surface-muted p-0.5"
          >
            <Glide className="rounded-[10px] bg-surface shadow-sm" />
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
                  view === option && 'text-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                <span className="sr-only">{t(`priceWatch.history.${option}`)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {observations.isPending ? (
        <Skeleton className="h-60 rounded-xl" />
      ) : observations.isError && items.length === 0 ? (
        <ErrorState error={observations.error} onRetry={() => void observations.refetch()} />
      ) : items.length === 0 ? (
        <EmptyRow
          icon="price"
          title={t('priceWatch.history.empty')}
          body={
            check?.lastCheckStatus === 'PENDING' && watch.status === 'ACTIVE'
              ? t('priceWatch.history.emptyPending')
              : undefined
          }
        />
      ) : (
        <>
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
