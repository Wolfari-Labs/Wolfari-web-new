import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/states';
import { Search } from '@/components/brand/icons';
import { PlaceFeedback } from '../components/place-feedback';
import { useTrip } from '@/features/trips/queries';
import { cn } from '@/lib/utils';
import { PlaceIdea, PlaceRow, StopDetail } from '../components/place-detail';
import { TripMap } from '../components/trip-map';
import { buildStops, tripDates } from '../itinerary-model';
import { inFrame, pill, pillState, searchFrame, tooWide } from '../map-model';
import {
  EXPLORE_LIMIT,
  isSelectedPlace,
  serializedFrame,
  type BBox,
  type ExploreCategory,
  type PlaceResult,
} from '../plan-repository';
import { useExplorePlaces, usePlan } from '../queries';

type Selection = { kind: 'stop'; id: string } | { kind: 'place'; id: string } | null;

type Request = { frame: BBox; category: ExploreCategory; q: string };
const placeKey = (place: PlaceResult) => `${place.provider}:${place.id}`;
const CATEGORIES: ExploreCategory[] = ['tourism', 'restaurant', 'cafe', 'accommodation'];

/**
 * Discover places for the trip on a map: catalogue suggestions in the visible frame, by kind,
 * with photo, suggested time and weather; one tap adds a suggestion to the route. The trip's own
 * stops stay on the map (numbered) so the ideas read in context.
 */
export function ExplorePage() {
  const { tripId = '' } = useParams();
  return <TripExplore key={tripId} tripId={tripId} />;
}

