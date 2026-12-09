import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDresscodeCopy } from './dresscode-copy';
import type { DresscodeRepository, Scope } from './dresscode-types';

export function OutfitSuggestions({
  repository,
  tripId,
  scope,
  onPick,
}: {
  repository: DresscodeRepository;
  tripId: string;
  scope: Scope;
  onPick: (idea: { name: string; accepted_variants?: string[]; media_ids?: string[] }) => void;
}) {
  const { copy } = useDresscodeCopy();
  const scopeKey = JSON.stringify(scope);
  const library = useQuery({
    queryKey: ['dresscode-library', tripId],
    queryFn: ({ signal }) => {
      if (!repository.library) throw new Error('Dresscode library unavailable');
      return repository.library(tripId, signal);
    },
    enabled: Boolean(repository.library),
    staleTime: 60_000,
    retry: false,
  });
  const notices = useQuery({
    queryKey: ['dresscode-notices', tripId, scopeKey],
    queryFn: ({ signal }) => {
      if (!repository.notices) throw new Error('Dresscode guidance unavailable');
      return repository.notices(tripId, scope, signal);
    },
    enabled:
      Boolean(repository.notices) &&
      (scope.scope_type === 'ACTIVITY' ||
        scope.selection_mode !== 'SELECTED' ||
        scope.activity_ids.length > 0) &&
      (scope.scope_type !== 'SESSION' || Boolean(scope.session)) &&
      (scope.scope_type === 'TRIP' || scope.scope_type === 'ACTIVITY'
        ? Boolean(scope.scope_type === 'TRIP' || scope.target_id)
        : Boolean(scope.plan_date)),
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
  return (
    <details className="rounded-xl bg-surface-muted p-3 text-sm">
      <summary className="cursor-pointer font-semibold">
        <Sparkles className="mr-2 inline size-4" aria-hidden="true" />
        {copy.suggestions}
      </summary>
      <div className="mt-3 grid gap-3">
        {(library.data?.outfits ?? []).map((outfit) => (
          <Button key={outfit.id} variant="outline" size="sm" onClick={() => onPick(outfit)}>
            {copy.useSuggestion}: {outfit.name}
          </Button>
        ))}
        {!library.data?.outfits.length && (
          <p className="text-muted-foreground">{copy.noSuggestions}</p>
        )}
        {messages.size > 0 && (
          <section>
            <strong>{copy.notices}</strong>
            <ul className="mt-1 list-disc pl-5">
              {[...messages].map(([id, message]) => (
                <li key={id}>{message}</li>
              ))}
            </ul>
          </section>
        )}
        {(library.isError || notices.isError) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void library.refetch();
              void notices.refetch();
            }}
          >
            {copy.refresh}
          </Button>
        )}
      </div>
    </details>
  );
}
