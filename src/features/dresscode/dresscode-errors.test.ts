import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/client';
import type { DresscodeCopy } from './dresscode-copy';
import { dresscodeDomainError } from './dresscode-errors';

const copy = {
  stateConflict: 'This action is unavailable for the current state.',
  conflict: 'The latest version has changed.',
  cancelBeforeDelete: 'Cancel this dress code before deleting it.',
} as DresscodeCopy;

describe('dresscode error messages', () => {
  it('does not describe a rejected state transition as changed data or membership', () => {
    const error = new ApiError({ status: 409, code: 'STATE_CONFLICT' });

    expect(dresscodeDomainError(error, copy)).toBe(copy.stateConflict);
    expect(dresscodeDomainError(error, copy)).not.toBe(copy.conflict);
  });

  it('keeps version conflicts separate from rejected state transitions', () => {
    const error = new ApiError({ status: 409, code: 'VERSION_CONFLICT' });

    expect(dresscodeDomainError(error, copy)).toBe(copy.conflict);
  });

  it('keeps the specific cancel-before-delete guidance for state conflicts', () => {
    const error = new ApiError({
      status: 409,
      code: 'STATE_CONFLICT',
      details: { reason: 'PROPOSAL_NOT_CANCELLED' },
    });

    expect(dresscodeDomainError(error, copy)).toBe(copy.cancelBeforeDelete);
  });
});
