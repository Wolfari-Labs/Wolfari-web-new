import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Check, Clock3, Loader2, MapPin, Plus, Trash2, X } from 'lucide-react';
import { toast } from '@/components/ui/toaster';
import { errorMessageKey } from '@/components/ui/states';
import { cn } from '@/lib/utils';
import { localTime, zonedInstant, type Stop } from '../itinerary-model';
import type { Activity, Plan } from '../plan-repository';
import {
  isVersionConflict,
  useCreateActivity,
  useDeleteActivity,
  useToggleActivity,
} from '../queries';
import { formatDuration, formatPlanDay } from '../format';
import { conflictsByActivity, overlapsWith, type PlanConflict } from '../conflict-model';
import { useForecasts } from '@/features/weather/queries';
import { WeatherChip, WeatherCredit } from '@/features/weather/weather-view';

function useFailure() {
  const { t } = useTranslation();
  return (error: unknown) =>
    toast({
      title: t(isVersionConflict(error) ? 'itinerary.conflict' : errorMessageKey(error)),
      tone: 'error',
    });
}

function ActivityRow({
  tripId,
  activity,
  stop,
  timeZone,
  canEdit,
  canComplete,
  onActivate,
  warnings = [],
}: {
  tripId: string;
  activity: Activity;
  /** Schedule conflicts that name this activity, already worded. */
  warnings?: string[];
  stop: Stop | undefined;
  timeZone: string;
  canEdit: boolean;
  canComplete: boolean;
  onActivate: (locationId: string | null) => void;
}) {
  const { t } = useTranslation();
  const toggle = useToggleActivity(tripId);
  const remove = useDeleteActivity(tripId);
  const failed = useFailure();
  const done = activity.status === 'COMPLETED';
  return (
    <li
      className={cn(
        'group flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-muted',
        warnings.length > 0 && 'bg-warning-soft/50 ring-1 ring-warning/30 ring-inset',
      )}
      onMouseEnter={() => stop && onActivate(stop.location.id)}
      onMouseLeave={() => onActivate(null)}
    >
      <span className="w-12 shrink-0 text-xs font-bold text-muted-foreground tabular-nums">
        {activity.starts_at ? localTime(activity.starts_at, timeZone) : t('itinerary.days.allDay')}
      </span>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={t('itinerary.days.complete', { title: activity.title })}
        disabled={!canComplete || toggle.isPending}
        onClick={() => toggle.mutate({ id: activity.id, done: !done }, { onError: failed })}
        className={cn(
          'grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors disabled:opacity-60',
          done ? 'border-success bg-success text-white' : 'border-border hover:border-primary',
        )}
      >
        {done && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
      </button>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate text-sm font-semibold text-ink',
            done && 'text-muted-foreground line-through',
          )}
        >
          {activity.title}
        </span>
        {stop && (
          <span className="mt-0.5 inline-flex max-w-full items-center gap-1 text-xs text-muted-foreground">
            <span className="grid size-4 shrink-0 place-items-center rounded-full bg-primary text-[9px] font-extrabold text-primary-foreground">
              {stop.number}
            </span>
            <span className="truncate">{stop.location.name}</span>
          </span>
        )}
        {warnings.map((warning) => (
          <span
            key={warning}
            className="mt-1 flex items-start gap-1.5 text-xs font-medium text-warning"
          >
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            <span>{warning}</span>
          </span>
        ))}
      </span>
      {canEdit && (
        <button
          type="button"
          aria-label={t('itinerary.days.delete', { title: activity.title })}
          disabled={remove.isPending}
          onClick={() => remove.mutate(activity.id, { onError: failed })}
          className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-danger-soft hover:text-danger focus-visible:opacity-100"
        >
          {remove.isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Trash2 className="size-4" aria-hidden="true" />
          )}
        </button>
      )}
    </li>
  );
}

