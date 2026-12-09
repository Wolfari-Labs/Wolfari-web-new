import { isApiError } from '@/lib/api/client';
import type { DresscodeCopy } from './dresscode-copy';
import type { Attribute } from './dresscode-types';

export function scopeChangeText(attributes: Attribute[], copy: DresscodeCopy) {
  return `${copy.scopeChangeNeeds} ${attributes.map((attribute) => (attribute === 'COLOR' ? copy.color : copy.garment)).join(', ')}. ${copy.scopeChangeKeep}`;
}

export function dresscodeDomainError(error: unknown, copy: DresscodeCopy): string | null {
  if (!isApiError(error) || !error.details || typeof error.details !== 'object') return null;
  const details = error.details as { reason?: unknown; missing_attributes?: unknown };
  if (details.reason === 'ALL_ROUND_ANSWERS_REQUIRED') return copy.voteAll;
  if (details.reason !== 'SCOPE_CHANGE_REQUIRES_ATTRIBUTES') return null;
  const missing = Array.isArray(details.missing_attributes)
    ? details.missing_attributes.filter(
        (value): value is Attribute => value === 'COLOR' || value === 'GARMENT',
      )
    : [];
  return scopeChangeText(missing.length ? missing : ['COLOR', 'GARMENT'], copy);
}
