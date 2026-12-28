import { useTranslation } from 'react-i18next';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import type { Membership } from '@/features/trips/trips-repository';

/** Who is who on this page: names come from the trip's members, never guessed. */
export interface People {
  me: string | null;
  member?: (userId: string) => Membership | undefined;
  name: (userId: string | null) => string;
}

export function makePeople(members: Membership[], me: string | null, unknown: string): People {
  const byUser = new Map(members.map((member) => [member.user_id, member]));
  for (const member of members) if (!member.left_at) byUser.set(member.user_id, member);
  return {
    me,
    member: (userId) => byUser.get(userId),
    name: (userId) =>
      (userId && byUser.get(userId)?.display_name) ||
      (userId ? `${unknown} ${userId.slice(0, 4)}` : unknown),
  };
}

/** How a person is called in the middle of a line: "you" for the reader, else their name. */
export function useWho(people: People) {
  const { t } = useTranslation();
  return (userId: string | null) =>
    userId !== null && userId === people.me ? t('fund.expenses.byYou') : people.name(userId);
}

/** A readable message for any Finance failure; conflicts and balance limits get their own. */
export function fundError(error: unknown) {
  if (isApiError(error, 'VERSION_CONFLICT')) return 'fund.errors.conflict' as const;
  if (isApiError(error) && error.details && typeof error.details === 'object') {
    const reason = (error.details as { reason?: string }).reason;
    if (reason === 'PREVIOUS_HOLDER_CONFIRMATION_REQUIRED')
      return 'fundAdvanced.contribution.checkHandover' as const;
    if (reason === 'DEFAULT_DESTINATION_NOT_READY')
      return 'fundAdvanced.contribution.needsDefault' as const;
    if (reason === 'DESTINATION_HOLDER_CHANGED')
      return 'fundAdvanced.contribution.changedHolder' as const;
    if (reason === 'PAYMENT_IN_PROGRESS') return 'fundAdvanced.pay.busy' as const;
    if (reason === 'INSUFFICIENT_AVAILABLE_BALANCE') return 'fund.errors.balance' as const;
    if (reason === 'HANDOVER_IN_PROGRESS' || reason === 'CLOSURE_PENDING')
      return 'fund.errors.locked' as const;
    if (reason === 'PAYMENT_PROVIDER_ACCOUNT_MISMATCH')
      return 'fundAdvanced.errors.accountMismatch' as const;
  }
  if (isApiError(error, 'STATE_CONFLICT')) return 'fund.errors.state' as const;
  if (isApiError(error, 'OPERATION_PENDING')) return 'fund.errors.pending' as const;
  return errorMessageKey(error);
}

/** Upload failures: a 400 means the server refused the file itself. */
export function receiptError(error: unknown) {
  if (isApiError(error) && error.status === 400) return 'fundAdvanced.errors.file' as const;
  return fundError(error);
}

export function useFailureToast() {
  const { t } = useTranslation();
  return (error: unknown) => toast({ title: t(fundError(error)), tone: 'error' });
}

export const TONES = {
  neutral: 'bg-surface-muted text-muted-foreground',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
} as const;
