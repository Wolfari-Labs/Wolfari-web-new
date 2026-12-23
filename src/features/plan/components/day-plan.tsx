import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, GripVertical, Loader2, Plus, Sparkles, X } from 'lucide-react';
import { AlertTriangle, Clock3, MapPin, Pencil, Trash2 } from '@/components/brand/icons';
import { toast } from '@/components/ui/toaster';
import { errorMessageKey } from '@/components/ui/states';
import { cn } from '@/lib/utils';
import { config } from '@/lib/config';
import { useSaveCheck } from '../dss/save-check';
import { beginEdit, slot, validSlot, type ActivityDraft } from '../activity-form-model';
import { ActivityDetails } from './activity-details';
import { DeleteActivityDialog } from './delete-activity-dialog';
import { activityDate, hasLocalTime, localDate, localTime, type Stop } from '../itinerary-model';
import type { Activity, Plan, RouteMode } from '../plan-repository';
import {
  isVersionConflict,
  useCreateActivity,
  useMoveActivityToDay,
  usePlanWriteConflict,
  useReorderActivities,
  useToggleActivity,
} from '../queries';
import { formatDistance, formatDuration, formatPlanDay } from '../format';
import { conflictsByActivity, overlapsWith, type PlanConflict } from '../conflict-model';
import {
  changeToDay,
  clearedTimes,
  dragInDay,
  fixedTimePair,
  insertInDay,
  moveInDay,
  matchesDayPreview,
} from '../reorder-model';
import { suggestDayOrder } from '../route-order-model';
import { useForecasts } from '@/features/weather/queries';
import { WeatherChip, WeatherCredit } from '@/features/weather/weather-view';
import { ActivityEditor } from './activity-editor';
import { OrderSuggestionPanel } from './order-suggestion';
import { ReorderConfirm } from './reorder-confirm';
import { useRepositories } from '@/app/repositories';
import { useTrip } from '@/features/trips/queries';
import { useDresscode, dresscodeKeys } from '@/features/dresscode/dresscode-queries';
import {
  ActivityDresscodePanel,
  EffectiveDresscodeChip,
} from '@/features/dresscode/activity-dresscode';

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
  visitNumber,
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
  onDelete,
  container,
  draggable,
  dresscode,
}: {
  tripId: string;
  activity: Activity;
  /** The list it sits in: a trip date, or UNSCHEDULED. */
  container: string;
  visitNumber?: number;
  /** Can be picked up and dragged (editors, while no move is saving). */
  draggable: boolean;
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
  onDelete: () => void;
  dresscode?: ReactNode;
}) {
  const { t } = useTranslation();
  const toggle = useToggleActivity(tripId);
  const failed = useFailure();
  const done = activity.status === 'COMPLETED';
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: activity.id,
    data: { container, title: activity.title },
    disabled: !draggable,
  });
  return (
    <li
      ref={setNodeRef}
      id={'activity-' + activity.id}
      tabIndex={-1}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: transition,
      }}
      className={cn(
        'group relative flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2.5 hover:bg-surface-muted',
        canEdit && 'pl-1',
        warnings.length > 0 && 'bg-warning-soft/50 ring-1 ring-warning/30 ring-inset',
        // The row stays as a placeholder while its copy follows the pointer.
        isDragging && 'z-10 bg-primary-soft/50 opacity-50 ring-2 ring-primary/40 ring-inset',
      )}
      onMouseEnter={() => stop && onActivate(stop.location.id)}
      onMouseLeave={() => onActivate(null)}
    >
      {canEdit && (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t('planTools.move.handle', { title: activity.title })}
          disabled={!draggable}
          className="grid h-8 w-5 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground/60 transition-colors hover:bg-surface hover:text-foreground focus-visible:text-foreground active:cursor-grabbing disabled:cursor-default disabled:opacity-30"
        >
          <GripVertical className="size-4" aria-hidden="true" />
        </button>
      )}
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
              {visitNumber ?? stop.number}
            </span>
            <span className="truncate">{stop.location.name}</span>
          </span>
        )}
        {activity.description && (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {activity.description}
          </span>
        )}
        {dresscode}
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
            disabled={moving}
            onClick={onDelete}
            className={cn(rowAction, 'hover:bg-danger-soft hover:text-danger')}
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </span>
      )}
    </li>
  );
}

