import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock3,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from '@/components/ui/toaster';
import { errorMessageKey } from '@/components/ui/states';
import { cn } from '@/lib/utils';
import { localTime, zonedInstant, type Stop } from '../itinerary-model';
import type { Activity, Plan, RouteMode } from '../plan-repository';
import {
  isVersionConflict,
  useCreateActivity,
  useDeleteActivity,
  useReorderActivities,
  useToggleActivity,
} from '../queries';
import { formatDistance, formatDuration, formatPlanDay } from '../format';
import { conflictsByActivity, overlapsWith, type PlanConflict } from '../conflict-model';
import { clearedTimes, moveInDay } from '../reorder-model';
import { suggestDayOrder } from '../route-order-model';
import { useForecasts } from '@/features/weather/queries';
import { WeatherChip, WeatherCredit } from '@/features/weather/weather-view';
import { ActivityEditor } from './activity-editor';
import { OrderSuggestionPanel } from './order-suggestion';
import { ReorderConfirm } from './reorder-confirm';

/** Errors as a toast; a version conflict has its own notice above the plan. */
function useFailure() {
  const { t } = useTranslation();
  return (error: unknown) => {
    if (!isVersionConflict(error)) toast({ title: t(errorMessageKey(error)), tone: 'error' });
  };
}

const rowAction =
  'grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-surface hover:text-foreground disabled:pointer-events-none disabled:opacity-30';

