import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/input';
import type { Membership } from '@/features/trips/trips-repository';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { REFUND_TONE, refundActions, type Viewer } from '../advanced-model';
import type { Refund } from '../advanced-repository';
import { useWho, type People } from '../fund-helpers';
import { useCoins, useFundMotion, useHeld } from '../fund-motion';
import type { Fund } from '../fund-repository';
import { useRefunds } from '../queries';
import { useMovingRows } from '../use-moving-rows';
import { ActionButton, ListState } from './advanced-shared';
import { Jar } from './fund-cards';
import { MoneyInput } from './fund-dialogs';
import { Face, FacePicker, Money, StatusChip } from './fund-shared';
import styles from './fund.module.css';

function CreateRefund({
  tripId,
  members,
  people,
  available,
}: {
  tripId: string;
  members: Membership[];
  people: People;
  available: bigint;
}) {
  const { t } = useTranslation();
  const [member, setMember] = useState('');
  const [amount, setAmount] = useState('');
  return (
    <ActionButton
      tripId={tripId}
      trigger={
        <Button>
          <Plus aria-hidden="true" />
          {t('fundAdvanced.refunds.create')}
        </Button>
      }
      label={t('fundAdvanced.refunds.create')}
      title={t('fundAdvanced.refunds.createTitle')}
      reason={{ label: t('fundAdvanced.refunds.reasonLabel'), maxLength: 500 }}
      ready={Boolean(member) && BigInt(amount || '0') > 0n && BigInt(amount || '0') <= available}
      done={t('fundAdvanced.refunds.created')}
      onOpenChange={() => {
        setMember('');
        setAmount('');
      }}
      run={(repository, fund, reason) =>
        repository.createRefund(fund, { memberUserId: member, amount, reason })
      }
    >
      <FacePicker
        label={t('fundAdvanced.refunds.member')}
        userIds={members.map((item) => item.user_id)}
        people={people}
        value={member}
        onChange={setMember}
      />
      <Field
        label={t('fundAdvanced.refunds.amount')}
        error={BigInt(amount || '0') > available ? t('fundAdvanced.refunds.tooMuch') : undefined}
      >
        {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} />}
      </Field>
    </ActionButton>
  );
}

/** The envelope's way: out of the Fund, through the Holder, to the person it is for. */
function Track({
  refund,
  people,
  holderId,
  at,
}: {
  refund: Refund;
  people: People;
  holderId: string;
  /** How far the money is, from 0 to 1. */
  at: number;
}) {
  const { t } = useTranslation();
  const motion = useFundMotion();
  const track = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const line = track.current?.querySelector<HTMLElement>('[data-done]');
    const envelope = track.current?.querySelector<HTMLElement>('[data-envelope]');
    if (!line || !envelope) return;
    const options = { duration: 700, delay: 160 };
    motion.go(line, [{ transform: 'scaleX(0)' }, { transform: line.style.transform }], options);
    motion.go(envelope, [{ left: 0 }, { left: envelope.style.left }], options);
  }, [motion]);
  return (
    <div
      ref={track}
      className={styles.trk}
      role="img"
      aria-label={t(`fundAdvanced.refunds.status.${refund.status}`)}
    >
      <i className={styles.ln} />
      <i data-done="" className={cn(styles.ln, styles.go)} style={{ transform: `scaleX(${at})` }} />
      <div className={styles.lane}>
        <span className={cn(styles.st, styles.ok)} style={{ left: 0 }}>
          <BrandIcon name="fund" className={styles.icon} />
        </span>
        <span className={cn(styles.st, at > 0 && styles.ok)} style={{ left: '50%' }}>
          <Face userId={refund.payer_user_id ?? holderId} people={people} />
        </span>
        <span
          className={cn(styles.st, at === 1 && styles.ok)}
          style={{ left: '100%' }}
          data-refund={refund.id}
        >
          <Face userId={refund.member_user_id} people={people} />
        </span>
        <span data-envelope="" className={styles.env} style={{ left: `${at * 100}%` }}>
          <BrandIcon name="invitation" className={styles.icon} />
        </span>
      </div>
    </div>
  );
}