/** Asks a day to open its "add" form for a place, e.g. from "Schedule" on the route list. */
export interface AddRequest {
  date: string;
  locationId: string;
}

function AddActivity({
  tripId,
  date,
  stops,
  timeZone,
  tripEndsAt,
  tripStartsAt,
  position,
  activities,
  request,
  onRequestHandled,
}: {
  tripId: string;
  date: string;
  /** Opens the form with this place already picked, then is handed back as done. */
  request?: AddRequest | null;
  onRequestHandled?: () => void;
  /** Every activity in the Plan, to warn about a clash before saving. */
  activities: Activity[];
  stops: Stop[];
  timeZone: string;
  tripEndsAt: string;
  tripStartsAt?: string;
  position: number;
}) {
  const { t } = useTranslation();
  const create = useCreateActivity(tripId);
  const review = useSaveCheck();
  const failed = useFailure();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState('60');
  const [activityType, setActivityType] = useState('OTHER');
  const [stopId, setStopId] = useState('');
  const form = useRef<HTMLFormElement>(null);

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
    onRequestHandled?.();
  }, [request, onRequestHandled]);

  const fields = { day: date, start: time, end: '', duration };
  const timed = slot(fields, timeZone, tripEndsAt);
  const startsAt = timed?.startsAt ?? null;
  const endsAt = timed?.endsAt ?? null;
  const invalidTime = !validSlot(fields, timeZone, timed, tripEndsAt, tripStartsAt);
  const clash =
    !invalidTime && startsAt && endsAt
      ? overlapsWith(activities, date, startsAt, endsAt, timeZone)[0]
      : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || invalidTime || create.isPending) return;
    const input = {
      title,
      activityType,
      scheduledDate: time ? null : date,
      startsAt,
      endsAt,
      selectedLocationId: stopId || null,
      position,
    };
    if (review && !(await review({ kind: 'create', input }))) return;
    create.mutate(input, {
      onSuccess: () => {
        setTitle('');
        setTime('');
        setDuration('60');
        setActivityType('OTHER');
        setStopId('');
        setOpen(false);
      },
      onError: failed,
    });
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
      ref={form}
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
      <ActivityDetails
        place={stops.find((stop) => stop.location.id === stopId)?.location}
        type={activityType}
        onType={setActivityType}
        duration={time ? duration : null}
        onDuration={setDuration}
      />
      {invalidTime && (
        <p role="alert" className="text-sm text-danger">
          {t('planSafety.invalidSlot')}
        </p>
      )}
      {!invalidTime && endsAt && localDate(endsAt, timeZone) > date && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('planSafety.ends', {
            day: localDate(endsAt, timeZone),
            clock: localTime(endsAt, timeZone),
          })}
        </p>
      )}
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
            disabled={!title.trim() || invalidTime || create.isPending}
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
  version: number;
  order: string[];
  cleared: Activity[];
  activity: Activity;
  /** Set for the arrow buttons, whose focus follows the moved row; a drag leaves focus alone. */
  offset?: -1 | 1;
  /** 1-based place in its day after the move, and how many the day has. */
  place: number;
  total: number;
}

const UNSCHEDULED = 'UNSCHEDULED';

