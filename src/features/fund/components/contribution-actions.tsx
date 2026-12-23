import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, RefreshCw } from 'lucide-react';
import { Field } from '@/components/ui/input';
import { formatVnd } from '@/lib/format';
import type { Contribution } from '../fund-repository';
import type { People } from '../fund-helpers';
import { ActionButton } from './advanced-shared';
import { MoneyInput } from './fund-dialogs';

type Props = { tripId: string; contribution: Contribution; people: People };

/** The current Holder must attest to receiving this exact payment from the old Holder. */
export function PreviousHolderConfirmation({ tripId, contribution, people }: Props) {
  const { t, i18n } = useTranslation();
  const [verified, setVerified] = useState(false);
  return (
    <ActionButton
      tripId={tripId}
      variant="primary"
      icon={Check}
      label={t('fund.contributions.confirm')}
      title={t('fundAdvanced.contribution.handover')}
      description={t('fundAdvanced.contribution.handoverBody', {
        name: people.name(contribution.member_user_id),
        amount: formatVnd(contribution.amount, i18n.language),
        holder: people.name(contribution.recipient_holder_user_id ?? null),
      })}
      ready={verified}
      done={t('fund.contributions.done.confirm')}
      onOpenChange={() => setVerified(false)}
      run={(repo, fund) =>
        repo.contributionAction(fund, contribution, {
          action: 'confirm',
          previousHolderTransferConfirmed: verified ? true : undefined,
        })
      }
    >
      <label className="flex items-start gap-3 rounded-2xl bg-surface-muted p-3 text-sm">
        <input
          type="checkbox"
          checked={verified}
          onChange={(event) => setVerified(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        {t('fundAdvanced.contribution.verified')}
      </label>
    </ActionButton>
  );
}

/** Management and corrections are offered only when the server evaluated the viewer. */
export function ContributionManagement({ tripId, contribution, people }: Props) {
  const { t, i18n } = useTranslation();
  const [amount, setAmount] = useState(contribution.amount);
  const actions = contribution.available_actions;
  if (!actions) return null;
  const context = {
    name: people.name(contribution.member_user_id),
    amount: formatVnd(contribution.amount, i18n.language),
  };
  const reasonAction = (action: 'reissue' | 'waive' | 'cancel' | 'reverse') => (
    <ActionButton
      tripId={tripId}
      icon={action === 'reissue' ? RefreshCw : undefined}
      label={t(`fundAdvanced.contribution.${action}.label`)}
      title={t(`fundAdvanced.contribution.${action}.label`)}
      description={t(`fundAdvanced.contribution.${action}.body`, context)}
      tone={action === 'reissue' ? 'primary' : 'danger'}
      reason={{ label: t('fundAdvanced.common.reason') }}
      done={t(`fundAdvanced.contribution.${action}.done`)}
      run={(repo, fund, reason) => repo.contributionAction(fund, contribution, { action, reason })}
    />
  );
  const canEdit = actions.includes('UPDATE_AMOUNT');
  return (
    <>
      {actions.includes('REISSUE') && reasonAction('reissue')}
      {actions.includes('REVERSE') && reasonAction('reverse')}
      {(canEdit || actions.includes('WAIVE') || actions.includes('CANCEL')) && (
        <details className="text-right text-sm">
          <summary className="cursor-pointer rounded-xl px-3 py-2 font-semibold text-primary hover:bg-surface-muted">
            {t('fundAdvanced.contribution.manage')}
          </summary>
          <div className="mt-1 flex flex-wrap justify-end gap-2">
            {canEdit && (
              <ActionButton
                tripId={tripId}
                label={t('fundAdvanced.contribution.edit')}
                title={t('fundAdvanced.contribution.edit')}
                description={t('fundAdvanced.contribution.editBody', context)}
                ready={Boolean(amount) && amount !== '0' && amount !== contribution.amount}
                done={t('fundAdvanced.contribution.edited')}
                onOpenChange={() => setAmount(contribution.amount)}
                run={(repo, fund) =>
                  repo.contributionAction(fund, contribution, { action: 'amount', amount })
                }
              >
                <Field label={t('fund.requestForm.amount')}>
                  {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} />}
                </Field>
              </ActionButton>
            )}
            {actions.includes('WAIVE') && reasonAction('waive')}
            {actions.includes('CANCEL') && reasonAction('cancel')}
          </div>
        </details>
      )}
    </>
  );
}
