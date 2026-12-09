import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDresscodeCopy } from './dresscode-copy';
import { OutfitCard } from './outfit-card';
import type { DresscodeRepository, Scope } from './dresscode-types';

export type OutfitIdea =
  { name: string; accepted_variants?: string[]; media_ids?: string[] } | { mode: 'FREE' };
const folded = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase('vi');

export function OutfitSuggestions({
  repository,
  tripId,
  scope,
  onPick,
  selectedNames = [],
  freeSelected = false,
  version = 0,
  poll = false,
}: {
  repository: DresscodeRepository;
  tripId: string;
  scope: Scope;
  onPick: (idea: OutfitIdea) => void;
  selectedNames?: readonly string[];
  freeSelected?: boolean;
  version?: number;
  poll?: boolean;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const heading = useId();
  const panel = useId();
  const [shown, setShown] = useState(false);
  const noticesHeading = useId();
  const scopeKey = JSON.stringify(scope);
  const scopeReady =
    (scope.scope_type === 'ACTIVITY' ||
      scope.selection_mode !== 'SELECTED' ||
      scope.activity_ids.length > 0) &&
    (scope.scope_type !== 'SESSION' || Boolean(scope.session)) &&
    (scope.scope_type === 'TRIP' || scope.scope_type === 'ACTIVITY'
      ? Boolean(scope.scope_type === 'TRIP' || scope.target_id)
      : Boolean(scope.plan_date));
  const library = useQuery({
    queryKey: ['dresscode-library', tripId],
    queryFn: ({ signal }) => {
      if (!repository.library) throw new Error('Dresscode library unavailable');
      return repository.library(tripId, signal);
    },
    enabled: shown && Boolean(repository.library),
    staleTime: 60_000,
    retry: false,
  });
  const notices = useQuery({
    queryKey: ['dresscode-notices', tripId, scopeKey],
    queryFn: ({ signal }) => {
      if (!repository.notices) throw new Error('Dresscode guidance unavailable');
      return repository.notices(tripId, scope, signal);
    },
    enabled: shown && Boolean(repository.notices) && scopeReady,
    retry: false,
  });
  const data = notices.data as
    | { by_activity?: { activity_id: string; all?: { title: string; message: string }[] }[] }
    | undefined;
  const messages = new Map<string, string>();
  for (const activity of data?.by_activity ?? []) {
    if (scope.selection_mode === 'SELECTED' && !scope.activity_ids.includes(activity.activity_id))
      continue;
    for (const notice of activity.all ?? [])
      messages.set(`${notice.title}:${notice.message}`, notice.message);
  }
  const selected = new Set(selectedNames.map(folded));
  const outfits = library.data?.outfits ?? [];
  const pick = (idea: Exclude<OutfitIdea, { mode: 'FREE' }>) => {
    onPick({
      name: idea.name,
      ...(idea.accepted_variants ? { accepted_variants: [...idea.accepted_variants] } : {}),
      ...(idea.media_ids ? { media_ids: [...idea.media_ids] } : {}),
    });
  };
  return (
    <div className="grid gap-3 text-sm">
      <Button
        variant="outline"
        size="sm"
        aria-expanded={shown}
        aria-controls={panel}
        className="min-h-10 justify-self-start rounded-xl border-border px-3"
        onClick={() => setShown((value) => !value)}
      >
        <Sparkles className="size-4" aria-hidden="true" />
        {english ? 'Outfit suggestions' : 'Gợi ý trang phục'}
      </Button>
      {shown && (
        <div id={panel} className="grid gap-3">
          <section
            aria-labelledby={heading}
            className="grid gap-2 rounded-2xl border border-border bg-surface-muted/60 p-3"
          >
            <h4 id={heading} className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Sparkles className="size-4" aria-hidden="true" />
              {copy.suggestions}
            </h4>
            <p className="text-xs text-muted-foreground">
              {poll
                ? english
                  ? 'Choose an outfit or free choice for the group to vote on. You can also enter an outfit.'
                  : 'Chọn trang phục hoặc Tự do để nhóm bình chọn. Bạn cũng có thể nhập kiểu trang phục.'
                : english
                  ? 'Choose an outfit or free choice, or enter your own outfit.'
                  : 'Chọn trang phục hoặc Tự do, hoặc nhập kiểu trang phục của nhóm.'}
            </p>
            <p className="text-xs text-muted-foreground">{copy.outfitImageHint}</p>
            <div aria-label={copy.garment} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <OutfitCard
                name={copy.modes.FREE}
                selected={freeSelected}
                onSelect={() => onPick({ mode: 'FREE' })}
                repository={repository}
                tripId={tripId}
                version={version}
                free
              />
              {outfits.map((outfit) => (
                <OutfitCard
                  key={outfit.id}
                  name={outfit.name}
                  selected={selected.has(folded(outfit.name))}
                  onSelect={() => pick(outfit)}
                  repository={repository}
                  tripId={tripId}
                  mediaId={outfit.media_ids?.[0]}
                  version={version}
                />
              ))}
            </div>
            {library.isFetching && (
              <p role="status" className="text-xs text-muted-foreground">
                {english ? 'Loading the outfit library…' : 'Đang tải thư viện trang phục…'}
              </p>
            )}
            {!library.isFetching && !outfits.length && (
              <p className="text-xs text-muted-foreground">{copy.noSuggestions}</p>
            )}
            {library.isError && (
              <Button
                variant="ghost"
                size="sm"
                className="min-h-10 justify-self-start rounded-xl px-3"
                onClick={() => void library.refetch()}
              >
                {copy.refresh}
              </Button>
            )}
          </section>
          {(messages.size > 0 || notices.isFetching || notices.isError) && (
            <section
              aria-labelledby={noticesHeading}
              className="rounded-2xl border border-border bg-surface p-3 text-xs"
            >
              <h4 id={noticesHeading} className="flex items-center gap-2 font-semibold">
                <Info className="size-4 text-muted-foreground" aria-hidden="true" />
                {copy.notices}
              </h4>
              {messages.size > 0 && (
                <ul className="mt-2 grid list-disc gap-1 pl-4 text-muted-foreground">
                  {[...messages].map(([key, message]) => (
                    <li key={key}>{message}</li>
                  ))}
                </ul>
              )}
              {notices.isFetching && (
                <p role="status" className="mt-2 text-muted-foreground">
                  {english ? 'Loading destination guidance…' : 'Đang tải lưu ý theo điểm đến…'}
                </p>
              )}
              {notices.isError && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <p className="text-muted-foreground">
                    {english
                      ? 'Destination guidance could not be loaded.'
                      : 'Chưa tải được lưu ý theo điểm đến.'}
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="min-h-10 rounded-xl px-3"
                    onClick={() => void notices.refetch()}
                  >
                    {copy.refresh}
                  </Button>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
