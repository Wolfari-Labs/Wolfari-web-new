import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyRow } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { formatShortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PAYMENT_TONE, paymentInFlight } from '../advanced-model';
import { useFailureToast, useWho, type People } from '../fund-helpers';
import { ratio, sum } from '../fund-model';
import { useFundMotion, useHeld } from '../fund-motion';
import type { Contribution, ContributionAction, ContributionRequest } from '../fund-repository';
import { usePaymentTracker } from '../payment-tracker';
import { useFundWrite, usePaymentAttempt } from '../queries';
import { ContributionManagement, PreviousHolderConfirmation } from './contribution-actions';
import { Face, Money, ReasonDialog, StatusChip } from './fund-shared';
import styles from './fund.module.css';
import { PaymentDialog } from './payment-dialog';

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
  const motion = useFundMotion();
  const who = useWho(people);
  const failed = useFailureToast();
  const [rejecting, setRejecting] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const act = useFundWrite(tripId, (repo, fund, input: ContributionAction) =>
    repo.contributionAction(fund, contribution, input),
  );
  const { id, status } = contribution;
  const mine = contribution.member_user_id === people.me;
  const actions = contribution.available_actions;
  const pending = mine && canPay && status === 'PENDING';
  const review = isHolder && canPay && status === 'TRANSFER_REPORTED';
  const canReport = pending && (actions?.includes('REPORT_TRANSFER') ?? true);
  const canConfirm = review && (actions?.includes('CONFIRM_RECEIVED') ?? true);
  const canReject = review && (actions?.includes('REJECT_TRANSFER') ?? true);
  const attemptId = mine
    ? (contribution.latest_payment_attempt_id ?? tracker.attemptFor(id))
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
    if (missing) forget(id);
  }, [missing, forget, id]);

  // The label turns over when the status changes; money received also closes the ring.
  const last = useRef(status);
  useLayoutEffect(() => {
    if (last.current === status) return;
    last.current = status;
    const part = (mark: string) => row.current?.querySelector(`[data-${mark}]`);
    motion.go(
      part('chip'),
      [{ transform: 'perspective(200px) rotateX(-90deg)' }, { transform: 'none' }],
      { duration: 300 },
    );
    if (status !== 'CONFIRMED') return;
    motion.go(part('ring'), [{ strokeDashoffset: 120 }, { strokeDashoffset: 0 }], {
      duration: 460,
      easing: 'ease-out',
    });
    motion.go(
      part('tick'),
      [{ transform: 'scale(0)' }, { transform: 'scale(1.25)', offset: 0.7 }, { transform: 'none' }],
      { duration: 300, delay: 330 },
    );
  }, [status, motion]);

  const pouring = {
    onStart: () => motion.expect(`[data-face="${id}"]`),
    onFail: () => motion.forget(),
  };
  const report = async () => {
    // The line keeps its old label until the paper plane has landed on it.
    motion.hold('requests');
    try {
      await act.mutateAsync({ action: 'report' });
      toast({ title: t('fund.contributions.done.report'), tone: 'success' });
      return true;
    } catch (error) {
      motion.release('requests');
      failed(error);
      return false;
    }
  };
  const confirm = () => {
    pouring.onStart();
    act.mutate(
      { action: 'confirm' },
      {
        onSuccess: () => toast({ title: t('fund.contributions.done.confirm'), tone: 'success' }),
        onError: (error) => {
          pouring.onFail();
          failed(error);
        },
      },
    );
  };
  const notes = [
    status === 'PENDING' &&
      (contribution.instruction_valid === false || changedHolder) &&
      t(
        changedHolder
          ? 'fundAdvanced.contribution.changedHolder'
          : inFlight
            ? 'fundAdvanced.pay.busy'
            : 'fundAdvanced.contribution.unavailable',
      ),
    status === 'PENDING' &&
      contribution.rejected_reason &&
      t('fund.contributions.rejectedBecause', { reason: contribution.rejected_reason }),
  ].filter(Boolean);

  return (
    <li ref={row} className={styles.row}>
      <span className={styles.glow} data-glow={id} aria-hidden="true" />
      <Face userId={contribution.member_user_id} people={people} data-face={id}>
        {status === 'CONFIRMED' && (
          <>
            <svg width="42" height="42" viewBox="0 0 42 42">
              <circle data-ring="" cx="21" cy="21" r="19" transform="rotate(-90 21 21)" />
            </svg>
            <em data-tick="">
              <Check className="size-2.25" strokeWidth={5} />
            </em>
          </>
        )}
      </Face>
      <div className={styles.tx}>
        <b className="truncate">{who(contribution.member_user_id)}</b>
        {notes.map((note) => (
          <p key={String(note)} className={styles.need}>
            {note}
          </p>
        ))}
        {(contribution.replaces_contribution_id || contribution.replaced_by_contribution_id) && (
          <p className={cn(styles.need, styles.full)}>
            {t(
              contribution.replaces_contribution_id
                ? 'fundAdvanced.contribution.reissued'
                : 'fundAdvanced.contribution.replaced',
            )}
          </p>
        )}
        {review && contribution.transfer_reference && (
          <code className="block text-xs break-all text-muted-foreground">
            {contribution.transfer_reference}
          </code>
        )}
        {attempt.data && (
          <span className="mt-1 block">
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
      </div>
      <span className={styles.end}>
        {canPay && (
          <ContributionManagement
            key={`manage-${contribution.finance_version}`}
            tripId={tripId}
            contribution={contribution}
            people={people}
          />
        )}
        {canOpenPayment && (
          <PaymentDialog
            tripId={tripId}
            contribution={contribution}
            attemptId={attemptId}
            inFlight={inFlight}
            isHolder={isHolder}
            timeZone={timeZone}
            onStarted={(started) => tracker.save(id, started)}
            onReport={canReport ? report : undefined}
            trigger={
              <Button size="sm" variant="secondary" data-pay={id}>
                {t('fundAdvanced.pay.open')}
              </Button>
            }
          />
        )}
        {/* With no payment to open, someone who already sent the money still says so here. */}
        {canReport && !canOpenPayment && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void report().then(() => motion.release('requests'))}
            loading={act.isPending}
            disabled={inFlight}
            title={inFlight ? t('fundAdvanced.pay.reportBlocked') : undefined}
          >
            {t('fund.contributions.report')}
          </Button>
        )}
        {canReject && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setRejecting(true)}
            disabled={act.isPending}
          >
            {t('fund.contributions.reject')}
          </Button>
        )}
        {canConfirm &&
          (contribution.previous_holder_confirmation_required ? (
            <PreviousHolderConfirmation
              key={`confirm-${contribution.finance_version}`}
              tripId={tripId}
              contribution={contribution}
              people={people}
              {...pouring}
            />
          ) : (
            <Button size="sm" onClick={confirm} loading={act.isPending}>
              {t('fund.contributions.confirm')}
            </Button>
          ))}
        <span data-chip={id}>
          <StatusChip tone={STATUS_TONE[status]}>
            {t(`fund.contributions.status.${status}`)}
          </StatusChip>
        </span>
        <b className={styles.amt} data-amt={id}>
          <Money value={contribution.amount} />
        </b>
      </span>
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

