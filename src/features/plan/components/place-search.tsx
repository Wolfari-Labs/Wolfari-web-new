import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Loader2, Plus, X } from 'lucide-react';
import { MapPin, Search } from '@/components/brand/icons';
import { retryAction, toast } from '@/components/ui/toaster';
import { errorMessageKey } from '@/components/ui/states';
import { foldText } from '@/features/trips/dashboard-model';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import type { PlaceResult } from '../plan-repository';
import { isVersionConflict, usePlaceSearch, useSelectPlace } from '../queries';

/** Wait this long after the last keystroke before searching. */
const TYPING_PAUSE_MS = 300;
const MIN_LENGTH = 2;

/**
 * "Add a destination": suggestions appear while typing (a short pause after the last key).
 * Arrow keys move through them, Enter adds the highlighted place, Escape clears.
 */
export function PlaceSearch({
  tripId,
  stops,
  className,
}: {
  tripId: string;
  stops: Stop[];
  className?: string;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const near = stops.at(-1)?.coordinate ?? null;
  const results = usePlaceSearch(tripId, query, near, { keepPrevious: true });
  const select = useSelectPlace(tripId);
  const [adding, setAdding] = useState<string | null>(null);
  const picked = new Set(stops.map((stop) => foldText(stop.location.name)));
  const typed = draft.trim();
  const open = typed.length >= MIN_LENGTH;
  const places = results.data ?? [];
  // Still typing, or the shown list belongs to an earlier query.
  const loading = open && (typed !== query || results.isFetching);

  useEffect(() => {
    const next = draft.trim();
    // Too short: nothing to search; the list stays closed because `open` is false.
    if (next.length < MIN_LENGTH) return;
    const timer = window.setTimeout(() => {
      setQuery(next);
      setHighlight(0);
    }, TYPING_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [draft]);

  function close() {
    setDraft('');
    setQuery('');
    setHighlight(0);
  }

  function add(place: PlaceResult) {
    if (picked.has(foldText(place.name)) || select.isPending) return;
    setAdding(place.id);
    select.mutate(place.selection_token, {
      onSuccess: () => {
        toast({ title: t('itinerary.search.added', { name: place.name }), tone: 'success' });
        close();
        input.current?.focus();
      },
      onError: (error) =>
        toast({
          title: t(isVersionConflict(error) ? 'itinerary.conflict' : errorMessageKey(error)),
          tone: 'error',
          // A changed plan needs a reload first; anything else can simply be sent again.
          action: isVersionConflict(error) ? undefined : retryAction(() => add(place)),
        }),
      onSettled: () => setAdding(null),
    });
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
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
            else if (event.key === 'ArrowDown' && places.length) {
              event.preventDefault();
              setHighlight((index) => (index + 1) % places.length);
            } else if (event.key === 'ArrowUp' && places.length) {
              event.preventDefault();
              setHighlight((index) => (index - 1 + places.length) % places.length);
            } else if (event.key === 'Enter' && active >= 0 && !loading) {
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
          {results.isError && !loading ? (
            <p className="px-2 py-4 text-sm text-danger">{t(errorMessageKey(results.error))}</p>
          ) : !places.length ? (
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
              className={cn('grid gap-1 pt-2 transition-opacity', loading && 'opacity-60')}
            >
              {places.map((place, index) => {
                const already = picked.has(foldText(place.name));
                const image = place.hero_image?.small_url;
                return (
                  // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- Keys are handled by the combobox input (arrows + Enter), as the ARIA combobox pattern expects.
                  <li
                    key={place.id}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    aria-disabled={already}
                    aria-label={
                      already
                        ? `${place.name} · ${t('itinerary.search.picked')}`
                        : t('itinerary.search.add', { name: place.name })
                    }
                    onMouseEnter={() => setHighlight(index)}
                    // Keep focus in the input so typing can continue after a click.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => add(place)}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-xl p-2',
                      index === active && 'bg-surface-muted',
                      already && 'cursor-default',
                    )}
                  >
                    {image ? (
                      <img
                        src={image}
                        alt=""
                        loading="lazy"
                        className="size-12 shrink-0 rounded-[10px] bg-surface-muted object-cover"
                      />
                    ) : (
                      <span className="grid size-12 shrink-0 place-items-center rounded-[10px] bg-primary-soft text-primary">
                        <MapPin className="size-5" aria-hidden="true" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">
                        <Highlight text={place.name} query={query} />
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[place.category_label, place.province_name ?? place.address]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold transition-colors',
                        already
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
                      {already ? t('itinerary.search.picked') : t('itinerary.search.addShort')}
                    </span>
                  </li>
                );
              })}
            </ul>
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
