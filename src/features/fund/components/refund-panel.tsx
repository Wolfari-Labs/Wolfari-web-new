import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Plus, Undo2 } from 'lucide-react';
import { Field } from '@/components/ui/input';
import { formatVnd } from '@/lib/format';
import type { Membership } from '@/features/trips/trips-repository';
import { REFUND_TONE, formatWhen, refundActions, type Viewer } from '../advanced-model';
import type { Refund } from '../advanced-repository';
import type { Fund } from '../fund-repository';
import type { People } from '../fund-helpers';
import { useRefunds } from '../queries';
import { ActionButton, ListState, Panel } from './advanced-shared';
import { MoneyInput } from './fund-dialogs';
import { Money, Person, StatusChip } from './fund-shared';

const selectClass =
  'h-11 w-full min-w-0 appearance-none truncate rounded-md border border-input bg-surface pr-10 pl-3.5 text-base text-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none';

/** A native select of trip members, styled like the other fields. */
export function MemberSelect({
  members,
  value,
  onChange,
  placeholder,
  control,
}: {
  members: { id: string; name: string }[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  control: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean };
}) {
  return (
    <div className="relative min-w-0">
      <select
        {...control}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={selectClass}
      >
        <option value="">{placeholder}</option>
        {members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.name}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
  );
}

function CreateRefund({
  tripId,
  members,
  people,
}: {
  tripId: string;
  members: Membership[];
  people: People;
}) {
  const { t } = useTranslation();
  const [member, setMember] = useState('');
  const [amount, setAmount] = useState('');
  const reset = () => {
    setMember('');
    setAmount('');
  };
  return (
    <ActionButton
      tripId={tripId}
      icon={Plus}
      variant="primary"
      label={t('fundAdvanced.refunds.create')}
      title={t('fundAdvanced.refunds.createTitle')}
      description={t('fundAdvanced.refunds.createDescription')}
      confirmLabel={t('fundAdvanced.refunds.create')}
      reason={{ label: t('fundAdvanced.refunds.reasonLabel'), maxLength: 500 }}
      ready={Boolean(member) && Boolean(amount) && amount !== '0'}
      done={t('fundAdvanced.refunds.created')}
      onOpenChange={(open) => {
        if (!open) reset();
      }}
      run={(repository, fund, reason) =>
        repository.createRefund(fund, { memberUserId: member, amount, reason })
      }
    >
      <Field label={t('fundAdvanced.refunds.member')}>
        {(control) => (
          <MemberSelect
            control={control}
            value={member}
            onChange={setMember}
            placeholder={t('fundAdvanced.refunds.pickMember')}
            members={members.map((item) => ({ id: item.user_id, name: people.name(item.user_id) }))}
          />
        )}
      </Field>
      <Field label={t('fundAdvanced.refunds.amount')}>
        {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} />}
      </Field>
    </ActionButton>
  );
}

