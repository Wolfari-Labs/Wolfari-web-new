import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { scheduleChange, scheduleFields, slot, type ScheduleFields } from '../activity-form-model';
import { overlapsWith } from '../conflict-model';
import { formatPlanDay } from '../format';
import { localTime, type Stop } from '../itinerary-model';
import type { Activity, ActivityChange } from '../plan-repository';
import { isVersionConflict, useUpdateActivity } from '../queries';

const control =
  'h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-50';
const label = 'grid gap-1 text-xs font-semibold text-muted-foreground';

/**
 * Edits one activity in place: name, day and times, place and a note. Changing the day moves it to
 * another day of the trip. Only what changed is sent, against the Plan version on screen.
 */
export function ActivityEditor({
  tripId,
  activity,
  activities,
  dates,
  stops,
  timeZone,
  tripEndsAt,
  onDone,
}: {
  tripId: string;
  activity: Activity;
  /** Every activity in the Plan, to warn about a clash before saving. */
  activities: Activity[];
  /** Every trip day. */
  dates: string[];
  stops: Stop[];
  timeZone: string;
  tripEndsAt: string;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const update = useUpdateActivity(tripId);
  const [initial] = useState(() => scheduleFields(activity, dates, timeZone));
  const [title, setTitle] = useState(activity.title);
  const [fields, setFields] = useState<ScheduleFields>(initial);
  const [placeId, setPlaceId] = useState(activity.selected_location_id ?? '');
  const [note, setNote] = useState(activity.description ?? '');

  const timed = slot(fields, timeZone, tripEndsAt);
  const clash = timed
    ? overlapsWith(
        activities.filter((item) => item.id !== activity.id),
        fields.day,
        timed.startsAt,
        timed.endsAt,
        timeZone,
      )[0]
    : undefined;

  function set(change: Partial<ScheduleFields>) {
    setFields((current) => {
      const next = { ...current, ...change };
      // No day means no times; no start means no end.
      if (!next.day) return { day: '', start: '', end: '' };
      return next.start ? next : { ...next, end: '' };
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    const change: ActivityChange = {
      ...(title.trim() !== activity.title ? { title } : {}),
      ...((placeId || null) !== activity.selected_location_id
        ? { selectedLocationId: placeId || null }
        : {}),
      ...(note.trim() !== (activity.description ?? '').trim() ? { description: note } : {}),
      ...scheduleChange(initial, fields, timeZone, tripEndsAt),
    };
    if (!Object.keys(change).length) return onDone();
    update.mutate(
      { id: activity.id, change },
      {
        onSuccess: () => {
          toast({ title: t('planTools.edit.saved', { title: title.trim() }), tone: 'success' });
          onDone();
        },
        // A version conflict shows its own notice above the plan.
        onError: (error) =>
          !isVersionConflict(error) && toast({ title: t(errorMessageKey(error)), tone: 'error' }),
      },
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t('planTools.edit.label', { title: activity.title })}
      className="my-1 grid gap-3 rounded-2xl border border-primary/30 bg-surface-muted/60 p-3"
    >
      <label className={label}>
        {t('planTools.edit.title')}
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the user just asked to edit this
          autoFocus
          required
          value={title}
          maxLength={255}
          onChange={(event) => setTitle(event.target.value)}
          className={control}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <label className={label}>
          {t('planTools.edit.day')}
          <select
            value={fields.day}
            onChange={(event) => set({ day: event.target.value })}
            className={control}
          >
            <option value="">{t('planTools.edit.noDay')}</option>
            {dates.map((date, index) => (
              <option key={date} value={date}>
                {t('tripMap.dayNumber', { number: index + 1 })} ·{' '}
                {formatPlanDay(date, i18n.language)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t('planTools.edit.start')}
          <input
            type="time"
            value={fields.start}
            disabled={!fields.day}
            onChange={(event) => set({ start: event.target.value })}
            className={control}
          />
        </label>
        <label className={label}>
          {t('planTools.edit.end')}
          <input
            type="time"
            value={fields.end}
            disabled={!fields.start}
            aria-describedby={`${id}-end`}
            onChange={(event) => set({ end: event.target.value })}
            className={control}
          />
        </label>
      </div>
      <p id={`${id}-end`} className="-mt-1 text-xs text-muted-foreground">
        {fields.day ? t('planTools.edit.timesHint') : t('planTools.edit.noDayHint')}
      </p>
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
      {stops.length > 0 && (
        <label className={label}>
          {t('itinerary.days.place')}
          <select
            value={placeId}
            onChange={(event) => setPlaceId(event.target.value)}
            className={control}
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
      <label className={label}>
        {t('planTools.edit.note')}
        <textarea
          value={note}
          maxLength={2000}
          rows={2}
          onChange={(event) => setNote(event.target.value)}
          className={`${control} h-auto min-h-16 py-2`}
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" size="sm" loading={update.isPending} disabled={!title.trim()}>
          {t('planTools.edit.save')}
        </Button>
      </div>
    </form>
  );
}
