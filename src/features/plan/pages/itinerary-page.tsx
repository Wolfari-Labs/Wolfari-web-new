import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LocateFixed, MapPinned, MapPinPlus, PanelLeftOpen, PanelLeftClose, X } from 'lucide-react';
import {
  AlertTriangle,
  CalendarDays,
  Map as MapIcon,
  Pencil,
  Route,
} from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { useTrip } from '@/features/trips/queries';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import { DayPlan, type AddRequest } from '../components/day-plan';
import { PinDialog, type PinDraft } from '../components/pin-dialog';
import { StopDetail } from '../components/place-detail';
import { PlaceSearch } from '../components/place-search';
import { PlanConflictNotice } from '../components/plan-conflict-notice';
import { RouteList } from '../components/route-list';
import { RouteCredits, RouteModePicker } from '../components/route-mode';
import { TripMap, type TripCamera } from '../components/trip-map';
import { useMapFullscreen } from '../components/use-map-fullscreen';
import {
  buildStops,
  dayJourney,
  dayVisitNumbers,
  groupByDay,
  tripDates,
  type Stop,
} from '../itinerary-model';
import { mapRouteStatus, pill, pillState } from '../map-model';
import { formatDegrees, parseDegrees } from '../pin-model';
import { ROUTE_MODES, type BBox, type Coordinate, type RouteMode } from '../plan-repository';
import { usePlan, usePlanConflicts, useRouteLegs } from '../queries';
import { SaveCheck, useDraftGate } from '../dss/save-check';
import { useTravelApply } from '../dss/apply';
import { useComparison } from '../dss/comparison';
import { DssToolbar, type Tool } from '../dss/toolbar';
import type { Comparison } from '../dss/types';

const Optimize = lazy(async () => ({
  default: (await import('../dss/optimize-panel')).OptimizePanel,
}));
const Validate = lazy(async () => ({
  default: (await import('../dss/validation-panel')).ValidationPanel,
}));

const AutoPlanButton = __WOLFARI_DEMO__
  ? lazy(async () => ({ default: (await import('../components/auto-plan-dialog')).AutoPlanButton }))
  : null;

