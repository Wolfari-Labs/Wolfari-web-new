import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LocateFixed, MapPinned, MapPinPlus, PanelLeftOpen, PanelLeftClose, X } from 'lucide-react';
import { Pencil } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { useTrip } from '@/features/trips/queries';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import type { AddRequest } from '../components/add-activity';
import { AddPlacePanel } from '../components/add-place-panel';
import { DayBar, type DayAim } from '../components/day-bar';
import { DayPlan } from '../components/day-plan';
import styles from '../components/day-view.module.css';
import { ItineraryMenu, type MenuChoice } from '../components/itinerary-menu';
import { OrderSuggestionPanel } from '../components/order-suggestion';
import { PinDialog, type PinDraft } from '../components/pin-dialog';
import { StopDetail } from '../components/place-detail';
import { PlaceSearch } from '../components/place-search';
import { PlanConflictNotice } from '../components/plan-conflict-notice';
import { RouteList } from '../components/route-list';
import { RouteCredits, RouteModePicker } from '../components/route-mode';
import { Split } from '../components/split';
import { listWidth } from '../components/split-width';
import { TripMap, type TripCamera } from '../components/trip-map';
import { useMapFullscreen } from '../components/use-map-fullscreen';
import { isClash, type PlanConflict } from '../conflict-model';
import { formatDistance } from '../format';
import {
  activityDate,
  buildStops,
  dayJourney,
  groupByDay,
  localDate,
  tripDates,
  type Stop,
} from '../itinerary-model';
import { mapRouteStatus, pill, pillState, routeCredits } from '../map-model';
import { formatDegrees, parseDegrees } from '../pin-model';
import {
  isSelectedPlace,
  ROUTE_MODES,
  type BBox,
  type Coordinate,
  type PlaceResult,
  type RouteMode,
} from '../plan-repository';
import { usePlan, usePlanConflicts, useRouteLegs } from '../queries';
import { suggestDayOrder } from '../route-order-model';
import { SaveCheck, useDraftGate } from '../dss/save-check';
import { useTravelApply } from '../dss/apply';
import { useComparison } from '../dss/comparison';
import type { Comparison, Tool } from '../dss/types';

const Optimize = lazy(async () => ({
  default: (await import('../dss/optimize-panel')).OptimizePanel,
}));
const Validate = lazy(async () => ({
  default: (await import('../dss/validation-panel')).ValidationPanel,
}));

const AutoPlanDialog = __WOLFARI_DEMO__
  ? lazy(async () => ({ default: (await import('../components/auto-plan-dialog')).AutoPlanDialog }))
  : null;

/** One day, every day side by side, or the list of places (`?view=route`). */
type View = 'day' | 'all' | 'places';
const VIEW_PARAM: Record<View, string | null> = { day: null, all: 'all', places: 'route' };
const mapKey = 'wolfari.itinerary.map';
const modeKey = 'wolfari.itinerary.mode';
const shareKey = 'wolfari.itinerary.share';
const NO_CONFLICTS: PlanConflict[] = [];

/** Remembered for the next visit when the browser allows it; the choice applies either way. */
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private windows may refuse storage.
  }
}

function storedShare() {
  try {
    const share = Number(localStorage.getItem(shareKey));
    return share > 0 && share < 1 ? share : null;
  } catch {
    return null;
  }
}

/** A shorter order for a day. `key` holds only ids and coordinates, so a drag, a hover or an edit
 * elsewhere reuses the answer. */
function suggestionFor(key: string) {
  if (!key) return null;
  const items = JSON.parse(key) as { id: string; point: Coordinate | null }[];
  return suggestDayOrder(items, (item) => item.point);
}

function storedMap() {
  try {
    return localStorage.getItem(mapKey) !== 'hidden';
  } catch {
    return true;
  }
}

function storedMode(): RouteMode | undefined {
  try {
    return ROUTE_MODES.find((mode) => mode === localStorage.getItem(modeKey));
  } catch {
    return undefined;
  }
}

const centerOf = ([west, south, east, north]: BBox): Coordinate => ({
  latitude: (south + north) / 2,
  longitude: (west + east) / 2,
});

const emptyPin = (point?: Coordinate): PinDraft => ({
  id: null,
  name: '',
  address: '',
  latitude: point ? formatDegrees(point.latitude) : '',
  longitude: point ? formatDegrees(point.longitude) : '',
});

const pinOf = (stop: Stop): PinDraft => ({
  id: stop.location.id,
  name: stop.location.name,
  address: stop.location.address ?? '',
  latitude: stop.location.latitude ?? '',
  longitude: stop.location.longitude ?? '',
});

