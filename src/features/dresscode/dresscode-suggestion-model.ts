import { outfitScopeReady } from './outfit-context-model';
import type { DresscodeRepository, OutfitColor, OutfitSuggestion, Scope } from './dresscode-types';

export interface SuggestedDresscodeLook {
  outfit: OutfitSuggestion;
  color: OutfitColor;
}

export interface DresscodeSuggestions {
  looks: SuggestedDresscodeLook[];
  reason?: string;
}

/** Read-only previews use context scores and the scope's independently ranked primary colour. */
export function comparePreviewOutfits(
  left: OutfitSuggestion & { score: number },
  right: OutfitSuggestion & { score: number },
) {
  return (
    Number(right.kind === 'special') - Number(left.kind === 'special') ||
    right.score - left.score ||
    (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  );
}

export async function loadDresscodeSuggestions(
  repository: DresscodeRepository,
  tripId: string,
  scope: Scope,
  version: number,
  signal?: AbortSignal,
): Promise<DresscodeSuggestions> {
  if (!outfitScopeReady(scope)) return { looks: [], reason: 'SCOPE_REQUIRED' };
  if (!repository.library || !repository.recommendations)
    return { looks: [], reason: 'SUGGESTIONS_UNAVAILABLE' };

  const [library, recommendations] = await Promise.all([
    repository.library(tripId, scope, signal, version),
    repository.recommendations(tripId, scope, signal),
  ]);
  if (library.plan_version !== undefined && library.plan_version !== version)
    throw new Error('Dresscode suggestion context changed');

  const primaryColor = recommendations.colors.find(
    (color) => color.name_vi.trim() && /^#[0-9a-f]{6}$/i.test(color.hex),
  );
  if (!primaryColor) return { looks: [], reason: 'NO_COLOR_RECOMMENDATION' };

  const outfits = [...(library.top_scored_outfits ?? [])]
    .filter(
      (outfit): outfit is OutfitSuggestion & { score: number } =>
        outfit.id.trim().length > 0 &&
        outfit.name.trim().length > 0 &&
        !outfit.catalog_only &&
        typeof outfit.score === 'number' &&
        Number.isFinite(outfit.score) &&
        outfit.score >= 0 &&
        outfit.score <= 1,
    )
    .sort(comparePreviewOutfits);
  const seen = new Set<string>();
  const best = outfits
    .filter((outfit) => {
      if (seen.has(outfit.id)) return false;
      seen.add(outfit.id);
      return true;
    })
    .slice(0, 3);

  return {
    looks: best.map((outfit) => ({
      outfit,
      color: { name_vi: primaryColor.name_vi, hex: primaryColor.hex.toUpperCase() },
    })),
    ...(!best.length ? { reason: library.reason ?? 'NO_SCORED_OUTFITS' } : {}),
  };
}
