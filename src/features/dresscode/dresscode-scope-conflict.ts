import type { Proposal, Scope, Workflow } from './dresscode-types';
import { normalizeLegacyDresscodes } from './legacy-dresscodes';

export interface DresscodeScopeConflict {
  id: string;
  title: string;
  status?: Proposal['status'];
}

interface ConflictOptions {
  excludeProposalId?: string;
  baseDecisionId?: string | null;
}

function scopeKey(scope: Scope): string | null {
  if (scope.scope_type === 'TRIP') return 'TRIP';
  if (scope.scope_type === 'ACTIVITY')
    return scope.target_id ? `ACTIVITY:${scope.target_id}` : null;
  if (!scope.plan_date) return null;
  if (scope.scope_type === 'DAY') return `DAY:${scope.plan_date}`;
  return scope.session ? `SESSION:${scope.plan_date}:${scope.session}` : null;
}

/**
 * Each logical scope has one pending proposal or active decision. Narrower scopes
 * remain available as overrides; selecting a different subset does not unlock a scope.
 */
export function findDresscodeScopeConflict(
  scope: Scope,
  state: Workflow,
  options: ConflictOptions = {},
): DresscodeScopeConflict | null {
  const key = scopeKey(scope);
  if (!key) return null;
  const pending = state.proposals.find(
    (proposal) =>
      proposal.id !== options.excludeProposalId &&
      proposal.scope_key === key &&
      ['DRAFT', 'VOTING', 'CLOSED'].includes(proposal.status),
  );
  if (pending) return { id: pending.id, title: pending.title, status: pending.status };

  const active = state.decisions.find(
    (decision) =>
      decision.active && decision.scope_key === key && decision.id !== options.baseDecisionId,
  );
  if (active) {
    const proposal = state.proposals.find((item) => item.id === active.proposal_id);
    return { id: active.id, title: proposal?.title ?? key, status: 'CONFIRMED' };
  }
  const legacy = normalizeLegacyDresscodes(
    state.legacy.filter(
      (value) =>
        !value ||
        typeof value !== 'object' ||
        !('reserves_scope' in value) ||
        value.reserves_scope !== false,
    ),
  ).find((item) => scopeKey({ ...item, selection_mode: 'ALL', activity_ids: [] }) === key);
  return legacy ? { id: legacy.id, title: legacy.title, status: 'CONFIRMED' } : null;
}
