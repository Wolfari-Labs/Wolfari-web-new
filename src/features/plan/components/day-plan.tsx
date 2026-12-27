import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { notifyManager, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight } from 'lucide-react';
import { useRepositories } from '@/app/repositories';
import { AlertTriangle } from '@/components/brand/icons';
import { errorMessageKey } from '@/components/ui/states';
import { toast, undoAction } from '@/components/ui/toaster';
import {
  ActivityDresscodePanel,
  EffectiveDresscodeChip,
} from '@/features/dresscode/activity-dresscode';
import { dresscodeKeys, useDresscode } from '@/features/dresscode/dresscode-queries';
import { useTrip } from '@/features/trips/queries';
import { useForecasts } from '@/features/weather/queries';
import { WeatherCredit } from '@/features/weather/weather-view';
import { clockOf } from '@/lib/clock';
import { cn } from '@/lib/utils';
import { advanceEdit, beginEdit, type ActivityDraft } from '../activity-form-model';
import { conflictsByActivity, isClash, type PlanConflict } from '../conflict-model';
import { useSaveCheck } from '../dss/save-check';
import { formatDuration, longDay } from '../format';
import {
  activityDate,
  byPosition,
  groupByDay,
  localDate,
  localTime,
  upNext,
  zonedInstant,
  type Stop,
} from '../itinerary-model';
import type { Activity, Plan, RouteMode, RouteResult } from '../plan-repository';
import {
  isVersionConflict,
  legKey,
  planKeys,
  usePlanWriteConflict,
  useRouteLegs,
  useShiftActivities,
  useToggleActivity,
} from '../queries';
import {
  applyShifts,
  estimateMinutes,
  inTimeOrder,
  land,
  mend,
  shiftsAllowed,
  shiftsFor,
  stillSaved,
  undoShifts,
  visitOf,
  type Landing,
  type Shift,
  type Visit,
} from '../schedule-model';
import { activityArt, skyLooks } from '../sky-model';
import { useNow } from '../use-now';
import { ActivityEditor } from './activity-editor';
import { AddActivity, type AddRequest } from './add-activity';
import type { DayAim } from './day-bar';
import { DayHeader } from './day-header';
import styles from './day-view.module.css';
import { DeleteActivityDialog } from './delete-activity-dialog';
import { FixCard } from './fix-card';
import { useHeldActivity, useReflow, type Held, type Target } from './held-activity';
import { HeldSheet } from './held-sheet';
import { NowCard } from './now-card';
import { SkyRow, type RowDone, type RowHandlers } from './sky-row';
import { TravelLeg } from './travel-leg';
import { TripColumns } from './trip-columns';

const NO_STOPS: null[] = [];

/**
 * The itinerary itself: one day on its ribbon of sky, or every day side by side. Editors drag an
 * activity (or press the arrow keys on its handle) to another time or day; the times that no
 * longer fit move with it, and one tap puts everything back.
 */
