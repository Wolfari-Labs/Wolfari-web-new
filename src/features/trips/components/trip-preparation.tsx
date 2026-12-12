import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Circle } from 'lucide-react';
import { CheckCircle2, ClipboardCheck } from '@/components/brand/icons';
import { Skeleton } from '@/components/ui/card';
import { SuggestionsButton } from '@/features/plan/components/suggestions-dialog';
import { tripDates } from '@/features/plan/itinerary-model';
import type { Plan } from '@/features/plan/plan-repository';
import { cn } from '@/lib/utils';
import { preparationItems, type PreparationItem } from '../preparation-model';
import type { Trip } from '../trips-repository';

/** Before the trip: a short readiness list and the server's packing and dress code ideas. */
export function TripPreparation({
  trip,
  plan,
  loading,
}: {
  trip: Trip;
  plan: Plan | undefined;
  loading: boolean;
}) {
  const { t } = useTranslation();
  if (loading || !plan)
    return <Skeleton className="h-48 rounded-[22px]" aria-label={t('common.loading')} />;

  const items = preparationItems(trip, plan);
  const ready = items.filter((item) => item.done).length;
  const line = (item: PreparationItem) => {
    const { values } = item;
    switch (item.step) {
      case 'itinerary':
        return t('prepare.itinerary', { planned: values.planned, total: values.total });
      case 'packing':
        return values.items === 0
          ? t('prepare.packingNone')
          : values.total === 0
            ? t('prepare.packingNoneMine')
            : t('prepare.packing', { packed: values.packed, total: values.total });
      case 'dress':
        return values.count ? t('prepare.dress', { count: values.count }) : t('prepare.dressNone');
      case 'weather':
        return item.done
          ? t('prepare.weatherReady')
          : t('prepare.weatherLater', { count: values.days });
    }
  };

  return (
    <section
      aria-labelledby="trip-prepare-title"
      className="rounded-[22px] border border-border bg-surface p-5"
    >
      <div className="mb-1 flex items-center gap-2">
        <ClipboardCheck className="size-4 text-primary" aria-hidden="true" />
        <h3 id="trip-prepare-title" className="flex-1 text-base font-extrabold text-ink">
          {t('prepare.title')}
        </h3>
        <span className="text-xs font-semibold text-muted-foreground tabular-nums">
          {t('prepare.ready', { ready, total: items.length })}
        </span>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{t('prepare.intro')}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.step}>
            <Link
              to={`../${item.to}`}
              relative="path"
              className={cn(
                'flex h-full items-center gap-3 rounded-2xl border border-border px-3.5 py-3 text-sm hover:bg-surface-muted',
                item.done && 'bg-success-soft/30',
              )}
            >
              {item.done ? (
                <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
              ) : (
                <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="grid min-w-0 flex-1">
                <span className="font-bold text-ink">{t(`prepare.steps.${item.step}`)}</span>
                <span className="text-xs text-muted-foreground">{line(item)}</span>
              </span>
              <span className="sr-only">
                {item.done ? t('prepare.doneLabel') : t('prepare.todoLabel')}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <SuggestionsButton
          tripId={trip.id}
          kind="PACKING"
          plan={plan}
          dates={tripDates(trip)}
          canWrite={plan.permissions.can_edit && plan.capabilities.packing_write}
        />
        <SuggestionsButton
          tripId={trip.id}
          kind="DRESS_CODE"
          plan={plan}
          dates={tripDates(trip)}
          canWrite={plan.permissions.can_edit && plan.capabilities.dress_codes_write}
        />
      </div>
    </section>
  );
}