function RefundRow({
  tripId,
  refund,
  people,
  viewer,
  members,
  timeZone,
  open,
}: {
  tripId: string;
  refund: Refund;
  people: People;
  viewer: Viewer;
  members: Membership[];
  timeZone: string;
  open: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [verifier, setVerifier] = useState(refund.verifier_user_id ?? '');
  const can = refundActions(refund, viewer);
  const name = people.name(refund.member_user_id);
  const amount = formatVnd(refund.amount, i18n.language);
  const action = (key: 'reportPaid' | 'confirmNonreceipt' | 'cancel' | 'requestReversal') =>
    `fundAdvanced.refunds.actions.${key}` as const;
  const confirmLabel =
    refund.member_user_id === viewer.me
      ? t('fundAdvanced.refunds.actions.confirmReceived.label')
      : t('fundAdvanced.refunds.actions.confirmReceived.labelVerifier');

  return (
    <li className="grid gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="min-w-0 flex-1 text-sm font-semibold text-ink">
          <Person userId={refund.member_user_id} people={people} />
        </span>
        <StatusChip tone={REFUND_TONE[refund.status]}>
          {t(`fundAdvanced.refunds.status.${refund.status}`)}
        </StatusChip>
        <Money value={refund.amount} className="w-28 text-right text-sm font-extrabold text-ink" />
      </div>
      <div className="grid gap-1 pl-10 text-xs text-muted-foreground">
        <p className="text-sm text-foreground">{refund.reason}</p>
        <p>{formatWhen(refund.updated_at, timeZone, i18n.language)}</p>
        {refund.payer_user_id && (
          <p>{t('fundAdvanced.refunds.payer', { name: people.name(refund.payer_user_id) })}</p>
        )}
        {refund.verifier_required ? (
          <p className="font-semibold text-warning">{t('fundAdvanced.refunds.needsVerifier')}</p>
        ) : refund.status === 'HOLDER_REPORTED' && refund.next_confirmer_user_id ? (
          <p>
            {t('fundAdvanced.refunds.nextConfirmer', {
              name: people.name(refund.next_confirmer_user_id),
            })}
          </p>
        ) : null}
        {refund.verifier_user_id && (
          <p>
            {t('fundAdvanced.refunds.verifier', { name: people.name(refund.verifier_user_id) })}
          </p>
        )}
        {refund.nonreceipt_confirmed_at && refund.status === 'HOLDER_REPORTED' && (
          <p className="font-semibold text-warning">{t('fundAdvanced.refunds.nonreceipt')}</p>
        )}
        {refund.reversal_requested_at && refund.status === 'CONFIRMED' && (
          <p className="font-semibold text-warning">
            {t(
              refund.reversal_consented_at
                ? 'fundAdvanced.refunds.reversalConsented'
                : 'fundAdvanced.refunds.reversalRequested',
              { reason: refund.reversal_reason ?? '' },
            )}
          </p>
        )}
        {refund.confirmation_mode && (
          <p>
            {t('fundAdvanced.refunds.confirmedBy', {
              mode: t(`fundAdvanced.refunds.mode.${refund.confirmation_mode}`),
              name: people.name(refund.confirmed_by_user_id ?? null),
            })}
          </p>
        )}
      </div>
      {open && (
        <div className="flex flex-wrap justify-end gap-2">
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
              <Field label={t('fundAdvanced.refunds.actions.assignVerifier.field')}>
                {(control) => (
                  <MemberSelect
                    control={control}
                    value={verifier}
                    onChange={setVerifier}
                    placeholder={t('fundAdvanced.refunds.pickMember')}
                    members={members
                      .filter((item) => item.user_id !== refund.member_user_id)
                      .map((item) => ({ id: item.user_id, name: people.name(item.user_id) }))}
                  />
                )}
              </Field>
            </ActionButton>
          )}
          {can.confirmReceived && (
            <ActionButton
              tripId={tripId}
              variant="primary"
              label={confirmLabel}
              title={t('fundAdvanced.refunds.actions.confirmReceived.title')}
              description={t('fundAdvanced.refunds.actions.confirmReceived.body', {
                amount,
                name,
              })}
              done={t('fundAdvanced.refunds.actions.confirmReceived.done')}
              run={(repository, fund) => repository.refundAction(fund, refund, 'confirm-received')}
            />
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
              run={(repository, fund, reason) =>
                repository.refundAction(fund, refund, 'reverse', { reason })
              }
            />
          )}
          {can.cancel && (
            <ActionButton
              tripId={tripId}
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
  timeZone,
}: {
  tripId: string;
  fund: Fund;
  members: Membership[];
  people: People;
  viewer: Viewer;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const refunds = useRefunds(tripId, fund.id);
  const open = fund.status === 'OPEN' && !viewer.archived;
  const rows = refunds.data ?? [];
  return (
    <Panel
      headingId="fund-refunds"
      icon={Undo2}
      title={t('fundAdvanced.tabs.refunds')}
      description={t('fundAdvanced.refunds.intro')}
      actions={
        viewer.isOwner && open ? (
          <CreateRefund tripId={tripId} members={members} people={people} />
        ) : null
      }
    >
      <dl className="mb-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-surface-muted px-4 py-3">
          <dt className="text-xs text-muted-foreground">{t('fundAdvanced.refunds.reserved')}</dt>
          <dd className="font-extrabold text-ink">
            <Money value={fund.reserved_refund} />
          </dd>
        </div>
        <div className="rounded-2xl bg-surface-muted px-4 py-3">
          <dt className="text-xs text-muted-foreground">{t('fundAdvanced.refunds.available')}</dt>
          <dd className="font-extrabold text-ink">
            <Money value={fund.available_balance} />
          </dd>
        </div>
      </dl>
      {rows.length === 0 ? (
        <ListState query={refunds} icon="sync" empty={t('fundAdvanced.refunds.empty')} />
      ) : (
        <ul aria-label={t('fundAdvanced.refunds.list')} className="divide-y divide-border">
          {rows.map((refund) => (
            <RefundRow
              key={refund.id}
              tripId={tripId}
              refund={refund}
              people={people}
              viewer={viewer}
              members={members}
              timeZone={timeZone}
              open={open}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}
