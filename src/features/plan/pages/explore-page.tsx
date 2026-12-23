import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPinned,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/states';
import { Search } from '@/components/brand/icons';
import { PlaceFeedback } from '../components/place-feedback';
import { useTrip } from '@/features/trips/queries';
import { cn } from '@/lib/utils';
import { PlaceIdea, PlaceRow, StopDetail } from '../components/place-detail';
import { TripMap } from '../components/trip-map';
import { useMapFullscreen } from '../components/use-map-fullscreen';
import { buildStops, tripDates } from '../itinerary-model';
import { inFrame, pill, pillState, searchFrame, tooWide } from '../map-model';
import {
  EXPLORE_LIMIT,
  isSelectedPlace,
  serializedFrame,
  type BBox,
  type Coordinate,
  type ExploreCategory,
  type PlacePage,
  type PlaceResult,
} from '../plan-repository';
import { planKeys, useExplorePlaces, usePlan, useRestartPlaceSearch } from '../queries';

type Selection = { kind: 'stop'; id: string } | { kind: 'place'; place: PlaceResult } | null;
type Request = {
  frame: BBox | null;
  near?: Coordinate;
  anchor?: string;
  category: ExploreCategory;
  q: string;
  cursors: string[];
  exclude: string[];
};
const placeKey = (place: PlaceResult) => `${place.provider}:${place.id}`;
const CATEGORIES: ExploreCategory[] = ['tourism', 'restaurant', 'cafe', 'accommodation'];
const levels = ['peek', 'half', 'full'] as const;
type Level = (typeof levels)[number];

export function ExplorePage() {
  const { tripId = '' } = useParams();
  return <TripExplore key={tripId} tripId={tripId} />;
}

