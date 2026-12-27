import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, HandCoins, Landmark, QrCode, Send, X } from 'lucide-react';
import { BadgeCheck, CalendarClock } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { EmptyRow } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { formatShortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PAYMENT_TONE, paymentInFlight } from '../advanced-model';
import { sum } from '../fund-model';
import type {
  Contribution,
  ContributionAction,
  ContributionRequest,
  Destination,
} from '../fund-repository';
import { usePaymentTracker } from '../payment-tracker';
import { useFundWrite, usePaymentAttempt } from '../queries';
import { Money, Person, ReasonDialog, StatusChip } from './fund-shared';
import { useFailureToast, type People } from '../fund-helpers';
import { PaymentDialog } from './payment-dialog';
import { ContributionManagement, PreviousHolderConfirmation } from './contribution-actions';
import { celebrate } from '@/components/brand/confetti';

type Tracker = ReturnType<typeof usePaymentTracker>;

const STATUS_TONE = {
  PENDING: 'neutral',
  TRANSFER_REPORTED: 'warning',
  CONFIRMED: 'success',
  WAIVED: 'info',
  CANCELLED: 'neutral',
  REVERSED: 'danger',
} as const;

function ContributionRow({
  tripId,
  contribution,
  people,
  isHolder,
  canPay,
  tracker,
  timeZone,
}: {
  tripId: string;
  contribution: Contribution;
  people: People;
  isHolder: boolean;
  /** The Fund is OPEN, so the member may pay or report. */
  canPay: boolean;
  tracker: Tracker;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const failed = useFailureToast();
  const [rejecting, setRejecting] = useState(false);
  const act = useFundWrite(tripId, (repo, fund, input: ContributionAction) =>
    repo.contributionAction(fund, contribution, input),
  );
  const mine = contribution.member_user_id === people.me;
  const actions = contribution.available_actions;
  const pending = mine && canPay && contribution.status === 'PENDING';
  const review = isHolder && canPay && contribution.status === 'TRANSFER_REPORTED';
  const canReport = pending && (actions?.includes('REPORT_TRANSFER') ?? true);
  const canConfirm = review && (actions?.includes('CONFIRM_RECEIVED') ?? true);
  const canReject = review && (actions?.includes('REJECT_TRANSFER') ?? true);
  const attemptId = mine
    ? (contribution.latest_payment_attempt_id ?? tracker.attemptFor(contribution.id))
    : null;
  const attempt = usePaymentAttempt(tripId, attemptId);
  const missing = isApiError(attempt.error) && attempt.error.status === 404;
  // An unreadable attempt counts as running, except one the server says does not exist.
  const inFlight =
    contribution.instruction_invalid_reason === 'PAYMENT_IN_PROGRESS' ||
    (Boolean(attemptId) && !missing && (!attempt.data || paymentInFlight(attempt.data)));
  // A live payment can mask the more specific invalid-instruction reason.
  const changedHolder =
    contribution.previous_holder_confirmation_required === true ||
    contribution.instruction_invalid_reason === 'DESTINATION_HOLDER_CHANGED';
  const canOpenPayment =
    pending &&
    !changedHolder &&
    (contribution.instruction_valid !== false ||
      (contribution.instruction_invalid_reason === 'PAYMENT_IN_PROGRESS' && Boolean(attemptId)));
  const { forget } = tracker;
  useEffect(() => {
    if (missing) forget(contribution.id);
  }, [missing, forget, contribution.id]);
  const done = (action: 'report' | 'confirm') =>
    act.mutate(
      { action },
      {
        onSuccess: () => {
          toast({ title: t(`fund.contributions.done.${action}`), tone: 'success' });
          if (action === 'confirm') celebrate();
        },
        onError: failed,
      },
    );

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <span className="min-w-0 flex-1 text-sm font-semibold text-ink">
        <Person userId={contribution.member_user_id} people={people} />
        {contribution.status === 'PENDING' &&
          (contribution.instruction_valid === false || changedHolder) && (
            <span className="mt-1 block pl-10 text-xs font-normal text-warning">
              {t(
                changedHolder
                  ? 'fundAdvanced.contribution.changedHolder'
                  : inFlight
                    ? 'fundAdvanced.pay.busy'
                    : 'fundAdvanced.contribution.unavailable',
              )}
            </span>
          )}
        {(contribution.replaces_contribution_id || contribution.replaced_by_contribution_id) && (
          <span className="mt-1 block pl-10 text-xs text-muted-foreground">
            {t(
              contribution.replaces_contribution_id
                ? 'fundAdvanced.contribution.reissued'
                : 'fundAdvanced.contribution.replaced',
            )}
          </span>
        )}
        {review && contribution.transfer_reference && (
          <code className="mt-1 block pl-10 text-xs break-all text-muted-foreground">
            {contribution.transfer_reference}
          </code>
        )}
        {attempt.data && (
          <span className="mt-1 block pl-10">
            <StatusChip tone={PAYMENT_TONE[attempt.data.status]}>
              {t('fundAdvanced.attempt.chip', {
                provider: t(`fundAdvanced.attempt.provider.${attempt.data.provider}`),
                status: t(
                  `fundAdvanced.attempt.status.${attempt.data.provider}.${attempt.data.status}`,
                ),
              })}
            </StatusChip>
          </span>
        )}
        {contribution.rejected_reason && contribution.status === 'PENDING' && (
          <span className="mt-1 block pl-10 text-xs font-normal text-danger">
            {t('fund.contributions.rejectedBecause', { reason: contribution.rejected_reason })}
          </span>
        )}
      </span>
      <StatusChip tone={STATUS_TONE[contribution.status]}>
        {t(`fund.contributions.status.${contribution.status}`)}
      </StatusChip>
      <Money
        value={contribution.amount}
        className="w-28 text-right text-sm font-extrabold text-ink"
      />
      <div className="flex w-full flex-wrap justify-end gap-2 sm:w-auto">
        {canOpenPayment && (
          <PaymentDialog
            tripId={tripId}
            contribution={contribution}
            attemptId={attemptId}
            inFlight={inFlight}
            isHolder={isHolder}
            timeZone={timeZone}
            onStarted={(id) => tracker.save(contribution.id, id)}
            onReport={canReport ? () => done('report') : undefined}
            reporting={act.isPending}
            trigger={
              <Button size="sm" variant="secondary">
                <QrCode aria-hidden="true" />
                {t('fundAdvanced.pay.open')}
              </Button>
            }
          />
        )}
        {canReport && (
          <Button
            size="sm"
            onClick={() => done('report')}
            loading={act.isPending}
            disabled={inFlight}
            title={inFlight ? t('fundAdvanced.pay.reportBlocked') : undefined}
          >
            <Send aria-hidden="true" />
            {t('fund.contributions.report')}
          </Button>
        )}
        {canConfirm &&
          (contribution.previous_holder_confirmation_required ? (
            <PreviousHolderConfirmation
              key={`confirm-${contribution.finance_version}`}
              tripId={tripId}
              contribution={contribution}
              people={people}
            />
          ) : (
            <Button size="sm" onClick={() => done('confirm')} loading={act.isPending}>
              <Check aria-hidden="true" />
              {t('fund.contributions.confirm')}
            </Button>
          ))}
        {canReject && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRejecting(true)}
            disabled={act.isPending}
          >
            <X aria-hidden="true" />
            {t('fund.contributions.reject')}
          </Button>
        )}
        {canPay && (
          <ContributionManagement
            key={`manage-${contribution.finance_version}`}
            tripId={tripId}
            contribution={contribution}
            people={people}
          />
        )}
      </div>
      <ReasonDialog
        open={rejecting && canReject}
        onOpenChange={setRejecting}
        title={t('fund.contributions.rejectTitle', {
          name: people.name(contribution.member_user_id),
        })}
        pending={act.isPending}
        onConfirm={(reason) =>
          act.mutate(
            { action: 'reject', reason },
            { onSuccess: () => setRejecting(false), onError: failed },
          )
        }
      />
    </li>
  );
}

