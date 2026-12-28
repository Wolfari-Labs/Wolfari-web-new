import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Loader2, Plus, X } from 'lucide-react';
import { Search } from '@/components/brand/icons';
import { toast } from '@/components/ui/toaster';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { foldText } from '@/features/trips/dashboard-model';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import { isSelectedPlace, type PlaceResult } from '../plan-repository';
import { PlaceFeedback } from './place-feedback';
import { PlaceThumbnail } from './place-detail';
import {
  isVersionConflict,
  planKeys,
  usePlaceSearch,
  useSelectPlace,
  useRestartPlaceSearch,
} from '../queries';

/** Wait this long after the last keystroke before searching. */
const TYPING_PAUSE_MS = 300;
const MIN_LENGTH = 2;

/**
 * "Add a destination": suggestions appear while typing (a short pause after the last key).
 * Arrow keys move through them, Enter adds the highlighted place, Escape clears.
 */
interface PlaceSearchProps {
  tripId: string;
  stops: Stop[];
  className?: string;
  focusOnOpen?: boolean;
  /** Takes the place once it is in the trip, so one that already is can be picked too. */
  onPick?: (place: PlaceResult) => void;
}

export function PlaceSearch(props: PlaceSearchProps) {
  return <TripPlaceSearch key={props.tripId} {...props} />;
}

