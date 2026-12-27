import { useId, useRef, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { TimePicker } from '@/components/ui/time-picker';
import { toast } from '@/components/ui/toaster';
import {
  advanceEdit,
  beginEdit,
  fillEnd,
  moveStart,
  scheduleChange,
  slot,
  validSlot,
  type ActivityDraft,
  type ScheduleFields,
} from '../activity-form-model';
import { overlapsWith } from '../conflict-model';
import { formatDuration, formatPlanDay } from '../format';
import { RevisionReview } from './revision-review';
import { ActivityDetails } from './activity-details';
import { NewPlaceButton } from './add-place-panel';
import { localDate, localTime, type Stop } from '../itinerary-model';
import type { Activity, ActivityChange } from '../plan-repository';
import { isVersionConflict, useUpdateActivity } from '../queries';
import { afterLast } from '../schedule-model';
import { useSaveCheck } from '../dss/save-check';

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
  version,
  draft: saved,
  onChange,
  activities,
  dates,
  stops,
  timeZone,
  tripEndsAt,
  tripStartsAt,
  finding = false,
  onFindPlace,
  onDone,
}: {
  tripId: string;
  activity: Activity;
  version: number;
  draft: ActivityDraft;
  onChange: (draft: ActivityDraft) => void;
  /** Every activity in the Plan, to warn about a clash before saving. */
  activities: Activity[];
  /** Every trip day. */
  dates: string[];
  stops: Stop[];
  timeZone: string;
  tripEndsAt: string;
  tripStartsAt?: string;
  /** A place is being added to the trip, so a newer Plan is likely this user's own doing. */
  finding?: boolean;
  /** Looks for a place that is not in the trip yet. */
  onFindPlace?: () => void;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const endBox = useRef<HTMLInputElement>(null);
  const update = useUpdateActivity(tripId);
  const review = useSaveCheck();
  const draft = finding ? advanceEdit(saved, activity, version, dates, timeZone) : saved;
  const { title, note, fields, placeId, original, activityType } = draft;
  const latest = beginEdit(activity, version, dates, timeZone);
  const initial = beginEdit(original, draft.version, dates, timeZone);
  const stale = draft.version !== version;
  const renderSlot = (value: ScheduleFields) =>
    [value.day, value.start, value.duration !== undefined ? `${value.duration} min` : value.end]
      .filter(Boolean)
      .join(' ');
  const locationName = (id: string) => {
    const stop = stops.find((item) => item.location.id === id);
    return stop ? `${stop.number}. ${stop.location.name}` : id;
  };
  const timed = slot(fields, timeZone, tripEndsAt);
  const valid =
    validSlot(fields, timeZone, timed, tripEndsAt, tripStartsAt) &&
    (!fields.day || dates.includes(fields.day)) &&
    (!placeId || stops.some((stop) => stop.location.id === placeId));
  const endDate = timed ? localDate(timed.endsAt, timeZone) : '';
  const others = activities.filter((item) => item.id !== activity.id);
  const clash = timed
    ? overlapsWith(others, fields.day, timed.startsAt, timed.endsAt, timeZone)[0]
    : undefined;

  const clashNote = valid && clash ? t('timePicker.clash', { title: clash.title }) : undefined;
  const length =
    valid && timed
      ? t('timePicker.lasts', {
          length: formatDuration((Date.parse(timed.endsAt) - Date.parse(timed.startsAt)) / 1000, t),
        })
      : undefined;

  function set(change: Partial<ScheduleFields>) {
    const next = { ...fields, ...change };
    onChange({
      ...draft,
      fields: !next.day
        ? { day: '', start: '', end: '' }
        : next.start
          ? next
          : { day: next.day, start: '', end: '' },
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (update.isPending) return;
    // The map can ask too, with the form out of sight: bring what is missing into view.
    if (!title.trim() || stale || !valid)
      return form.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    const change: ActivityChange = {
      ...(activityType !== original.activity_type ? { activityType } : {}),
      ...(title.trim() !== original.title ? { title } : {}),
      ...((placeId || null) !== original.selected_location_id
        ? { selectedLocationId: placeId || null }
        : {}),
      ...(note.trim() !== (original.description ?? '').trim() ? { description: note } : {}),
      ...scheduleChange(initial.fields, fields, timeZone, tripEndsAt),
    };
    if (!Object.keys(change).length) return onDone();
    if (review && !(await review({ kind: 'edit', activity, change }))) return;
    update.mutate(
      { id: activity.id, change, version: draft.version },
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
      ref={form}
      data-place={placeId || undefined}
      onSubmit={submit}
      aria-label={t('planTools.edit.label', { title: activity.title })}
      className="my-1 grid gap-3 rounded-2xl border border-primary/30 bg-surface-muted/60 p-3"
    >
      {stale && (
        <RevisionReview
          key={version}
          fields={[
            {
              id: 'type',
              label: t('planTools.activity.type'),
              before: initial.activityType,
              mine: activityType,
              latest: latest.activityType,
            },
            {
              id: 'title',
              label: t('planTools.edit.title'),
              before: initial.title,
              mine: title.trim(),
              latest: latest.title,
            },
            {
              id: 'note',
              label: t('planTools.edit.note'),
              before: initial.note,
              mine: note.trim(),
              latest: latest.note,
            },
            {
              id: 'place',
              label: t('itinerary.days.place'),
              before: locationName(initial.placeId),
              mine: locationName(placeId),
              latest: locationName(latest.placeId),
            },
            {
              id: 'schedule',
              label: t('planSafety.schedule'),
              before: renderSlot(initial.fields),
              mine: renderSlot(fields),
              latest: renderSlot(latest.fields),
            },
          ]}
          onApply={(keep) =>
            onChange({
              ...latest,
              activityType: keep('type') ? activityType : latest.activityType,
              title: keep('title') ? title : latest.title,
              note: keep('note') ? note : latest.note,
              placeId: keep('place') ? placeId : latest.placeId,
              fields: keep('schedule') ? fields : latest.fields,
            })
          }
        />
      )}
      <fieldset disabled={stale || update.isPending} className="grid min-w-0 gap-3">
        <label className={label}>
          {t('planTools.edit.title')}
          <input
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the user just asked to edit this
            autoFocus
            required
            value={title}
            maxLength={255}
            onChange={(event) => onChange({ ...draft, title: event.target.value })}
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
            <TimePicker
              value={fields.start}
              suggest={afterLast(others, fields.day, timeZone)}
              note={clashNote}
              warn={Boolean(clashNote)}
              disabled={!fields.day}
              onChange={(start) => set(moveStart(fields, start))}
              onDone={(start) => {
                set(fillEnd(moveStart(fields, start), timeZone, tripEndsAt));
                requestAnimationFrame(() => endBox.current?.focus());
              }}
              className={control}
            />
          </label>
          <label className={label}>
            {t('planTools.edit.end')}
            <TimePicker
              ref={endBox}
              value={
                fields.duration !== undefined
                  ? timed
                    ? localTime(timed.endsAt, timeZone)
                    : ''
                  : fields.end
              }
              suggest={timed ? localTime(timed.endsAt, timeZone) : undefined}
              note={clashNote ?? length}
              warn={Boolean(clashNote)}
              disabled={!fields.start}
              aria-describedby={`${id}-end`}
              onChange={(end) => set({ end, duration: undefined })}
              className={control}
            />
          </label>
        </div>
        <p id={`${id}-end`} className="-mt-1 text-xs text-muted-foreground">
          {fields.day ? t('planTools.edit.timesHint') : t('planTools.edit.noDayHint')}
        </p>
        {!valid && (
          <p role="alert" className="text-sm text-danger">
            {t('planSafety.invalidSlot')}
          </p>
        )}
        {valid && timed && endDate > fields.day && (
          <p role="status" className="text-sm text-muted-foreground">
            {t('planSafety.ends', { day: endDate, clock: localTime(timed.endsAt, timeZone) })}
          </p>
        )}
        {valid && clash?.starts_at && clash.ends_at && (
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
        {(stops.length > 0 || onFindPlace) && (
          <div className="relative min-w-0">
            <label className={label}>
              {t('itinerary.days.place')}
              <select
                name="place"
                value={placeId}
                onChange={(event) => onChange({ ...draft, placeId: event.target.value })}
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
            {onFindPlace && <NewPlaceButton onClick={onFindPlace} className="-top-2.5 text-xs" />}
          </div>
        )}
        <ActivityDetails
          place={stops.find((stop) => stop.location.id === placeId)?.location}
          type={activityType}
          onType={(value) => onChange({ ...draft, activityType: value })}
          duration={
            !fields.start
              ? null
              : (fields.duration ??
                (timed
                  ? String(
                      Math.round((Date.parse(timed.endsAt) - Date.parse(timed.startsAt)) / 60_000),
                    )
                  : ''))
          }
          onDuration={(duration) => set({ duration })}
        />
        <label className={label}>
          {t('planTools.edit.note')}
          <textarea
            value={note}
            maxLength={2000}
            rows={2}
            onChange={(event) => onChange({ ...draft, note: event.target.value })}
            className={`${control} h-auto min-h-16 py-2`}
          />
        </label>
      </fieldset>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button
          type="submit"
          size="sm"
          loading={update.isPending}
          disabled={!title.trim() || stale || !valid}
        >
          {t('planTools.edit.save')}
        </Button>
      </div>
    </form>
  );
}
