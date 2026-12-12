import { isApiError } from '@/lib/api/client';
import type { DresscodeCopy } from './dresscode-copy';
import type { Attribute } from './dresscode-types';

export function scopeChangeText(attributes: Attribute[], copy: DresscodeCopy) {
  return `${copy.scopeChangeNeeds} ${attributes.map((attribute) => (attribute === 'COLOR' ? copy.color : copy.garment)).join(', ')}. ${copy.scopeChangeKeep}`;
}

export function dresscodeDomainError(error: unknown, copy: DresscodeCopy): string | null {
  if (!isApiError(error)) return null;
  const details: { reason?: unknown; missing_attributes?: unknown } =
    error.details && typeof error.details === 'object'
      ? (error.details as { reason?: unknown; missing_attributes?: unknown })
      : {};
  if (
    details.reason === 'DRESSCODE_SCOPE_OCCUPIED' ||
    details.reason === 'REPLACEMENT_PENDING' ||
    error.code === 'DRESSCODE_SCOPE_OCCUPIED' ||
    error.code === 'REPLACEMENT_PENDING'
  )
    return copy.scopeOccupied;
  if (
    details.reason === 'DRESSCODE_CHANGE_REQUIRES_POLL' ||
    error.code === 'DRESSCODE_CHANGE_REQUIRES_POLL'
  )
    return copy.replacementRequiresPoll;
  if (
    details.reason === 'REQUIRES_REVOTE' ||
    details.reason === 'REVOTE_REQUIRED' ||
    error.code === 'REQUIRES_REVOTE' ||
    error.code === 'REVOTE_REQUIRED'
  )
    return copy.directRequiresPoll;
  if (details.reason === 'QUESTION_LOCKED') return copy.locked;
  if (details.reason === 'PROPOSAL_NOT_CANCELLED') return copy.cancelBeforeDelete;
  if (details.reason === 'REPLACEMENT_VOTE_OPEN') return copy.replacementWaitingDeadline;
  if (details.reason === 'REPLACEMENT_MAJORITY_REQUIRED') return copy.replacementNoMajority;
  if (details.reason === 'DRESSCODE_UNCHANGED') return copy.replacementUnchanged;
  if (details.reason === 'REPLACEMENT_FULL_BALLOT_REQUIRED') return copy.replacementFullBallot;
  if (error.code === 'POLL_CLOSED') return copy.pollClosed;
  if (details.reason === 'INVALID_OUTFIT_REFERENCE') return copy.outfitUnavailable;
  if (details.reason === 'INVALID_OPTION_COUNT') return copy.maxOptions;
  if (
    details.reason === 'COMPLETE_COMBINATIONS_REQUIRED' ||
    details.reason === 'COMBINATION_SELECTION_REQUIRED' ||
    details.reason === 'PAIRED_POLL_REQUIRED' ||
    details.reason === 'DUPLICATE_COMBINATION'
  )
    return copy.invalid;
  if (details.reason === 'ALL_ROUND_ANSWERS_REQUIRED') return copy.voteAll;
  if (details.reason === 'CUSTOM_OUTFIT_SINGLE_IMAGE') return copy.singleConceptImage;
  if (
    details.reason === 'CATALOG_OUTFIT_READ_ONLY' ||
    details.reason === 'CATALOG_OUTFIT_MEDIA_NOT_ALLOWED'
  )
    return copy.catalogConceptLocked;
  if (details.reason === 'SCOPE_CHANGE_REQUIRES_ATTRIBUTES') {
    const missing = Array.isArray(details.missing_attributes)
      ? details.missing_attributes.filter(
          (value): value is Attribute => value === 'COLOR' || value === 'GARMENT',
        )
      : [];
    return scopeChangeText(missing.length ? missing : ['COLOR', 'GARMENT'], copy);
  }
  if (error.status === 0) return copy.connectionError;
  if (error.status === 401 || error.status === 403) return copy.forbidden;
  if (error.status === 404) return copy.recordUnavailable;
  if (error.code === 'STATE_CONFLICT') return copy.stateConflict;
  if (error.status === 409) return copy.conflict;
  if (error.status === 400 || error.status === 422) return copy.invalid;
  if (error.status >= 500) return copy.unknown;
  return null;
}