function TripPlaceSearch({ tripId, stops, className, focusOnOpen, onPick }: PlaceSearchProps) {
  const { t } = useTranslation();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const anchor = stops.findLast((stop) => stop.coordinate);
  const [nationwide, setNationwide] = useState(true);
  const near = nationwide ? null : (anchor?.coordinate ?? null);
  const centre = near ? near.latitude + ',' + near.longitude : '';
  const [pagination, setPagination] = useState<{ centre: string; cursors: string[] }>();
  const cursors = pagination?.centre === centre ? pagination.cursors : [];
  function movePage(next: string[]) {
    setPagination({ centre, cursors: next });
    setHighlight(0);
    input.current?.focus();
  }
  function toggleArea() {
    setNationwide(!nationwide);
    setPagination(undefined);
    setHighlight(0);
    input.current?.focus();
  }
  const select = useSelectPlace(tripId);
  const [adding, setAdding] = useState<string | null>(null);
  const writing = useRef(false);
  const locations = stops.map((stop) => stop.location);
  const typed = draft.trim();
  const open = typed.length >= MIN_LENGTH;
  const accepted = open && typed === query;
  const results = usePlaceSearch(tripId, accepted && !adding ? query : '', near, {
    cursor: cursors.at(-1),
  });
  const nextCursor = results.meta?.nextCursor;
  const nearby = Boolean(near && !results.meta?.widened && results.meta?.area !== 'NATIONWIDE');
  useRestartPlaceSearch(
    results.error,
    accepted && cursors.length ? planKeys.search(tripId, query, near) : null,
    () => movePage([]),
  );
  const needsSubmit = typed.length === MIN_LENGTH && !accepted;
  const loading = open && !needsSubmit && (!accepted || results.isFetching || Boolean(adding));
  const places =
    accepted && !results.isError && !results.isPlaceholderData && results.meta?.status === 'SUCCESS'
      ? (results.data ?? [])
      : [];
  const selectable = !loading && !results.isStale && !results.meta?.stale && !select.isPending;

  useEffect(() => {
    const next = draft.trim();
    // A two-character term requires an explicit Enter or tap. Longer terms use typeahead.
    if (next.length <= MIN_LENGTH || next === query) return;
    const timer = window.setTimeout(() => {
      setQuery(next);
      setHighlight(0);
    }, TYPING_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, query]);

  function changeText(text: string) {
    setDraft(text);
    setNationwide(true);
    setPagination(undefined);
    setQuery('');
    setHighlight(0);
  }

  function close() {
    changeText('');
  }

  function add(place: PlaceResult) {
    if (!selectable || writing.current || !places.includes(place)) return;
    if (isSelectedPlace(locations, place)) return onPick?.(place);
    writing.current = true;
    setAdding(place.id);
    select.mutate(place.selection_token, {
      onSuccess: () => {
        toast({ title: t('itinerary.search.added', { name: place.name }), tone: 'success' });
        close();
        if (onPick) onPick(place);
        else input.current?.focus();
      },
      onError: (error) =>
        toast({
          title: t(isVersionConflict(error) ? 'itinerary.conflict' : errorMessageKey(error)),
          tone: 'error',
          // Retrying from the current list rechecks the current term, location and permissions.
        }),
      onSettled: () => {
        writing.current = false;
        setAdding(null);
      },
    });
  }

  useEffect(() => {
    // On a phone the keyboard would cover the map around the box.
    if (focusOnOpen && !window.matchMedia?.('(pointer: coarse)').matches) input.current?.focus();
  }, [focusOnOpen]);
  /** Moves through the results with the arrow keys, also when they scroll. */
  function step(by: number) {
    const next = (active + by + places.length) % places.length;
    setHighlight(next);
    document.getElementById(optionId(next))?.scrollIntoView?.({ block: 'nearest' });
  }

  const active = open && places.length ? Math.min(highlight, places.length - 1) : -1;
  const optionId = (index: number) => `${listId}-${index}`;

  return (
    <div className={cn('relative', className)}>
      <div role="search" className="flex items-center gap-3 px-5 py-4">
        {loading ? (
          <Loader2
            className="size-[18px] shrink-0 animate-spin text-muted-foreground"
            aria-hidden="true"
          />
        ) : needsSubmit ? (
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"
            aria-label={t('itinerary.search.submit')}
            onClick={() => {
              setQuery(typed);
              input.current?.focus();
            }}
          >
            <Search className="size-[18px]" aria-hidden="true" />
          </button>
        ) : (
          <Search className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <input
          ref={input}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          value={draft}
          disabled={Boolean(adding)}
          maxLength={200}
          onChange={(event) => changeText(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape') close();
            else if (event.key === 'Enter' && open && !accepted) {
              event.preventDefault();
              setQuery(typed);
            } else if (event.key === 'ArrowDown' && places.length) {
              event.preventDefault();
              step(1);
            } else if (event.key === 'ArrowUp' && places.length) {
              event.preventDefault();
              step(-1);
            } else if (event.key === 'Enter' && active >= 0 && selectable) {
              event.preventDefault();
              const place = places[active];
              if (place) add(place);
            }
          }}
          aria-label={t('itinerary.search.label')}
          placeholder={t('itinerary.search.placeholder')}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-ink placeholder:text-muted-foreground focus:outline-none"
        />
        {draft && (
          <button
            type="button"
            onClick={() => {
              close();
              input.current?.focus();
            }}
            aria-label={t('common.close')}
            className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {open && (
        <div className="border-t border-border px-3 pb-3">
          {accepted && !loading && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-1 px-2 pt-2 text-xs text-muted-foreground">
                <span
                  className="min-w-0 flex-1 truncate"
                  title={nearby && anchor ? anchor.location.name : undefined}
                >
                  {nearby && anchor
                    ? t('tripMap.explore.around', { name: anchor.location.name })
                    : t('tripMap.explore.country')}
                </span>
                {anchor && (
                  <Button
                    variant="link"
                    size="sm"
                    className="min-h-7 max-w-full px-0 text-xs"
                    onClick={toggleArea}
                  >
                    <span className="truncate">
                      {near
                        ? t('tripMap.explore.searchCountry')
                        : t('tripMap.explore.priority', { name: anchor.location.name })}
                    </span>
                  </Button>
                )}
              </div>
              <PlaceFeedback
                error={results.error}
                meta={results.meta}
                expired={results.isStale}
                retry={() => void results.refetch({ cancelRefetch: false })}
              />
            </>
          )}
          {needsSubmit ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">
              {t('itinerary.search.confirmShort')}
            </p>
          ) : results.isError || results.meta?.status === 'ERROR' ? null : !places.length ? (
            <p className="flex items-center gap-2 px-2 py-4 text-sm text-muted-foreground">
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  {t('itinerary.search.searching')}
                </>
              ) : (
                t('itinerary.search.empty', { query })
              )}
            </p>
          ) : (
            <ul
              id={listId}
              role="listbox"
              aria-label={t('itinerary.search.results')}
              aria-busy={loading}
              className={cn(
                'grid grid-cols-1 gap-1 pt-2 transition-opacity',
                loading && 'opacity-60',
              )}
            >
              {places.map((place, index) => {
                const already = isSelectedPlace(locations, place);
                const usable = !already || Boolean(onPick);
                const image = place.hero_image?.small_url;
                return (
                  // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- Keys are handled by the combobox input (arrows + Enter), as the ARIA combobox pattern expects.
                  <li
                    key={`${place.provider}:${place.id}`}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    title={[place.name, place.province_name, place.address]
                      .filter(Boolean)
                      .join(' · ')}
                    aria-disabled={!usable || !selectable}
                    aria-label={
                      already
                        ? `${place.name} · ${t(onPick ? 'itinerary.search.use' : 'itinerary.search.picked')}`
                        : t('itinerary.search.add', { name: place.name })
                    }
                    aria-describedby={`${optionId(index)}-address`}
                    onMouseEnter={() => setHighlight(index)}
                    // Keep focus in the input so typing can continue after a click.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => add(place)}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-xl p-2',
                      index === active && 'bg-surface-muted',
                      !usable && 'cursor-default',
                    )}
                  >
                    <PlaceThumbnail image={image} large />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">
                        <Highlight text={place.name} query={query} />
                      </span>
                      <span
                        id={`${optionId(index)}-address`}
                        className="block truncate text-xs text-muted-foreground"
                      >
                        {[place.province_name, place.category_label, place.address]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold transition-colors',
                        !usable
                          ? 'text-muted-foreground'
                          : index === active
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-primary-soft text-primary-soft-foreground',
                      )}
                    >
                      {adding === place.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : already ? (
                        <Check className="size-3.5" />
                      ) : (
                        <Plus className="size-3.5" />
                      )}
                      {!already
                        ? t('itinerary.search.addShort')
                        : t(onPick ? 'itinerary.search.use' : 'itinerary.search.picked')}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {accepted && !loading && (cursors.length > 0 || nextCursor) && (
            <div className="mt-2 flex flex-wrap justify-between gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!cursors.length}
                onClick={() => movePage(cursors.slice(0, -1))}
              >
                {t('tripMap.explore.previousPage')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!selectable || !nextCursor || cursors.includes(nextCursor)}
                onClick={() => nextCursor && movePage([...cursors, nextCursor])}
              >
                {t('tripMap.explore.nextPage')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Bold the typed words inside a result name, matching without accents ("cau rong" → Cầu Rồng). */
function Highlight({ text, query }: { text: string; query: string }) {
  const folded = foldText(text);
  const needle = foldText(query.trim());
  // foldText keeps one character per character, so positions carry over to the original text.
  const at = needle && folded.length === text.length ? folded.indexOf(needle) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent text-primary">{text.slice(at, at + needle.length)}</mark>
      {text.slice(at + needle.length)}
    </>
  );
}
