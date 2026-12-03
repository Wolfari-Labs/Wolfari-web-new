import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Clock3, Lock, Pencil, Plus, Shirt, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/card';
import { EmptyState, ErrorState, errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { useTrip } from '@/features/trips/queries';
import { cn } from '@/lib/utils';
import { DressCodeDialog, type DressDraft } from '../components/dress-code-dialog';
import { DressImage } from '../components/dress-image';
import { PlanConflictNotice } from '../components/plan-conflict-notice';
import { SuggestionsButton } from '../components/suggestions-dialog';
import { formatPlanDay } from '../format';
import { activityDate, byTimeThenPosition, localTime, tripDates } from '../itinerary-model';
import { pill, pillState } from '../map-model';
import type { Activity, DressCode, DressScope } from '../plan-repository';
import { isVersionConflict, useDeleteDressCode, usePlan } from '../queries';

type Filter = 'ALL' | DressScope;
const FILTERS: Filter[] = ['ALL', 'TRIP', 'DAY', 'ACTIVITY'];

function DressCard({
  tripId,
  dress,
  activity,
  timeZone,
  canEdit,
  onEdit,
}: {
  tripId: string;
  dress: DressCode;
  /** The activity an ACTIVITY dress code belongs to. */
  activity: Activity | undefined;
  timeZone: string;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const remove = useDeleteDressCode(tripId);
  return (
    <li className="grid grid-cols-1 content-start gap-3 rounded-[20px] border border-border bg-surface p-4 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)]">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-soft-foreground">
          <Shirt className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <h4 className="text-[15px] font-bold text-ink">{dress.label}</h4>
          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {dress.scope_type === 'ACTIVITY' ? (
              <span className="inline-flex min-w-0 items-center gap-1">
                <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {activity
                    ? [
                        activity.starts_at ? localTime(activity.starts_at, timeZone) : null,
                        activity.title,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : t('planTools.dress.scopes.ACTIVITY')}
                </span>
              </span>
            ) : (
              <span>
                {dress.scope_type === 'DAY'
                  ? t('itinerary.days.allDay')
                  : t('planTools.dress.scopes.TRIP')}
              </span>
            )}
            {dress.source === 'DSS' && (
              <Badge tone="sun" className="px-2 text-[10px]">
                <Sparkles className="size-3" aria-hidden="true" />
                {t('planTools.dress.fromSuggestion')}
              </Badge>
            )}
          </span>
        </span>
        {canEdit && (
          <span className="flex shrink-0 gap-0.5">
            <button
              type="button"
              onClick={onEdit}
              aria-label={t('planTools.dress.edit', { label: dress.label })}
              className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              <Pencil className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={remove.isPending}
              aria-label={t('planTools.dress.delete', { label: dress.label })}
              onClick={() =>
                remove.mutate(dress.id, {
                  onSuccess: () =>
                    toast({ title: t('planTools.dress.deleted', { label: dress.label }) }),
                  onError: (error) =>
                    !isVersionConflict(error) &&
                    toast({ title: t(errorMessageKey(error)), tone: 'error' }),
                })
              }
              className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-danger-soft hover:text-danger disabled:opacity-50"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          </span>
        )}
      </div>
      {dress.description && (
        <p className="text-sm leading-relaxed whitespace-pre-line text-ink">{dress.description}</p>
      )}
      <DressImage tripId={tripId} dressCode={dress} />
    </li>
  );
}

/**
 * What the group plans to wear: for the whole trip, one day or one activity, with an optional
 * reference photo. Members read; Plan editors add, edit and remove. Built-in outfit ideas help
 * fill the form, and the server can suggest dress codes for planned activities.
 */
export function DressCodePage() {
  const { t, i18n } = useTranslation();
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [draft, setDraft] = useState<DressDraft | null>(null);

  if (plan.isPending || trip.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-4 p-6">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-32 rounded-[22px]" />
        ))}
      </div>
    );
  if (plan.isError || trip.isError)
    return (
      <div className="p-6">
        <ErrorState error={plan.error ?? trip.error} onRetry={() => void plan.refetch()} />
      </div>
    );

  const timeZone = trip.data.timezone;
  const dates = tripDates(trip.data);
  const writer = plan.data.capabilities.dress_codes_write;
  const canEdit = plan.data.permissions.can_edit && writer;
  const activities = new Map(plan.data.activities.map((activity) => [activity.id, activity]));
  const all = plan.data.dress_codes;
  const shown = all.filter((dress) => filter === 'ALL' || dress.scope_type === filter);
  const dayOf = (dress: DressCode) => {
    if (dress.scope_type === 'DAY') return dress.plan_date;
    const activity = activities.get(dress.activity_id ?? '');
    return dress.scope_type === 'ACTIVITY' && activity ? activityDate(activity, timeZone) : null;
  };
  // Within a day: the day's own dress codes first, then each activity's in time order.
  const sortDay = (first: DressCode, second: DressCode) => {
    if (first.scope_type !== second.scope_type) return first.scope_type === 'DAY' ? -1 : 1;
    const a = activities.get(first.activity_id ?? '');
    const b = activities.get(second.activity_id ?? '');
    return a && b ? byTimeThenPosition(a, b) : 0;
  };
  const groups = [
    {
      key: 'trip',
      date: null as string | null,
      title: t('planTools.dress.groups.trip'),
      items: shown.filter((dress) => dress.scope_type === 'TRIP'),
    },
    ...dates.map((date, index) => ({
      key: date,
      date: date as string | null,
      title: `${t('tripMap.dayNumber', { number: index + 1 })} · ${formatPlanDay(date, i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })}`,
      items: shown.filter((dress) => dayOf(dress) === date).sort(sortDay),
    })),
    {
      key: 'other',
      date: null as string | null,
      title: t('planTools.dress.groups.other'),
      items: shown.filter((dress) => {
        if (dress.scope_type === 'TRIP') return false;
        const day = dayOf(dress);
        return !day || !dates.includes(day);
      }),
    },
  ].filter((group) => group.items.length > 0);

  const openNew = (scope: DressScope, planDate = '') =>
    setDraft({ dress: null, scope, planDate, activityId: '' });

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-5 p-4 sm:p-6 lg:p-8">
        <header className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
            <h2 className="text-[32px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
              {t('planTools.dress.title')}
            </h2>
            <p className="mt-1 text-[15px] text-muted-foreground">
              {t('planTools.dress.subtitle')}
            </p>
          </div>
          <SuggestionsButton
            tripId={tripId}
            kind="DRESS_CODE"
            plan={plan.data}
            dates={dates}
            canWrite={canEdit}
          />
          {canEdit && (
            <Button onClick={() => openNew('TRIP')}>
              <Plus aria-hidden="true" />
              {t('planTools.dress.add')}
            </Button>
          )}
        </header>

        <PlanConflictNotice tripId={tripId} />
        {!canEdit && (
          <p className="flex items-center gap-2 rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            {t(writer ? 'planTools.dress.readOnly' : 'planTools.dress.noWriter')}
          </p>
        )}

        {all.length === 0 ? (
          <EmptyState
            icon={<Shirt className="size-7" aria-hidden="true" />}
            title={t('planTools.dress.emptyTitle')}
            body={t('planTools.dress.emptyBody')}
            action={
              canEdit ? (
                <Button onClick={() => openNew('TRIP')}>
                  <Plus aria-hidden="true" />
                  {t('planTools.dress.add')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div
              role="group"
              aria-label={t('planTools.dress.filter')}
              className="flex flex-wrap gap-1.5"
            >
              {FILTERS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                  className={cn(pill, pillState(filter === value))}
                >
                  {t(`planTools.dress.filters.${value}`)}
                </button>
              ))}
            </div>
            {groups.length === 0 ? (
              <p
                role="status"
                className="rounded-[22px] border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground"
              >
                {t('planTools.dress.noneInFilter')}
              </p>
            ) : (
              groups.map((group) => (
                <section
                  key={group.key}
                  aria-labelledby={`dress-${group.key}`}
                  className="grid grid-cols-1 gap-3"
                >
                  <div className="flex items-center gap-2">
                    <h3
                      id={`dress-${group.key}`}
                      className="min-w-0 flex-1 text-base font-bold text-ink first-letter:uppercase"
                    >
                      {group.title}
                    </h3>
                    {canEdit && group.date && (
                      <button
                        type="button"
                        onClick={() => openNew('DAY', group.date ?? '')}
                        aria-label={t('planTools.dress.addForDay', { day: group.title })}
                        className="grid size-9 place-items-center rounded-full text-primary hover:bg-primary-soft"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {group.items.map((dress) => (
                      <DressCard
                        key={dress.id}
                        tripId={tripId}
                        dress={dress}
                        activity={activities.get(dress.activity_id ?? '')}
                        timeZone={timeZone}
                        canEdit={canEdit}
                        onEdit={() =>
                          setDraft({
                            dress,
                            scope: dress.scope_type,
                            planDate: dress.plan_date ?? '',
                            activityId: dress.activity_id ?? '',
                          })
                        }
                      />
                    ))}
                  </ul>
                </section>
              ))
            )}
          </>
        )}
      </div>
      <DressCodeDialog
        tripId={tripId}
        trip={trip.data}
        plan={plan.data}
        dates={dates}
        draft={draft}
        onClose={() => setDraft(null)}
      />
    </div>
  );
}
