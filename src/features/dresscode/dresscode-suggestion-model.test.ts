import { describe, expect, it, vi } from 'vitest';
import { loadDresscodeSuggestions } from './dresscode-suggestion-model';
import type {
  DresscodeRepository,
  OutfitLibrary,
  OutfitSuggestion,
  Scope,
} from './dresscode-types';

const scope: Scope = { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] };
const outfit = (id: string, score: number): OutfitSuggestion => ({
  id,
  name: `Canonical ${id}`,
  score,
});
function setup(library: Partial<OutfitLibrary> = {}) {
  const repository: DresscodeRepository = {
    get: vi.fn<DresscodeRepository['get']>(),
    preview: vi.fn<DresscodeRepository['preview']>(),
    execute: vi.fn<DresscodeRepository['execute']>(),
    library: vi.fn(async () => ({
      outfits: [outfit('legacy-display-priority', 0.2)],
      assets: [],
      plan_version: 7,
      top_scored_outfits: [outfit('third', 0.7), outfit('first', 0.96), outfit('second', 0.85)],
      ...library,
    })),
    recommendations: vi.fn(async () => ({
      colors: [
        {
          id: 'primary',
          name_vi: 'Xanh thủy',
          hex: '#6cb4ee',
          context_label: 'Theo phạm vi',
          source: 'DSS' as const,
        },
        {
          id: 'alternative',
          name_vi: 'Trắng',
          hex: '#FFFFFF',
          context_label: 'Phương án khác',
          source: 'DSS' as const,
        },
      ],
    })),
  };
  return repository;
}

describe('suggestion-first dresscode previews', () => {
  it('shows special outfits first and sorts by score within each group', async () => {
    const repository = setup({
      top_scored_outfits: [
        outfit('casual', 0.95),
        { ...outfit('tac', 0.6), kind: 'special' },
        { ...outfit('nhat-binh', 0.7), kind: 'special' },
      ],
    });
    const result = await loadDresscodeSuggestions(repository, 'trip', scope, 7);
    expect(result.looks.map((look) => look.outfit.id)).toEqual(['nhat-binh', 'tac', 'casual']);
  });

  it('uses actual context scores and the primary scope colour without mutating or using legacy display priorities', async () => {
    const repository = setup();
    const signal = new AbortController().signal;
    const result = await loadDresscodeSuggestions(repository, 'trip', scope, 7, signal);
    expect(result.looks.map((look) => look.outfit.id)).toEqual(['first', 'second', 'third']);
    expect(result.looks.map((look) => look.outfit.name)).toEqual([
      'Canonical first',
      'Canonical second',
      'Canonical third',
    ]);
    expect(result.looks.every((look) => look.color.hex === '#6CB4EE')).toBe(true);
    expect(repository.library).toHaveBeenCalledExactlyOnceWith('trip', scope, signal, 7);
    expect(repository.recommendations).toHaveBeenCalledExactlyOnceWith('trip', scope, signal);
    expect(repository.preview).not.toHaveBeenCalled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('never fills missing results with unscored catalog or legacy candidates', async () => {
    const repository = setup({
      top_scored_outfits: [
        outfit('only-real-score', 0.8),
        outfit('only-real-score', 0.7),
        { id: 'no-score', name: 'Unscored' },
        outfit('invalid-score', Number.NaN),
      ],
      catalog: [outfit('catalog-only', 0.99)],
    });
    const result = await loadDresscodeSuggestions(repository, 'trip', scope, 7);
    expect(result.looks.map((look) => look.outfit.id)).toEqual(['only-real-score']);
    const unavailable = setup({ top_scored_outfits: undefined });
    expect((await loadDresscodeSuggestions(unavailable, 'trip', scope, 7)).looks).toEqual([]);
  });

  it('does not invent a matching colour or query an incomplete scope', async () => {
    const repository = setup();
    repository.recommendations = vi.fn(async () => ({ colors: [] }));
    expect(await loadDresscodeSuggestions(repository, 'trip', scope, 7)).toEqual({
      looks: [],
      reason: 'NO_COLOR_RECOMMENDATION',
    });
    vi.clearAllMocks();
    const incomplete: Scope = { ...scope, scope_type: 'SESSION', plan_date: '2026-12-20' };
    expect(await loadDresscodeSuggestions(repository, 'trip', incomplete, 7)).toEqual({
      looks: [],
      reason: 'SCOPE_REQUIRED',
    });
    expect(repository.library).not.toHaveBeenCalled();
    expect(repository.recommendations).not.toHaveBeenCalled();
  });

  it('rejects results from a changed Plan version before a suggestion can seed the editor', async () => {
    const repository = setup({ plan_version: 8 });
    await expect(loadDresscodeSuggestions(repository, 'trip', scope, 7)).rejects.toThrow(
      'Dresscode suggestion context changed',
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });
});