type View = 'route' | 'days';
const mapKey = 'wolfari.itinerary.map';
const modeKey = 'wolfari.itinerary.mode';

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
  const listPanel = useRef<HTMLDivElement>(null);
  const mapControls = useRef<HTMLDivElement>(null);
  const mapDisplay = useMapFullscreen();
  const [collapsed, setCollapsed] = useState(false);
  const camera = useRef<TripCamera | null>(null);
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'days' ? 'days' : 'route';
  const [showMap, setShowMap] = useState(storedMap);
  const [showRoute, setShowRoute] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [mapDay, setMapDay] = useState<string | null>(null);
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
  // Pinning a place: waiting for a click on the map, then the form for the new or edited pin.
  const [placing, setPlacing] = useState(false);
  const [pin, setPin] = useState<PinDraft | null>(null);
  const [frame, setFrame] = useState<BBox | null>(null);
  // "Schedule" on the route list: the day view opens that day's add form for the place.
  const [addRequest, setAddRequest] = useState<AddRequest | null>(null);
  const handledAddRequest = useCallback(() => setAddRequest(null), []);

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
  const selectedDay = mapDay && dates.includes(mapDay) ? mapDay : null;
  const visitNumbers = useMemo(
    () => (grouped ? dayVisitNumbers(grouped.days, selectedDay) : undefined),
    [grouped, selectedDay],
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
    setParams({ view: 'days' }, { replace: true });
    if (comparison?.date) setMapDay(comparison.date);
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
  const dailyRoute = Boolean(selectedDay || view === 'days');
  const journey = useMemo(
    () =>
      dayJourney(
        !grouped || !dailyRoute
          ? []
          : selectedDay
            ? [grouped.days.get(selectedDay) ?? []]
            : [...grouped.days.values()],
        stops,
        { includeUnscheduled: !selectedDay && view === 'days' },
      ),
    [dailyRoute, grouped, selectedDay, stops, view],
  );
  const mapStops =
    compared?.stops ??
    (selectedDay || (config.travelDss.optimize && view === 'days') ? journey.markers : stops);
  const legs = useRouteLegs(view === 'route' && !compared ? stops : [], mode);
  const dayLegs = useRouteLegs(showMap && showRoute && !compared ? journey.visits : [], mode);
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
  const conflictItems = conflicts.data?.items ?? [];
  const canPin = Boolean(plan.data?.permissions.can_edit && plan.data.capabilities.locations_write);
  const canPlan = Boolean(plan.data?.permissions.can_edit);
  const pinLatitude = pin ? parseDegrees(pin.latitude, 90) : null;
  const pinLongitude = pin ? parseDegrees(pin.longitude, 180) : null;
  const draftPin =
    pin && !pin.id && pinLatitude !== null && pinLongitude !== null
      ? { latitude: pinLatitude, longitude: pinLongitude }
      : null;

  function changeView(next: View) {
    setCollapsed(false);
    closeTool();
    setParams(next === 'route' ? {} : { view: next }, { replace: true });
  }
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
    try {
      localStorage.setItem(modeKey, next);
    } catch {
      // Not remembered; the choice still applies for this visit.
    }
  }
  function closePin() {
    setPin(null);
    setPlacing(false);
  }
  function toggleMap() {
    setCollapsed(false);
    setShowMap((shown) => {
      try {
        localStorage.setItem(mapKey, shown ? 'hidden' : 'shown');
      } catch {
        // Not remembered; the toggle still works for this visit.
      }
      return !shown;
    });
  }
  /** A marker was picked: open its details and bring it into view in the route list. */
  function focusStop(locationId: string) {
    setActiveId(locationId);
    if (compared) return;
    setDetailId(locationId);
    if (view !== 'route' || !window.matchMedia?.('(min-width: 64rem)').matches) return;
    requestAnimationFrame(() => {
      const panel = listPanel.current;
      const row = document.getElementById(`stop-${locationId}`);
      if (!panel || !row) return;
      const offset = row.getBoundingClientRect().top - panel.getBoundingClientRect().top;
      panel.scrollTo({
        top: panel.scrollTop + offset - (panel.clientHeight - row.offsetHeight) / 2,
        behavior: 'smooth',
      });
    });
  }

  const tabs = [
    { id: 'route' as const, icon: Route, label: t('itinerary.views.route') },
    { id: 'days' as const, icon: CalendarDays, label: t('itinerary.views.days') },
  ];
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
  const dssAvailable = Boolean(common && (config.travelDss.optimize || config.travelDss.validate));

  return (
    <SaveCheck.Provider value={config.travelDss.validate ? gate.check : null}>
      <div className="@container flex h-full min-h-0 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2.5 sm:px-5">
          <div role="tablist" aria-label={t('itinerary.views.label')} className="flex gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={view === tab.id}
                onClick={() => changeView(tab.id)}
                className={cn(
                  'inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground',
                  view === tab.id &&
                    'bg-primary-soft text-primary-soft-foreground hover:text-primary-soft-foreground',
                )}
              >
                <tab.icon className="size-4" aria-hidden="true" />
                {tab.label}
              </button>
            ))}
          </div>
          {(view === 'route' || showMap) && (
            <RouteModePicker
              value={mode}
              onChange={changeMode}
              className={cn('sm:ml-2', tool && 'max-lg:hidden')}
            />
          )}
          {dssAvailable && <DssToolbar active={tool} open={openTool} />}
          {AutoPlanButton && config.features.aiPlanner && plan.data && canPlan && (
            <span className="ml-auto">
              <Suspense>
                <AutoPlanButton
                  tripId={tripId}
                  plan={plan.data}
                  dates={dates}
                  timeZone={timeZone}
                />
              </Suspense>
            </span>
          )}
          <button
            type="button"
            onClick={toggleMap}
            aria-label={showMap ? t('itinerary.map.hide') : t('itinerary.map.show')}
            aria-pressed={showMap}
            className={cn(
              dssAvailable && '@max-[35rem]:w-10 @max-[35rem]:justify-center @max-[35rem]:px-0',
              tool && !compared && 'max-lg:hidden',
              !(AutoPlanButton && config.features.aiPlanner && plan.data && canPlan) && 'ml-auto',
              'inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-muted',
            )}
          >
            <MapIcon className="size-4" aria-hidden="true" />
            <span className={dssAvailable ? '@max-[35rem]:sr-only' : undefined}>
              {showMap ? t('itinerary.map.hide') : t('itinerary.map.show')}
            </span>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
          <div
            ref={listPanel}
            role="tabpanel"
            aria-label={tabs.find((tab) => tab.id === view)?.label}
            className={cn(
              'relative min-h-0 min-w-0 overflow-y-auto bg-surface lg:border-r lg:border-border',
              showMap ? 'lg:w-[52%] lg:shrink-0' : 'flex-1',
              collapsed && showMap && !tool && 'lg:hidden',
              tool && 'max-lg:flex-1',
            )}
          >
            {config.travelDss.optimize && submit.notice}
            {tool && common && (
              <section aria-label={title} className="mx-auto max-w-3xl text-ink">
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
                          setParams({ view: 'days' }, { replace: true });
                          setFocusRequest({ id, edit });
                          setActiveId(
                            plan.data?.activities.find((a) => a.id === id)?.selected_location_id ??
                              null,
                          );
                        }}
                      />
                    )}
                  </Suspense>
                </div>
              </section>
            )}
            <div hidden={Boolean(tool && common)}>
              <PlanConflictNotice tripId={tripId} className="mx-4 mt-4 sm:mx-5" />
              {plan.data &&
                (conflicts.unavailable ||
                  (conflictItems.length === 0 && conflicts.data?.travel_checked === false)) && (
                  <p role="status" className="mx-4 mt-4 text-sm text-muted-foreground sm:mx-5">
                    {conflicts.unavailable ? t('itinerary.conflicts.unavailable') : unchecked}
                  </p>
                )}
              {plan.data && conflictItems.length > 0 && (
                <div
                  role="status"
                  className="mx-4 mt-4 flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 sm:mx-5"
                >
                  <AlertTriangle
                    className="mt-0.5 size-5 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-bold text-ink">
                      {t('itinerary.conflicts.summary', { count: conflictItems.length })}
                    </p>
                    <p className="text-muted-foreground">
                      {conflicts.data?.travel_checked === false
                        ? unchecked
                        : t('itinerary.conflicts.summaryBody')}
                    </p>
                  </div>
                  {view !== 'days' && (
                    <button
                      type="button"
                      onClick={() => changeView('days')}
                      className="shrink-0 rounded-full bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-surface-muted"
                    >
                      {t('itinerary.conflicts.showDays')}
                    </button>
                  )}
                </div>
              )}
              {plan.isPending || trip.isPending ? (
                <div className="grid gap-3 p-5" aria-label={t('common.loading')} role="status">
                  {[0, 1, 2].map((index) => (
                    <Skeleton key={index} className="h-16 rounded-xl" />
                  ))}
                </div>
              ) : plan.isError || trip.isError ? (
                <ErrorState
                  className="m-5"
                  error={plan.error ?? trip.error}
                  onRetry={() => void plan.refetch()}
                />
              ) : view === 'route' ? (
                <>
                  <RouteList
                    tripId={tripId}
                    stops={stops}
                    legs={legs}
                    mode={mode}
                    canEdit={canPin}
                    canReorder={plan.data.capabilities.locations_reorder === true}
                    version={plan.data.plan_version}
                    activeId={activeId}
                    onActivate={setActiveId}
                    onShowDays={() => changeView('days')}
                    dates={dates}
                    onSchedule={(locationId, date) => {
                      setAddRequest({ locationId, date });
                      changeView('days');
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
                          onClick={() => setPin(emptyPin(frame ? centerOf(frame) : undefined))}
                        >
                          <MapPinPlus aria-hidden="true" />
                          {t('planTools.pin.byCoordinates')}
                        </Button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                (() => {
                  if (!grouped) return null;
                  const { days, unscheduled } = grouped;
                  return (
                    <>
                      <DayPlan
                        tripId={tripId}
                        focusRequest={focusRequest}
                        visitNumbers={visitNumbers}
                        onFocusHandled={onFocusHandled}
                        tripEndsAt={trip.data.end_at}
                        plan={plan.data}
                        stops={stops}
                        days={days}
                        unscheduled={unscheduled}
                        timeZone={timeZone}
                        onActivate={setActiveId}
                        conflicts={conflictItems}
                        mode={mode}
                        addRequest={addRequest}
                        onAddRequestHandled={handledAddRequest}
                      />
                      {/* Credits for the routes drawn on the map (the route view lists its own). */}
                      {showMap && showRoute && (
                        <RouteCredits
                          results={mapLegs.map((leg) => leg.data)}
                          className="px-5 pb-5"
                        />
                      )}
                    </>
                  );
                })()
              )}
            </div>
          </div>
          {showMap && (
            <div
              ref={mapDisplay.region}
              className={cn(
                '@container relative h-[max(20rem,55dvh)] shrink-0 p-3 lg:h-auto lg:min-h-0 lg:min-w-0 lg:flex-1',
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
                  className="h-full rounded-2xl border border-border"
                  stops={mapStops}
                  route={mapLegs.map((leg) => leg.data?.leg?.geometry)}
                  routeStatus={mapLegs.map(mapRouteStatus)}
                  fitKey={(selectedDay ?? 'all') + '-' + fit}
                  focusId={detailStop?.location.id ?? null}
                  detailOpen={Boolean(detailStop && !placing)}
                  showRoute={showRoute}
                  activeId={activeId}
                  onSelect={focusStop}
                  onViewChange={setFrame}
                  draftPin={draftPin}
                  onMapClick={placing && !pin ? (point) => setPin(emptyPin(point)) : undefined}
                />
              ) : (
                <Skeleton className="h-full rounded-2xl" />
              )}
              <div
                ref={mapControls}
                className="pointer-events-none absolute top-6 right-16 left-6 flex flex-wrap items-start gap-2 [&>*]:pointer-events-auto"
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
                    type="button"
                    aria-pressed={placing}
                    onClick={() => setPlacing((on) => !on)}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold shadow-sm backdrop-blur',
                      placing
                        ? 'border-accent bg-accent text-white'
                        : 'border-border bg-surface/95 text-ink hover:bg-surface-muted',
                    )}
                  >
                    <MapPinPlus className="size-4" aria-hidden="true" />
                    {t('planTools.pin.place')}
                  </button>
                )}
                {dates.length > 1 && !tool && (
                  <select
                    aria-label={t('itinerary.map.days')}
                    className={cn(
                      'h-9 max-w-full cursor-pointer rounded-full border border-border bg-surface/95 px-3 text-xs font-semibold text-ink shadow-sm backdrop-blur',
                      dates.length <= 4 && '@min-[27rem]:hidden',
                    )}
                    value={selectedDay ?? ''}
                    onChange={(event) => {
                      setMapDay(event.target.value || null);
                      setDetailId(null);
                      setActiveId(null);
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
                {dates.length > 1 && dates.length <= 4 && !tool && (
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
                        onClick={() => {
                          setMapDay(date);
                          setDetailId(null);
                          setActiveId(null);
                        }}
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
              {placing && (
                <div
                  role="status"
                  className="absolute inset-x-6 bottom-10 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/95 px-4 py-3 text-sm shadow-pop backdrop-blur"
                >
                  <span className="min-w-0 flex-1 font-semibold text-ink">
                    {t('planTools.pin.clickHint')}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPin(emptyPin(frame ? centerOf(frame) : undefined))}
                  >
                    {t('planTools.pin.byCoordinates')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setPlacing(false)}>
                    {t('common.cancel')}
                  </Button>
                </div>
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
          onClose={closePin}
        />
        {gate.dialog}
      </div>
    </SaveCheck.Provider>
  );
}
