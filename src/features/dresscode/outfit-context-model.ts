import { useQuery } from '@tanstack/react-query';
import type { DresscodeRepository, MissingOutfitContext, Scope } from './dresscode-types';

export const CONCEPT_LIBRARY_CACHE_VERSION =
  'dresscode-v13-20261210-catalog4-top-three-images-r5-all-scope2-casual1-activity-special1';
const contextFields = [
  'plan_date',
  'place_type_tags',
  'planned_duration_hours',
  'visit_time_band',
] as const;

export function missingVisitContexts(missing: readonly MissingOutfitContext[]) {
  return missing
    .map((item) => ({
      ...item,
      fields: item.fields.filter((field) => contextFields.some((supported) => supported === field)),
    }))
    .filter((item) => item.fields.length > 0);
}

function contextScope(scope: Scope) {
  return JSON.stringify([
    scope.scope_type,
    scope.scope_type === 'DAY' || scope.scope_type === 'SESSION' ? scope.plan_date : null,
    scope.scope_type === 'SESSION' ? scope.session : null,
    scope.scope_type === 'ACTIVITY' ? scope.target_id : null,
    scope.scope_type === 'ACTIVITY' ? 'ALL' : scope.selection_mode,
    scope.scope_type !== 'ACTIVITY' && scope.selection_mode === 'SELECTED'
      ? [...scope.activity_ids].sort()
      : [],
  ]);
}

export function outfitScopeReady(scope: Scope) {
  return (
    (scope.scope_type === 'ACTIVITY' ||
      scope.selection_mode !== 'SELECTED' ||
      scope.activity_ids.length > 0) &&
    (scope.scope_type !== 'SESSION' || Boolean(scope.session)) &&
    (scope.scope_type === 'TRIP' || scope.scope_type === 'ACTIVITY'
      ? Boolean(scope.scope_type === 'TRIP' || scope.target_id)
      : Boolean(scope.plan_date))
  );
}

/** Recommendations use the destination and itinerary facts already saved on the server. */
export function useOutfitLibrary(
  repository: DresscodeRepository,
  tripId: string,
  scope: Scope,
  version: number,
  shown: boolean,
) {
  const scopeKey = JSON.stringify(scope);
  const key = JSON.stringify([
    'dresscode-library',
    tripId,
    contextScope(scope),
    version,
    CONCEPT_LIBRARY_CACHE_VERSION,
  ]);
  const library = useQuery({
    queryKey: ['dresscode-library', tripId, scopeKey, version, CONCEPT_LIBRARY_CACHE_VERSION, '[]'],
    queryFn: async ({ signal }) => {
      if (!repository.library) throw new Error('Dresscode library unavailable');
      const result = await repository.library(tripId, scope, signal, version);
      const score = (value: number | null | undefined) =>
        typeof value === 'number' && Number.isFinite(value) ? value : -Infinity;
      const ranked = [
        ...result.outfits.map((outfit) => ({ outfit, discovery: false })),
        ...(result.discovery_outfits ?? []).map((outfit) => ({ outfit, discovery: true })),
      ]
        .sort((a, b) => {
          const specialFirst =
            scope.scope_type === 'ACTIVITY' ? Number(b.discovery) - Number(a.discovery) : 0;
          if (specialFirst) return specialFirst;
          const casualFirst =
            Number(b.outfit.id === 'casual_nang_dong') -
            Number(a.outfit.id === 'casual_nang_dong');
          if (casualFirst) return casualFirst;
          const left = score(a.outfit.score);
          const right = score(b.outfit.score);
          return left === right
            ? a.outfit.id < b.outfit.id
              ? -1
              : a.outfit.id > b.outfit.id
                ? 1
                : 0
            : left > right
              ? -1
              : 1;
        })
        .slice(0, 3);
      return {
        ...result,
        ranked_outfits: ranked.map((item) => item.outfit),
        outfits: ranked.filter((item) => !item.discovery).map((item) => item.outfit),
        discovery_outfits: ranked.filter((item) => item.discovery).map((item) => item.outfit),
        missing_context: missingVisitContexts(result.missing_context ?? []),
      };
    },
    enabled: shown && Boolean(repository.library) && outfitScopeReady(scope),
    staleTime: 60_000,
    retry: false,
  });
  return {
    library,
    contextKey: key,
  };
}
