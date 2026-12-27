import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Plus } from 'lucide-react';
import { AlertTriangle } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { TimePicker } from '@/components/ui/time-picker';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { fillEnd, moveStart, slot, validSlot, type ScheduleFields } from '../activity-form-model';
import { overlapsWith } from '../conflict-model';
import { useSaveCheck } from '../dss/save-check';
import { formatDuration, longDay } from '../format';
import { localDate, localTime, type Stop } from '../itinerary-model';
import type { Activity } from '../plan-repository';
import { afterLast } from '../schedule-model';
import { isVersionConflict, useCreateActivity } from '../queries';
import { ActivityDetails } from './activity-details';
import { NewPlaceButton } from './add-place-panel';
import styles from './day-view.module.css';

/** Asks a day to open its "add" form for a place, e.g. from "Schedule" on the list of places. */
export interface AddRequest {
  date: string;
  locationId: string;
  /** Set when the edit form of this activity asked for the place. */
  activityId?: string;
}

const field =
  'h-12 w-full min-w-0 rounded-xl border border-input bg-surface px-3.5 text-base text-ink focus:border-primary focus:outline-none sm:text-[15px]';
const label = 'grid min-w-0 gap-1.5 text-sm font-semibold text-ink';
const blank = { start: '', end: '' };