function TripExplore({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const { region: mapRegion, fullscreen, toggle: toggleFullscreen } = useMapFullscreen();
  // The trip header, navigation and optional notices have different heights on phones.
  // Keep the handle inside the viewport even when the sheet is at its lowest level.
  useLayoutEffect(() => {
    const node = mapRegion.current;
    if (!node || fullscreen) return;
    function measure() {
      if (!node) return;
      const top = Math.max(0, Math.ceil(node.getBoundingClientRect().top + window.scrollY));
      node.style.setProperty('--explore-top', top + 'px');
    }
    function settled(event: AnimationEvent) {
      if (event.target instanceof HTMLElement && event.target.contains(node)) measure();
    }
    measure();
    window.addEventListener('resize', measure);
    document.addEventListener('animationend', settled);
    return () => {
      window.removeEventListener('resize', measure);
      document.removeEventListener('animationend', settled);
    };
  }, [fullscreen, mapRegion]);
  const [collapsed, setCollapsed] = useState(false);
  const [level, setLevel] = useState<Level>('half');
  const drag = useRef<number | null>(null);
  const list = useRef<HTMLElement>(null);
  const opener = useRef<{ button: HTMLElement | null; level: Level } | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [category, setCategory] = useState<ExploreCategory>('tourism');
  const [view, setView] = useState<BBox | null>(null);
  const [applied, setApplied] = useState<Request | null>(null);
  const [draft, setDraft] = useState('');
  const [moved, setMoved] = useState(false);
  const categoryTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(categoryTimer.current), []);
  const timeZone = trip.data?.timezone ?? 'Asia/Ho_Chi_Minh';
  const dates = trip.data ? tripDates(trip.data) : [];
  const stops = plan.data ? buildStops(plan.data, timeZone) : [];
  const anchor = stops.findLast((stop) => stop.coordinate);
  const keyword = draft.normalize('NFKC').trim();
  const named = [...keyword].length >= 2;
  const area = searchFrame(view, named);
  const edited = keyword !== (applied?.q ?? '');
  const sameFilter = Boolean(applied && applied.category === category && !edited);
  const ideas = useExplorePlaces(
    tripId,
    applied?.frame ?? null,
    applied?.category ?? category,
    Boolean(applied && !plan.isError && !trip.isError),
    applied?.q,
    applied?.cursors.at(-1),
    applied?.exclude,
    applied?.near,
  );
  const page = sameFilter && !ideas.isError ? ideas.data : undefined;
  const locations = plan.data?.selected_locations ?? [];
  const isInTrip = (place: PlaceResult) => isSelectedPlace(locations, place);
  const current =
    page?.meta.status === 'SUCCESS'
      ? page.items.slice(0, EXPLORE_LIMIT).filter((place) => {
          if (!applied?.frame) return true;
          const frame = moved ? area : applied.frame;
          return Boolean(frame && inFrame(frame, place.coordinates));
        })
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
  const canSearch = Boolean(plan.data && trip.data && !searching && keyword.length <= 200);
  const canBrowse = canSearch && Boolean(area) && (!keyword || named);
  const selectedStop =
    selection?.kind === 'stop'
      ? stops.find((stop) => stop.location.id === selection.id)
      : undefined;
  const selectedPlace = selection?.kind === 'place' ? selection.place : undefined;
  const canAdd = Boolean(
    trip.data &&
    !trip.data.archived_at &&
    plan.data?.permissions.can_edit &&
    plan.data.capabilities.locations_write,
  );
  const canPage = Boolean(applied && sameFilter && !moved && !ideas.isFetching);
  const shownPage = applied?.cursors.length ?? 0;
  const hasNext = page?.meta.nextCursor && !applied?.cursors.includes(page.meta.nextCursor);
  const showDetail = Boolean(selectedPlace || selectedStop);

  function choose(next: Selection) {
    setSelection(next);
    if (next) {
      if (!selection)
        opener.current = {
          button: document.activeElement instanceof HTMLElement ? document.activeElement : null,
          level,
        };
      setLevel('peek');
    } else if (opener.current) {
      const previous = opener.current;
      opener.current = null;
      setLevel(previous.level);
      window.requestAnimationFrame(() => {
        const target = previous.button;
        if (
          target &&
          target !== document.body &&
          target.isConnected &&
          target.getClientRects().length
        )
          target.focus({ preventScroll: true });
        else
          mapRegion.current
            ?.querySelector<HTMLButtonElement>('button:not([disabled])')
            ?.focus({ preventScroll: true });
      });
    }
  }
  function resetList() {
    if (list.current) list.current.scrollTop = 0;
    setCollapsed(false);
    setLevel('half');
  }
  function search(frame: BBox | null, group: ExploreCategory, q: string, nationwide = false) {
    if (!q && !frame) return;
    window.clearTimeout(categoryTimer.current);
    const near = !frame && !nationwide ? anchor?.coordinate : undefined;
    const exclude = [
      ...new Set(
        locations.flatMap(({ provider, provider_place_id: id }) =>
          provider === 'WOLFARI' && id && /^[A-Za-z0-9][\w.:-]{0,119}$/.test(id) ? [id] : [],
        ),
      ),
    ].slice(0, 100);
    if (
      sameFilter &&
      applied &&
      !applied.cursors.length &&
      !moved &&
      serializedFrame(frame, Boolean(q)) === serializedFrame(applied.frame, Boolean(q)) &&
      near?.latitude === applied.near?.latitude &&
      near?.longitude === applied.near?.longitude &&
      (ideas.isError || page?.meta.status === 'ERROR' || page?.meta.stale || ideas.isStale)
    )
      void ideas.refetch({ cancelRefetch: false });
    setMoved(false);
    setApplied({
      frame,
      category: group,
      q,
      cursors: [],
      exclude,
      ...(near ? { near, anchor: anchor?.location.name } : {}),
    });
    setSelection((old) => (old?.kind === 'stop' ? old : null));
    resetList();
  }
  function movePage(cursors: string[]) {
    if (!applied || !canPage) return;
    setSelection(null);
    setApplied({ ...applied, cursors });
    if (list.current) list.current.scrollTop = 0;
  }
  useRestartPlaceSearch(
    ideas.error,
    applied && sameFilter && !moved && applied.cursors.length
      ? planKeys.explore(
          tripId,
          applied.category,
          serializedFrame(applied.frame, Boolean(applied.q)),
          applied.q,
          undefined,
          applied.exclude,
          applied.near,
        )
      : null,
    () => movePage([]),
  );
  function changeCategory(group: ExploreCategory) {
    if (group === category) return;
    window.clearTimeout(categoryTimer.current);
    if (ideas.isFetching) setApplied(null);
    setCategory(group);
    setSelection((old) => (old?.kind === 'stop' ? old : null));
    if (edited || (!area && !named)) return;
    const frame = applied?.frame === null && named ? null : area;
    if (applied?.frame && !frame) return;
    categoryTimer.current = window.setTimeout(
      () => search(frame, group, keyword, Boolean(named && !applied?.frame && !applied?.near)),
      300,
    );
  }
  function changeText(value: string) {
    window.clearTimeout(categoryTimer.current);
    if (ideas.isFetching) setApplied(null);
    if (!draft.trim() && value.trim()) setCategory('all');
    if (!value.trim() && category === 'all') setCategory('tourism');
    setDraft(value);
    setSelection((old) => (old?.kind === 'stop' ? old : null));
  }
  function updateFrame(next: BBox, reason?: 'initial' | 'selection' | 'move') {
    const frame = searchFrame(next, named);
    setView(next);
    if (reason === 'initial') {
      if (frame && !applied && !keyword && anchor) search(frame, category, '');
      return;
    }
    if (reason !== 'selection' && serializedFrame(frame, named) !== serializedFrame(area, named)) {
      window.clearTimeout(categoryTimer.current);
      // Name search uses the accepted trip anchor, never the current camera.
      if (applied?.frame === null) return;
      if (ideas.isFetching) setApplied(null);
      setMoved(true);
    }
  }
  function followSuggestion(s: NonNullable<PlacePage['meta']['suggestions']>[number]) {
    if (!applied) return;
    const group = s.category_group;
    if (s.reason === 'OTHER_GROUP' && CATEGORIES.some((c) => c === group)) {
      setCategory(group as ExploreCategory);
      search(applied.frame, group as ExploreCategory, keyword, !applied.near);
    } else if (s.reason === 'SIMILAR_NAME' && s.name) {
      setDraft(s.name);
      search(applied.frame, category, s.name, !applied.near);
    } else if (s.reason === 'OTHER_AREA') {
      search(null, category, keyword, true);
    }
  }
  if (plan.isError || trip.isError)
    return (
      <ErrorState
        className="m-5"
        error={plan.error ?? trip.error}
        onRetry={() => void (plan.isError ? plan.refetch() : trip.refetch())}
      />
    );

  const scope = applied?.frame
    ? t('tripMap.explore.inFrame')
    : applied?.anchor && !page?.meta.widened && page?.meta.area !== 'NATIONWIDE'
      ? t('tripMap.explore.around', { name: applied.anchor })
      : t('tripMap.explore.country');
  const toggleList = () => setCollapsed((old) => !old);
  const step = (delta: number) => {
    setLevel((old) => levels[levels.indexOf(old) + delta] ?? old);
    if (delta > 0 && showDetail) setSelection(null);
  };

  return (
    <div
      ref={mapRegion}
      className={cn(
        'isolate grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background',
        'h-[max(25rem,calc(100dvh-var(--explore-top,8rem)))] lg:h-full lg:grid-rows-[auto_minmax(0,1fr)]',
        collapsed ? 'lg:grid-cols-[0_minmax(0,1fr)]' : 'lg:grid-cols-[23rem_minmax(0,1fr)]',
        fullscreen && 'fixed inset-0 z-40 h-dvh lg:h-dvh',
        !fullscreen && 'relative',
      )}
    >
      <div
        className={cn(
          'min-w-0 border-b border-border bg-surface px-3 py-2.5 lg:col-start-1 lg:row-start-1 lg:border-r lg:p-4',
          collapsed && 'lg:hidden',
        )}
      >
        <h2 className="mb-2.5 hidden text-lg font-extrabold tracking-[-0.02em] text-ink lg:block">
          {t('tripMap.explore.heading')}
        </h2>
        <form
          role="search"
          className="grid grid-cols-[minmax(0,1fr)] gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (window.matchMedia?.('(max-width: 63.99rem)').matches)
              event.currentTarget.querySelector('input')?.blur();
            if (named && canSearch) search(null, category, keyword);
            else if (canBrowse && area) search(area, category, '');
          }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-input bg-surface px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
              <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <input
                type="search"
                className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none lg:text-sm [&::-webkit-search-cancel-button]:hidden"
                aria-label={t('tripMap.explore.keyword')}
                placeholder={t('tripMap.explore.placeholder')}
                maxLength={200}
                value={draft}
                onChange={(event) => changeText(event.target.value)}
              />
              {draft && (
                <button
                  type="button"
                  className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted"
                  onClick={() => changeText('')}
                  aria-label={t('tripMap.explore.clear')}
                >
                  <X className="size-4" aria-hidden />
                </button>
              )}
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-10 px-3"
              disabled={named ? !canSearch : !canBrowse}
            >
              {named ? t('tripMap.explore.findName') : t('tripMap.explore.submit')}
            </Button>
          </div>
          {keyword && !named && (
            <p className="text-xs text-muted-foreground">{t('tripMap.explore.minimum')}</p>
          )}
          <div
            role="group"
            aria-label={t('tripMap.explore.categoryLabel')}
            className="flex min-w-0 gap-1.5 overflow-x-auto pb-0.5 lg:flex-wrap"
          >
            {(keyword ? (['all', ...CATEGORIES] as ExploreCategory[]) : CATEGORIES).map((item) => (
              <button
                type="button"
                key={item}
                aria-pressed={category === item}
                onClick={() => changeCategory(item)}
                className={cn(
                  pill,
                  'h-8 justify-center px-3 text-xs',
                  pillState(category === item),
                )}
              >
                {t(`tripMap.explore.categories.${item}`)}
              </button>
            ))}
          </div>
          {named && (
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span
                className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
                title={
                  anchor ? t('tripMap.explore.priority', { name: anchor.location.name }) : undefined
                }
              >
                {anchor
                  ? t('tripMap.explore.priority', { name: anchor.location.name })
                  : t('tripMap.explore.country')}
              </span>
              <Button
                size="sm"
                variant="link"
                className="min-h-7 px-1 text-xs"
                disabled={!canBrowse}
                onClick={() => area && search(area, category, keyword)}
              >
                <MapPinned aria-hidden />
                {t('tripMap.explore.submit')}
              </Button>
            </div>
          )}
        </form>
      </div>
      <div
        className={cn(
          'relative col-start-1 row-start-2 min-h-0 min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:p-3',
          level === 'half' ? 'h-[max(58%,calc(100%-14rem))]' : 'mb-12',
          'lg:mb-0 lg:h-auto',
        )}
      >
        {plan.data && trip.data && (
          <TripMap
            fullscreen={fullscreen}
            onToggleFullscreen={toggleFullscreen}
            className="h-full lg:rounded-2xl lg:border lg:border-border"
            stops={stops}
            route={[]}
            showRoute={false}
            detailOpen={showDetail}
            activeId={selectedStop?.location.id ?? null}
            onSelect={(id) => choose({ kind: 'stop', id })}
            points={ideaList.map((place) => ({
              id: placeKey(place),
              name: place.name,
              coordinate: place.coordinates,
            }))}
            activePointId={selectedPlace ? placeKey(selectedPlace) : null}
            onSelectPoint={(id) => {
              const place = ideaList.find((item) => placeKey(item) === id);
              if (place) choose({ kind: 'place', place });
            }}
            onViewChange={updateFrame}
          />
        )}
        <Button
          size="icon"
          variant="outline"
          aria-label={t(collapsed ? 'tripMap.explore.openList' : 'tripMap.explore.collapseList')}
          aria-expanded={!collapsed}
          title={t(collapsed ? 'tripMap.explore.openList' : 'tripMap.explore.collapseList')}
          className="absolute top-6 left-6 hidden size-10 rounded-xl shadow-sm lg:inline-flex"
          onClick={toggleList}
        >
          {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
        </Button>
        {selectedStop && (
          <StopDetail
            key={selectedStop.location.id}
            tripId={tripId}
            stop={selectedStop}
            dates={dates}
            timeZone={timeZone}
            onClose={() => choose(null)}
          />
        )}
        {selectedPlace && (
          <PlaceIdea
            key={placeKey(selectedPlace)}
            tripId={tripId}
            place={selectedPlace}
            canAdd={canAdd}
            needsRefresh={!fresh}
            added={isInTrip(selectedPlace)}
            dates={dates}
            timeZone={timeZone}
            onClose={() => choose(null)}
          />
        )}
      </div>
      <aside
        className={cn(
          'z-10 col-start-1 row-start-2 flex min-h-0 min-w-0 flex-col self-end border-border bg-surface max-lg:relative max-lg:rounded-t-2xl max-lg:border-t max-lg:shadow-[0_-4px_18px_rgb(0_0_0/0.08)] lg:z-auto lg:h-full lg:self-stretch lg:border-r',
          level === 'peek' ? 'h-12' : level === 'half' ? 'h-[min(42%,14rem)]' : 'h-[88%]',
          collapsed && 'lg:hidden',
        )}
      >
        <div
          className="flex h-12 shrink-0 cursor-grab touch-none items-center justify-between gap-2 border-b border-border px-3 select-none active:cursor-grabbing lg:hidden"
          onPointerDown={(event) => {
            if (event.button !== 0 || (event.target as Element).closest('button')) return;
            event.preventDefault();
            drag.current = event.clientY;
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onPointerUp={(event) => {
            if (drag.current === null) return;
            const dy = event.clientY - drag.current;
            drag.current = null;
            if (Math.abs(dy) > 22) step(dy < 0 ? 1 : -1);
          }}
        >
          <span className="inline-flex min-w-0 flex-1 items-center gap-2 truncate text-sm font-bold text-ink">
            <span aria-hidden className="h-1 w-8 shrink-0 rounded-full bg-muted-foreground/35" />
            {t('tripMap.explore.results', { count: ideaList.length })}
          </span>
          <Button
            size="icon"
            variant="ghost"
            className="size-9"
            disabled={level === 'full'}
            aria-label={t('tripMap.explore.expand')}
            onClick={() => step(1)}
          >
            <ChevronUp aria-hidden />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-9"
            disabled={level === 'peek'}
            aria-label={t('tripMap.explore.shrink')}
            onClick={() => step(-1)}
          >
            <ChevronDown aria-hidden />
          </Button>
        </div>
        <section
          ref={list}
          aria-label={t('tripMap.explore.title')}
          className={cn(
            'min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3',
            level === 'peek' && 'max-lg:hidden',
          )}
        >
          {plan.isPending || trip.isPending ? (
            <div className="grid gap-2" role="status" aria-label={t('common.loading')}>
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-14 rounded-xl" />
              ))}
            </div>
          ) : searching ? (
            <p
              role="status"
              className="flex items-center gap-2 px-2 py-4 text-sm text-muted-foreground"
            >
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {t('tripMap.explore.loading')}
            </p>
          ) : (
            <>
              {!area && !named ? (
                <p className="px-2 py-3 text-sm text-muted-foreground">
                  {t(view && tooWide(view) ? 'tripMap.explore.zoomIn' : 'tripMap.explore.noArea')}
                </p>
              ) : moved || !sameFilter ? (
                <p role="status" className="px-2 py-2 text-sm text-muted-foreground">
                  {t(
                    named
                      ? 'tripMap.explore.namePrompt'
                      : ideaList.length
                        ? 'tripMap.explore.previous'
                        : 'tripMap.explore.ready',
                  )}
                </p>
              ) : (
                <>
                  <div className="mb-1 flex items-center justify-between gap-2 px-2 text-xs font-semibold text-muted-foreground">
                    <span className="min-w-0 truncate" title={scope}>
                      {scope}
                    </span>
                    {page && (
                      <span className="hidden shrink-0 lg:inline">
                        {t('tripMap.explore.results', { count: ideaList.length })}
                      </span>
                    )}
                  </div>
                  <PlaceFeedback
                    error={ideas.error}
                    meta={page?.meta}
                    expired={ideas.isStale}
                    retry={() => void ideas.refetch({ cancelRefetch: false })}
                    onSuggestion={followSuggestion}
                  />
                  {page && page.meta.status !== 'ERROR' && !ideaList.length && (
                    <p className="px-2 py-3 text-sm text-muted-foreground">
                      {t(
                        hasNext
                          ? 'tripMap.explore.moreAvailable'
                          : current.length
                            ? 'tripMap.explore.allAdded'
                            : 'tripMap.explore.empty',
                      )}
                    </p>
                  )}
                  {named &&
                    applied?.near &&
                    !page?.meta.widened &&
                    page?.meta.area !== 'NATIONWIDE' && (
                      <Button
                        size="sm"
                        variant="link"
                        className="mb-1 px-2 text-xs"
                        onClick={() => search(null, category, keyword, true)}
                      >
                        {t('tripMap.explore.searchCountry')}
                      </Button>
                    )}
                </>
              )}
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
                {ideaList.map((place) => (
                  <li key={placeKey(place)}>
                    <PlaceRow
                      active={Boolean(selectedPlace && placeKey(selectedPlace) === placeKey(place))}
                      onClick={() => choose({ kind: 'place', place })}
                      image={place.hero_image?.small_url}
                      title={place.name}
                      detail={[place.category_label, place.address, place.province_name]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  </li>
                ))}
              </ul>
              {canPage && applied && (shownPage > 0 || hasNext) && (
                <div className="mt-3 flex flex-wrap justify-between gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!shownPage}
                    onClick={() => movePage(applied.cursors.slice(0, -1))}
                  >
                    {t('tripMap.explore.previousPage')}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!fresh || !hasNext}
                    onClick={() =>
                      page?.meta.nextCursor && movePage([...applied.cursors, page.meta.nextCursor])
                    }
                  >
                    {t('tripMap.explore.nextPage')}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      </aside>
    </div>
  );
}
