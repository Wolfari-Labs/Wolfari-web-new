import { isApiError } from '@/lib/api/client';
import type { PlanConflict } from '../conflict-model';
import type { RouteMode } from '../plan-repository';
import type { Page } from './api';

export const VALIDATION_PAGE_SIZE = 200;
export type Warning = Page['warnings'][number];
export type ValidationError =
  'expired' | 'changed' | 'invalid' | 'input' | 'scope' | 'denied' | 'unavailable' | 'busy';

export function validationError(error: unknown): ValidationError {
  if (!isApiError(error)) return 'unavailable';
  if (error.code === 'VERSION_CONFLICT') return 'changed';
  if (error.status === 409) return 'expired';
  if (error.status === 422) return 'scope';
  if ([401, 403, 404].includes(error.status)) return 'denied';
  if (error.status === 429) return 'busy';
  if (error.code === 'INVALID_DSS_RESPONSE') return 'invalid';
  if (error.status === 400) return 'input';
  return 'unavailable';
}

// Keep two bounded pages at most. Earlier cursors let the user navigate back without
// retaining (or rendering) every pair of overlapping activities in a large Plan.
export interface ValidationRun {
  first: Page;
  page: Page;
  index: number;
  steps: { cursor: string | null; offset: number }[];
}

export function acceptPage(
  page: Page,
  version: number,
  previous?: ValidationRun,
  index = 0,
): ValidationRun | null {
  const first = previous?.first ?? page;
  if (
    page.base_plan_version !== version ||
    page.validation_id !== first.validation_id ||
    page.candidate_hash !== first.candidate_hash ||
    page.evidence_hash !== first.evidence_hash ||
    page.result_hash !== first.result_hash ||
    page.expires_at !== first.expires_at ||
    page.total_warnings !== first.total_warnings ||
    page.travel_check !== first.travel_check ||
    page.unchecked_legs !== first.unchecked_legs ||
    page.degradation_reason !== first.degradation_reason ||
    page.warnings.length > VALIDATION_PAGE_SIZE
  )
    return null;
  const steps = previous ? [...previous.steps] : [{ cursor: null, offset: 0 }];
  const step = steps[index];
  if (!step) return null;
  const end = step.offset + page.warnings.length;
  if (
    end > page.total_warnings ||
    page.has_more !== end < page.total_warnings ||
    page.has_more !== Boolean(page.next_cursor)
  )
    return null;
  const known = steps[index + 1];
  if (known && (known.cursor !== page.next_cursor || known.offset !== end)) return null;
  if (page.next_cursor && !known) {
    if (page.warnings.length === 0 || steps.some((s) => s.cursor === page.next_cursor)) return null;
    steps.push({ cursor: page.next_cursor, offset: end });
  }
  return { first, page, index, steps };
}

/** Only overlap is symmetric. A driving estimate cannot stand in for cycling or walking. */
function warningKey(reason: string, ids: string[]) {
  return reason === 'OVERLAP'
    ? 'overlap:' + [...ids].sort().join(',')
    : reason + ':' + ids.join(',');
}

export function extraConflicts(
  items: PlanConflict[],
  dates: string[],
  mode: RouteMode | undefined,
  run: ValidationRun | null,
): PlanConflict[] {
  const inScope = new Set(dates);
  const shown = new Set(run?.page.warnings.map((w) => warningKey(w.reason, w.activity_ids)));
  return items.filter((item) => {
    if (!inScope.has(item.plan_date)) return false;
    if (item.kind === 'TIGHT_TRANSFER' && mode !== 'DRIVING') return false;
    // Until the last page is known an overlap/transfer may be on a different page.
    if (run?.first.has_more && (item.kind === 'OVERLAP' || item.kind === 'TIGHT_TRANSFER'))
      return false;
    const reason = item.kind === 'TIGHT_TRANSFER' ? 'INSUFFICIENT_TRAVEL_TIME' : item.kind;
    const key = warningKey(reason, item.activity_ids);
    if (shown.has(key)) return false;
    shown.add(key);
    return true;
  });
}
