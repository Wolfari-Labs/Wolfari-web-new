import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MoreHorizontal } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/input';
import { formatVnd } from '@/lib/format';
import { reportTransfer, type People } from '../fund-helpers';
import type { Contribution } from '../fund-repository';
import { ActionButton, ActionDialog } from './advanced-shared';
import { MoneyInput } from './fund-dialogs';
import { ReceiptPicker } from './receipts';

type Props = {
  tripId: string;
  contribution: Contribution;
  people: People;
  /** Whether the action is offered now. An open dialog stays and says when it no longer is. */
  available: boolean;
};

/** The current Holder must attest to receiving this exact payment from the old Holder. */
export function PreviousHolderConfirmation({
  tripId,
  contribution,
  people,
  available,
  onStart,
  onFail,
}: Props & { onStart?: () => void; onFail?: () => void }) {
  const { t, i18n } = useTranslation();
  // The tick belongs to what was on screen: a changed payment has to be checked again.
  const about = [
    contribution.version,
    contribution.amount,
    contribution.recipient_holder_user_id,
  ].join('|');
  const [checked, setChecked] = useState<string | null>(null);
  const verified = checked === about;
  return (
    <ActionButton
      tripId={tripId}
      available={available}
      variant="primary"
      label={t('fund.contributions.confirm')}
      title={t('fundAdvanced.contribution.handover')}
      description={t('fundAdvanced.contribution.handoverBody', {
        name: people.name(contribution.member_user_id),
        amount: formatVnd(contribution.amount, i18n.language),
        holder: people.name(contribution.recipient_holder_user_id ?? null),
      })}
      ready={verified}
      done={t('fund.contributions.done.confirm')}
      onOpenChange={() => setChecked(null)}
      onStart={onStart}
      onFail={onFail}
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
          onChange={(event) => setChecked(event.target.checked ? about : null)}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        {t('fundAdvanced.contribution.verified')}
      </label>
      {available && checked !== null && !verified && (
        <p role="alert" className="text-sm font-semibold text-warning">
          {t('fundAdvanced.contribution.verifyAgain')}
        </p>
      )}
    </ActionButton>
  );
}

/** For someone who already sent the money when there is no payment window to say it in. */
export function ReportTransfer({
  tripId,
  contribution,
  people,
  available,
  formerHolder,
  disabled,
}: Props & {
  /** The money went to a Holder who has changed since. */
  formerHolder: boolean;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const amount = formatVnd(contribution.amount, i18n.language);
  return (
    <ActionButton
      tripId={tripId}
      available={available}
      disabled={disabled}
      variant="secondary"
      label={t('fund.contributions.report')}
      title={t('fundAdvanced.evidence.title')}
      description={
        formerHolder
          ? t('fundAdvanced.evidence.bodyOld', {
              amount,
              holder: people.name(contribution.recipient_holder_user_id ?? null),
            })
          : t('fundAdvanced.evidence.body', { amount })
      }
      basis={contribution.amount}
      done={t('fund.contributions.done.report')}
      onOpenChange={() => setFile(null)}
      run={(repo, fund) => reportTransfer(repo, fund, contribution, file)}
    >
      <ReceiptPicker
        file={file}
        onChange={setFile}
        label={t('fundAdvanced.evidence.field')}
        hint={t('fundAdvanced.evidence.hint')}
      />
    </ActionButton>
  );
}

const MENU = [
  { id: 'amount', needs: 'UPDATE_AMOUNT' },
  { id: 'waive', needs: 'WAIVE' },
  { id: 'cancel', needs: 'CANCEL' },
  { id: 'reverse', needs: 'REVERSE' },
] as const;
type MenuAction = (typeof MENU)[number]['id'];

/** Management and corrections are offered only when the server evaluated the viewer. */
export function ContributionManagement({ tripId, contribution, people, available }: Props) {
  const { t, i18n } = useTranslation();
  const [chosen, setChosen] = useState<MenuAction | null>(null);
  const [amount, setAmount] = useState(contribution.amount);
  const actions = available ? contribution.available_actions : undefined;
  const items = MENU.filter((item) => actions?.includes(item.needs));
  const name = people.name(contribution.member_user_id);
  const context = { name, amount: formatVnd(contribution.amount, i18n.language) };
  const text = (action: MenuAction) =>
    action === 'amount'
      ? {
          label: t('fundAdvanced.contribution.edit'),
          hint: t('fundAdvanced.contribution.editHint'),
          body: t('fundAdvanced.contribution.editBody', context),
          done: t('fundAdvanced.contribution.edited'),
        }
      : {
          label: t(`fundAdvanced.contribution.${action}.label`),
          hint: t(`fundAdvanced.contribution.${action}.hint`),
          body: t(`fundAdvanced.contribution.${action}.body`, context),
          done: t(`fundAdvanced.contribution.${action}.done`),
        };
  const dialog = chosen && text(chosen);
  return (
    <>
      <ActionButton
        tripId={tripId}
        available={Boolean(actions?.includes('REISSUE'))}
        label={t('fundAdvanced.contribution.reissue.label')}
        title={t('fundAdvanced.contribution.reissue.label')}
        description={
          <Explained
            hint={t('fundAdvanced.contribution.reissue.hint')}
            body={t('fundAdvanced.contribution.reissue.body', context)}
          />
        }
        basis={contribution.amount}
        reason={{ label: t('fundAdvanced.common.reason') }}
        done={t('fundAdvanced.contribution.reissue.done')}
        run={(repo, fund, reason) =>
          repo.contributionAction(fund, contribution, { action: 'reissue', reason })
        }
      />
      {items.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={t('fundAdvanced.contribution.manage', { name })}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
            >
              <MoreHorizontal className="size-4.5" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-[min(20rem,calc(100vw-2rem))]">
            {items.map(({ id }) => (
              <DropdownMenuItem
                key={id}
                onSelect={() => {
                  setAmount(contribution.amount);
                  setChosen(id);
                }}
                className="flex-col items-start justify-center gap-0.5 py-2"
              >
                <span className="font-semibold">{text(id).label}</span>{' '}
                <span className="text-xs leading-4 font-normal text-muted-foreground">
                  {text(id).hint}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {/* Outside the menu, which is gone as soon as something is chosen from it. */}
      {chosen && dialog && (
        <ActionDialog
          key={chosen}
          open
          onOpenChange={(open) => !open && setChosen(null)}
          tripId={tripId}
          available={items.some((item) => item.id === chosen)}
          title={dialog.label}
          confirmLabel={dialog.label}
          description={<Explained hint={dialog.hint} body={dialog.body} />}
          tone={chosen === 'amount' ? 'primary' : 'danger'}
          basis={contribution.amount}
          reason={chosen === 'amount' ? undefined : { label: t('fundAdvanced.common.reason') }}
          ready={
            chosen !== 'amount' ||
            (Boolean(amount) && amount !== '0' && amount !== contribution.amount)
          }
          done={dialog.done}
          run={(repo, fund, reason) =>
            repo.contributionAction(
              fund,
              contribution,
              chosen === 'amount' ? { action: 'amount', amount } : { action: chosen, reason },
            )
          }
        >
          {chosen === 'amount' && (
            <Field label={t('fund.requestForm.amount')}>
              {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} />}
            </Field>
          )}
        </ActionDialog>
      )}
    </>
  );
}

/** When to use an action, then what it does. */
function Explained({ hint, body }: { hint: string; body: string }) {
  return (
    <>
      <span className="block font-semibold text-ink">{hint}</span>
      <span className="mt-1 block">{body}</span>
    </>
  );
}
