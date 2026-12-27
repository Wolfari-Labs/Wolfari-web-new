import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Check, Plus } from 'lucide-react';
import { RingSpinner } from '@/components/brand/motion';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { formatDuration } from '../format';
import { isSelectedPlace, type Location } from '../plan-repository';
import { isVersionConflict, useSelectPlace } from '../queries';
import { dssApi } from './api';
import { Photo } from './place-photo';
import type { Highlight } from './planner-types';
import { REGIONS, type Region } from './regions';

type Progress = Record<string, 'adding' | 'added'>;

/** Saves places one after another: each save needs the plan the one before it left behind. */
function useAddPlaces(tripId: string) {
  const { t } = useTranslation();
  const select = useSelectPlace(tripId);
  const queue = useRef<Highlight[]>([]);
  const busy = useRef(false);
  const [progress, setProgress] = useState<Progress>({});

  async function add(places: Highlight[]) {
    queue.current.push(...places);
    setProgress((now) => ({
      ...now,
      ...Object.fromEntries(places.map((place) => [place.id, 'adding'] as const)),
    }));
    if (busy.current) return;
    busy.current = true;
    for (let place = queue.current.shift(); place; place = queue.current.shift()) {
      const { id, name, selection_token: token } = place;
      try {
        await select.mutateAsync(token);
        setProgress((now) => ({ ...now, [id]: 'added' }));
      } catch (error) {
        const left = new Set([id, ...queue.current.splice(0).map((item) => item.id)]);
        setProgress((now) =>
          Object.fromEntries(Object.entries(now).filter(([key]) => !left.has(key))),
        );
        // Somebody else saved first: the itinerary already says so.
        if (!isVersionConflict(error))
          toast({ title: t('planner.ideas.addFailed', { name }), tone: 'error' });
      }
    }
    busy.current = false;
  }
  return { progress, add };
}

function IdeaCard({
  place,
  progress,
  onAdd,
}: {
  place: Highlight;
  progress: Progress[string] | undefined;
  onAdd: () => void;
}) {
  const { t } = useTranslation();
  const { name, tip, typical_duration_min: minutes } = place;
  const added = progress === 'added';
  return (
    <button
      type="button"
      aria-disabled={Boolean(progress)}
      aria-label={t(
        added ? 'planner.ideas.added' : progress ? 'planner.ideas.adding' : 'planner.ideas.add',
        { name },
      )}
      onClick={() => !progress && onAdd()}
      className="group grid min-w-0 content-start gap-2 rounded-[18px] text-left"
    >
      <span className="relative block overflow-hidden rounded-[18px]">
        <Photo
          url={place.hero_image?.small_url}
          name={name}
          category={place.category}
          className={cn(
            'aspect-[4/3] w-full transition-[scale,opacity] duration-300 group-hover:scale-[1.03]',
            added && 'opacity-70',
          )}
        />
        <span
          className={cn(
            'absolute right-2 bottom-2 grid size-9 place-items-center rounded-full shadow-md transition-colors',
            added
              ? 'bg-primary text-primary-foreground'
              : 'bg-surface text-primary group-hover:bg-primary group-hover:text-primary-foreground',
          )}
        >
          {added ? (
            <Check className="size-5" strokeWidth={3} aria-hidden="true" />
          ) : progress ? (
            <RingSpinner className="size-5" />
          ) : (
            <Plus className="size-5" strokeWidth={2.5} aria-hidden="true" />
          )}
        </span>
      </span>
      <span className="grid min-w-0 gap-0.5 px-0.5">
        <span className="line-clamp-2 text-[15px] leading-5 font-semibold text-ink">{name}</span>
        <span className="line-clamp-3 text-[13px] leading-[18px] text-muted-foreground">
          {tip ||
            (minutes
              ? t('planner.ideas.minutes', { time: formatDuration(minutes * 60, t) })
              : place.category_label)}
        </span>
      </span>
    </button>
  );
}

const SHOWN = 6;

