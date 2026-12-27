import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Send } from 'lucide-react';
import { Trash2 } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { EmptyRow } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { formatPlanDay } from '@/features/plan/format';
import { categoryOf, expenseDay, newestFirst } from '../fund-model';
import type { Expense } from '../fund-repository';
import { expenseReference, subscribeToExpenseReferences } from '../expense-attempt';
import { useFundWrite } from '../queries';
import { Money, ReasonDialog, StatusChip } from './fund-shared';
import { useFailureToast, type People } from '../fund-helpers';
import { AttachReceipt, ReceiptViewer } from './receipts';
import { ActionButton } from './advanced-shared';
import { AdvancerField } from './fund-dialogs';
import type { Membership } from '@/features/trips/trips-repository';

const STATUS_TONE = {
  DRAFT: 'neutral',
  SUBMITTED: 'warning',
  CONFIRMED: 'success',
  REJECTED: 'danger',
  REVERSED: 'info',
} as const;

function ExpenseCard({
  tripId,
  members,
  open,
  expense,
  pendingSubmit,
  people,
  isHolder,
  isOwner,
  timeZone,
  last,
}: {
  tripId: string;
  members: Membership[];
  open: boolean;
  expense: Expense;
  pendingSubmit: boolean;
  people: People;
  isHolder: boolean;
  isOwner: boolean;
  timeZone: string;
  /** The last row of its group closes the card. */
  last: boolean;
}) {
  const { t, i18n } = useTranslation();
  const failed = useFailureToast();
  const [rejecting, setRejecting] = useState(false);
  const [advancedBy, setAdvancedBy] = useState(expense.advanced_by_user_id ?? '');
  const act = useFundWrite(
    tripId,
    (repo, fund, input: { action: 'submit' | 'confirm' | 'reject' | 'delete'; reason?: string }) =>
      repo.expenseAction(fund, expense, input.action, input.reason),
  );
  const category = categoryOf(expense);
  const Icon = category.icon;
  const mine = expense.created_by_user_id === people.me;
  const actions = expense.available_actions;
  const draft = open && expense.status === 'DRAFT' && !pendingSubmit;
  const submitted = open && expense.status === 'SUBMITTED';
  const short = Boolean(expense.shortfall_amount && expense.shortfall_amount !== '0');
  const run = (action: 'submit' | 'confirm' | 'delete') =>
    act.mutate(
      { action },
      {
        onSuccess: () => toast({ title: t(`fund.expenses.done.${action}`), tone: 'success' }),
        onError: failed,
      },
    );

  return (
    <li
      className={cn(
        'relative flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-2 border-x border-border bg-surface px-4 py-3 @min-[34rem]/ledger:px-6',
        "before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-border before:content-['']",
        last && 'mb-5 rounded-b-[24px] border-b pb-4',
      )}
    >
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-full', category.tone)}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-[1_1_9rem] [overflow-wrap:anywhere]">
        <p className="text-[15px] font-semibold text-ink">{expense.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
          <span>
            {mine ? t('fund.expenses.byYou') : people.name(expense.created_by_user_id)},{' '}
            {formatPlanDay(expenseDay(expense, timeZone), i18n.language, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </span>
          {expense.receipt_available && <ReceiptViewer expense={expense} />}
        </p>
        {expense.rejected_reason && (
          <p className="mt-1.5 text-xs text-danger">
            {t('fund.expenses.rejectedBecause', { reason: expense.rejected_reason })}
          </p>
        )}
        {expense.advanced_by_user_id && (
          <p className="mt-1 text-xs text-muted-foreground">
            {t('fundAdvanced.expense.advancedBy', {
              name: people.name(expense.advanced_by_user_id),
            })}
          </p>
        )}
        {submitted && (short || expense.available_balance_after !== undefined) && (
          <p
            className={cn(
              'mt-1 text-xs',
              short ? 'font-semibold text-warning' : 'text-muted-foreground',
            )}
          >
            {t(short ? 'fundAdvanced.expense.shortfall' : 'fundAdvanced.expense.balanceAfter')}{' '}
            <Money
              value={(short ? expense.shortfall_amount : expense.available_balance_after) ?? '0'}
            />
          </p>
        )}
      </div>
      <span className="flex max-w-full min-w-0 items-center justify-end gap-x-4 gap-y-1 @max-[34rem]/ledger:basis-full @max-[34rem]/ledger:flex-row-reverse @max-[34rem]/ledger:justify-between @max-[34rem]/ledger:pl-[3.375rem]">
        <StatusChip tone={STATUS_TONE[expense.status]}>
          {t(`fund.expenses.status.${expense.status}`)}
        </StatusChip>
        <Money
          value={expense.amount}
          className={cn(
            'min-w-28 text-right text-[15px] font-bold [overflow-wrap:anywhere] text-ink @max-[34rem]/ledger:min-w-0 @max-[34rem]/ledger:text-left',
            expense.status === 'REJECTED' && 'text-muted-foreground line-through',
          )}
        />
      </span>
      <div className="flex min-w-0 basis-full flex-wrap items-center justify-end gap-2 empty:hidden [&_button]:max-w-full [&_button]:whitespace-normal">
        {expense.status === 'DRAFT' && pendingSubmit && (
          <span role="status" className="max-w-44 text-xs text-muted-foreground">
            {t('fund.expenseForm.lockedDraft')}
          </span>
        )}
        {draft && (actions?.includes('UPDATE') ?? (mine || isOwner)) && (
          <AttachReceipt tripId={tripId} expense={expense} />
        )}
        {draft && (actions?.includes('DELETE') ?? (mine || isOwner)) && (
          <button
            type="button"
            aria-label={t('fund.expenses.delete', { title: expense.title })}
            onClick={() => run('delete')}
            disabled={act.isPending}
            className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-danger-soft hover:text-danger"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        )}
        {draft && members.length > 0 && (actions?.includes('UPDATE') ?? (mine || isOwner)) && (
          <ActionButton
            tripId={tripId}
            label={t('fundAdvanced.expense.editAdvance')}
            title={t('fundAdvanced.expense.editAdvance')}
            description={expense.title}
            done={t('fundAdvanced.expense.advanceSaved')}
            ready={
              advancedBy !== (expense.advanced_by_user_id ?? '') &&
              (!advancedBy || members.some((member) => member.user_id === advancedBy))
            }
            onOpenChange={() => setAdvancedBy(expense.advanced_by_user_id ?? '')}
            run={(repo, fund) => repo.setExpenseAdvancer(fund, expense, advancedBy || null)}
          >
            <AdvancerField members={members} value={advancedBy} onChange={setAdvancedBy} />
          </ActionButton>
        )}
        {draft && (actions?.includes('SUBMIT') ?? (mine || isOwner)) && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => run('submit')}
            disabled={act.isPending}
          >
            <Send aria-hidden="true" />
            {t('fund.expenses.submit')}
          </Button>
        )}
        {submitted && actions?.includes('WITHDRAW') && (
          <ActionButton
            tripId={tripId}
            label={t('fundAdvanced.expense.withdraw')}
            title={t('fundAdvanced.expense.withdraw')}
            description={t('fundAdvanced.expense.withdrawBody', { title: expense.title })}
            done={t('fundAdvanced.expense.withdrawn')}
            run={(repo, fund) => repo.expenseAction(fund, expense, 'withdraw')}
          />
        )}
        {open && expense.status === 'CONFIRMED' && actions?.includes('REVERSE') && (
          <ActionButton
            tripId={tripId}
            tone="danger"
            label={t('fundAdvanced.expense.reverse')}
            title={t('fundAdvanced.expense.reverse')}
            reason={{ label: t('fundAdvanced.common.reason') }}
            description={t('fundAdvanced.expense.reverseBody', { title: expense.title })}
            done={t('fundAdvanced.expense.reversed')}
            run={(repo, fund, reason) => repo.expenseAction(fund, expense, 'reverse', reason)}
          />
        )}
        {submitted && (actions?.includes('REJECT') ?? isHolder) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setRejecting(true)}
            disabled={act.isPending}
          >
            {t('fund.expenses.reject')}
          </Button>
        )}
        {submitted && !short && (actions?.includes('CONFIRM') ?? isHolder) && (
          <Button size="sm" onClick={() => run('confirm')} loading={act.isPending}>
            <Check aria-hidden="true" />
            {t('fund.expenses.confirm')}
          </Button>
        )}
      </div>
      <ReasonDialog
        open={rejecting && submitted && (actions?.includes('REJECT') ?? isHolder)}
        onOpenChange={setRejecting}
        title={t('fund.expenses.rejectTitle', { title: expense.title })}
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

const GROUPS = ['todo', 'waiting', 'paid', 'closed'] as const;

export function ExpenseList({
  tripId,
  members = [],
  open = true,
  recoveryKey,
  expenses,
  timeZone,
  people,
  isHolder,
  isOwner,
}: {
  tripId: string;
  members?: Membership[];
  open?: boolean;
  recoveryKey: string;
  expenses: Expense[];
  timeZone: string;
  people: People;
  isHolder: boolean;
  isOwner: boolean;
}) {
  const { t } = useTranslation();
  const pendingDraft = useSyncExternalStore(
    subscribeToExpenseReferences,
    () => expenseReference(recoveryKey)?.draftId ?? null,
  );
  if (expenses.length === 0)
    return (
      <EmptyRow
        icon="receipt"
        title={t('fund.expenses.emptyTitle')}
        body={t('fund.expenses.emptyBody')}
      />
    );
  const groupOf = (item: Expense): (typeof GROUPS)[number] => {
    if (item.status === 'CONFIRMED') return 'paid';
    if (item.status === 'REJECTED' || item.status === 'REVERSED') return 'closed';
    const actions = item.available_actions;
    const canAct =
      item.status === 'DRAFT'
        ? (actions?.includes('SUBMIT') ?? (item.created_by_user_id === people.me || isOwner))
        : actions
          ? actions.includes('CONFIRM') || actions.includes('REJECT')
          : isHolder;
    return open && canAct ? 'todo' : 'waiting';
  };
  const ordered = newestFirst(expenses);
  return (
    // One list for every group: a row that changes group keeps its open dialog and running write.
    <ul className="-mb-5">
      {GROUPS.flatMap((group) => {
        const list = ordered.filter((item) => groupOf(item) === group);
        if (list.length === 0) return [];
        return [
          <li
            key={group}
            className="rounded-t-[24px] border border-b-0 border-border bg-surface px-4 pt-4 pb-1 @min-[34rem]/ledger:px-6 [&+li]:before:hidden"
          >
            <h3 className="text-lg font-bold text-ink">{t(`fund.expenses.groups.${group}`)}</h3>
          </li>,
          ...list.map((expense, index) => (
            <ExpenseCard
              key={expense.id}
              members={members}
              open={open}
              pendingSubmit={expense.id === pendingDraft}
              tripId={tripId}
              expense={expense}
              people={people}
              isHolder={isHolder}
              isOwner={isOwner}
              timeZone={timeZone}
              last={index === list.length - 1}
            />
          )),
        ];
      })}
    </ul>
  );
}