/** One round: how much of it is in, and everyone in it. A round already complete starts folded. */
function RequestCard({
  request,
  timeZone,
  ...row
}: {
  request: ContributionRequest;
  tripId: string;
  people: People;
  isHolder: boolean;
  canPay: boolean;
  tracker: Tracker;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const motion = useFundMotion();
  const card = useRef<HTMLElement>(null);
  const live = request.contributions.filter(
    (item) => item.status !== 'CANCELLED' && item.status !== 'WAIVED',
  );
  const total = sum(live.map((item) => item.amount));
  const received = sum(
    live.filter((item) => item.status === 'CONFIRMED').map((item) => item.amount),
  );
  const complete = total > 0n && received >= total;
  const [foldable] = useState(complete);
  const [open, setOpen] = useState(!complete);

  // The last one paid: the line says so and everyone hops, one after another.
  const last = useRef(complete);
  useLayoutEffect(() => {
    if (last.current === complete) return;
    last.current = complete;
    if (!complete) return;
    motion.go(
      card.current?.querySelector('[data-full]'),
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 320 },
    );
    card.current
      ?.querySelectorAll('[data-face]')
      .forEach((face, index) =>
        motion.go(
          face,
          [
            { transform: 'none' },
            { transform: 'translateY(-10px) scale(1.08)' },
            { transform: 'none' },
          ],
          { duration: 420, delay: 500 + index * 80, easing: 'ease-in-out' },
        ),
      );
  }, [complete, motion]);

  const headingId = `request-${request.id}`;
  const done = (
    <>
      <Check className="size-4" strokeWidth={2.6} aria-hidden="true" />
      {t('fund.contributions.complete')}
    </>
  );
  return (
    <section
      ref={card}
      aria-labelledby={headingId}
      className={cn(styles.card, styles.box)}
      data-slide=""
    >
      <div className={cn(styles.req, foldable && !open && 'pb-2.5!')}>
        <div>
          <h3 id={headingId}>{request.title}</h3>
          {foldable && complete ? (
            <span className={styles.full}>{t('fund.contributions.complete')}</span>
          ) : (
            <small>
              {[
                request.due_at &&
                  t('fund.contributions.due', {
                    date: formatShortDate(request.due_at, timeZone, i18n.language),
                  }),
                request.note,
                request.status !== 'OPEN' &&
                  t(`fund.contributions.requestStatus.${request.status}`),
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          )}
        </div>
        <p className="tabular-nums">
          <b>
            <Money value={received} />
          </b>{' '}
          <span className="font-medium text-muted-foreground">
            / <Money value={total} />
          </span>
        </p>
        {foldable && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={t('fund.contributions.everyone', { title: request.title })}
            onClick={() => setOpen(!open)}
            className={styles.bin}
          >
            <ChevronDown
              className={cn('size-4 transition-transform', open && 'rotate-180')}
              aria-hidden="true"
            />
          </button>
        )}
      </div>
      {open && (
        <>
          <div className={styles.collected}>
            <span
              role="progressbar"
              aria-label={t('fund.contributions.progress')}
              aria-valuenow={Math.round(ratio(received, total) * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              className={styles.cb}
            >
              <i style={{ transform: `scaleX(${ratio(received, total)})` }} />
            </span>
          </div>
          <ul>
            {request.contributions.map((contribution) => (
              <ContributionRow
                key={contribution.id}
                {...row}
                timeZone={timeZone}
                canPay={row.canPay && request.status === 'OPEN'}
                contribution={contribution}
              />
            ))}
          </ul>
          {complete && !foldable && (
            <p className={cn(styles.full, 'px-6 pt-1 pb-3')} data-full="">
              {done}
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function ContributionList({
  tripId,
  requests: latest,
  people,
  isHolder,
  canPay,
  timeZone,
}: {
  tripId: string;
  requests: ContributionRequest[];
  people: People;
  isHolder: boolean;
  canPay: boolean;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const tracker = usePaymentTracker(people.me, tripId);
  const requests = useHeld('requests', latest);
  if (requests.length === 0)
    return <EmptyRow icon="fund" title={t('fund.contributions.emptyTitle')} />;
  return (
    <>
      {requests.map((request) => (
        <RequestCard
          key={request.id}
          request={request}
          tripId={tripId}
          people={people}
          isHolder={isHolder}
          canPay={canPay}
          tracker={tracker}
          timeZone={timeZone}
        />
      ))}
    </>
  );
}