function TripExplore({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const [selection, setSelection] = useState<Selection>(null);
  const [category, setCategory] = useState<ExploreCategory>('tourism');
  const [view, setView] = useState<BBox | null>(null);
  const [applied, setApplied] = useState<Request | null>(null);
  const [draft, setDraft] = useState('');
  const [moved, setMoved] = useState(false);
  const categoryTimer = useRef<number | undefined>(undefined);
  const mapRegion = useRef<HTMLDivElement>(null);
  useEffect(() => () => window.clearTimeout(categoryTimer.current), []);

  const timeZone = trip.data?.timezone ?? 'Asia/Ho_Chi_Minh';
  const dates = trip.data ? tripDates(trip.data) : [];
  const stops = plan.data ? buildStops(plan.data, timeZone) : [];

  const area = searchFrame(view);
  const keyword = draft.trim();
  const edited = keyword !== (applied?.q ?? '');
  const canSearch = Boolean(area && keyword.length !== 1 && !plan.isError && !trip.isError);
  const sameFilter = Boolean(applied && applied.category === category && !edited);
  // Only an accepted request drives the query. Camera updates never re-key it.
  const ideas = useExplorePlaces(
    tripId,
    applied?.frame ?? null,
    applied?.category ?? category,
    Boolean(applied && !plan.isError && !trip.isError),
    applied?.q,
  );
  const page = sameFilter && !ideas.isError ? ideas.data : undefined;
  const locations = plan.data?.selected_locations ?? [];
  const isInTrip = (place: PlaceResult) => isSelectedPlace(locations, place);
  const current =
    area && page?.meta.status === 'SUCCESS'
      ? page.items.slice(0, EXPLORE_LIMIT).filter((place) =>
          // Selecting an item moves the camera to make room for its card. The accepted
          // search must stay in place until a user gesture changes the area.
          inFrame(moved ? area : (applied?.frame ?? area), place.coordinates),
        )
      : [];
  const ideaList = current.filter((place) => !isInTrip(place));
  const fresh =
    sameFilter &&
    !moved &&
    !ideas.isFetching &&
    !ideas.isError &&
    !ideas.isStale &&
    !page?.meta.stale;
  const searching = sameFilter && !moved && ideas.isFetching;

  function search(frame: BBox, group: ExploreCategory, q: string) {
    window.clearTimeout(categoryTimer.current);
    setMoved(false);
    setApplied({ frame, category: group, q });
    setSelection((old) => (old?.kind === 'stop' ? old : null));
  }

  function changeCategory(group: ExploreCategory) {
    if (group === category) return;
    window.clearTimeout(categoryTimer.current);
    if (ideas.isFetching) setApplied(null);
    setCategory(group);
    setSelection((old) => (old?.kind === 'stop' ? old : null));
    if (!area || edited) return;
    categoryTimer.current = window.setTimeout(() => search(area, group, keyword), 300);
  }

  function updateFrame(next: BBox, reason?: 'initial' | 'selection' | 'move') {
    const frame = searchFrame(next);
    setView(next);
    if (reason === 'initial') {
      if (frame && !applied && !keyword && stops.some((stop) => stop.coordinate))
        search(frame, category, '');
      return;
    }
    if (reason !== 'selection' && serializedFrame(frame) !== serializedFrame(searchFrame(view))) {
      window.clearTimeout(categoryTimer.current);
      // Detach from an unfinished request immediately, even if no new search is submitted.
      // Completed, intersecting results can still be inspected as previous suggestions.
      if (ideas.isFetching) setApplied(null);
      setMoved(true);
      if (!frame || (selectedPlace && !inFrame(frame, selectedPlace.coordinates)))
        setSelection((old) => (old?.kind === 'stop' ? old : null));
    }
  }

  const selectedStop =
    selection?.kind === 'stop'
      ? stops.find((stop) => stop.location.id === selection.id)
      : undefined;
  const selectedPlace =
    selection?.kind === 'place'
      ? current.find((place) => placeKey(place) === selection.id)
      : undefined;
  const canAdd = Boolean(
    fresh &&
    !trip.data?.archived_at &&
    plan.data?.permissions.can_edit &&
    plan.data.capabilities.locations_write,
  );

  if (plan.isError || trip.isError)
    return (
      <ErrorState
        className="m-5"
        error={plan.error ?? trip.error}
        onRetry={() => void (plan.isError ? plan.refetch() : trip.refetch())}
      />
    );

  return (
    <div className="flex h-full min-h-0 flex-col-reverse lg:flex-row">
      <aside className="min-h-0 min-w-0 shrink-0 overflow-x-hidden overflow-y-auto border-t border-border bg-surface lg:w-[23rem] lg:border-t-0 lg:border-r">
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
            className="grid grid-cols-2 gap-1.5 min-[380px]:flex min-[380px]:flex-wrap lg:grid"
          >
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={category === item}
                onClick={() => changeCategory(item)}
                className={cn(pill, 'justify-center px-3', pillState(category === item))}
              >
                {t(`tripMap.explore.categories.${item}`)}
              </button>
            ))}
          </div>
          <form
            role="search"
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!area || !canSearch || searching) return;
              search(area, category, keyword);
              if (
                sameFilter &&
                serializedFrame(area) === serializedFrame(applied?.frame ?? null) &&
                (ideas.isError ||
                  page?.meta.status === 'ERROR' ||
                  page?.meta.stale ||
                  ideas.isStale)
              )
                void ideas.refetch({ cancelRefetch: false });
            }}
          >
            <input
              type="search"
              className="h-10 w-full min-w-0 rounded-xl border border-input bg-surface px-3 text-sm"
              aria-label={t('tripMap.explore.keyword')}
              placeholder={t('tripMap.explore.keyword')}
              maxLength={200}
              value={draft}
              onChange={(event) => {
                window.clearTimeout(categoryTimer.current);
                if (ideas.isFetching) setApplied(null);
                setDraft(event.target.value);
                setSelection((old) => (old?.kind === 'stop' ? old : null));
              }}
            />
            {keyword.length === 1 && (
              <p className="text-xs text-muted-foreground">{t('tripMap.explore.minimum')}</p>
            )}
            <Button
              type="submit"
              size="sm"
              variant={moved || edited ? 'primary' : 'secondary'}
              disabled={!canSearch || searching}
            >
              <Search aria-hidden="true" />
              {t('tripMap.explore.submit')}
            </Button>
          </form>
        </div>

        <section aria-label={t('tripMap.explore.title')} className="p-3 sm:p-4">
          {plan.isPending || trip.isPending ? (
            <div className="grid gap-2" role="status" aria-label={t('common.loading')}>
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-14 rounded-xl" />
              ))}
            </div>
          ) : !area ? (
            <p className="px-2 py-4 text-sm text-muted-foreground">
              {t(view && tooWide(view) ? 'tripMap.explore.zoomIn' : 'tripMap.explore.noArea')}
            </p>
          ) : searching ? (
            <p
              role="status"
              className="flex items-center gap-2 px-2 py-4 text-sm text-muted-foreground"
            >
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {t('tripMap.explore.loading')}
            </p>
          ) : (
            <>
              {moved || !sameFilter ? (
                <p role="status" className="px-2 py-2 text-sm text-muted-foreground">
                  {t(ideaList.length ? 'tripMap.explore.previous' : 'tripMap.explore.ready')}
                </p>
              ) : (
                <>
                  <PlaceFeedback
                    error={ideas.error}
                    meta={page?.meta}
                    expired={ideas.isStale}
                    retry={() => void ideas.refetch({ cancelRefetch: false })}
                  />
                  {page && page.meta.status !== 'ERROR' && ideaList.length === 0 && (
                    <p className="px-2 py-4 text-sm text-muted-foreground">
                      {t(current.length ? 'tripMap.explore.allAdded' : 'tripMap.explore.empty')}
                    </p>
                  )}
                </>
              )}
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
                {ideaList.map((place) => (
                  <li key={placeKey(place)}>
                    <PlaceRow
                      active={selection?.kind === 'place' && selection.id === placeKey(place)}
                      onClick={() => {
                        setSelection({ kind: 'place', id: placeKey(place) });
                        mapRegion.current?.scrollIntoView?.({ block: 'nearest' });
                      }}
                      image={place.hero_image?.small_url}
                      title={place.name}
                      detail={[place.category_label, place.address, place.province_name]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </aside>

      <div
        ref={mapRegion}
        className="relative h-[55dvh] min-h-88 shrink-0 p-3 lg:h-auto lg:min-h-0 lg:min-w-0 lg:flex-1"
      >
        {plan.data && trip.data && (
          <TripMap
            className="h-full rounded-2xl border border-border"
            stops={stops}
            route={[]}
            showRoute={false}
            detailOpen={Boolean(selectedStop || selectedPlace)}
            activeId={selectedStop?.location.id ?? null}
            onSelect={(id) => setSelection({ kind: 'stop', id })}
            points={ideaList.map((place) => ({
              id: placeKey(place),
              name: place.name,
              coordinate: place.coordinates,
            }))}
            activePointId={selectedPlace ? placeKey(selectedPlace) : null}
            onSelectPoint={(id) => setSelection({ kind: 'place', id })}
            onViewChange={updateFrame}
          />
        )}
        {selectedStop && (
          <StopDetail
            key={selectedStop.location.id}
            tripId={tripId}
            stop={selectedStop}
            dates={dates}
            timeZone={timeZone}
            onClose={() => setSelection(null)}
          />
        )}
        {selectedPlace && (
          <PlaceIdea
            key={placeKey(selectedPlace)}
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