function AddActivity({
  tripId,
  date,
  stops,
  timeZone,
  tripEndsAt,
  position,
  activities,
}: {
  tripId: string;
  date: string;
  /** Every activity in the Plan, to warn about a clash before saving. */
  activities: Activity[];
  stops: Stop[];
  timeZone: string;
  tripEndsAt: string;
  position: number;
}) {
  const { t } = useTranslation();
  const create = useCreateActivity(tripId);
  const failed = useFailure();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [stopId, setStopId] = useState('');

  // A timed activity gets a one-hour slot (never past the trip's end); a day-only one keeps
  // just its calendar date.
  const startsAt = time ? zonedInstant(date, time, timeZone) : null;
  const endsAt = startsAt
    ? new Date(Math.min(Date.parse(startsAt) + 3_600_000, Date.parse(tripEndsAt))).toISOString()
    : null;
  const clash =
    startsAt && endsAt ? overlapsWith(activities, date, startsAt, endsAt, timeZone)[0] : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    create.mutate(
      {
        title,
        activityType: 'OTHER',
        scheduledDate: time ? null : date,
        startsAt,
        endsAt,
        selectedLocationId: stopId || null,
        position,
      },
      {
        onSuccess: () => {
          setTitle('');
          setTime('');
          setOpen(false);
        },
        onError: failed,
      },
    );
  }

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-primary hover:bg-primary-soft/60"
      >
        <Plus className="size-4" aria-hidden="true" />
        {t('itinerary.days.add')}
      </button>
    );

  return (
    <form
      onSubmit={submit}
      aria-label={t('itinerary.days.addTo', { day: date })}
      className="mt-2 grid gap-2 rounded-2xl border border-border bg-surface-muted/60 p-3"
    >
      <input
        // eslint-disable-next-line jsx-a11y/no-autofocus -- the user just asked for this form
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label={t('itinerary.days.title')}
        placeholder={t('itinerary.days.titlePlaceholder')}
        maxLength={255}
        className="h-10 rounded-xl border border-border bg-surface px-3 text-sm font-medium focus:border-primary focus:outline-none"
      />
      {clash?.starts_at && clash.ends_at && (
        <p
          role="status"
          className="flex items-start gap-1.5 rounded-xl bg-warning-soft px-3 py-2 text-xs font-medium text-warning"
        >
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {t('itinerary.conflicts.formOverlap', {
            title: clash.title,
            time: `${localTime(clash.starts_at, timeZone)}–${localTime(clash.ends_at, timeZone)}`,
          })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-9 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 text-xs text-muted-foreground">
          <Clock3 className="size-3.5" aria-hidden="true" />
          <span className="sr-only">{t('itinerary.days.time')}</span>
          <input
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            className="bg-transparent text-sm text-ink focus:outline-none"
          />
        </label>
        {stops.length > 0 && (
          <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 text-xs text-muted-foreground">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">{t('itinerary.days.place')}</span>
            <select
              value={stopId}
              onChange={(event) => setStopId(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-sm text-ink focus:outline-none"
            >
              <option value="">{t('itinerary.days.noPlace')}</option>
              {stops.map((stop) => (
                <option key={stop.location.id} value={stop.location.id}>
                  {stop.number}. {stop.location.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="ml-auto flex gap-1.5">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t('common.cancel')}
            className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
          <button
            type="submit"
            disabled={!title.trim() || create.isPending}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"
          >
            {create.isPending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            {t('itinerary.days.save')}
          </button>
        </div>
      </div>
    </form>
  );
}

export function DayPlan({
  tripId,
  plan,
  stops,
  days,
  unscheduled,
  timeZone,
  tripEndsAt,
  onActivate,
  conflicts = [],
}: {
  tripId: string;
  tripEndsAt: string;
  conflicts?: PlanConflict[];
  plan: Plan;
  stops: Stop[];
  days: Map<string, Activity[]>;
  unscheduled: Activity[];
  timeZone: string;
  onActivate: (locationId: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const stopById = new Map(stops.map((stop) => [stop.location.id, stop]));
  const { can_edit: canEdit, can_complete: canComplete } = plan.permissions;
  const byId = new Map(plan.activities.map((activity) => [activity.id, activity]));
  const byActivity = conflictsByActivity(conflicts);
  const span = (activity: Activity | undefined) =>
    activity?.starts_at && activity.ends_at
      ? `${localTime(activity.starts_at, timeZone)}–${localTime(activity.ends_at, timeZone)}`
      : '';
  function warningsFor(activity: Activity) {
    return (byActivity.get(activity.id) ?? []).map((conflict) => {
      if (conflict.kind === 'PAST_MIDNIGHT') return t('itinerary.conflicts.pastMidnight');
      if (conflict.kind === 'TIGHT_TRANSFER')
        return t('itinerary.conflicts.transfer', {
          from: byId.get(conflict.activity_ids[0] ?? '')?.title ?? '',
          gap: formatDuration(conflict.gap_seconds ?? 0, t),
          travel: formatDuration(conflict.travel_seconds ?? 0, t),
        });
      const other = byId.get(conflict.activity_ids.find((id) => id !== activity.id) ?? '');
      return t('itinerary.conflicts.overlap', { title: other?.title ?? '', time: span(other) });
    });
  }
  // Weather for each day at its first located place, else the trip's first located place.
  const fallbackStop = stops.find((stop) => stop.coordinate);
  const weatherStops = [...days].map(([, list]) => {
    const here = list
      .map((activity) => stopById.get(activity.selected_location_id ?? ''))
      .find((stop) => stop?.coordinate);
    return here ?? fallbackStop;
  });
  const forecasts = useForecasts(
    [...days.keys()].map((date, index) => ({
      date,
      point: weatherStops[index]?.coordinate ?? null,
    })),
    timeZone,
  );
  const weatherCredits = forecasts.find((query) => query.data?.forecast)?.data?.credits ?? [];
  const rows = (list: Activity[]) =>
    list.map((activity) => (
      <ActivityRow
        key={activity.id}
        tripId={tripId}
        activity={activity}
        stop={
          activity.selected_location_id ? stopById.get(activity.selected_location_id) : undefined
        }
        timeZone={timeZone}
        canEdit={canEdit}
        canComplete={canComplete}
        onActivate={onActivate}
        warnings={warningsFor(activity)}
      />
    ));

  return (
    <ol className="grid gap-4 p-4 sm:p-5">
      {[...days].map(([date, list], index) => {
        const places = [
          ...new Set(
            list
              .map((activity) => activity.selected_location_id)
              .filter((id): id is string => Boolean(id)),
          ),
        ]
          .map((id) => stopById.get(id))
          .filter((stop): stop is Stop => Boolean(stop));
        const dayConflicts = conflicts.filter((conflict) => conflict.plan_date === date);
        const longDay = dayConflicts.find((conflict) => conflict.kind === 'LONG_DAY');
        return (
          <li
            key={date}
            aria-labelledby={`day-${date}`}
            className="rounded-[20px] border border-border bg-surface p-3 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)]"
          >
            <div className="flex items-center gap-3 px-2 pt-1 pb-2">
              <span className="grid w-12 shrink-0 justify-items-center rounded-xl bg-primary-soft py-1.5 text-primary-soft-foreground">
                <span className="text-[9px] font-bold tracking-[0.08em] uppercase">
                  {t('itinerary.days.day')}
                </span>
                <span className="text-lg leading-none font-extrabold">{index + 1}</span>
              </span>
              <span className="min-w-0 flex-1">
                <h3 id={`day-${date}`} className="text-[15px] font-bold text-ink capitalize">
                  {formatPlanDay(date, i18n.language, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  })}
                </h3>
                <span className="block truncate text-xs text-muted-foreground">
                  {places.length
                    ? places.map((stop) => stop.location.name).join(' → ')
                    : t('itinerary.days.activityCount', { count: list.length })}
                </span>
              </span>
              {forecasts[index]?.data?.forecast && (
                <WeatherChip
                  forecast={forecasts[index].data.forecast}
                  place={weatherStops[index]?.location.name}
                />
              )}
              {dayConflicts.length > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-bold text-warning">
                  <AlertTriangle className="size-3.5" aria-hidden="true" />
                  {t('itinerary.conflicts.dayBadge', { count: dayConflicts.length })}
                </span>
              )}
            </div>
            {longDay && (
              <p className="mx-2 mb-2 flex items-center gap-1.5 rounded-xl bg-warning-soft px-3 py-2 text-xs font-medium text-warning">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                {t('itinerary.conflicts.longDay', {
                  duration: formatDuration(longDay.planned_seconds ?? 0, t),
                })}
              </p>
            )}
            {list.length > 0 ? (
              <ul className="grid">{rows(list)}</ul>
            ) : (
              <p className="px-3 py-2 text-sm text-muted-foreground">{t('itinerary.days.empty')}</p>
            )}
            {canEdit && (
              <AddActivity
                tripId={tripId}
                date={date}
                stops={stops}
                timeZone={timeZone}
                tripEndsAt={tripEndsAt}
                position={plan.activities.length}
                activities={plan.activities}
              />
            )}
          </li>
        );
      })}
      {unscheduled.length > 0 && (
        <li className="rounded-[20px] border border-dashed border-border p-3">
          <h3 className="px-2 pt-1 pb-2 text-[15px] font-bold text-ink">
            {t('itinerary.days.unscheduled')}
          </h3>
          <ul className="grid">{rows(unscheduled)}</ul>
        </li>
      )}
      {weatherCredits.length > 0 && (
        <li className="list-none px-2">
          <WeatherCredit
            credits={weatherCredits}
            stale={forecasts.some((query) => query.data?.stale)}
          />
        </li>
      )}
    </ol>
  );
}
