import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { foldText } from '@/features/trips/dashboard-model';
import type { Membership } from '@/features/trips/trips-repository';
import type { EditPolicy, Invitation } from './crew-repository';

/** Who may edit the plan: the rule, and the memberships picked when it is a chosen few. */
export interface EditRights {
  policy: EditPolicy;
  editors: string[];
}

export const mayEditPlan = (rights: EditRights, member: Membership) =>
  member.role === 'OWNER' ||
  rights.policy === 'ALL_MEMBERS' ||
  (rights.policy === 'SELECTED_MEMBERS' && rights.editors.includes(member.id));

/** A readable message for crew failures; Finance blocks and conflicts get their own. */
export function crewError(error: unknown) {
  if (isApiError(error, 'FINANCE_OBLIGATION_BLOCKED')) return 'crew.errors.finance' as const;
  if (isApiError(error, 'VERSION_CONFLICT')) return 'crew.errors.conflict' as const;
  if (isApiError(error, 'STATE_CONFLICT')) {
    const details = error.details;
    if (details && typeof details === 'object' && 'reason' in details) {
      switch (details.reason) {
        case 'INVITATION_EXPIRED':
          return 'invitation.closed.EXPIRED' as const;
        case 'INVITATION_REVOKED':
          return 'invitation.closed.REVOKED' as const;
        case 'INVITATION_USED_UP':
          return 'invitation.closed.ACCEPTED' as const;
        case 'INVITATION_DECLINED':
          return 'invitation.closed.DECLINED' as const;
        case 'NEW_INVITATION_REQUIRED':
          return 'invitation.needNew' as const;
        case 'ALREADY_MEMBER':
          return 'invitation.alreadyMember' as const;
      }
    }
    return 'crew.errors.state' as const;
  }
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
  invitation.status === 'PENDING' &&
  invitation.use_count < invitation.max_uses &&
  Date.parse(invitation.expires_at) > Date.now();