function ActivityRow({
  tripId,
  activity,
  stop,
  timeZone,
  canEdit,
  canComplete,
  onActivate,
  warnings = [],
  first,
  last,
  moving,
  onMove,
  onEdit,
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
  /** First or last in its day: it cannot move further that way. */
  first: boolean;
  last: boolean;
  /** A move of any activity is being saved. */
  moving: boolean;
  onMove: (offset: -1 | 1) => void;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const toggle = useToggleActivity(tripId);
  const remove = useDeleteActivity(tripId);
  const failed = useFailure();
  const done = activity.status === 'COMPLETED';
  return (
    <li
      className={cn(
        'group flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2.5 hover:bg-surface-muted',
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
      {/* Wide enough to read: on narrow screens the edit and move buttons wrap below. */}
      <span className="min-w-32 flex-1">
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
        {activity.description && (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {activity.description}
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
        <span className="ml-auto flex shrink-0 items-center gap-0.5 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
          <button
            type="button"
            aria-label={t('planTools.edit.open', { title: activity.title })}
            onClick={onEdit}
            className={rowAction}
          >
            <Pencil className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            id={`move-${activity.id}-up`}
            aria-label={t('planTools.move.up', { title: activity.title })}
            disabled={first || moving}
            onClick={() => onMove(-1)}
            className={rowAction}
          >
            <ArrowUp className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            id={`move-${activity.id}-down`}
            aria-label={t('planTools.move.down', { title: activity.title })}
            disabled={last || moving}
            onClick={() => onMove(1)}
            className={rowAction}
          >
            <ArrowDown className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t('itinerary.days.delete', { title: activity.title })}
            disabled={remove.isPending}
            onClick={() => remove.mutate(activity.id, { onError: failed })}
            className={cn(rowAction, 'hover:bg-danger-soft hover:text-danger')}
          >
            {remove.isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
          </button>
        </span>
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

/**
 * Keeps keyboard focus on a moved activity: once the re-read Plan is on screen, focus its button
 * for the same direction, or the other one when it reached the end of its day.
 */
function focusMoved(ids: string[], tries = 10) {
  requestAnimationFrame(() => {
    const target = ids
      .map((id) => document.getElementById(id))
      .find(
        (element): element is HTMLButtonElement =>
          element instanceof HTMLButtonElement && !element.disabled,
      );
    if (target) target.focus();
    else if (tries > 0) focusMoved(ids, tries - 1);
  });
}

interface Move {
  order: string[];
  cleared: Activity[];
  activity: Activity;
  offset: -1 | 1;
  /** 1-based place in its day after the move, and how many the day has. */
  place: number;
  total: number;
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
  mode = 'DRIVING',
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
  /** How the group travels, for comparing a suggested order with real routes. */
  mode?: RouteMode;
}) {
  const { t, i18n } = useTranslation();
  const stopById = new Map(stops.map((stop) => [stop.location.id, stop]));
  const { can_edit: canEdit, can_complete: canComplete } = plan.permissions;
  const byId = new Map(plan.activities.map((activity) => [activity.id, activity]));
  const byActivity = conflictsByActivity(conflicts);
  const dates = [...days.keys()];
  const reorder = useReorderActivities(tripId);
  const failed = useFailure();
  const [editing, setEditing] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState<string | null>(null);
  const [pending, setPending] = useState<Move | null>(null);
  const [announcement, setAnnouncement] = useState('');

  function save(move: Move) {
    reorder.mutate(move.order, {
      onSuccess: () => {
        setAnnouncement(
          t('planTools.move.moved', {
            title: move.activity.title,
            place: move.place,
            total: move.total,
          }),
        );
        const way = move.offset < 0 ? 'up' : 'down';
        const back = move.offset < 0 ? 'down' : 'up';
        focusMoved([`move-${move.activity.id}-${way}`, `move-${move.activity.id}-${back}`]);
      },
      onError: failed,
      onSettled: () => setPending(null),
    });
  }

  function move(list: Activity[], index: number, offset: -1 | 1) {
    const order = moveInDay(plan.activities, list, index, offset);
    const activity = list[index];
    if (!order || !activity) return;
    const next: Move = {
      order,
      cleared: clearedTimes(plan.activities, order, timeZone),
      activity,
      offset,
      place: index + offset + 1,
      total: list.length,
    };
    if (next.cleared.length) setPending(next);
    else save(next);
  }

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
    dates.map((date, index) => ({
      date,
      point: weatherStops[index]?.coordinate ?? null,
    })),
    timeZone,
  );
  const weatherCredits = forecasts.find((query) => query.data?.forecast)?.data?.credits ?? [];
  const rows = (list: Activity[]) =>
    list.map((activity, index) =>
      editing === activity.id ? (
        <li key={activity.id} className="list-none">
          <ActivityEditor
            tripId={tripId}
            activity={activity}
            activities={plan.activities}
            dates={dates}
            stops={stops}
            timeZone={timeZone}
            tripEndsAt={tripEndsAt}
            onDone={() => setEditing(null)}
          />
        </li>
      ) : (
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
          first={index === 0}
          last={index === list.length - 1}
          moving={reorder.isPending}
          onMove={(offset) => move(list, index, offset)}
          onEdit={() => setEditing(activity.id)}
        />
      ),
    );

  return (
    <>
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
          const suggestion = canEdit
            ? suggestDayOrder(
                list,
                (activity) => stopById.get(activity.selected_location_id ?? '')?.coordinate ?? null,
              )
            : null;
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
              {suggestion &&
                (suggesting === date ? (
                  <OrderSuggestionPanel
                    tripId={tripId}
                    dayNumber={index + 1}
                    suggestion={suggestion}
                    activities={plan.activities}
                    stopById={stopById}
                    timeZone={timeZone}
                    mode={mode}
                    onClose={() => setSuggesting(null)}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setSuggesting(date)}
                    className="mx-2 mb-2 inline-flex items-center gap-1.5 rounded-full bg-primary-soft/60 px-3 py-1.5 text-xs font-bold text-primary-soft-foreground hover:bg-primary-soft"
                  >
                    <Sparkles className="size-3.5" aria-hidden="true" />
                    {t('planTools.order.offer', {
                      distance: formatDistance(
                        (suggestion.currentKm - suggestion.suggestedKm) * 1000,
                      ),
                    })}
                  </button>
                ))}
              {list.length > 0 ? (
                <ul className="grid">{rows(list)}</ul>
              ) : (
                <p className="px-3 py-2 text-sm text-muted-foreground">
                  {t('itinerary.days.empty')}
                </p>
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
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <ReorderConfirm
        cleared={pending?.cleared ?? []}
        timeZone={timeZone}
        pending={reorder.isPending}
        onConfirm={() => pending && save(pending)}
        onCancel={() => setPending(null)}
      />
    </>
  );
}
