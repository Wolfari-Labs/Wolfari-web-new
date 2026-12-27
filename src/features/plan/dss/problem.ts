import { isApiError } from '@/lib/api/client';
import { leftOutReason, type LeftOutText } from './reasons';

/** One friendly sentence (`planner.problem`) and what helps. */
export interface Problem {
  text:
    | 'expired'
    | 'changed'
    | 'access'
    | 'offline'
    | 'busy'
    | 'busyFor'
    | 'tooMany'
    | 'over'
    | 'nothing'
    | 'noFit'
    | 'none'
    | 'base'
    | 'input'
    | 'unsure'
    | 'other';
  /** Wait this long before trying again. */
  seconds?: number;
  /** With `none`: why every single place was left out. */
  why?: LeftOutText;
}

export const reasonOf = (details: unknown) =>
  details && typeof details === 'object' && 'reason' in details ? details.reason : undefined;

/** Refusals that say exactly what is in the way. */
const REFUSED: Record<string, Problem['text']> = {
  TRIP_OVER: 'over',
  NO_TIME_LEFT: 'over',
  NOTHING_TO_SCHEDULE: 'nothing',
  NO_PLACE_FITS: 'noFit',
  BASE_NEEDS_LOCATION: 'base',
  EXPIRED: 'expired',
};

export function problemOf(error: unknown): Problem {
  if (!isApiError(error)) return { text: 'other' };
  const { status, code, details, retryAfterSeconds: seconds } = error;
  if (status === 0) return { text: 'offline' };
  if (status === 429 || status === 503)
    return seconds ? { text: 'busyFor', seconds } : { text: 'busy' };
  const reason = String(reasonOf(details));
  if (Object.hasOwn(REFUSED, reason)) return { text: REFUSED[reason] ?? 'other' };
  if (code === 'DSS_SCOPE_TOO_LARGE') return { text: 'tooMany' };
  if (code === 'UNSUPPORTED_DSS_SCOPE') {
    const [why] = leftOutReason(reason);
    return why === 'other' ? { text: 'noFit' } : { text: 'none', why };
  }
  if (status === 409) return { text: 'changed' };
  if ([401, 403, 404].includes(status)) return { text: 'access' };
  if (status === 400 || status === 422) return { text: 'input' };
  return { text: 'other' };
}

/** The write may have gone through: only a definite refusal is a "no". */
export const maybeSaved = (error: unknown) =>
  !isApiError(error) || error.status === 0 || error.status === 408 || error.status >= 500;
