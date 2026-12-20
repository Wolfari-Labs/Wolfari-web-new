import { useTranslation } from 'react-i18next';
import { Sparkles, X } from 'lucide-react';
import { AlertTriangle } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { formatDistance } from '../format';
import { localTime, type Stop } from '../itinerary-model';
import type { Activity, RouteMode } from '../plan-repository';
import { isVersionConflict, useReorderActivities, useRouteThrough } from '../queries';
import { clearedTimes, matchesDayPreview, withDayOrder } from '../reorder-model';
import type { OrderSuggestion } from '../route-order-model';

/**
 * A shorter order for one day, worked out on this device from the straight-line distance between
 * places, then compared with real routes for the chosen way of travelling. Nothing changes until
 * an editor applies it, which saves the new order like a manual move.
 */
export function OrderSuggestionPanel({
  tripId,
  dayNumber,
  version,
  suggestion,
  activities,
  stopById,
  timeZone,
  mode,
  onClose,
}: {
  tripId: string;
  dayNumber: number;
  version: number;
  suggestion: OrderSuggestion;
  /** Every activity in the Plan. */
  activities: Activity[];
  stopById: Map<string, Stop>;
  timeZone: string;
  mode: RouteMode;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const reorder = useReorderActivities(tripId, version);
  const order = withDayOrder(activities, suggestion.order);
  const cleared = clearedTimes(activities, order, timeZone);
  const canApply = matchesDayPreview(suggestion.order, order, cleared);
  const now = useRouteThrough(suggestion.currentPoints, mode);
  const better = useRouteThrough(suggestion.suggestedPoints, mode);
  const roads =
    now.data?.leg && better.data?.leg ? { now: now.data.leg, then: better.data.leg } : null;

  function apply() {
    if (!canApply || reorder.isPending) return;
    reorder.mutate(order, {
      onSuccess: () => {
        toast({ title: t('planTools.order.applied', { number: dayNumber }), tone: 'success' });
        onClose();
      },
      onError: (error) =>
        !isVersionConflict(error) && toast({ title: t(errorMessageKey(error)), tone: 'error' }),
    });
  }

  return (
    <section
      aria-label={t('planTools.order.label', { number: dayNumber })}
      className="mx-2 mb-2 grid gap-3 rounded-2xl border border-primary/30 bg-primary-soft/40 p-3"
    >
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-bold text-ink">{t('planTools.order.title')}</p>
          <p className="text-muted-foreground">
            {t('planTools.order.body', { first: suggestion.order[0]?.title ?? '' })}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('planTools.order.close')}
          className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <ol className="grid gap-1 text-sm">
        {suggestion.order.map((activity, index) => {
          const stop = stopById.get(activity.selected_location_id ?? '');
          return (
            <li key={activity.id} className="flex items-center gap-2">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface text-[10px] font-extrabold text-ink">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                {activity.title}
              </span>
              {stop && (
                <span className="max-w-[45%] truncate text-xs text-muted-foreground">
                  {stop.location.name}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <dl className="grid gap-0.5 text-xs text-muted-foreground">
        <div className="flex flex-wrap gap-x-1">
          <dt>{t('planTools.order.straight')}</dt>
          <dd className="font-semibold text-ink">
            {t('planTools.order.compare', {
              now: formatDistance(suggestion.currentKm * 1000),
              then: formatDistance(suggestion.suggestedKm * 1000),
            })}
          </dd>
        </div>
        {roads && (
          <div className="flex flex-wrap gap-x-1">
            <dt>{t('planTools.order.road', { mode: t(`planTools.route.modes.${mode}`) })}</dt>
            <dd className="font-semibold text-ink">
              {t('planTools.order.compare', {
                now: formatDistance(roads.now.distance_m),
                then: formatDistance(roads.then.distance_m),
              })}
            </dd>
          </div>
        )}
      </dl>
      {!canApply && (
        <p role="status" className="text-sm text-warning">
          {t('planSafety.fixedTime')}
        </p>
      )}
      {cleared.length > 0 && (
        <div
          role="note"
          className="flex items-start gap-1.5 rounded-xl bg-warning-soft px-3 py-2 text-xs font-medium text-warning"
        >
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {t('planTools.order.clears', { count: cleared.length })}{' '}
            {cleared
              .map((activity) =>
                activity.starts_at
                  ? `${activity.title} (${localTime(activity.starts_at, timeZone)})`
                  : activity.title,
              )
              .join(', ')}
          </span>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t('planTools.order.later')}
        </Button>
        <Button size="sm" loading={reorder.isPending} disabled={!canApply} onClick={apply}>
          {t('planTools.order.apply')}
        </Button>
      </div>
    </section>
  );
}
