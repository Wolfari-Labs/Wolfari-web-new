import type { OutfitReferenceImage, OutfitSuggestion } from './dresscode-types';

export interface OutfitDiscoveryIntent {
  activity_id: string;
  outfit: OutfitSuggestion;
}

export function readOutfitDiscoveryIntent(state: unknown): OutfitDiscoveryIntent | undefined {
  if (!state || typeof state !== 'object' || !('dresscodeDiscovery' in state)) return;
  const value = state.dresscodeDiscovery;
  if (!value || typeof value !== 'object' || !('activity_id' in value) || !('outfit' in value))
    return;
  const outfit = value.outfit;
  if (
    typeof value.activity_id !== 'string' ||
    !value.activity_id ||
    !outfit ||
    typeof outfit !== 'object' ||
    !('id' in outfit) ||
    typeof outfit.id !== 'string' ||
    !outfit.id ||
    !('name' in outfit) ||
    typeof outfit.name !== 'string' ||
    !outfit.name
  )
    return;
  const reference = 'reference_image' in outfit ? outfit.reference_image : undefined;
  const image: OutfitReferenceImage | null =
    reference &&
    typeof reference === 'object' &&
    'url' in reference &&
    (reference.url === null || typeof reference.url === 'string') &&
    'source_url' in reference &&
    typeof reference.source_url === 'string' &&
    'attribution' in reference &&
    typeof reference.attribution === 'string' &&
    'usage_status' in reference &&
    (reference.usage_status === 'REFERENCE_ONLY' || reference.usage_status === 'LINK_ONLY')
      ? {
          url: reference.url,
          source_url: reference.source_url,
          attribution: reference.attribution,
          usage_status: reference.usage_status,
          ...('review_status' in reference && typeof reference.review_status === 'string'
            ? { review_status: reference.review_status }
            : {}),
          ...('license_url' in reference && typeof reference.license_url === 'string'
            ? { license_url: reference.license_url }
            : {}),
          ...('review_notes' in reference && typeof reference.review_notes === 'string'
            ? { review_notes: reference.review_notes }
            : {}),
        }
      : null;
  const minutes =
    'suggested_wear_duration_minutes' in outfit ? outfit.suggested_wear_duration_minutes : null;
  return {
    activity_id: value.activity_id,
    outfit: {
      id: outfit.id,
      name: outfit.name,
      kind: 'special',
      reference_image: image,
      suggested_wear_duration_minutes:
        typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0 ? minutes : null,
    },
  };
}
