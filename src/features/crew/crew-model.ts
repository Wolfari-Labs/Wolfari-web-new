import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { foldText } from '@/features/trips/dashboard-model';
import type { Invitation } from './crew-repository';

/** A readable message for crew failures; Finance blocks and conflicts get their own. */
export function crewError(error: unknown) {
  if (isApiError(error, 'FINANCE_OBLIGATION_BLOCKED')) return 'crew.errors.finance' as const;
  if (isApiError(error, 'VERSION_CONFLICT')) return 'crew.errors.conflict' as const;
  if (isApiError(error, 'STATE_CONFLICT')) return 'crew.errors.state' as const;
  if (isApiError(error, 'RESOURCE_EXHAUSTED')) return 'crew.errors.limit' as const;
  if (isApiError(error, 'OPERATION_PENDING')) return 'crew.errors.pending' as const;
  return errorMessageKey(error);
}

export const matchesName = (text: string, query: string) => {
  const terms = foldText(query).split(/\s+/).filter(Boolean);
  const folded = foldText(text);
  return terms.every((term) => folded.includes(term));
};

/** Who an invitation is for, as shown in a list: the email, or the link and its code hint. */
export const invitationTarget = (invitation: Invitation) =>
  invitation.email ?? (invitation.code_hint ? `••••-${invitation.code_hint}` : null);

export const isPending = (invitation: Invitation) =>
  invitation.status === 'PENDING' && Date.parse(invitation.expires_at) > Date.now();
