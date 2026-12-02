import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CalendarDays, Map as MapIcon, MapPinned, Route } from 'lucide-react';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { useTrip } from '@/features/trips/queries';
import { cn } from '@/lib/utils';
import { DayPlan } from '../components/day-plan';
import { StopDetail } from '../components/place-detail';
import { PlaceSearch } from '../components/place-search';
import { RouteList } from '../components/route-list';
import { TripMap } from '../components/trip-map';
import { buildStops, groupByDay, tripDates } from '../itinerary-model';
import { pill, pillState, stopsOnDay } from '../map-model';
import { usePlan, usePlanConflicts, useRouteLegs } from '../queries';

type View = 'route' | 'days';
const mapKey = 'wolfari.itinerary.map';

function storedMap() {
  try {
    return localStorage.getItem(mapKey) !== 'hidden';
  } catch {
    return true;
  }
}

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
  const { t } = useTranslation();
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'days' ? 'days' : 'route';
  const [showMap, setShowMap] = useState(storedMap);
  const [showRoute, setShowRoute] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [mapDay, setMapDay] = useState<string | null>(null);

  const timeZone = trip.data?.timezone ?? 'Asia/Ho_Chi_Minh';
  const stops = plan.data ? buildStops(plan.data, timeZone) : [];
  const legs = useRouteLegs(stops);
  const dates = trip.data ? tripDates(trip.data) : [];
  // The map can narrow to one day, drawn in that day's order.
  const mapStops = mapDay ? stopsOnDay(stops, mapDay, timeZone) : stops;
  const mapLegs = useRouteLegs(mapStops);
  const detailStop = stops.find((stop) => stop.location.id === detailId);
  const conflicts = usePlanConflicts(tripId, Boolean(plan.data));
  const conflictItems = conflicts.data?.items ?? [];

  function changeView(next: View) {
    setParams(next === 'route' ? {} : { view: next }, { replace: true });
  }
  function toggleMap() {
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
    setDetailId(locationId);
    if (view !== 'route') return;
    requestAnimationFrame(() =>
      document
        .getElementById(`stop-${locationId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    );
  }

  const tabs = [
    { id: 'route' as const, icon: Route, label: t('itinerary.views.route') },
    { id: 'days' as const, icon: CalendarDays, label: t('itinerary.views.days') },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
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
        <button
          type="button"
          onClick={toggleMap}
          aria-pressed={showMap}
          className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          <MapIcon className="size-4" aria-hidden="true" />
          {showMap ? t('itinerary.map.hide') : t('itinerary.map.show')}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
        <div
          role="tabpanel"
          aria-label={tabs.find((tab) => tab.id === view)?.label}
          className={cn(
            'min-h-0 min-w-0 overflow-y-auto bg-surface lg:border-r lg:border-border',
            showMap ? 'lg:w-[52%] lg:shrink-0' : 'flex-1',
          )}
        >
          {plan.data && conflictItems.length > 0 && (
            <div
              role="status"
              className="mx-4 mt-4 flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 sm:mx-5"
            >
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-bold text-ink">
                  {t('itinerary.conflicts.summary', { count: conflictItems.length })}
                </p>
                <p className="text-muted-foreground">
                  {conflicts.data?.travel_checked === false
                    ? t('itinerary.conflicts.travelUnchecked')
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
                canEdit={plan.data.permissions.can_edit}
                activeId={activeId}
                onActivate={setActiveId}
                onShowDays={() => changeView('days')}
              />
              {plan.data.permissions.can_edit && plan.data.capabilities.locations_write && (
                <PlaceSearch tripId={tripId} stops={stops} className="border-b border-border" />
              )}
            </>
          ) : (
            (() => {
              const { days, unscheduled } = groupByDay(plan.data, dates, timeZone);
              return (
                <DayPlan
                  tripId={tripId}
                  tripEndsAt={trip.data.end_at}
                  plan={plan.data}
                  stops={stops}
                  days={days}
                  unscheduled={unscheduled}
                  timeZone={timeZone}
                  onActivate={setActiveId}
                  conflicts={conflictItems}
                />
              );
            })()
          )}
        </div>
        {showMap && (
          <div className="relative h-72 shrink-0 p-3 lg:h-auto lg:min-w-0 lg:flex-1">
            <TripMap
              className="h-full rounded-2xl border border-border"
              stops={mapStops}
              route={mapLegs.map((leg) => leg.data?.geometry)}
              showRoute={showRoute}
              activeId={activeId}
              onSelect={focusStop}
            />
            <div className="pointer-events-none absolute inset-x-6 top-6 flex flex-wrap items-start gap-2 [&>*]:pointer-events-auto">
              <Switch
                checked={showRoute}
                onChange={setShowRoute}
                label={t('itinerary.map.route')}
              />
              {dates.length > 1 && (
                <div
                  role="group"
                  aria-label={t('itinerary.map.days')}
                  className="flex max-w-full gap-1 overflow-x-auto rounded-full border border-border bg-surface/95 p-1 shadow-sm backdrop-blur"
                >
                  {[null, ...dates].map((date, index) => (
                    <button
                      key={date ?? 'all'}
                      type="button"
                      aria-pressed={mapDay === date}
                      onClick={() => setMapDay(date)}
                      className={cn(
                        pill,
                        'h-7 border-transparent px-2.5 text-xs',
                        pillState(mapDay === date),
                      )}
                    >
                      {date ? t('tripMap.dayNumber', { number: index }) : t('tripMap.day.all')}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {detailStop && trip.data && (
              <StopDetail
                stop={detailStop}
                dates={dates}
                timeZone={timeZone}
                onClose={() => setDetailId(null)}
              />
            )}
            {stops.length > 0 && !stops.some((stop) => stop.coordinate) && (
              <p className="pointer-events-none absolute inset-x-6 bottom-6 flex items-center justify-center gap-2 rounded-xl bg-surface/90 px-4 py-2 text-xs text-muted-foreground backdrop-blur">
                <MapPinned className="size-4" aria-hidden="true" />
                {t('itinerary.map.noCoordinates')}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
