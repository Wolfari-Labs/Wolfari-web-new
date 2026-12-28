import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import type { Membership } from '@/features/trips/trips-repository';
import type { Contribution, Fund, FundRepository } from './fund-repository';

/** Who is who on this page: names come from the trip's members, never guessed. */
export interface People {
  me: string | null;
  member?: (userId: string) => Membership | undefined;
  name: (userId: string | null) => string;
  /** The name inside a sentence: "you" for the reader. */
  whom: (userId: string | null) => string;
}

export function makePeople(
  members: Membership[],
  me: string | null,
  unknown: string,
  you: string,
): People {
  const byUser = new Map(members.map((member) => [member.user_id, member]));
  for (const member of members) if (!member.left_at) byUser.set(member.user_id, member);
  const name = (userId: string | null) =>
    (userId && byUser.get(userId)?.display_name) ||
    (userId ? `${unknown} ${userId.slice(0, 4)}` : unknown);
  return {
    me,
    member: (userId) => byUser.get(userId),
    name,
    whom: (userId) => (userId !== null && userId === me ? you : name(userId)),
  };
}

/** How a person is called in the middle of a line: "you" for the reader, else their name. */
export function useWho(people: People) {
  const { t } = useTranslation();
  return (userId: string | null) =>
    userId !== null && userId === people.me ? t('fund.expenses.byYou') : people.name(userId);
}

/** The file attached to a report did not get through, so nothing was reported either. */
export class AttachmentError extends Error {
  constructor(readonly reason: unknown) {
    super('ATTACHMENT_FAILED');
  }
}

const REASONS = {
  HANDOVER_IN_PROGRESS: 'fund.errors.handover',
  HANDOVER_CONFIRMED: 'fund.errors.handoverConfirmed',
  CLOSURE_PENDING: 'fund.errors.closing',
  FUND_NOT_OPEN: 'fund.errors.notOpen',
  TRIP_ARCHIVED: 'fund.errors.archived',
  OPERATION_IN_PROGRESS: 'fund.errors.busy',
  OPERATION_NEEDS_REVIEW: 'fund.errors.review',
  MEMBER_NOT_ACTIVE: 'fund.errors.memberLeft',
  INVALID_TRANSITION: 'fund.errors.state',
  DESTINATION_HOLDER_CHANGED: 'fund.errors.holderChanged',
  INSTRUCTION_STILL_VALID: 'fund.errors.codeStillValid',
} as const;

/** A readable message for any Finance failure; conflicts and balance limits get their own. */
export function fundError(error: unknown) {
  if (error instanceof AttachmentError) return attachmentError(error.reason);
  if (isApiError(error, 'VERSION_CONFLICT')) return 'fund.errors.conflict' as const;
  // An operation that ended badly carries the reason as its code.
  if (isApiError(error, 'NEEDS_REVIEW')) return REASONS.OPERATION_NEEDS_REVIEW;
  if (isApiError(error) && Object.hasOwn(REASONS, error.code))
    return REASONS[error.code as keyof typeof REASONS];
  if (isApiError(error) && error.details && typeof error.details === 'object') {
    const reason = (error.details as { reason?: string }).reason;
    if (reason && Object.hasOwn(REASONS, reason)) return REASONS[reason as keyof typeof REASONS];
    if (reason === 'PREVIOUS_HOLDER_CONFIRMATION_REQUIRED')
      return 'fundAdvanced.contribution.checkHandover' as const;
    if (reason === 'DEFAULT_DESTINATION_NOT_READY')
      return 'fundAdvanced.contribution.needsDefault' as const;
    if (reason === 'PAYMENT_IN_PROGRESS') return 'fundAdvanced.pay.busy' as const;
    if (reason === 'INSUFFICIENT_AVAILABLE_BALANCE') return 'fund.errors.balance' as const;
    if (reason === 'PAYMENT_PROVIDER_ACCOUNT_MISMATCH')
      return 'fundAdvanced.errors.accountMismatch' as const;
  }
  if (isApiError(error, 'STATE_CONFLICT')) return 'fund.errors.state' as const;
  if (isApiError(error, 'OPERATION_PENDING')) return 'fund.errors.pending' as const;
  return errorMessageKey(error);
}

function attachmentError(reason: unknown) {
  if (isApiError(reason) && reason.status === 400) return 'fundAdvanced.errors.file' as const;
  const conflict = isApiError(reason)
    ? (reason.details as { reason?: string } | null)?.reason
    : undefined;
  if (conflict && Object.hasOwn(REASONS, conflict))
    return REASONS[conflict as keyof typeof REASONS];
  return 'fundAdvanced.evidence.uploadFailed' as const;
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

/**
 * Tells a failure where it will be seen: in the dialog while it is open, else in a toast, because
 * whoever closed it (or whose page moved on) still has to know the write did not happen.
 */
export function useDialogFailure(open: boolean) {
  const [error, setError] = useState<string | null>(null);
  const visible = useRef(false);
  useEffect(() => {
    visible.current = open;
    return () => {
      visible.current = false;
    };
  }, [open]);
  const fail = useCallback((message: string) => {
    if (visible.current) setError(message);
    else toast({ title: message, tone: 'error' });
  }, []);
  const isVisible = useCallback(() => visible.current, []);
  const clear = useCallback(() => setError(null), []);
  return { error, fail, clear, isVisible };
}

export const TONES = {
  neutral: 'bg-surface-muted text-muted-foreground',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
} as const;

/** Reports a transfer, with its photo when there is one. Without the photo nothing is reported. */
export async function reportTransfer(
  repo: FundRepository,
  fund: Fund,
  contribution: Contribution,
  file: File | null,
) {
  if (!file) return repo.contributionAction(fund, contribution, { action: 'report' });
  const staged = await repo.uploadReceipt(fund.id, file).catch((error: unknown) => {
    throw new AttachmentError(error);
  });
  return repo.contributionAction(fund, contribution, {
    action: 'report',
    evidenceObjectKey: staged.object_key,
  });
}
