import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/card';
import { EmptyState, ErrorState, errorMessageKey } from '@/components/ui/states';
import { foldText } from '@/features/trips/dashboard-model';
import { useTrip } from '@/features/trips/queries';
import { cn } from '@/lib/utils';
import { PlaceIdea, PlaceRow, StopDetail } from '../components/place-detail';
import { TripMap } from '../components/trip-map';
import { buildStops, tripDates } from '../itinerary-model';
import { frameAround, pill, pillState, tooWide } from '../map-model';
import type { BBox, ExploreCategory, PlaceResult } from '../plan-repository';
import { useExplorePlaces, usePlan } from '../queries';

type Selection = { kind: 'stop'; id: string } | { kind: 'place'; id: string } | null;

const CATEGORIES: ExploreCategory[] = ['tourism', 'restaurant', 'cafe', 'accommodation'];

/**
 * Discover places for the trip on a map: catalogue suggestions in the visible frame, by kind,
 * with photo, suggested time and weather; one tap adds a suggestion to the route. The trip's own
 * stops stay on the map (numbered) so the ideas read in context.
 */
export function ExplorePage() {
  const { t } = useTranslation();
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const [selection, setSelection] = useState<Selection>(null);
  const [category, setCategory] = useState<ExploreCategory>('tourism');
  const [view, setView] = useState<BBox | null>(null);

  const timeZone = trip.data?.timezone ?? 'Asia/Ho_Chi_Minh';
  const dates = trip.data ? tripDates(trip.data) : [];
  const stops = plan.data ? buildStops(plan.data, timeZone) : [];

  const located = stops.flatMap((stop) => (stop.coordinate ? [stop.coordinate] : []));
  const area = view ?? frameAround(located);
  const wide = area ? tooWide(area) : false;
  const ideas = useExplorePlaces(tripId, wide ? null : area, category, true);
  const inTrip = new Set(
    stops.flatMap((stop) => [stop.location.provider_place_id ?? '', foldText(stop.location.name)]),
  );
  const isInTrip = (place: PlaceResult) => inTrip.has(place.id) || inTrip.has(foldText(place.name));
  const ideaList = (ideas.data ?? []).filter((place) => !isInTrip(place));

  const selectedStop =
    selection?.kind === 'stop'
      ? stops.find((stop) => stop.location.id === selection.id)
      : undefined;
  const selectedPlace =
    selection?.kind === 'place'
      ? (ideas.data ?? []).find((place) => place.id === selection.id)
      : undefined;
  const canAdd = Boolean(plan.data?.permissions.can_edit && plan.data.capabilities.locations_write);

  if (plan.isError || trip.isError)
    return (
      <ErrorState
        className="m-5"
        error={plan.error ?? trip.error}
        onRetry={() => void plan.refetch()}
      />
    );

  return (
    <div className="flex h-full min-h-0 flex-col-reverse lg:flex-row">
      <aside className="min-h-0 shrink-0 overflow-y-auto border-t border-border bg-surface lg:w-[23rem] lg:border-t-0 lg:border-r">
        <div className="grid gap-3 border-b border-border p-4 sm:p-5">
          <div>
            <h2 className="text-lg font-extrabold tracking-[-0.02em] text-ink">
              {t('tripMap.explore.heading')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('tripMap.explore.intro')}</p>
          </div>
          <div
            role="group"
            aria-label={t('tripMap.explore.categoryLabel')}
            className="flex flex-wrap gap-1.5"
          >
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
                className={cn(pill, pillState(category === item))}
              >
                {t(`tripMap.explore.categories.${item}`)}
              </button>
            ))}
          </div>
        </div>

        <section aria-label={t('tripMap.explore.title')} className="p-3 sm:p-4">
          {plan.isPending || trip.isPending ? (
            <div className="grid gap-2" role="status" aria-label={t('common.loading')}>
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-14 rounded-xl" />
              ))}
            </div>
          ) : !area ? (
            <EmptyState
              scene="day"
              title={t('tripMap.emptyTitle')}
              body={t('tripMap.explore.noArea')}
            />
          ) : wide ? (
            <p className="px-2 py-4 text-sm text-muted-foreground">{t('tripMap.explore.zoomIn')}</p>
          ) : ideas.isPending ? (
            <p
              role="status"
              className="flex items-center gap-2 px-2 py-4 text-sm text-muted-foreground"
            >
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {t('tripMap.explore.loading')}
            </p>
          ) : ideas.isError ? (
            <p className="px-2 py-4 text-sm text-danger">{t(errorMessageKey(ideas.error))}</p>
          ) : ideaList.length === 0 ? (
            <p className="px-2 py-4 text-sm text-muted-foreground">{t('tripMap.explore.empty')}</p>
          ) : (
            <ul className="grid gap-1">
              {ideaList.map((place) => (
                <li key={place.id}>
                  <PlaceRow
                    active={selection?.kind === 'place' && selection.id === place.id}
                    onClick={() => setSelection({ kind: 'place', id: place.id })}
                    image={place.hero_image?.small_url}
                    title={place.name}
                    detail={[place.category_label, place.province_name].filter(Boolean).join(' · ')}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>

      <div className="relative h-[55dvh] min-h-80 shrink-0 p-3 lg:h-auto lg:min-w-0 lg:flex-1">
        <TripMap
          className="h-full rounded-2xl border border-border"
          stops={stops}
          route={[]}
          showRoute={false}
          activeId={selectedStop?.location.id ?? null}
          onSelect={(id) => setSelection({ kind: 'stop', id })}
          points={ideaList.map((place) => ({
            id: place.id,
            name: place.name,
            coordinate: place.coordinates,
          }))}
          activePointId={selectedPlace?.id ?? null}
          onSelectPoint={(id) => setSelection({ kind: 'place', id })}
          onViewChange={setView}
        />
        {selectedStop && (
          <StopDetail
            tripId={tripId}
            stop={selectedStop}
            dates={dates}
            timeZone={timeZone}
            onClose={() => setSelection(null)}
          />
        )}
        {selectedPlace && (
          <PlaceIdea
            tripId={tripId}
            place={selectedPlace}
            canAdd={canAdd}
            added={isInTrip(selectedPlace)}
            dates={dates}
            timeZone={timeZone}
            onClose={() => setSelection(null)}
          />
        )}
      </div>
    </div>
  );
}
