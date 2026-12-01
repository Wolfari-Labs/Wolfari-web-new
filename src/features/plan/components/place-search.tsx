import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Loader2, MapPin, Plus, Search, X } from 'lucide-react';
import { toast } from '@/components/ui/toaster';
import { errorMessageKey } from '@/components/ui/states';
import { foldText } from '@/features/trips/dashboard-model';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import { isVersionConflict, usePlaceSearch, useSelectPlace } from '../queries';

/** "Add a destination": an explicit search (Enter), then pick a result to add it to the route. */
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
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const near = stops.at(-1)?.coordinate ?? null;
  const results = usePlaceSearch(tripId, query, near);
  const select = useSelectPlace(tripId);
  const [adding, setAdding] = useState<string | null>(null);
  const picked = new Set(stops.map((stop) => foldText(stop.location.name)));
  const open = query.trim().length >= 2;

  function close() {
    setDraft('');
    setQuery('');
  }

  return (
    <div className={cn('relative', className)}>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(draft.trim());
        }}
        className="flex items-center gap-3 px-5 py-4"
      >
        <Search className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && close()}
          aria-label={t('itinerary.search.label')}
          placeholder={t('itinerary.search.placeholder')}
          className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-ink placeholder:text-muted-foreground focus:outline-none"
        />
        {draft && (
          <button
            type="button"
            onClick={close}
            aria-label={t('common.close')}
            className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
        <button
          type="submit"
          disabled={draft.trim().length < 2}
          className="h-8 rounded-full bg-primary px-3.5 text-xs font-bold text-primary-foreground transition-opacity disabled:opacity-40"
        >
          {t('itinerary.search.submit')}
        </button>
      </form>
      {open && (
        <div className="border-t border-border px-3 pb-3">
          {results.isFetching ? (
            <p className="flex items-center gap-2 px-2 py-4 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {t('itinerary.search.searching')}
            </p>
          ) : results.isError ? (
            <p className="px-2 py-4 text-sm text-danger">{t(errorMessageKey(results.error))}</p>
          ) : !results.data?.length ? (
            <p className="px-2 py-4 text-sm text-muted-foreground">
              {t('itinerary.search.empty', { query })}
            </p>
          ) : (
            <ul aria-label={t('itinerary.search.results')} className="grid gap-1 pt-2">
              {results.data.map((place) => {
                const already = picked.has(foldText(place.name));
                const image = place.hero_image?.thumbnail_url;
                return (
                  <li
                    key={place.id}
                    className="flex items-center gap-3 rounded-xl p-2 hover:bg-surface-muted"
                  >
                    {image ? (
                      <img
                        src={image}
                        alt=""
                        className="size-12 shrink-0 rounded-[10px] object-cover"
                      />
                    ) : (
                      <span className="grid size-12 shrink-0 place-items-center rounded-[10px] bg-primary-soft text-primary">
                        <MapPin className="size-5" aria-hidden="true" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">
                        {place.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[place.category_label, place.province_name ?? place.address]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={already || select.isPending}
                      aria-label={t('itinerary.search.add', { name: place.name })}
                      onClick={() => {
                        setAdding(place.id);
                        select.mutate(place.selection_token, {
                          onSuccess: () => {
                            toast({
                              title: t('itinerary.search.added', { name: place.name }),
                              tone: 'success',
                            });
                            close();
                          },
                          onError: (error) =>
                            toast({
                              title: t(
                                isVersionConflict(error)
                                  ? 'itinerary.conflict'
                                  : errorMessageKey(error),
                              ),
                              tone: 'error',
                            }),
                          onSettled: () => setAdding(null),
                        });
                      }}
                      className={cn(
                        'inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold transition-colors',
                        already
                          ? 'text-muted-foreground'
                          : 'bg-primary-soft text-primary-soft-foreground hover:bg-primary hover:text-primary-foreground',
                      )}
                    >
                      {adding === place.id ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : already ? (
                        <Check className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Plus className="size-3.5" aria-hidden="true" />
                      )}
                      {already ? t('itinerary.search.picked') : t('itinerary.search.addShort')}
                    </button>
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