export function ContributionList({
  tripId,
  requests,
  destination,
  people,
  isHolder,
  canPay,
  timeZone,
}: {
  tripId: string;
  requests: ContributionRequest[];
  destination: Destination | undefined;
  people: People;
  isHolder: boolean;
  canPay: boolean;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const tracker = usePaymentTracker(people.me, tripId);
  if (requests.length === 0)
    return (
      <EmptyRow
        icon="fund"
        title={t('fund.contributions.emptyTitle')}
        body={t('fund.contributions.emptyBody')}
      />
    );

  const owed = requests
    .filter((request) => request.status === 'OPEN')
    .flatMap((request) =>
      request.contributions.filter(
        (item) => item.member_user_id === people.me && item.status === 'PENDING',
      ),
    );
  // A current default might differ from a contribution's immutable receiving account.
  const showLegacyDestination =
    canPay && owed.length > 0 && owed.every((item) => item.instruction_valid === undefined);

  return (
    <div className="grid gap-4">
      {showLegacyDestination && destination?.account_number && (
        <div className="flex items-start gap-3 rounded-[20px] border border-primary/25 bg-primary-soft/50 p-4">
          <Landmark className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="text-sm">
            <p className="font-bold text-ink">{t('fund.contributions.transferTo')}</p>
            <p className="mt-1 text-muted-foreground">
              <span className="font-semibold text-ink">{destination.account_name}</span> ·{' '}
              {destination.bank_code} ·{' '}
              <span className="font-mono font-semibold text-ink">{destination.account_number}</span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('fund.contributions.transferHint')}
            </p>
          </div>
        </div>
      )}
      {requests.map((request) => {
        const live = request.contributions.filter(
          (item) => item.status !== 'CANCELLED' && item.status !== 'WAIVED',
        );
        const total = sum(live.map((item) => item.amount));
        const received = sum(
          live.filter((item) => item.status === 'CONFIRMED').map((item) => item.amount),
        );
        const share = total > 0n ? Number((received * 1000n) / total) / 10 : 0;
        return (
          <section
            key={request.id}
            aria-labelledby={`request-${request.id}`}
            className="rounded-[20px] border border-border bg-surface p-5 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)]"
          >
            <div className="flex flex-wrap items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
                <HandCoins className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 id={`request-${request.id}`} className="text-[15px] font-bold text-ink">
                  {request.title}
                </h3>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  {request.due_at && (
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="size-3.5" aria-hidden="true" />
                      {t('fund.contributions.due', {
                        date: formatShortDate(request.due_at, timeZone, i18n.language),
                      })}
                    </span>
                  )}
                  {request.note && <span>{request.note}</span>}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-extrabold text-ink">
                  <Money value={received} />{' '}
                  <span className="font-semibold text-muted-foreground">
                    / <Money value={total} />
                  </span>
                </p>
                {request.status !== 'OPEN' && (
                  <StatusChip tone="neutral">
                    {t(`fund.contributions.requestStatus.${request.status}`)}
                  </StatusChip>
                )}
              </div>
            </div>
            <div
              role="progressbar"
              aria-label={t('fund.contributions.progress')}
              aria-valuenow={Math.round(share)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-4 h-2 overflow-hidden rounded-full bg-surface-sunken"
            >
              <span
                className={cn(
                  'fill-in block h-full rounded-full bg-primary transition-[width]',
                  share >= 100 && 'bg-success',
                )}
                style={{ width: `${Math.min(100, share)}%` }}
              />
            </div>
            <ul className="mt-2 divide-y divide-border">
              {request.contributions.map((contribution) => (
                <ContributionRow
                  key={contribution.id}
                  tripId={tripId}
                  contribution={contribution}
                  people={people}
                  isHolder={isHolder}
                  canPay={canPay && request.status === 'OPEN'}
                  tracker={tracker}
                  timeZone={timeZone}
                />
              ))}
            </ul>
            {share >= 100 && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-success">
                <BadgeCheck className="size-4" aria-hidden="true" />
                {t('fund.contributions.complete')}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