export function DayPlan({
  tripId,
  plan,
  stops,
  dates,
  view,
  day,
  timeZone,
  tripEndsAt,
  conflicts,
  clashes,
  checking,
  mode,
  onMode,
  numbered,
  activeId,
  onActivate,
  onDay,
  onPlaces,
  onSuggest,
  onAim,
  panel,
  note,
  focusRequest,
  onFocusHandled,
  addRequest,
  onAddRequestHandled,
  onPickedPlace,
  findingPlace,
  onFindPlace,
}: {
  tripId: string;
  plan: Plan;
  stops: Stop[];
  /** Every trip day. */
  dates: string[];
  view: 'day' | 'all';
  day: string;
  timeZone: string;
  tripEndsAt: string;
  /** What the server found for the Plan on screen. */
  conflicts: PlanConflict[];
  /** How many times do not fit, by day; the last known answer while the Plan is checked again. */
  clashes: Map<string, number>;
  checking: boolean;
  /** How the group travels between places. */
  mode: RouteMode;
  onMode: (mode: RouteMode) => void;
  /** The map is shown, so rows carry the numbers of its pins. */
  numbered: boolean;
  /** The place picked on the map. */
  activeId: string | null;
  onActivate: (locationId: string | null) => void;
  onDay: (date: string) => void;
  onPlaces: () => void;
  /** Has a whole day planned again; absent when the server cannot. */
  onSuggest?: (date: string) => void;
  /** Tells the day bar where an activity is being held; null when nothing is. */
  onAim: (aim: DayAim | null) => void;
  /** Shown under the day's header, e.g. a shorter order. */
  panel?: ReactNode;
  /** A quiet remark at the end, e.g. which journeys could not be checked. */
  note?: ReactNode;
  focusRequest?: { id: string; edit: boolean } | null;
  onFocusHandled?: () => void;
  /** A place to plan on a given day: that day's add form opens with it picked. */
  addRequest?: AddRequest | null;
  onAddRequestHandled?: () => void;
  /** The place picked for an activity being added or edited; null when there is none. */
  onPickedPlace?: (locationId: string | null) => void;
  /** The map is open to add a place. */
  findingPlace?: boolean;
  /** Looks on the map for a place that is not in the trip yet, for the add form or an edit form. */
  onFindPlace?: (activityId?: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const instructions = useId();
  const root = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const { dresscode: dresscodeRepository } = useRepositories();
  const trip = useTrip(tripId);
  const review = useSaveCheck();
  const shift = useShiftActivities(tripId);
  const toggle = useToggleActivity(tripId);
  const { conflicted } = usePlanWriteConflict(tripId);
  const now = useNow();
  const { can_edit: canEdit, can_complete: canComplete } = plan.permissions;

  // A move shows at once, before the server answers.
  const [preview, setPreview] = useState<Shift[] | null>(null);
  const activities = useMemo(
    () => (preview ? applyShifts(plan.activities, preview) : plan.activities),
    [plan.activities, preview],
  );
  const { days, unscheduled } = useMemo(
    () => groupByDay({ ...plan, activities }, dates, timeZone),
    [plan, activities, dates, timeZone],
  );
  const byId = new Map(activities.map((activity) => [activity.id, activity]));
  const stopById = new Map(stops.map((stop) => [stop.location.id, stop]));
  const stopOf = (activity: Activity | undefined) =>
    stopById.get(activity?.selected_location_id ?? '');
  const visitById = new Map(activities.map((item) => [item.id, visitOf(item, timeZone)]));
  const visitsOf = (list: Activity[]) => list.flatMap((item) => visitById.get(item.id) ?? []);

  const failed = (error: unknown) => {
    // A version conflict has its own notice above the plan.
    if (!isVersionConflict(error)) toast({ title: t(errorMessageKey(error)), tone: 'error' });
  };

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

  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ activity: Activity; version: number } | null>(null);
  const [editing, setEditing] = useState<ActivityDraft | null>(null);
  const editLost = editing && (!canEdit || !byId.has(editing.original.id));
  const edit = (activity: Activity) =>
    setEditing(beginEdit(activity, plan.plan_version, dates, timeZone));
  const [seenFocus, setSeenFocus] = useState<typeof focusRequest>(null);
  if (focusRequest && seenFocus !== focusRequest) {
    setSeenFocus(focusRequest);
    const target = byId.get(focusRequest.id);
    if (target && canEdit && focusRequest.edit && !editing) edit(target);
  }
  // A place this user just added: it goes to the form that asked, and never makes an open draft
  // look out of date.
  const editRequest =
    addRequest?.activityId && addRequest.activityId === editing?.original.id ? addRequest : null;
  const [seenPlace, setSeenPlace] = useState<typeof addRequest>(null);
  if (addRequest && seenPlace !== addRequest) {
    setSeenPlace(addRequest);
    const current = editing && byId.get(editing.original.id);
    if (current) {
      const draft = advanceEdit(editing, current, plan.plan_version, dates, timeZone);
      setEditing(editRequest ? { ...draft, placeId: editRequest.locationId } : draft);
    }
  }
  useEffect(() => {
    if (!editRequest) return;
    const place = document
      .getElementById(`activity-${editRequest.activityId}`)
      ?.querySelector<HTMLSelectElement>('select[name="place"]');
    place?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    place?.focus({ preventScroll: true });
    onAddRequestHandled?.();
  }, [editRequest, onAddRequestHandled]);
  const [addingAt, setAddingAt] = useState<string | null>(null);
  const editingAt =
    editing && editing.placeId !== (editing.original.selected_location_id ?? '')
      ? editing.placeId
      : null;
  const pickedPlace = addingAt || editingAt || null;
  useEffect(() => {
    onPickedPlace?.(pickedPlace);
    return () => onPickedPlace?.(null);
  }, [pickedPlace, onPickedPlace]);
  useEffect(() => {
    if (!focusRequest) return;
    const row = document.getElementById(`activity-${focusRequest.id}`);
    // Its day may still be on the way in.
    if (!row) return;
    row.scrollIntoView?.({ block: 'center' });
    if (!focusRequest.edit) row.focus({ preventScroll: true });
    onFocusHandled?.();
  }, [focusRequest, onFocusHandled, day, view]);

  // ---- Travel and landing
  /** Minutes to allow between two activities: the real route when known, else an estimate. */
  function travel(fromId: string, toId: string) {
    const from = stopOf(byId.get(fromId));
    const to = stopOf(byId.get(toId));
    if (!from?.coordinate || !to?.coordinate || from.location.id === to.location.id) return 0;
    const cached = [
      legKey(mode, from.coordinate, to.coordinate),
      legKey(mode, to.coordinate, from.coordinate),
    ].map((key) => queryClient.getQueryData<RouteResult | null>(key)?.leg?.duration_seconds);
    const checked = conflicts.find(
      ({ kind, activity_ids: [before, after] }) =>
        kind === 'TIGHT_TRANSFER' && before === fromId && after === toId,
    )?.travel_seconds;
    const known = Math.max(cached[0] ?? cached[1] ?? 0, checked ?? 0);
    return known
      ? Math.ceil(known / 60)
      : Math.ceil(estimateMinutes(from.coordinate, to.coordinate, mode) / 5) * 5;
  }
  /** When the trip starts and ends, in minutes of that day. */
  function limits(date: string) {
    const midnight = Date.parse(zonedInstant(date, '00:00', timeZone));
    const start = trip.data ? (Date.parse(trip.data.start_at) - midnight) / 60_000 : 0;
    return { from: Math.max(0, start), to: (Date.parse(tripEndsAt) - midnight) / 60_000 };
  }
  function landing(id: string, target: Pick<Target, 'date' | 'index'>): Landing | null {
    const moving = visitById.get(id);
    if (!moving) return null;
    const list = visitsOf(days.get(target.date) ?? []);
    const at = list.findIndex((item) => item.id === id);
    if (at >= 0 && (target.index === null || target.index === at))
      return { list, moved: moving, later: [], full: false };
    return land({
      day: list.filter((item) => item.id !== id),
      moving,
      index: target.index,
      travel,
      ...limits(target.date),
    });
  }

  // ---- Saving a move
  const saving = shift.isPending || preview !== null;
  const changed = () => toast({ title: t('planSafety.changed'), tone: 'error' });

  function told(activity: Activity, date: string, { moved, later, full }: Landing) {
    const { title } = activity;
    const time = moved.start === null ? null : clockOf(moved.start);
    const [pushed] = later;
    const head =
      activityDate(activity, timeZone) !== date
        ? time
          ? t('dayView.move.day', { title, day: longDay(date, i18n.language), time })
          : t('dayView.move.dayFree', { title, day: longDay(date, i18n.language) })
        : moved.start === visitById.get(activity.id)?.start
          ? t('dayView.move.order', { title })
          : time
            ? t('dayView.move.time', { title, time })
            : t('dayView.move.free', { title });
    const tail = full
      ? t('dayView.move.full')
      : later.length > 1
        ? t('dayView.move.pushedMany', { count: later.length })
        : pushed?.start !== undefined && pushed.start !== null
          ? t('dayView.move.pushed', {
              title: byId.get(pushed.id)?.title ?? '',
              time: clockOf(pushed.start),
            })
          : undefined;
    return { title: head, description: tail };
  }

  function undo(before: Activity[], shifts: Shift[]) {
    const current = queryClient.getQueryData<Plan>(planKeys.plan(tripId));
    if (!current?.permissions.can_edit || !stillSaved(current.activities, shifts)) return changed();
    shift.mutate(undoShifts(before, shifts), {
      onSuccess: () => toast({ title: t('dayView.move.undone'), tone: 'success' }),
      onError: failed,
    });
  }

  async function save(id: string, date: string, result: Landing, version: number) {
    const activity = byId.get(id);
    if (!activity || saving) return;
    if (version !== plan.plan_version || !canEdit || conflicted) return changed();
    const before = plan.activities;
    const shifts = shiftsFor(before, date, result.list, id, timeZone);
    const [own] = shifts;
    if (!own) return;
    if (!shiftsAllowed(shifts, date, timeZone, trip.data)) {
      toast({ title: t('planSafety.invalidSlot'), tone: 'error' });
      return;
    }
    const message = told(activity, date, result);
    setPreview(shifts);
    if (review) {
      const onlyOrder = shifts.length === 1 && Object.keys(own.change).join() === 'position';
      const allowed = await review(
        onlyOrder
          ? {
              kind: 'order',
              order: applyShifts(before, shifts)
                .sort(byPosition)
                .map((item) => item.id),
              day: date,
            }
          : shifts.length === 1
            ? { kind: 'edit', activity, change: own.change }
            : { kind: 'shift', shifts, day: date },
      );
      if (!allowed) return setPreview(null);
    }
    shift.mutate(shifts, {
      onSuccess: () =>
        toast({ ...message, tone: 'success', action: undoAction(() => undo(before, shifts)) }),
      onError: failed,
      // In the queue behind the refreshed Plan, or the old one would flash for a moment.
      onSettled: () => notifyManager.schedule(() => setPreview(null)),
    });
  }

  // ---- Drag, or the arrow keys on a handle
  const grabbedAt = useRef(plan.plan_version);
  const { held, sheet, grab } = useHeldActivity({
    opens: (date) => view === 'day' && date !== day,
    open: onDay,
    drop: ({ id, target }: Held) => {
      const result = target && landing(id, target);
      if (result) void save(id, target.date, result, grabbedAt.current);
    },
  });
  const heldActivity = held ? byId.get(held.id) : undefined;
  const target = held?.target ?? null;
  const drop = held && target ? landing(held.id, target) : null;
  const heldVisit = held ? (drop?.moved ?? visitById.get(held.id)) : undefined;
  useReflow(root, held?.id ?? null);

  const dragging = held !== null;
  const aimed = target?.tab ? target.date : null;
  const aimOpens = view === 'day' && aimed !== day;
  useEffect(() => {
    onAim(dragging ? { date: aimed, opens: aimOpens } : null);
  }, [dragging, aimed, aimOpens, onAim]);
  useEffect(() => () => onAim(null), [onAim]);

  // The handle (or the row somebody jumped to) keeps the focus once it is at its new place.
  const follow = useRef<{ id: string; row: boolean } | null>(null);
  useEffect(() => {
    if (!follow.current) return;
    const { id, row } = follow.current;
    const next = [...(root.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])]
      .find((item) => item.dataset.row === id)
      ?.querySelector<HTMLElement>(row ? '[data-face]' : '[data-grip]');
    if (!next) return;
    const { activeElement } = document;
    const lost = !activeElement || activeElement === document.body;
    if (lost || row) next.focus({ preventScroll: true });
    if (lost || row) next.scrollIntoView?.({ block: row ? 'center' : 'nearest' });
    if (!preview) follow.current = null;
  });

  const handlers: RowHandlers | null = canEdit
    ? {
        grab: (event, id, byHandle) => {
          if (saving || conflicted || editing) return;
          grabbedAt.current = plan.plan_version;
          grab(event, id, byHandle);
        },
        keys: (event: KeyboardEvent, id) => {
          const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1 }[event.key];
          const activity = byId.get(id);
          if (!step || !activity) return;
          event.preventDefault();
          if (saving || conflicted || editing) return;
          const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
          const own = activityDate(activity, timeZone);
          const from = own && days.has(own) ? own : null;
          const at = from ? (days.get(from) ?? []).findIndex((item) => item.id === id) : -1;
          const date = !from ? day : sideways ? dates[dates.indexOf(from) + step] : from;
          const index = !from || sideways ? null : at + step;
          if (!date || (index !== null && (index < 0 || index >= (days.get(date)?.length ?? 0))))
            return;
          const result = landing(id, { date, index });
          if (!result) return;
          follow.current = { id, row: false };
          setOpenId(null);
          void save(id, date, result, plan.plan_version);
          if (view === 'day' && date !== day) onDay(date);
        },
      }
    : null;

  // ---- Weather. An explicit missing anchor must not inherit another day's weather.
  const fallbackStop = stops.find((stop) => stop.coordinate);
  const anchors = new Map(
    plan.day_anchors?.map((anchor) => [anchor.plan_date, anchor.selected_location_id]),
  );
  const weatherStops = dates.map((date) => {
    if (plan.day_anchors) return stopById.get(anchors.get(date) ?? '');
    return (days.get(date) ?? []).map(stopOf).find((stop) => stop?.coordinate) ?? fallbackStop;
  });
  const forecasts = useForecasts(
    dates.map((date, index) => ({ date, point: weatherStops[index]?.coordinate ?? null })),
    timeZone,
  );
  const weatherCredits = forecasts.find((query) => query.data?.forecast)?.data?.credits ?? [];

  // ---- Clashes
  const byActivity = conflictsByActivity(conflicts);
  const span = (activity: Activity | undefined) =>
    activity?.starts_at && activity.ends_at
      ? `${localTime(activity.starts_at, timeZone)}–${localTime(activity.ends_at, timeZone)}`
      : '';
  function warningsFor(activity: Activity) {
    if (saving) return [];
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
  const late = new Set(
    saving || held ? [] : conflicts.filter(isClash).map((conflict) => conflict.activity_ids[1]),
  );
  const [fixing, setFixing] = useState<{ date: string; total: number } | null>(null);
  /** The day whose last clash was just fixed. */
  const [solved, setSolved] = useState<string | null>(null);
  // From morning to evening, whatever kind they are.
  const startOf = ({ activity_ids: [, second] }: PlanConflict) =>
    Date.parse(byId.get(second ?? '')?.starts_at ?? '') || 0;
  const dayClashes = conflicts
    .filter((item) => item.plan_date === day && isClash(item))
    .sort((first, second) => startOf(first) - startOf(second));
  const dayCount = clashes.get(day) ?? 0;
  const showFix = view === 'day' && canEdit && fixing?.date === day && dayCount > 0;
  if (fixing?.date === day && dayCount === 0 && !saving && !checking) {
    setFixing(null);
    setSolved(day);
  } else if (solved && (solved !== day || dayCount > 0)) setSolved(null);
  useEffect(() => {
    // The button that fixed the last clash is gone with it.
    if (solved && document.activeElement === document.body)
      root.current?.querySelector<HTMLElement>('[data-day-name]')?.focus({ preventScroll: true });
  }, [solved]);
  const notice = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);
  useEffect(() => {
    if (!closed.current || !notice.current) return;
    closed.current = false;
    notice.current.focus({ preventScroll: true });
  });

  function fixCard() {
    const clash = dayClashes[0];
    const first = byId.get(clash?.activity_ids[0] ?? '');
    const second = byId.get(clash?.activity_ids[1] ?? '');
    // Counted from this day's midnight, so a night that began the day before still lines up.
    const midnight = Date.parse(zonedInstant(day, '00:00', timeZone));
    const visitHere = (activity: Activity): Visit => ({
      ...visitOf(activity, timeZone),
      start: activity.starts_at ? (Date.parse(activity.starts_at) - midnight) / 60_000 : null,
    });
    if (!clash || !first || !second || (checking && !saving))
      return (
        <section aria-label={t('dayView.clash.label')} className={styles.fix}>
          <p role="status">{t('dayView.clash.checking')}</p>
        </section>
      );
    const list = inTimeOrder(visitsOf(days.get(day) ?? []));
    const overnight = !list.some((item) => item.id === first.id);
    const minutes = travel(first.id, second.id);
    const fix = mend(
      overnight ? [visitHere(first), ...list] : list,
      [first.id, second.id],
      minutes,
      travel,
      limits(day).to,
    );
    const fixed = fix && byId.get(fix.id);
    const total = Math.max(fixing?.total ?? 0, dayClashes.length);
    return (
      <FixCard
        index={total - dayClashes.length + 1}
        total={total}
        first={{ activity: first, visit: visitHere(first) }}
        second={{ activity: second, visit: visitHere(second) }}
        place={stopOf(second)?.location.name}
        travelMinutes={minutes}
        overlap={clash.kind === 'OVERLAP'}
        fix={fixed ? { activity: fixed, start: fix.start } : null}
        saving={saving}
        onApply={() => {
          const moving = fix && visitById.get(fix.id);
          if (!moving) return;
          const result = land({
            day: list.filter((item) => item.id !== moving.id),
            moving: { ...moving, start: fix.start },
            index: list.findIndex((item) => item.id === moving.id),
            travel,
            ...limits(day),
          });
          void save(moving.id, day, result, plan.plan_version);
        }}
        onChoose={() => {
          setFixing(null);
          edit(second);
        }}
        onSuggest={onSuggest && (() => onSuggest(day))}
        onClose={() => {
          closed.current = true;
          setFixing(null);
        }}
      />
    );
  }

  // ---- Rows
  /** A day's activities as they would read if the one in the hand were dropped now. */
  function shown(date: string) {
    const list = visitsOf(days.get(date) ?? []);
    if (!held || !target || target.tab) return list;
    if (drop && target.date === date) return drop.list;
    return list.filter((item) => item.id !== held.id);
  }
  const phaseOf = (id: string) =>
    held?.id !== id ? undefined : target && !target.tab ? ('slot' as const) : ('ghost' as const);
  const movedTo = (visit: Visit) =>
    Boolean(drop) && !target?.tab && visit.start !== visitById.get(visit.id)?.start;

  const today = localDate(new Date(now), timeZone);
  const dayList = days.get(day) ?? [];
  /** The journey to an activity from the one above it, when both have a different place. */
  function journeyBetween(fromId: string | undefined, toId: string) {
    const from = stopOf(byId.get(fromId ?? ''));
    const to = stopOf(byId.get(toId));
    return from?.coordinate && to?.coordinate && from.location.id !== to.location.id
      ? { from, to }
      : null;
  }
  const journeys =
    view === 'day'
      ? dayList.flatMap((item, index) => journeyBetween(dayList[index - 1]?.id, item.id) ?? [])
      : [];
  const legResults = useRouteLegs(
    journeys.length ? journeys.flatMap(({ from, to }) => [from, to, null]) : NO_STOPS,
    mode,
  );
  function legOf({ from, to }: { from: Stop; to: Stop }) {
    const index = journeys.findIndex(
      (item) =>
        item.from.location.id === from.location.id && item.to.location.id === to.location.id,
    );
    if (index >= 0) return legResults[index * 3];
    // Only while dragging: a pair that was never neighbours is not looked up, just remembered.
    const data =
      from.coordinate && to.coordinate
        ? queryClient.getQueryData<RouteResult | null>(legKey(mode, from.coordinate, to.coordinate))
        : undefined;
    return { data, isLoading: false, isError: false };
  }

  const doneOf = (activity: Activity): RowDone => ({
    checked: activity.status === 'COMPLETED',
    disabled:
      toggle.isPending ||
      !canComplete ||
      (!canEdit &&
        activity.status === 'COMPLETED' &&
        activity.completed_by_user_id !== trip.data?.current_membership.user_id),
    onChange: () =>
      toggle.mutate(
        { id: activity.id, done: activity.status !== 'COMPLETED' },
        { onError: failed },
      ),
  });

  function rows(list: Visit[], noDay = false) {
    const pairs = new Map(
      list.map((visit, index) => [
        visit.id,
        noDay ? null : journeyBetween(list[index - 1]?.id, visit.id),
      ]),
    );
    const looks = skyLooks(list, (id) => Boolean(pairs.get(id)) && !showFix);
    return list.map((visit, index) => {
      const activity = byId.get(visit.id);
      if (!activity) return null;
      if (canEdit && editing?.original.id === activity.id)
        return (
          <li key={visit.id} id={`activity-${visit.id}`} tabIndex={-1} className="py-2">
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
              finding={findingPlace}
              onFindPlace={onFindPlace && (() => onFindPlace(activity.id))}
              onDone={() => setEditing(null)}
            />
          </li>
        );
      const pair = pairs.get(visit.id);
      const stop = stopOf(activity);
      return (
        <SkyRow
          key={visit.id}
          activity={activity}
          visit={visit}
          look={looks.get(visit.id)}
          leg={
            pair && (
              <TravelLeg
                {...pair}
                mode={mode}
                result={legOf(pair)}
                late={late.has(visit.id)}
                busy={dragging || saving}
                onMode={onMode}
              />
            )
          }
          number={numbered && !noDay ? index + 1 : undefined}
          stop={stop}
          noDay={noDay}
          phase={phaseOf(visit.id)}
          moved={movedTo(visit)}
          late={late.has(visit.id)}
          warnings={warningsFor(activity)}
          open={openId === visit.id && !held}
          near={Boolean(stop) && stop?.location.id === activeId}
          done={doneOf(activity)}
          handlers={handlers}
          instructions={instructions}
          onToggle={() => setOpenId((id) => (id === visit.id ? null : visit.id))}
          onNear={onActivate}
          onEdit={() => edit(activity)}
          onDelete={() => setDeleting({ activity, version: plan.plan_version })}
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
      );
    });
  }

  const loose = visitsOf(unscheduled).filter(
    (visit) => visit.id !== held?.id || !target || target.tab,
  );
  const longest = conflicts.find((item) => item.plan_date === day && item.kind === 'LONG_DAY');
  const dayIndex = dates.indexOf(day);
  const forecast = forecasts[dayIndex];
  const next = day === today && view === 'day' ? upNext(dayList, now) : undefined;
  const visits = shown(day);
  const total = dates.reduce((sum, date) => sum + (days.get(date)?.length ?? 0), 0);

  return (
    <div ref={root} className={cn(showFix && styles.fixing)}>
      {view === 'day' ? (
        <DayHeader
          key={day}
          date={day}
          today={day === today}
          count={dayList.length}
          left={dayList.filter((item) => item.status !== 'COMPLETED').length}
          place={weatherStops[dayIndex]?.location.name}
          goesThere={
            Boolean(plan.day_anchors) ||
            dayList.some(
              (item) => stopOf(item)?.location.id === weatherStops[dayIndex]?.location.id,
            )
          }
          hasPoint={Boolean(weatherStops[dayIndex]?.coordinate)}
          timeZone={timeZone}
          now={now}
          weather={forecast?.data}
          loading={Boolean(forecast?.isLoading)}
        />
      ) : (
        <header className="mt-6">
          <h2 className="text-[28px] leading-9 font-bold tracking-[-0.3px] text-ink">
            {t('dayView.bar.all')}
          </h2>
          <p className="text-[15px] leading-6 text-muted-foreground">
            {t('dayView.all.summary', {
              activities: t('itinerary.days.activityCount', { count: total }),
              days: t('itinerary.route.dayCount', { count: dates.length }),
            })}
          </p>
        </header>
      )}
      {editLost && (
        <p role="alert" className="mt-4 text-sm text-warning">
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
      {view === 'day' && panel}
      {view === 'day' &&
        dayCount > 0 &&
        (showFix ? (
          fixCard()
        ) : canEdit ? (
          <button
            ref={notice}
            type="button"
            onClick={() => setFixing({ date: day, total: dayClashes.length })}
            className={styles.notice}
          >
            <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
            <span className="flex-1">{t('dayView.clash.notice', { count: dayCount })}</span>
            <span className="inline-flex items-center gap-1">
              {t('dayView.clash.open')}
              <ChevronRight className="size-4" aria-hidden="true" />
            </span>
          </button>
        ) : (
          <p className={styles.notice}>
            <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
            {t('dayView.clash.notice', { count: dayCount })}
          </p>
        ))}
      {view === 'day' && solved === day && (
        <p role="status" className="mt-4 flex items-center gap-2 text-[15px] leading-6 text-ink">
          <Check className="size-5 shrink-0 text-success" strokeWidth={2.5} aria-hidden="true" />
          {t('dayView.clash.solved')}
        </p>
      )}
      {next && (
        <NowCard
          activity={next}
          stop={stopOf(next)}
          now={now}
          timeZone={timeZone}
          done={doneOf(next)}
        />
      )}

      {view === 'day' ? (
        <ul data-zone={day} aria-label={t('dayView.list.label')} className={styles.list}>
          {rows(visits)}
        </ul>
      ) : (
        <TripColumns
          columns={dates.map((date, index) => ({
            date,
            rows: shown(date).flatMap((visit) => {
              const activity = byId.get(visit.id);
              return activity
                ? [
                    {
                      activity,
                      visit,
                      moved: movedTo(visit),
                      late: late.has(visit.id),
                      phase: phaseOf(visit.id),
                      done: activity.status === 'COMPLETED',
                    },
                  ]
                : [];
            }),
            forecast: forecasts[index]?.data?.forecast,
            clashes: clashes.get(date) ?? 0,
          }))}
          aim={target?.date ?? null}
          handlers={handlers}
          instructions={instructions}
          onDay={onDay}
          onActivity={(date, id) => {
            follow.current = { id, row: true };
            setOpenId(id);
            onDay(date);
          }}
          onClash={(date) => {
            setFixing({ date, total: 0 });
            onDay(date);
          }}
          empty={t('dayView.all.empty')}
        />
      )}

      {canEdit && (
        <AddActivity
          key={view}
          alone={view === 'day' && visits.length === 0}
          tripId={tripId}
          date={day}
          dates={view === 'all' ? dates : undefined}
          stops={stops}
          timeZone={timeZone}
          tripEndsAt={tripEndsAt}
          tripStartsAt={trip.data?.start_at}
          position={plan.activities.length}
          activities={plan.activities}
          request={addRequest?.date === day && !editRequest ? addRequest : null}
          onRequestHandled={onAddRequestHandled}
          onPlace={setAddingAt}
          onFindPlace={onFindPlace && (() => onFindPlace())}
        />
      )}
      {/* A trip with nothing planned at all can also start from the places it wants to see. */}
      {canEdit && view === 'day' && plan.activities.length === 0 && (
        <button
          type="button"
          onClick={onPlaces}
          className="mx-auto mt-3 block rounded-lg px-3 py-2 text-[15px] font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t('dayView.list.places')}
        </button>
      )}

      {loose.length > 0 && (
        <section className="mt-6" aria-labelledby={`${instructions}-loose`}>
          <h3 id={`${instructions}-loose`} className="text-[17px] leading-6 font-semibold text-ink">
            {t('itinerary.days.unscheduled')}
          </h3>
          <ul className={cn(styles.list, 'mt-2')}>{rows(loose, true)}</ul>
        </section>
      )}

      <div className="mt-4 grid gap-1 text-sm leading-5 text-muted-foreground empty:hidden">
        {view === 'day' && longest && !saving && (
          <p>
            {t('itinerary.conflicts.longDay', {
              duration: formatDuration(longest.planned_seconds ?? 0, t),
            })}
          </p>
        )}
        {note}
        {view === 'all' && weatherCredits.length > 0 && (
          <WeatherCredit
            credits={weatherCredits}
            stale={forecasts.some((query) => query.data?.stale)}
          />
        )}
      </div>

      {canEdit && (
        <p id={instructions} className="sr-only">
          {t('dayView.row.instructions')}
        </p>
      )}
      {held && heldActivity && heldVisit && (
        <HeldSheet
          ref={sheet}
          held={held}
          title={heldActivity.title}
          time={
            heldVisit.start === null
              ? t(
                  target || activityDate(heldActivity, timeZone)
                    ? 'dayView.list.free'
                    : 'dayView.list.noDay',
                )
              : clockOf(heldVisit.start)
          }
          until={heldVisit.start === null ? null : clockOf(heldVisit.start + heldVisit.length)}
          look={skyLooks([heldVisit], () => false).get(held.id)}
          art={activityArt(heldActivity)}
        />
      )}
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
      {dresscodeActivity && dresscode.data && dresscodeRepository && (
        <ActivityDresscodePanel
          state={dresscode.data}
          activityId={dresscodeActivity}
          repository={dresscodeRepository}
          onClose={() => setDresscodeActivity(null)}
        />
      )}
    </div>
  );
}