/** Must-sees of the province, one tap from the plan. */
export function PlannerHighlights({
  tripId,
  region,
  onRegion,
  saved,
  room,
  from,
  to,
}: {
  tripId: string;
  region: Region | null;
  onRegion: (region: Region) => void;
  saved: Location[];
  /** How many more places the picked days can take. */
  room: number;
  /** First and last day that can be planned: some places close for a season. */
  from: string;
  to: string;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const { progress, add } = useAddPlaces(tripId);
  // Fixed when the panel opens: leaving out each new one would reload the list at every tap.
  const [exclude] = useState(() =>
    saved
      .flatMap(({ provider, provider_place_id: id }) => (provider === 'WOLFARI' && id ? [id] : []))
      .slice(0, 100),
  );
  const query = useQuery({
    queryKey: ['places', tripId, 'highlights', region, from, to],
    queryFn: ({ signal }) =>
      dssApi.highlights(tripId, { province: region ?? '', from, to, exclude }, signal),
    enabled: Boolean(region),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  // Added a moment ago: the card stays, ticked, so the ones beside it do not jump.
  const ideas = (query.data ?? []).filter(
    (place) => progress[place.id] || !isSelectedPlace(saved, place),
  );
  const fresh = ideas.filter((place) => !progress[place.id]);
  const shown = all ? ideas : ideas.slice(0, SHOWN);
  const bulk = fresh.slice(0, Math.max(room, 1));
  const credits = shown.flatMap((place) =>
    place.hero_image ? [`${place.name}: ${place.hero_image.attribution}`] : [],
  );

  if (!region)
    return (
      <section aria-labelledby="planner-ideas">
        <h3 id="planner-ideas" className="text-[17px] leading-6 font-semibold text-ink">
          {t('planner.ideas.ask')}
        </h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {REGIONS.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onRegion(code)}
              className="min-h-11 rounded-full border border-border bg-surface px-4 text-[15px] font-semibold text-ink transition-colors hover:border-primary hover:bg-primary-soft"
            >
              {t(`planner.ideas.regions.${code}`)}
            </button>
          ))}
        </div>
      </section>
    );

  return (
    <section aria-label={t('planner.ideas.title')}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 className="flex flex-wrap items-baseline gap-x-1.5 text-[17px] leading-6 font-semibold text-ink">
          <label htmlFor="planner-region">{t('planner.ideas.region')}</label>
          <select
            id="planner-region"
            value={region}
            onChange={(event) => {
              const next = REGIONS.find((code) => code === event.target.value);
              if (next) onRegion(next);
            }}
            className="[field-sizing:content] cursor-pointer rounded-md bg-transparent py-1 font-semibold text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary"
          >
            {REGIONS.map((code) => (
              <option key={code} value={code}>
                {t(`planner.ideas.regions.${code}`)}
              </option>
            ))}
          </select>
        </h3>
        {bulk.length > 1 && (
          <Button size="sm" variant="secondary" onClick={() => void add(bulk)}>
            <Plus aria-hidden="true" />
            {t('planner.ideas.addAll', { count: bulk.length })}
          </Button>
        )}
      </div>
      {query.isPending ? (
        <div
          role="status"
          aria-label={t('common.loading')}
          className="mt-3 grid grid-cols-2 gap-x-3 gap-y-5 @min-[34rem]:grid-cols-3"
        >
          {Array.from({ length: SHOWN }, (_, index) => (
            <Skeleton key={index} className="aspect-[4/3] rounded-[18px]" />
          ))}
        </div>
      ) : query.isError ? (
        <p role="status" className="mt-3 flex items-center gap-2 text-[15px] text-muted-foreground">
          {t('planner.ideas.failed')}
          <Button variant="link" size="sm" className="px-0" onClick={() => void query.refetch()}>
            {t('common.retry')}
          </Button>
        </p>
      ) : !ideas.length ? (
        <p className="mt-3 text-[15px] leading-6 text-muted-foreground">
          {t(query.data.length ? 'planner.ideas.done' : 'planner.ideas.empty')}
        </p>
      ) : (
        <>
          <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-5 @min-[34rem]:grid-cols-3">
            {shown.map((place) => (
              <li key={place.id} className="min-w-0">
                <IdeaCard
                  place={place}
                  progress={progress[place.id]}
                  onAdd={() => void add([place])}
                />
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-x-4">
            {ideas.length > SHOWN && (
              <Button variant="link" size="sm" className="px-0" onClick={() => setAll(!all)}>
                {all
                  ? t('planner.setup.less')
                  : t('planner.setup.more', { count: ideas.length - SHOWN })}
              </Button>
            )}
            {credits.length > 0 && (
              <details className="min-w-0 text-[13px] text-muted-foreground">
                <summary className="cursor-pointer py-1.5">{t('planner.ideas.photos')}</summary>
                <ul className="grid gap-0.5 pb-1 [overflow-wrap:anywhere]">
                  {credits.map((credit) => (
                    <li key={credit}>{credit}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </>
      )}
    </section>
  );
}