/** A day card that also takes drops, so an activity can land on an empty day. */
function DayDrop({
  date,
  labelledBy,
  dragging,
  children,
}: {
  date: string;
  labelledBy: string;
  /** An activity from another list is being dragged. */
  dragging: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({ id: `day:${date}`, data: { container: date } });
  return (
    <li
      ref={setNodeRef}
      aria-labelledby={labelledBy}
      className={cn(
        'relative min-w-0 rounded-[20px] border border-border bg-surface p-3 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)] transition-[box-shadow,background-color]',
        dragging && 'border-dashed',
        dragging && isOver && 'border-primary bg-primary-soft/30 ring-2 ring-primary/30',
      )}
    >
      {children}
      {dragging && isOver && (
        <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground shadow-sm">
          {t('planTools.move.dropHere')}
        </span>
      )}
    </li>
  );
}

/** The card that follows the pointer while an activity is dragged. */
function DragPreview({ activity, timeZone }: { activity: Activity; timeZone: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex cursor-grabbing items-center gap-3 rounded-xl border border-primary/30 bg-surface px-3 py-2.5 shadow-pop ring-1 ring-primary/20 motion-safe:rotate-[1.5deg]">
      <GripVertical className="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="w-12 shrink-0 text-xs font-bold text-muted-foreground tabular-nums">
        {activity.starts_at ? localTime(activity.starts_at, timeZone) : t('itinerary.days.allDay')}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
        {activity.title}
      </span>
    </div>
  );
}

/** The parent keys this component on the ordered IDs and coordinates for one day.
 * Dragging, hovering, other days and unrelated edits reuse the same route search.
 * Use fresh activity objects for the preview, including current titles and times. */
function DayOrderOffer({
  tripId,
  plan,
  list,
  stopById,
  number,
  timeZone,
  mode,
  opened,
  onOpen,
  onClose,
}: {
  tripId: string;
  plan: Plan;
  list: Activity[];
  stopById: Map<string, Stop>;
  number: number;
  timeZone: string;
  mode: RouteMode;
  opened: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [cached] = useState(() =>
    suggestDayOrder(
      list,
      (activity) => stopById.get(activity.selected_location_id ?? '')?.coordinate ?? null,
    ),
  );
  if (!cached) return null;
  const byId = new Map(list.map((item) => [item.id, item]));
  const suggestion = { ...cached, order: cached.order.map((item) => byId.get(item.id) ?? item) };
  return opened ? (
    <OrderSuggestionPanel
      tripId={tripId}
      version={plan.plan_version}
      dayNumber={number}
      suggestion={suggestion}
      activities={plan.activities}
      stopById={stopById}
      timeZone={timeZone}
      mode={mode}
      onClose={onClose}
    />
  ) : (
    <button
      type="button"
      onClick={onOpen}
      className="mx-2 mb-2 inline-flex items-center gap-1.5 rounded-full bg-primary-soft/60 px-3 py-1.5 text-xs font-bold text-primary-soft-foreground hover:bg-primary-soft"
    >
      <Sparkles className="size-3.5" aria-hidden="true" />
      {t('planTools.order.offer', {
        distance: formatDistance((suggestion.currentKm - suggestion.suggestedKm) * 1000),
      })}
    </button>
  );
}

export function DayPlan({
  tripId,
  visitNumbers,
  focusRequest,
  onFocusHandled,
  plan,
  stops,
  days,
  unscheduled,
  timeZone,
  tripEndsAt,
  onActivate,
  conflicts = [],
  mode = 'DRIVING',
  addRequest = null,
  onAddRequestHandled,
}: {
  tripId: string;
  tripEndsAt: string;
  /** A place to plan on a given day: that day's add form opens with it picked. */
  addRequest?: AddRequest | null;
  focusRequest?: { id: string; edit: boolean } | null;
  visitNumbers?: Map<string, number>;
  onFocusHandled?: () => void;
  onAddRequestHandled?: () => void;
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
  const reorder = useReorderActivities(tripId, plan.plan_version);
  const review = useSaveCheck();
  const moveDay = useMoveActivityToDay(tripId);
  const { conflicted } = usePlanWriteConflict(tripId);
  const queryClient = useQueryClient();
  const { dresscode: dresscodeRepository } = useRepositories();
  const trip = useTrip(tripId);
  const dresscode = useDresscode(
    dresscodeRepository,
    tripId,
    trip.data?.current_membership.user_id ?? '',
  );
  const [dresscodeActivity, setDresscodeActivity] = useState<string | null>(null);
  const previousPlanVersion = useRef(plan.plan_version);
  useEffect(() => {
    if (previousPlanVersion.current !== plan.plan_version) {
      previousPlanVersion.current = plan.plan_version;
      void queryClient.invalidateQueries({ queryKey: dresscodeKeys.trip(tripId) });
    }
  }, [plan.plan_version, queryClient, tripId]);
  const failed = useFailure();
  const [dragId, setDragId] = useState<string | null>(null);
  const dragVersion = useRef<number | null>(null);
  const saving = reorder.isPending || moveDay.isPending;
  const sensors = useSensors(
    // A short drag (not a click) picks the row up; on touch, a press-and-hold, so scrolling works.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [editing, setEditing] = useState<ActivityDraft | null>(null);
  const [seenFocus, setSeenFocus] = useState<typeof focusRequest>(null);
  if (focusRequest && seenFocus !== focusRequest) {
    setSeenFocus(focusRequest);
    const target = byId.get(focusRequest.id);
    if (target && canEdit && focusRequest.edit && !editing)
      setEditing(beginEdit(target, plan.plan_version, dates, timeZone));
  }
  useEffect(() => {
    if (!focusRequest) return;
    const row = document.getElementById('activity-' + focusRequest.id);
    row?.scrollIntoView?.({ block: 'center' });
    if (!focusRequest.edit) row?.focus({ preventScroll: true });
    onFocusHandled?.();
  }, [focusRequest, onFocusHandled]);
  const [deleting, setDeleting] = useState<{ activity: Activity; version: number } | null>(null);
  const editLost = editing && (!canEdit || !byId.has(editing.original.id));
  const [suggesting, setSuggesting] = useState<string | null>(null);
  const [pending, setPending] = useState<Move | null>(null);
  const [announcement, setAnnouncement] = useState('');

  async function save(move: Move) {
    if (saving || !canEdit || conflicted || move.version !== plan.plan_version) {
      setPending(null);
      toast({ title: t('planSafety.changed'), tone: 'error' });
      return;
    }
    if (
      review &&
      !move.cleared.length &&
      !(await review({
        kind: 'order',
        order: move.order,
        day: activityDate(move.activity, timeZone),
      }))
    )
      return;
    reorder.mutate(move.order, {
      onSuccess: () => {
        setAnnouncement(
          t('planTools.move.moved', {
            title: move.activity.title,
            place: move.place,
            total: move.total,
          }),
        );
        if (!move.offset) return;
        const way = move.offset < 0 ? 'up' : 'down';
        const back = move.offset < 0 ? 'down' : 'up';
        focusMoved([`move-${move.activity.id}-${way}`, `move-${move.activity.id}-${back}`]);
      },
      onError: failed,
      onSettled: () => setPending(null),
    });
  }

  function scheduleMove(list: Activity[], next: Move) {
    if (!matchesDayPreview(list, next.order, next.cleared)) {
      setAnnouncement(t('planSafety.fixedTime'));
      toast({ title: t('planSafety.fixedTime'), tone: 'error' });
      return;
    }
    if (next.cleared.length) setPending(next);
    else void save(next);
  }

  function move(list: Activity[], index: number, offset: -1 | 1) {
    const order = moveInDay(plan.activities, list, index, offset);
    const activity = list[index];
    if (!order || !activity) return;
    const next: Move = {
      version: plan.plan_version,
      order,
      cleared: clearedTimes(plan.activities, order, timeZone),
      activity,
      offset,
      place: index + offset + 1,
      total: list.length,
    };
    scheduleMove(list, next);
  }

  const listOf = (container: string) =>
    container === UNSCHEDULED ? unscheduled : (days.get(container) ?? []);
  const dayName = (container: string) =>
    container === UNSCHEDULED
      ? t('planTools.move.unscheduled')
      : `${t('itinerary.days.day')} ${dates.indexOf(container) + 1}`;
  const containerOf = (data: unknown) =>
    (data as { container?: string } | undefined)?.container ?? null;

  function onDragStart({ active }: DragStartEvent) {
    dragVersion.current = plan.plan_version;
    setDragId(String(active.id));
  }

  async function onDragEnd({ active, over }: DragEndEvent) {
    setDragId(null);
    if (dragVersion.current !== plan.plan_version || !canEdit || conflicted || saving) {
      toast({ title: t('planSafety.changed'), tone: 'error' });
      return;
    }
    const from = containerOf(active.data.current);
    const to = containerOf(over?.data.current);
    const activity = byId.get(String(active.id));
    // Activities can leave "unscheduled" but not be dropped into it.
    if (!over || !from || !to || !activity || to === UNSCHEDULED) return;
    const target = listOf(to);
    const overIndex = target.findIndex((item) => item.id === over.id);
    if (from === to) {
      // Dropped on its own day but not on a row: nothing moves.
      if (overIndex < 0) return;
      const index = target.findIndex((item) => item.id === activity.id);
      const order = dragInDay(plan.activities, target, index, overIndex);
      if (!order) return;
      const next: Move = {
        version: plan.plan_version,
        order,
        cleared: clearedTimes(plan.activities, order, timeZone),
        activity,
        place: overIndex + 1,
        total: target.length,
      };
      scheduleMove(target, next);
      return;
    }
    // The position-based view persists the drop slot even when the activity keeps its time.
    const change = changeToDay(activity, to, timeZone);
    if (
      activity.starts_at &&
      change.startsAt &&
      (!hasLocalTime(change.startsAt, to, localTime(activity.starts_at, timeZone), timeZone) ||
        (change.endsAt && Date.parse(change.endsAt) > Date.parse(tripEndsAt)))
    ) {
      toast({ title: t('planSafety.invalidSlot'), tone: 'error' });
      return;
    }
    const position =
      activity.starts_at && !config.travelDss.optimize
        ? undefined
        : insertInDay(
            plan.activities,
            target,
            activity,
            overIndex < 0 ? target.length : overIndex,
          ).indexOf(activity.id);
    if (
      review &&
      !(await review({
        kind: 'edit',
        activity,
        change: position === undefined ? change : { ...change, position },
      }))
    )
      return;
    moveDay.mutate(
      {
        id: activity.id,
        change: position === undefined ? change : { ...change, position },
        version: plan.plan_version,
      },
      {
        onSuccess: () =>
          setAnnouncement(
            t('planTools.move.movedDay', { title: activity.title, day: dayName(to) }),
          ),
        onError: failed,
      },
    );
  }

  const titleOf = (id: UniqueIdentifier) => byId.get(String(id))?.title ?? '';
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('planTools.move.picked', { title: titleOf(active.id) }),
    onDragOver: ({ over }) => {
      const container = containerOf(over?.data.current);
      return container ? t('planTools.move.over', { day: dayName(container) }) : undefined;
    },
    onDragEnd: ({ active, over }) => {
      const container = containerOf(over?.data.current);
      return container
        ? t('planTools.move.dropped', { title: titleOf(active.id), day: dayName(container) })
        : t('planTools.move.cancelled', { title: titleOf(active.id) });
    },
    onDragCancel: ({ active }) => t('planTools.move.cancelled', { title: titleOf(active.id) }),
  };
  const dragging = dragId ? byId.get(dragId) : undefined;
  const dragFrom = dragging ? activityDate(dragging, timeZone) : null;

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
  // An explicit missing anchor must not inherit another day's weather.
  const fallbackStop = stops.find((stop) => stop.coordinate);
  const anchors = new Map(
    plan.day_anchors?.map((anchor) => [anchor.plan_date, anchor.selected_location_id]),
  );
  const weatherStops = [...days].map(([date, list]) => {
    if (plan.day_anchors) return stopById.get(anchors.get(date) ?? '');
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
  const rows = (list: Activity[], container: string) => {
    const fixed = fixedTimePair(list);
    return list.map((activity, index) =>
      canEdit && editing?.original.id === activity.id ? (
        <li key={activity.id} id={'activity-' + activity.id} tabIndex={-1} className="list-none">
          <ActivityEditor
            tripId={tripId}
            activity={activity}
            version={plan.plan_version}
            draft={editing}
            onChange={setEditing}
            activities={plan.activities}
            dates={dates}
            stops={stops}
            timeZone={timeZone}
            tripEndsAt={tripEndsAt}
            tripStartsAt={trip.data?.start_at}
            onDone={() => setEditing(null)}
          />
        </li>
      ) : (
        <ActivityRow
          key={activity.id}
          visitNumber={visitNumbers?.get(activity.id)}
          tripId={tripId}
          activity={activity}
          stop={
            activity.selected_location_id ? stopById.get(activity.selected_location_id) : undefined
          }
          timeZone={timeZone}
          canEdit={canEdit}
          canComplete={
            canComplete &&
            (canEdit ||
              activity.status !== 'COMPLETED' ||
              activity.completed_by_user_id === trip.data?.current_membership.user_id)
          }
          onActivate={onActivate}
          warnings={
            canEdit && index === fixed
              ? [...warningsFor(activity), t('planSafety.fixedTime')]
              : warningsFor(activity)
          }
          first={index === 0 || fixed === index - 1}
          last={index === list.length - 1 || fixed === index}
          moving={saving}
          onMove={(offset) => move(list, index, offset)}
          onEdit={() => setEditing(beginEdit(activity, plan.plan_version, dates, timeZone))}
          onDelete={() => setDeleting({ activity, version: plan.plan_version })}
          container={container}
          draggable={canEdit && !saving && !conflicted && editing === null}
          dresscode={
            dresscode.data && (
              <EffectiveDresscodeChip
                state={dresscode.data}
                activityId={activity.id}
                onOpen={() => setDresscodeActivity(activity.id)}
              />
            )
          }
        />
      ),
    );
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragId(null)}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: t('planTools.move.instructions') },
      }}
    >
      {editLost && (
        <p role="alert" className="m-4 text-sm text-warning">
          {t('planSafety.changed')}{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => setEditing(null)}
          >
            {t('common.close')}
          </button>
        </p>
      )}
      <ol className="grid min-w-0 grid-cols-1 gap-4 p-4 sm:p-5">
        {[...days].map(([date, list], index) => {
          const places = list
            .map((activity) => stopById.get(activity.selected_location_id ?? ''))
            .filter((stop): stop is Stop => Boolean(stop));
          const dayConflicts = conflicts.filter((conflict) => conflict.plan_date === date);
          const longDay = dayConflicts.find((conflict) => conflict.kind === 'LONG_DAY');
          return (
            <DayDrop
              key={date}
              date={date}
              labelledBy={`day-${date}`}
              dragging={Boolean(dragging) && dragFrom !== date}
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
              {canEdit && !config.travelDss.optimize && (
                <DayOrderOffer
                  key={JSON.stringify(
                    list.map((item) => [
                      item.id,
                      stopById.get(item.selected_location_id ?? '')?.coordinate,
                    ]),
                  )}
                  tripId={tripId}
                  list={list}
                  plan={plan}
                  stopById={stopById}
                  number={index + 1}
                  timeZone={timeZone}
                  mode={mode}
                  opened={suggesting === date}
                  onOpen={() => setSuggesting(date)}
                  onClose={() => setSuggesting(null)}
                />
              )}
              {list.length > 0 ? (
                <SortableContext
                  items={list.map((activity) => activity.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ul className="grid min-w-0 grid-cols-1">{rows(list, date)}</ul>
                </SortableContext>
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
                  tripStartsAt={trip.data?.start_at}
                  position={plan.activities.length}
                  activities={plan.activities}
                  request={addRequest?.date === date ? addRequest : null}
                  onRequestHandled={onAddRequestHandled}
                />
              )}
            </DayDrop>
          );
        })}
        {unscheduled.length > 0 && (
          <li className="rounded-[20px] border border-dashed border-border p-3">
            <h3 className="px-2 pt-1 pb-2 text-[15px] font-bold text-ink">
              {t('itinerary.days.unscheduled')}
            </h3>
            <SortableContext
              items={unscheduled.map((activity) => activity.id)}
              strategy={verticalListSortingStrategy}
            >
              <ul className="grid min-w-0 grid-cols-1">{rows(unscheduled, UNSCHEDULED)}</ul>
            </SortableContext>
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
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
        {dragging ? <DragPreview activity={dragging} timeZone={timeZone} /> : null}
      </DragOverlay>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {deleting && (
        <DeleteActivityDialog
          activity={deleting.activity}
          version={deleting.version}
          plan={plan}
          workflow={dresscodeRepository ? dresscode.data : null}
          checkingOutfits={Boolean(dresscodeRepository && dresscode.isFetching)}
          outfitsUnavailable={dresscode.isError}
          timeZone={timeZone}
          onClose={() => setDeleting(null)}
        />
      )}
      <ReorderConfirm
        cleared={pending?.cleared ?? []}
        timeZone={timeZone}
        pending={reorder.isPending}
        onConfirm={() => pending && void save(pending)}
        onCancel={() => setPending(null)}
      />
      {dresscodeActivity && dresscode.data && dresscodeRepository && (
        <ActivityDresscodePanel
          state={dresscode.data}
          activityId={dresscodeActivity}
          repository={dresscodeRepository}
          onClose={() => setDresscodeActivity(null)}
        />
      )}
    </DndContext>
  );
}