/** "Add activity": what, when and where. The kind and the exact length stay behind "More". */
export function AddActivity({
  tripId,
  date,
  dates,
  alone,
  stops,
  timeZone,
  tripEndsAt,
  tripStartsAt,
  position,
  activities,
  request,
  onRequestHandled,
  onPlace,
  onFindPlace,
}: {
  tripId: string;
  date: string;
  /** Offered as a choice when the whole trip is on screen; leave out for the day's own form. */
  dates?: string[];
  /** Nothing is planned that day: the button stands across the list instead of under its rows. */
  alone?: boolean;
  /** Opens the form with this place already picked, then is handed back as done. */
  request?: AddRequest | null;
  onRequestHandled?: () => void;
  /** The place picked in the open form, to show it on the map; null when there is none. */
  onPlace?: (locationId: string | null) => void;
  /** Looks for a place that is not in the trip yet; it comes back as a request. */
  onFindPlace?: () => void;
  /** Every activity in the Plan, to warn about a clash before saving. */
  activities: Activity[];
  stops: Stop[];
  timeZone: string;
  tripEndsAt: string;
  tripStartsAt?: string;
  position: number;
}) {
  const { t, i18n } = useTranslation();
  const create = useCreateActivity(tripId);
  const review = useSaveCheck();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState(date);
  const [times, setTimes] = useState<Omit<ScheduleFields, 'day'>>(blank);
  const [activityType, setActivityType] = useState('OTHER');
  const [stopId, setStopId] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const titleBox = useRef<HTMLInputElement>(null);
  const endBox = useRef<HTMLInputElement>(null);

  // A new request opens the form with its place picked (adjusted while rendering, not in an effect).
  const [seen, setSeen] = useState<AddRequest | null>(null);
  if (request && request !== seen) {
    setSeen(request);
    if (request.locationId !== stopId) setActivityType('OTHER');
    setStopId(request.locationId);
    setOpen(true);
  }
  // The form a request opened is already rendered: bring it into view, then hand it back.
  useEffect(() => {
    if (!request) return;
    form.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    titleBox.current?.focus({ preventScroll: true });
    onRequestHandled?.();
  }, [request, onRequestHandled]);
  useEffect(() => {
    if (open) form.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [open]);

  const shownPlace = open && stopId ? stopId : null;
  useEffect(() => {
    onPlace?.(shownPlace);
    return () => onPlace?.(null);
  }, [shownPlace, onPlace]);

  const day = dates ? picked : date;
  const fields = { ...times, day };
  const timed = slot(fields, timeZone, tripEndsAt);
  const startsAt = timed?.startsAt ?? null;
  const endsAt = timed?.endsAt ?? null;
  const invalidTime = !validSlot(fields, timeZone, timed, tripEndsAt, tripStartsAt);
  const clash =
    !invalidTime && startsAt && endsAt
      ? overlapsWith(activities, day, startsAt, endsAt, timeZone)[0]
      : undefined;
  const clashNote = clash && t('timePicker.clash', { title: clash.title });
  const place = stops.find((stop) => stop.location.id === stopId)?.location;
  // A place is a plan of its own: without a name the activity takes the place's.
  const name = title.trim() || place?.name.trim() || '';
  const length =
    startsAt && endsAt
      ? t('timePicker.lasts', {
          length: formatDuration((Date.parse(endsAt) - Date.parse(startsAt)) / 1000, t),
        })
      : undefined;
  // At the water the kind matters for what to wear, so its quick choices are not hidden away.
  const water = place?.category === 'beach' || place?.category === 'water_park';

  function reset() {
    setTitle('');
    setTimes(blank);
    setActivityType('OTHER');
    setStopId('');
    setMore(false);
    setOpen(false);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return;
    // The map can ask too, with the form out of sight: bring what is missing into view.
    if (!name || invalidTime)
      return form.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    const input = {
      title: name,
      activityType,
      scheduledDate: startsAt ? null : day,
      startsAt,
      endsAt,
      selectedLocationId: stopId || null,
      position,
    };
    if (review && !(await review({ kind: 'create', input }))) return;
    create.mutate(input, {
      onSuccess: reset,
      onError: (error) =>
        !isVersionConflict(error) && toast({ title: t(errorMessageKey(error)), tone: 'error' }),
    });
  }

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(styles.add, alone && styles.alone)}
      >
        <span className={styles.pill}>
          <Plus className="size-5" aria-hidden="true" />
        </span>
        {t('itinerary.days.add')}
      </button>
    );

  return (
    <form
      ref={form}
      data-place={stopId || undefined}
      onSubmit={submit}
      aria-label={t('itinerary.days.addTo', { day })}
      className="mt-4 grid scroll-m-4 gap-4 rounded-2xl bg-surface p-4 shadow-[0_0_0_1px_var(--border),0_12px_32px_-12px_rgb(var(--shadow-color)/0.2)] sm:p-5"
    >
      <label className={label}>
        {t('dayView.add.title')}
        <input
          ref={titleBox}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the user just asked for this form
          autoFocus
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={place?.name ?? t('itinerary.days.titlePlaceholder')}
          maxLength={255}
          className={field}
        />
      </label>
      {dates && (
        <label className={label}>
          {t('dayView.add.day')}
          <select
            value={picked}
            onChange={(event) => setPicked(event.target.value)}
            className={field}
          >
            {dates.map((item) => (
              <option key={item} value={item}>
                {longDay(item, i18n.language)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid grid-cols-2 gap-3 @min-[30rem]:grid-cols-[7.5rem_7.5rem_minmax(0,1fr)]">
        <label className={label}>
          {t('dayView.add.from')}
          <TimePicker
            value={times.start}
            suggest={afterLast(activities, day, timeZone)}
            note={clashNote}
            warn={Boolean(clashNote)}
            onChange={(start) => setTimes(moveStart(times, start))}
            onDone={(start) => {
              setTimes(fillEnd(moveStart(fields, start), timeZone, tripEndsAt));
              requestAnimationFrame(() => endBox.current?.focus());
            }}
            className={field}
          />
        </label>
        <label className={label}>
          {t('dayView.add.to')}
          <TimePicker
            ref={endBox}
            value={
              times.duration !== undefined && timed ? localTime(timed.endsAt, timeZone) : times.end
            }
            suggest={timed ? localTime(timed.endsAt, timeZone) : undefined}
            note={clashNote ?? (invalidTime ? undefined : length)}
            warn={Boolean(clashNote)}
            disabled={!times.start}
            onChange={(end) => setTimes({ start: times.start, end })}
            className={cn(field, 'disabled:opacity-50')}
          />
        </label>
        {(stops.length > 0 || onFindPlace) && (
          <div className="relative min-w-0 max-[30rem]:col-span-2 @max-[30rem]:col-span-2">
            <label className={label}>
              {t('dayView.add.place')}
              <select
                value={stopId}
                onChange={(event) => setStopId(event.target.value)}
                className={field}
              >
                <option value="">{t('itinerary.days.noPlace')}</option>
                {stops.map((stop) => (
                  <option key={stop.location.id} value={stop.location.id}>
                    {stop.location.name}
                  </option>
                ))}
              </select>
            </label>
            {onFindPlace && <NewPlaceButton onClick={onFindPlace} />}
          </div>
        )}
      </div>
      {invalidTime && (
        <p role="alert" className="text-sm text-danger">
          {t('planSafety.invalidSlot')}
        </p>
      )}
      {!invalidTime && endsAt && localDate(endsAt, timeZone) > day && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('planSafety.ends', {
            day: localDate(endsAt, timeZone),
            clock: localTime(endsAt, timeZone),
          })}
        </p>
      )}
      {clash?.starts_at && clash.ends_at && (
        <p role="status" className="flex items-start gap-2 text-sm font-medium text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t('itinerary.conflicts.formOverlap', {
            title: clash.title,
            time: `${localTime(clash.starts_at, timeZone)}–${localTime(clash.ends_at, timeZone)}`,
          })}
        </p>
      )}
      {more || water ? (
        <ActivityDetails
          place={place}
          type={activityType}
          onType={setActivityType}
          duration={
            !times.start
              ? null
              : (times.duration ??
                (startsAt && endsAt
                  ? String(Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60_000))
                  : ''))
          }
          onDuration={(duration) => setTimes({ ...times, duration })}
        />
      ) : (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setMore(true)}
          className="-my-1 -ml-2 inline-flex min-h-10 items-center gap-1.5 justify-self-start rounded-xl px-2 text-sm font-semibold text-primary hover:bg-primary-soft/60"
        >
          <ChevronDown className="size-4" aria-hidden="true" />
          {t('dayView.add.more')}
        </button>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          loading={create.isPending}
          disabled={!name || invalidTime || create.isPending}
        >
          {t('dayView.add.save')}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