function Switch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="inline-flex h-9 cursor-pointer items-center gap-2.5 rounded-full border border-border bg-surface/95 pr-1.5 pl-3.5 text-xs font-semibold text-ink shadow-sm backdrop-blur">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-6 w-10 rounded-full transition-colors',
          checked ? 'bg-primary' : 'bg-surface-sunken',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform',
            checked && 'translate-x-4',
          )}
        />
      </button>
    </label>
  );
}

export function ItineraryPage() {
  const { tripId = '' } = useParams();
  return <TripItinerary key={tripId} tripId={tripId} />;
}

function TripItinerary({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const listPanel = useRef<HTMLElement>(null);
  const mapControls = useRef<HTMLDivElement>(null);
  const mapDisplay = useMapFullscreen();
  const [collapsed, setCollapsed] = useState(false);
  const camera = useRef<TripCamera | null>(null);
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const [params, setParams] = useSearchParams();
  const asked = params.get('view');
  const view: View = asked === 'all' ? 'all' : asked === 'route' ? 'places' : 'day';
  const [showMap, setShowMap] = useState(storedMap);
  const [showRoute, setShowRoute] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  /** The day picked on the map while the list of places is open; null shows every place. */
  const [mapDay, setMapDay] = useState<string | null>(null);
  /** A wide map (no list beside it) can also show every day at once. */
  const [everyDay, setEveryDay] = useState(false);
  const [share, setShare] = useState(storedShare);
  const [aim, setAim] = useState<DayAim | null>(null);
  const [planning, setPlanning] = useState(false);
  /** The day whose shorter order is open. */
  const [ordering, setOrdering] = useState<string | null>(null);
  const [confirmedMode, setMode] = useState(storedMode);
  const mode = confirmedMode ?? 'DRIVING';
  const [tool, setTool] = useState<Tool | null>(null);
  const [initialDate, setInitialDate] = useState('');
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [fit, setFit] = useState(0);
  const [focusRequest, setFocusRequest] = useState<{ id: string; edit: boolean } | null>(null);
  const onFocusHandled = useCallback(() => setFocusRequest(null), []);
  const opener = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Adding a place: its name or a tap on the map, then the form for the new or edited pin.
  const [placing, setPlacing] = useState(false);
  const [pin, setPin] = useState<PinDraft | null>(null);
  const [frame, setFrame] = useState<BBox | null>(null);
  // "Schedule" on the route list: the day view opens that day's add form for the place.
  const [addRequest, setAddRequest] = useState<AddRequest | null>(null);
  const handledAddRequest = useCallback(() => setAddRequest(null), []);
  const placeButton = useRef<HTMLButtonElement>(null);
  const placeOpener = useRef<HTMLElement | null>(null);
  /** The place found on the map for the day on screen, until the Plan has it. */
  const [found, setFound] = useState<PlaceResult | null>(null);
  /** The edit form that asked for a place; null: the day's add form gets it. */
  const [placeFor, setPlaceFor] = useState<{ activityId: string; day: string } | null>(null);
  /** The place picked in an open form: on the map before it is on the route. */
  const [pickedPlace, setPickedPlace] = useState<string | null>(null);

  const timeZone = trip.data?.timezone ?? 'Asia/Ho_Chi_Minh';
  const stops = useMemo(
    () => (plan.data ? buildStops(plan.data, timeZone) : []),
    [plan.data, timeZone],
  );
  const dates = useMemo(() => (trip.data ? tripDates(trip.data) : []), [trip.data]);
  const grouped = useMemo(
    () => (plan.data ? groupByDay(plan.data, dates, timeZone) : null),
    [plan.data, dates, timeZone],
  );
  const [today] = useState(() => new Date());
  const dayParam = params.get('day');
  const localToday = localDate(today, timeZone);
  const day =
    dayParam && dates.includes(dayParam)
      ? dayParam
      : dates.includes(localToday)
        ? localToday
        : (dates[0] ?? '');
  const wideMap = collapsed || mapDisplay.fullscreen;
  const selectedDay =
    view === 'places'
      ? mapDay && dates.includes(mapDay)
        ? mapDay
        : null
      : (wideMap && everyDay) || !day
        ? null
        : day;
  /** Opens a view and, optionally, a day; both live in the address so a link comes back here. */
  const go = useCallback(
    (next: View, date?: string) => {
      setParams(
        (old) => {
          const params = new URLSearchParams(old);
          const name = VIEW_PARAM[next];
          if (name) params.set('view', name);
          else params.delete('view');
          if (date) params.set('day', date);
          return params;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  const gate = useDraftGate(
    tripId,
    plan.data,
    timeZone,
    confirmedMode,
    Boolean(trip.data?.archived_at),
  );
  const submit = useTravelApply(tripId, trip.data, plan.data, gate.check, (nextMode) => {
    changeMode(nextMode);
    setTool(null);
    setComparison(null);
    go('day', comparison?.date);
    listPanel.current?.scrollTo?.({ top: 0 });
  });
  const compared = useComparison({
    comparison: tool === 'optimize' ? comparison : null,
    plan: plan.data,
    stops,
    timeZone,
    enabled: showMap && showRoute,
  });
  const compare = useCallback((next: Comparison | null) => {
    setComparison(next);
    if (next) {
      setShowMap(true);
      setShowRoute(true);
      setDetailId(null);
      setActiveId(null);
    }
  }, []);
  const dailyRoute = Boolean(selectedDay || view !== 'places');
  const journey = useMemo(
    () =>
      dayJourney(
        !grouped || !dailyRoute
          ? []
          : selectedDay
            ? [grouped.days.get(selectedDay) ?? []]
            : [...grouped.days.values()],
        stops,
        {
          includeUnscheduled: !selectedDay && view !== 'places',
          // The pins carry the numbers of the rows beside them.
          numberVisits: config.travelDss.optimize || view !== 'places',
        },
      ),
    [dailyRoute, grouped, selectedDay, stops, view],
  );
  // A day without a place yet still shows the picked ones, to plan from.
  const mapStops =
    compared?.stops ?? (dailyRoute && journey.markers.length ? journey.markers : stops);
  // The map frames a day again when a place joins or leaves it, not when its order changes.
  const fitKey = [
    selectedDay ?? 'all',
    fit,
    ...(view === 'day' && selectedDay ? mapStops.map((stop) => stop.location.id).sort() : []),
  ].join();
  const legs = useRouteLegs(view === 'places' && !compared ? stops : [], mode);
  const dayLegs = useRouteLegs(
    !compared && (view === 'day' || (view === 'places' && showMap && showRoute))
      ? journey.visits
      : [],
    mode,
  );
  const mapLegs =
    compared?.legs ??
    (dailyRoute ? dayLegs.filter((_, index) => !journey.boundaries.has(index)) : legs);
  const detailStop = mapStops.find((stop) => stop.location.id === detailId);
  const conflicts = usePlanConflicts(
    tripId,
    trip.data?.archived_at ? undefined : plan.data?.plan_version,
    mode,
  );
  const coverage = conflicts.data?.travel_coverage;
  const unchecked = coverage
    ? t('itinerary.conflicts.coverage', {
        checked: coverage.checked_legs,
        total: coverage.total_legs,
        remaining: coverage.unchecked_legs,
      })
    : t('itinerary.conflicts.travelUnchecked');
  const conflictItems = conflicts.data?.items ?? NO_CONFLICTS;
  // While a new version is being checked, the last answer keeps its place so nothing jumps.
  const [known, setKnown] = useState(NO_CONFLICTS);
  const settled = conflicts.unavailable ? NO_CONFLICTS : (conflicts.data?.items ?? known);
  if (settled !== known) setKnown(settled);
  const clashes = useMemo(() => {
    const count = new Map<string, number>();
    for (const item of settled)
      if (isClash(item)) count.set(item.plan_date, (count.get(item.plan_date) ?? 0) + 1);
    return count;
  }, [settled]);
  const canPin = Boolean(plan.data?.permissions.can_edit && plan.data.capabilities.locations_write);
  const canPlan = Boolean(plan.data?.permissions.can_edit);
  const pinLatitude = pin ? parseDegrees(pin.latitude, 90) : null;
  const pinLongitude = pin ? parseDegrees(pin.longitude, 180) : null;
  const newStop =
    pickedPlace && !compared && !mapStops.some((stop) => stop.location.id === pickedPlace)
      ? stops.find((stop) => stop.location.id === pickedPlace)
      : undefined;
  const draftPin =
    pin && !pin.id && pinLatitude !== null && pinLongitude !== null
      ? { latitude: pinLatitude, longitude: pinLongitude }
      : (newStop?.coordinate ?? null);
  const foundStop = found && stops.find((stop) => isSelectedPlace([stop.location], found));
  if (foundStop) {
    setFound(null);
    setAddRequest(requestFor(foundStop.location.id));
  }

  const dayList = grouped?.days.get(day);
  const orderKey =
    view === 'day' && canPlan && !config.travelDss.optimize && dayList
      ? JSON.stringify(
          dayList.map((item) => ({
            id: item.id,
            point:
              stops.find((stop) => stop.location.id === item.selected_location_id)?.coordinate ??
              null,
          })),
        )
      : '';
  const shorter = useMemo(() => suggestionFor(orderKey), [orderKey]);

  function changeView(next: View, date?: string) {
    setCollapsed(false);
    setEveryDay(false);
    setOrdering(null);
    setDetailId(null);
    closeTool();
    go(next, date);
  }
  const openDay = useCallback((date: string) => go('day', date), [go]);
  const closeTool = useCallback(() => {
    if (!tool) return;
    setTool(null);
    setComparison(null);
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
  }, [tool]);
  useEffect(() => {
    if (!tool) return;
    const frame = window.requestAnimationFrame(() => {
      listPanel.current?.scrollTo?.({ top: 0 });
      titleRef.current?.focus({ preventScroll: true });
    });
    function escape(event: KeyboardEvent) {
      if (
        event.key !== 'Escape' ||
        mapDisplay.fullscreen ||
        event.defaultPrevented ||
        document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]')
      )
        return;
      closeTool();
    }
    document.addEventListener('keydown', escape);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', escape);
    };
  }, [tool, closeTool, mapDisplay.fullscreen]);
  function openTool(next: Tool, date?: string) {
    if (!tool && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement;
    setInitialDate(
      date ??
        selectedDay ??
        dates.find((d) => (grouped?.days.get(d)?.length ?? 0) > 0) ??
        dates[0] ??
        '',
    );
    setDetailId(null);
    closePin();
    setComparison(null);
    setTool(next);
  }
  function changeMode(next: RouteMode) {
    if (confirmedMode !== next) setComparison(null);
    setMode(next);
    remember(modeKey, next);
  }
  function closePin() {
    setPin(null);
    setPlacing(false);
  }
  /** What a place added from the map is for: the form that asked, on the day it was asked. */
  function requestFor(locationId: string): AddRequest {
    return {
      locationId,
      date: day,
      activityId: placeFor?.day === day ? placeFor.activityId : undefined,
    };
  }
  function findPlace(activityId?: string) {
    setPlaceFor(activityId ? { activityId, day } : null);
    placeOpener.current =
      document.activeElement instanceof HTMLButtonElement
        ? document.activeElement
        : placeButton.current;
    setShowMap(true);
    setDetailId(null);
    setPlacing(true);
    // On a phone the map is below the day.
    requestAnimationFrame(() =>
      mapDisplay.region.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }),
    );
  }
  /** Back from a full-width map to the day, where the new place gets its activity. */
  function backToDay() {
    closePin();
    setCollapsed(false);
    if (mapDisplay.fullscreen) mapDisplay.toggle();
  }
  /** The "+" on the map: saves the open form its place was picked in. */
  function savePicked() {
    const forms = listPanel.current?.querySelectorAll<HTMLFormElement>('form[data-place]') ?? [];
    [...forms].find((form) => form.dataset.place === pickedPlace)?.requestSubmit();
  }
  function toggleMap() {
    setCollapsed(false);
    remember(mapKey, showMap ? 'hidden' : 'shown');
    setShowMap(!showMap);
  }
  /** The day pills on the map: a filter over the places, or the day itself. */
  function showOnMap(date: string | null) {
    setDetailId(null);
    setActiveId(null);
    if (view === 'places') return setMapDay(date);
    setEveryDay(!date);
    if (date) go('day', date);
  }
  /** A marker was picked: open its details and bring it into view in the route list. */
  function focusStop(locationId: string) {
    setActiveId(locationId);
    if (compared) return;
    setDetailId(locationId);
    if (view === 'all' || !window.matchMedia?.('(min-width: 64rem)').matches) return;
    requestAnimationFrame(() => {
      const panel = listPanel.current;
      const row =
        view === 'places'
          ? document.getElementById(`stop-${locationId}`)
          : panel?.querySelector<HTMLElement>('[data-near]');
      if (!panel || !row) return;
      const offset = row.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      panel.scrollTo({
        top: panel.scrollTop + offset - (panel.clientHeight - row.offsetHeight) / 2,
        behavior: 'smooth',
      });
    });
  }

  const title = tool === 'optimize' ? t('itinerary.dss.optimize') : t('itinerary.dss.validate');
  const common =
    plan.data && trip.data
      ? {
          tripId,
          trip: trip.data,
          plan: plan.data,
          dates,
          initialDate,
          mode: confirmedMode,
          onClose: closeTool,
        }
      : null;
  const choices: MenuChoice[] = [
    ...(AutoPlanDialog && config.features.aiPlanner && canPlan
      ? [
          {
            id: 'draft',
            icon: 'compass' as const,
            title: t('dayView.menu.draft'),
            body: t('dayView.menu.draftBody'),
            run: () => setPlanning(true),
          },
        ]
      : []),
    ...(common && config.travelDss.optimize
      ? [
          {
            id: 'optimize',
            icon: 'compass' as const,
            title: t('itinerary.dss.optimize'),
            body: t('dayView.menu.optimizeBody'),
            run: () => openTool('optimize'),
          },
        ]
      : []),
    ...(common && config.travelDss.validate
      ? [
          {
            id: 'validate',
            icon: 'tasks' as const,
            title: t('itinerary.dss.validate'),
            body: t('dayView.menu.validateBody'),
            run: () => openTool('validate'),
          },
        ]
      : []),
    ...(shorter
      ? [
          {
            id: 'shorter',
            icon: 'map' as const,
            title: t('dayView.menu.shorter'),
            body: t('dayView.menu.shorterBody', {
              distance: formatDistance((shorter.currentKm - shorter.suggestedKm) * 1000),
            }),
            run: () => setOrdering(day),
          },
        ]
      : []),
    ...(view !== 'places'
      ? [
          {
            id: 'places',
            icon: 'pin' as const,
            title: t('dayView.menu.places'),
            body: t('dayView.menu.placesBody'),
            run: () => changeView('places'),
          },
        ]
      : []),
    ...(view !== 'all'
      ? [
          {
            id: 'map',
            icon: 'map' as const,
            title: showMap ? t('itinerary.map.hide') : t('itinerary.map.show'),
            body: showMap ? t('dayView.menu.hideMapBody') : t('dayView.menu.showMapBody'),
            run: toggleMap,
          },
        ]
      : []),
  ];
  // The whole trip needs the full width; a comparison always needs the map.
  const mapVisible = showMap && (view !== 'all' || Boolean(compared));
  const split = mapVisible && !collapsed;
  // With nothing planned there is nothing to check, so nothing to say about it either.
  const planned = plan.data?.activities.some(
    (activity) => view !== 'day' || activityDate(activity, timeZone) === day,
  );
  const quiet = !planned
    ? null
    : conflicts.unavailable
      ? t('itinerary.conflicts.unavailable')
      : conflicts.data?.travel_checked === false
        ? unchecked
        : null;
  const activityById = new Map(plan.data?.activities.map((item) => [item.id, item]));

  return (
    <SaveCheck.Provider value={config.travelDss.validate ? gate.check : null}>
      <div className="@container flex h-full min-h-0 flex-col bg-background">
        <div
          className={cn(
            'flex min-h-0 flex-1 lg:flex-row',
            // With a tool open the map being compared stays above it on small screens; otherwise
            // the day comes first and the map after it.
            tool ? 'flex-col-reverse' : 'flex-col',
          )}
        >
          <section
            ref={listPanel}
            aria-label={t('itinerary.views.label')}
            style={{ '--side': listWidth(share) } as CSSProperties}
            className={cn(
              'relative min-w-0 lg:min-h-0 lg:overflow-y-auto',
              tool ? 'min-h-0 max-lg:flex-1 max-lg:overflow-y-auto' : 'max-lg:shrink-0',
              split
                ? 'lg:w-[clamp(30rem,var(--side),calc(100%-17.5rem))] lg:shrink-0'
                : 'lg:flex-1',
              collapsed && mapVisible && !tool && 'lg:hidden',
            )}
          >
            {config.travelDss.optimize && submit.notice}
            {tool && common && (
              <section aria-label={title} className="mx-auto max-w-3xl bg-surface text-ink">
                <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2.5 sm:px-5">
                  <h2 ref={titleRef} tabIndex={-1} className="text-lg font-bold outline-none">
                    {title}
                  </h2>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t('common.close')}
                    onClick={closeTool}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
                <div className="grid min-w-0 gap-3 p-4 sm:p-5 [&>*]:min-w-0">
                  <Suspense fallback={<Skeleton className="h-36" />}>
                    {tool === 'optimize' ? (
                      <Optimize
                        {...common}
                        key={confirmedMode}
                        routeSummary={compared?.summary}
                        onCompare={compare}
                        onApply={submit.apply}
                        busy={submit.busy}
                      />
                    ) : (
                      <Validate
                        {...common}
                        key={confirmedMode}
                        conflicts={conflictItems}
                        onOptimize={
                          config.travelDss.optimize
                            ? (date, chosenMode) => {
                                setMode(chosenMode);
                                openTool('optimize', date);
                              }
                            : undefined
                        }
                        onActivity={(id, edit, chosenMode) => {
                          setMode(chosenMode);
                          setTool(null);
                          setComparison(null);
                          const activity = activityById.get(id);
                          const date = activity && activityDate(activity, timeZone);
                          go('day', date && dates.includes(date) ? date : undefined);
                          setFocusRequest({ id, edit });
                          setActiveId(activity?.selected_location_id ?? null);
                        }}
                      />
                    )}
                  </Suspense>
                </div>
              </section>
            )}
            <div
              hidden={Boolean(tool && common)}
              className={cn(
                styles.plan,
                aim && styles.dragging,
                'px-4 pt-5 pb-8 sm:px-8 sm:pt-6',
                !mapVisible && view !== 'all' && 'mx-auto max-w-3xl',
              )}
            >
              {plan.isPending || trip.isPending ? (
                <div className="grid gap-3" aria-label={t('common.loading')} role="status">
                  <Skeleton className="h-16 rounded-xl" />
                  <Skeleton className="h-28 rounded-xl" />
                  {[0, 1, 2].map((index) => (
                    <Skeleton key={index} className="h-18 rounded-xl" />
                  ))}
                </div>
              ) : plan.isError || trip.isError ? (
                <ErrorState error={plan.error ?? trip.error} onRetry={() => void plan.refetch()} />
              ) : (
                <>
                  <DayBar
                    dates={dates}
                    selected={view === 'day' ? day : null}
                    all={view === 'all'}
                    clashes={clashes}
                    aim={aim}
                    onDay={(date) => changeView('day', date)}
                    onAll={() => changeView('all')}
                    menu={<ItineraryMenu choices={choices} />}
                  />
                  <PlanConflictNotice tripId={tripId} className="mt-4" />
                  {view === 'places' ? (
                    <>
                      <header className="mt-6 flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-[28px] leading-9 font-bold tracking-[-0.3px] text-ink">
                          {t('dayView.places.title')}
                        </h2>
                        <RouteModePicker value={mode} onChange={changeMode} />
                      </header>
                      <div className="-mx-4 mt-2 sm:-mx-5">
                        <RouteList
                          tripId={tripId}
                          stops={stops}
                          legs={legs}
                          mode={mode}
                          onMap={mapVisible}
                          canEdit={canPin}
                          canReorder={plan.data.capabilities.locations_reorder === true}
                          version={plan.data.plan_version}
                          activeId={activeId}
                          onActivate={setActiveId}
                          onShowDays={() => changeView('day')}
                          dates={dates}
                          onSchedule={(locationId, date) => {
                            setAddRequest({ locationId, date });
                            changeView('day', date);
                          }}
                          onEdit={(stop) => setPin(pinOf(stop))}
                        />
                        {canPin && (
                          <>
                            <PlaceSearch
                              tripId={tripId}
                              stops={stops}
                              className="border-b border-border"
                            />
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm text-muted-foreground">
                              <span>{t('planTools.pin.orManual')}</span>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setPin(emptyPin(frame ? centerOf(frame) : undefined))
                                }
                              >
                                <MapPinPlus aria-hidden="true" />
                                {t('planTools.pin.byCoordinates')}
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  ) : day ? (
                    <DayPlan
                      tripId={tripId}
                      plan={plan.data}
                      stops={stops}
                      dates={dates}
                      view={view}
                      day={day}
                      timeZone={timeZone}
                      tripEndsAt={trip.data.end_at}
                      conflicts={conflictItems}
                      clashes={clashes}
                      checking={!conflicts.data && !conflicts.unavailable}
                      mode={mode}
                      onMode={changeMode}
                      numbered={mapVisible}
                      activeId={activeId}
                      onActivate={setActiveId}
                      onDay={openDay}
                      onPlaces={() => changeView('places')}
                      onAim={setAim}
                      panel={
                        shorter &&
                        ordering === day && (
                          <OrderSuggestionPanel
                            tripId={tripId}
                            version={plan.data.plan_version}
                            dayNumber={dates.indexOf(day) + 1}
                            suggestion={{
                              ...shorter,
                              order: shorter.order.flatMap(({ id }) => activityById.get(id) ?? []),
                            }}
                            activities={plan.data.activities}
                            stopById={new Map(stops.map((stop) => [stop.location.id, stop]))}
                            timeZone={timeZone}
                            mode={mode}
                            onClose={() => setOrdering(null)}
                          />
                        )
                      }
                      note={
                        <>
                          {quiet && <p role="status">{quiet}</p>}
                          {view === 'day' && (
                            <RouteCredits
                              results={dayLegs.map((leg) => leg.data)}
                              onMap={mapVisible}
                            />
                          )}
                        </>
                      }
                      focusRequest={focusRequest}
                      onFocusHandled={onFocusHandled}
                      addRequest={addRequest}
                      onAddRequestHandled={handledAddRequest}
                      onPickedPlace={setPickedPlace}
                      findingPlace={placing}
                      onFindPlace={canPin && view === 'day' ? findPlace : undefined}
                    />
                  ) : null}
                  {view === 'places' && quiet && (
                    <p role="status" className="mt-4 text-sm text-muted-foreground">
                      {quiet}
                    </p>
                  )}
                </>
              )}
            </div>
          </section>
          {split && (
            <div className="hidden lg:contents">
              <Split
                panel={listPanel}
                share={share}
                onChange={(next) => {
                  setShare(next);
                  remember(shareKey, next === null ? '' : next.toFixed(4));
                }}
                onHide={toggleMap}
              />
            </div>
          )}
          {mapVisible && (
            <div
              ref={mapDisplay.region}
              className={cn(
                '@container relative h-[max(20rem,55dvh)] shrink-0 p-3 lg:h-auto lg:min-h-0 lg:min-w-0 lg:flex-1 lg:p-0',
                tool && !compared && 'max-lg:hidden',
                compared && 'max-lg:h-[clamp(10rem,33dvh,22rem)]',
                mapDisplay.fullscreen &&
                  'fixed inset-0 z-40 h-dvh bg-surface p-0 max-lg:h-dvh lg:h-dvh',
              )}
            >
              {plan.data && trip.data ? (
                <TripMap
                  controlsRef={mapControls}
                  fullscreen={mapDisplay.fullscreen}
                  onToggleFullscreen={mapDisplay.toggle}
                  cameraRef={camera}
                  className="h-full rounded-2xl border border-border lg:rounded-none lg:border-0"
                  stops={mapStops}
                  route={mapLegs.map((leg) => leg.data?.leg?.geometry)}
                  routeStatus={mapLegs.map(mapRouteStatus)}
                  credits={routeCredits([...dayLegs, ...legs].map((leg) => leg.data))}
                  fitKey={fitKey}
                  focusId={detailStop?.location.id ?? null}
                  detailOpen={Boolean(detailStop && !placing)}
                  showRoute={showRoute}
                  activeId={activeId}
                  onSelect={focusStop}
                  onViewChange={setFrame}
                  draftPin={draftPin}
                  draftLabel={pin ? undefined : newStop?.location.name}
                  onAddDraft={savePicked}
                  onMapClick={placing && !pin ? (point) => setPin(emptyPin(point)) : undefined}
                />
              ) : (
                <Skeleton className="h-full rounded-2xl" />
              )}
              <div
                ref={mapControls}
                className={cn(
                  'pointer-events-none absolute top-6 right-16 left-6 flex flex-wrap items-start gap-2 lg:top-3 lg:right-12 lg:left-3 [&>*]:pointer-events-auto',
                  // The panel for adding a place takes their spot.
                  placing && 'invisible',
                )}
              >
                {!tool && !mapDisplay.fullscreen && (
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label={t(
                      collapsed ? 'tripMap.explore.openList' : 'tripMap.explore.collapseList',
                    )}
                    title={t(
                      collapsed ? 'tripMap.explore.openList' : 'tripMap.explore.collapseList',
                    )}
                    aria-expanded={!collapsed}
                    className="hidden size-9 rounded-xl shadow-sm lg:inline-flex"
                    onClick={() => setCollapsed((old) => !old)}
                  >
                    {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
                  </Button>
                )}
                <Switch
                  checked={showRoute}
                  onChange={setShowRoute}
                  label={t('itinerary.map.route')}
                />
                {compared && comparison && (
                  <>
                    <span className="inline-flex h-9 items-center rounded-full bg-surface/95 px-3 text-xs font-semibold text-ink shadow-sm">
                      {comparison.side === 'current'
                        ? t('itinerary.dss.current')
                        : t('itinerary.dss.proposed')}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={t('itinerary.dss.refit')}
                      onClick={() => {
                        setActiveId(null);
                        setFit((old) => old + 1);
                      }}
                    >
                      <LocateFixed aria-hidden />
                      <span className="hidden @min-[32rem]:inline">{t('itinerary.dss.refit')}</span>
                    </Button>
                  </>
                )}
                {canPin && !tool && (
                  <button
                    ref={placeButton}
                    type="button"
                    aria-expanded={placing}
                    onClick={() => findPlace()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface/95 px-3.5 text-xs font-semibold text-ink shadow-sm backdrop-blur hover:bg-surface-muted"
                  >
                    <MapPinPlus className="size-4" aria-hidden="true" />
                    {t('planTools.pin.place')}
                  </button>
                )}
                {dates.length > 1 && !tool && (view === 'places' || wideMap) && (
                  <select
                    aria-label={t('itinerary.map.days')}
                    className={cn(
                      'h-9 max-w-full cursor-pointer rounded-full border border-border bg-surface/95 px-3 text-xs font-semibold text-ink shadow-sm backdrop-blur',
                      dates.length <= 4 && '@min-[27rem]:hidden',
                    )}
                    value={selectedDay ?? ''}
                    onChange={(event) => {
                      showOnMap(event.target.value || null);
                    }}
                  >
                    <option value="">{t('tripMap.day.all')}</option>
                    {dates.map((date, index) => (
                      <option key={date} value={date}>
                        {t('tripMap.dayNumber', { number: index + 1 })}
                      </option>
                    ))}
                  </select>
                )}
                {dates.length > 1 &&
                  dates.length <= 4 &&
                  !tool &&
                  (view === 'places' || wideMap) && (
                    <div
                      role="group"
                      aria-label={t('itinerary.map.days')}
                      className={cn(
                        'max-w-full gap-1 rounded-full border border-border bg-surface/95 p-1 shadow-sm backdrop-blur',
                        'hidden @min-[27rem]:flex',
                      )}
                    >
                      {[null, ...dates].map((date, index) => (
                        <button
                          key={date ?? 'all'}
                          type="button"
                          aria-pressed={selectedDay === date}
                          onClick={() => showOnMap(date)}
                          className={cn(
                            pill,
                            'h-7 border-transparent px-2.5 text-xs',
                            pillState(selectedDay === date),
                          )}
                        >
                          {date ? t('tripMap.dayNumber', { number: index }) : t('tripMap.day.all')}
                        </button>
                      ))}
                    </div>
                  )}
              </div>
              {detailStop && trip.data && !placing && (
                <StopDetail
                  tripId={tripId}
                  stop={detailStop}
                  dates={dates}
                  timeZone={timeZone}
                  onClose={() => setDetailId(null)}
                >
                  {canPin && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="justify-self-start"
                      onClick={() => setPin(pinOf(detailStop))}
                    >
                      <Pencil aria-hidden="true" />
                      {t('planTools.pin.edit')}
                    </Button>
                  )}
                </StopDetail>
              )}
              {placing && !pin && (
                <AddPlacePanel
                  tripId={tripId}
                  stops={stops}
                  onPick={
                    view === 'day'
                      ? (place) => {
                          backToDay();
                          setFound(place);
                        }
                      : undefined
                  }
                  onCoordinates={() => setPin(emptyPin(frame ? centerOf(frame) : undefined))}
                  onClose={() => {
                    setPlacing(false);
                    requestAnimationFrame(() => placeOpener.current?.focus());
                  }}
                />
              )}
              {!placing && mapStops.length > 0 && !mapStops.some((stop) => stop.coordinate) && (
                <p className="pointer-events-none absolute inset-x-6 bottom-6 flex items-center justify-center gap-2 rounded-xl bg-surface/90 px-4 py-2 text-xs text-muted-foreground backdrop-blur">
                  <MapPinned className="size-4" aria-hidden="true" />
                  {t('itinerary.map.noCoordinates')}
                </p>
              )}
            </div>
          )}
        </div>
        <PinDialog
          tripId={tripId}
          draft={pin}
          center={frame ? centerOf(frame) : null}
          onAdded={
            view === 'day'
              ? (locationId) => {
                  backToDay();
                  setAddRequest(requestFor(locationId));
                }
              : undefined
          }
          onClose={closePin}
        />
        {AutoPlanDialog && plan.data && canPlan && planning && (
          <Suspense>
            <AutoPlanDialog
              open
              onOpenChange={setPlanning}
              tripId={tripId}
              plan={plan.data}
              dates={dates}
              timeZone={timeZone}
            />
          </Suspense>
        )}
        {gate.dialog}
      </div>
    </SaveCheck.Provider>
  );
}