function RefundCard({
  tripId,
  refund,
  people,
  viewer,
  members,
  open,
}: {
  tripId: string;
  refund: Refund;
  people: People;
  viewer: Viewer;
  members: Membership[];
  open: boolean;
}) {
  const { t, i18n } = useTranslation();
  const motion = useFundMotion();
  const who = useWho(people);
  const [verifier, setVerifier] = useState(refund.verifier_user_id ?? '');
  const [arriving, setArriving] = useState(false);
  const can = refundActions(refund, viewer);
  const name = people.name(refund.member_user_id);
  const amount = formatVnd(refund.amount, i18n.language);
  const live = refund.status === 'PENDING' || refund.status === 'HOLDER_REPORTED';
  const action = (key: 'reportPaid' | 'confirmNonreceipt' | 'cancel' | 'requestReversal') =>
    `fundAdvanced.refunds.actions.${key}` as const;
  const confirmLabel = t(
    refund.member_user_id === viewer.me
      ? 'fundAdvanced.refunds.actions.confirmReceived.label'
      : 'fundAdvanced.refunds.actions.confirmReceived.labelVerifier',
  );
  const face = `[data-refund="${refund.id}"]`;
  const settle = () => {
    motion.release('refunds');
    setArriving(false);
  };
  const warning = refund.verifier_required
    ? t('fundAdvanced.refunds.needsVerifier')
    : refund.status === 'HOLDER_REPORTED' && refund.nonreceipt_confirmed_at
      ? t('fundAdvanced.refunds.nonreceipt')
      : refund.status === 'CONFIRMED' && refund.reversal_requested_at
        ? t(
            refund.reversal_consented_at
              ? 'fundAdvanced.refunds.reversalConsented'
              : 'fundAdvanced.refunds.reversalRequested',
            { reason: refund.reversal_reason ?? '' },
          )
        : '';

  return (
    <li data-row={refund.id} data-slide="" className={cn(styles.rf, !live && styles.end1)}>
      <div className={styles.hd2}>
        {!live && <Face userId={refund.member_user_id} people={people} data-refund={refund.id} />}
        <div className={styles.tx}>
          <b>{who(refund.member_user_id)}</b>
          <small>
            {[
              refund.reason,
              live &&
                refund.verifier_user_id &&
                t('fundAdvanced.refunds.verifier', { name: who(refund.verifier_user_id) }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
        <span className={styles.end}>
          <StatusChip tone={REFUND_TONE[refund.status]}>
            {t(`fundAdvanced.refunds.status.${refund.status}`)}
          </StatusChip>
          <b className={styles.money}>
            <Money value={refund.amount} />
          </b>
        </span>
      </div>
      {live && (
        <Track
          refund={refund}
          people={people}
          holderId={viewer.holderId}
          at={arriving ? 1 : refund.status === 'HOLDER_REPORTED' ? 0.5 : 0}
        />
      )}
      {warning && <p className={styles.warnp}>{warning}</p>}
      {open && !arriving && (
        <div className={cn(styles.acts, 'empty:hidden')}>
          {can.cancel && (
            <ActionButton
              tripId={tripId}
              variant="ghost"
              tone="danger"
              label={t(`${action('cancel')}.label`)}
              title={t(`${action('cancel')}.title`)}
              description={t(`${action('cancel')}.body`)}
              reason={{ label: t('fundAdvanced.common.reason') }}
              done={t(`${action('cancel')}.done`)}
              run={(repository, fund, reason) =>
                repository.refundAction(fund, refund, 'cancel', { reason })
              }
            />
          )}
          {can.assignVerifier && (
            <ActionButton
              tripId={tripId}
              label={t('fundAdvanced.refunds.actions.assignVerifier.label')}
              title={t('fundAdvanced.refunds.actions.assignVerifier.title')}
              description={t('fundAdvanced.refunds.actions.assignVerifier.body')}
              done={t('fundAdvanced.refunds.actions.assignVerifier.done')}
              ready={
                Boolean(verifier) &&
                (verifier !== refund.verifier_user_id || Boolean(refund.verifier_required))
              }
              run={(repository, fund) =>
                repository.refundAction(fund, refund, 'assign-verifier', {
                  verifierUserId: verifier,
                })
              }
            >
              <FacePicker
                label={t('fundAdvanced.refunds.actions.assignVerifier.field')}
                userIds={members
                  .map((item) => item.user_id)
                  .filter((userId) => userId !== refund.member_user_id)}
                people={people}
                value={verifier}
                onChange={setVerifier}
              />
            </ActionButton>
          )}
          {can.confirmNonreceipt && (
            <ActionButton
              tripId={tripId}
              label={t(`${action('confirmNonreceipt')}.label`)}
              title={t(`${action('confirmNonreceipt')}.title`)}
              description={t(`${action('confirmNonreceipt')}.body`)}
              reason={{ label: t('fundAdvanced.common.reason') }}
              done={t(`${action('confirmNonreceipt')}.done`)}
              run={(repository, fund, reason) =>
                repository.refundAction(fund, refund, 'confirm-nonreceipt', { reason })
              }
            />
          )}
          {can.confirmReceived && (
            <ActionButton
              tripId={tripId}
              variant="primary"
              label={confirmLabel}
              title={t('fundAdvanced.refunds.actions.confirmReceived.title')}
              description={t('fundAdvanced.refunds.actions.confirmReceived.body', { amount, name })}
              done={t('fundAdvanced.refunds.actions.confirmReceived.done')}
              onStart={() => {
                // The envelope arrives, coins pour to the person, then the card folds up.
                motion.hold('refunds');
                motion.expect(face, (ms) => motion.later(ms, settle), true);
              }}
              onDone={() => setArriving(true)}
              onFail={() => {
                motion.forget();
                settle();
              }}
              run={(repository, fund) => repository.refundAction(fund, refund, 'confirm-received')}
            />
          )}
          {can.reportPaid && (
            <ActionButton
              tripId={tripId}
              variant="primary"
              label={t(`${action('reportPaid')}.label`)}
              title={t(`${action('reportPaid')}.title`)}
              description={t(`${action('reportPaid')}.body`, { amount, name })}
              done={t(`${action('reportPaid')}.done`)}
              run={(repository, fund) => repository.refundAction(fund, refund, 'report-paid')}
            />
          )}
          {can.requestReversal && (
            <ActionButton
              tripId={tripId}
              label={t(`${action('requestReversal')}.label`)}
              title={t(`${action('requestReversal')}.title`)}
              description={t(`${action('requestReversal')}.body`)}
              reason={{ label: t('fundAdvanced.common.reason') }}
              done={t(`${action('requestReversal')}.done`)}
              run={(repository, fund, reason) =>
                repository.refundAction(fund, refund, 'request-reversal', { reason })
              }
            />
          )}
          {can.consentReversal && (
            <ActionButton
              tripId={tripId}
              variant="primary"
              label={t('fundAdvanced.refunds.actions.consentReversal.label')}
              title={t('fundAdvanced.refunds.actions.consentReversal.title')}
              description={t('fundAdvanced.refunds.actions.consentReversal.body', {
                amount,
                reason: refund.reversal_reason ?? '',
              })}
              done={t('fundAdvanced.refunds.actions.consentReversal.done')}
              run={(repository, fund) => repository.refundAction(fund, refund, 'consent-reversal')}
            />
          )}
          {can.reverse && (
            <ActionButton
              tripId={tripId}
              variant="ghost"
              tone="danger"
              label={t('fundAdvanced.refunds.actions.reverse.label')}
              title={t('fundAdvanced.refunds.actions.reverse.title')}
              description={t('fundAdvanced.refunds.actions.reverse.body', { amount })}
              // The server accepts only the exact reason the recipient agreed to.
              reason={{
                label: t('fundAdvanced.common.reason'),
                initial: refund.reversal_reason ?? '',
                readOnly: true,
              }}
              done={t('fundAdvanced.refunds.actions.reverse.done')}
              onStart={() => motion.expect(face, undefined, true)}
              onFail={() => motion.forget()}
              run={(repository, fund, reason) =>
                repository.refundAction(fund, refund, 'reverse', { reason })
              }
            />
          )}
        </div>
      )}
    </li>
  );
}

/** Refunds of unused Fund money: Owner creates, Holder pays, recipient (or a verifier) confirms. */
export function RefundPanel({
  tripId,
  fund,
  members,
  people,
  viewer,
}: {
  tripId: string;
  fund: Fund;
  members: Membership[];
  people: People;
  viewer: Viewer;
}) {
  const { t } = useTranslation();
  const refunds = useRefunds(tripId, fund.id);
  const latest = useHeld('refunds', refunds.data);
  const list = useRef<HTMLUListElement>(null);
  const open = fund.status === 'OPEN' && !viewer.archived;
  const live = (refund: Refund) =>
    refund.status === 'PENDING' || refund.status === 'HOLDER_REPORTED';
  const rows = [...(latest ?? [])].sort(
    (first, second) => Number(live(second)) - Number(live(first)),
  );
  useMovingRows(list, rows.map((refund) => refund.id).join());
  return (
    <>
      <div className={styles.sh} data-slide="">
        <h3>{t('fundAdvanced.tabs.refunds')}</h3>
        {viewer.isOwner && open && (
          <CreateRefund
            tripId={tripId}
            members={members}
            people={people}
            available={BigInt(fund.available_balance)}
          />
        )}
      </div>
      {rows.length === 0 ? (
        <section
          className={cn(styles.card, 'grid justify-items-center gap-3 px-5 py-10')}
          data-slide=""
        >
          {refunds.data ? (
            <>
              <BrandIcon name="sync" className="size-14" />
              <p className="font-semibold">{t('fundAdvanced.refunds.empty')}</p>
            </>
          ) : (
            <ListState query={refunds} icon="sync" empty={t('fundAdvanced.refunds.empty')} />
          )}
        </section>
      ) : (
        <ul ref={list} aria-label={t('fundAdvanced.refunds.list')} className={styles.rfs}>
          {rows.map((refund) => (
            <RefundCard
              key={refund.id}
              tripId={tripId}
              refund={refund}
              people={people}
              viewer={viewer}
              members={members}
              open={open}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/** Beside the refunds: the same jar, larger, and what its two colours stand for. */
export function JarSummary({ fund }: { fund: Fund }) {
  const { t } = useTranslation();
  const { coins, kept } = useCoins(BigInt(fund.current_balance), BigInt(fund.reserved_refund));
  return (
    <section className={cn(styles.card, styles.moneybox)} data-slide="">
      <h3>{t('fundAdvanced.refunds.jar')}</h3>
      <div className={styles.jar2}>
        <Jar coins={coins} kept={kept} />
      </div>
      <ul className={styles.two2}>
        <li>
          <i className={styles.xu} aria-hidden="true" />
          {t('fundAdvanced.refunds.available')}
          <b>
            <Money value={fund.available_balance} />
          </b>
        </li>
        <li>
          <i className={cn(styles.xu, styles.hold)} aria-hidden="true" />
          {t('fundAdvanced.refunds.reserved')}
          <b>
            <Money value={fund.reserved_refund} />
          </b>
        </li>
      </ul>
    </section>
  );
}
