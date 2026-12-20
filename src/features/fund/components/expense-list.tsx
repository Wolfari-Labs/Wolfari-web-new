import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Send, X } from 'lucide-react';
import { Trash2 } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { EmptyRow } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { formatPlanDay } from '@/features/plan/format';
import { categoryOf, groupExpensesByDay, sum } from '../fund-model';
import type { Expense } from '../fund-repository';
import { expenseReference, subscribeToExpenseReferences } from '../expense-attempt';
import { useFundWrite } from '../queries';
import { Money, Person, ReasonDialog, StatusChip } from './fund-shared';
import { useFailureToast, type People } from '../fund-helpers';
import { AttachReceipt, ReceiptViewer } from './receipts';

const STATUS_TONE = {
  DRAFT: 'neutral',
  SUBMITTED: 'warning',
  CONFIRMED: 'success',
  REJECTED: 'danger',
  REVERSED: 'info',
} as const;

function ExpenseCard({
  tripId,
  expense,
  pendingSubmit,
  people,
  isHolder,
  isOwner,
}: {
  tripId: string;
  expense: Expense;
  pendingSubmit: boolean;
  people: People;
  isHolder: boolean;
  isOwner: boolean;
}) {
  const { t } = useTranslation();
  const failed = useFailureToast();
  const [rejecting, setRejecting] = useState(false);
  const act = useFundWrite(
    tripId,
    (repo, fund, input: { action: 'submit' | 'confirm' | 'reject' | 'delete'; reason?: string }) =>
      repo.expenseAction(fund, expense, input.action, input.reason),
  );
  const category = categoryOf(expense);
  const Icon = category.icon;
  const mine = expense.created_by_user_id === people.me;
  const run = (action: 'submit' | 'confirm' | 'delete') =>
    act.mutate(
      { action },
      {
        onSuccess: () => toast({ title: t(`fund.expenses.done.${action}`), tone: 'success' }),
        onError: failed,
      },
    );

  return (
    <li className="relative flex flex-wrap items-center gap-4 rounded-[20px] border border-border bg-surface p-4 pt-6 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)] sm:flex-nowrap sm:pt-4 sm:pl-5">
      <span
        className={cn(
          'absolute -top-2.5 left-4 rounded-md px-2 py-0.5 text-[10px] font-extrabold tracking-[0.08em] uppercase',
          category.tone,
        )}
      >
        {t(`fund.categories.${category.id}`)}
      </span>
      <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', category.tone)}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold text-ink">{expense.title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <Person userId={expense.created_by_user_id} people={people} size="xs" />
          <span aria-hidden="true">·</span>
          <StatusChip tone={STATUS_TONE[expense.status]}>
            {t(`fund.expenses.status.${expense.status}`)}
          </StatusChip>
          {expense.receipt_available && <ReceiptViewer expense={expense} />}
        </p>
        {expense.rejected_reason && (
          <p className="mt-1.5 text-xs text-danger">
            {t('fund.expenses.rejectedBecause', { reason: expense.rejected_reason })}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 sm:ml-auto">
        <Money
          value={expense.amount}
          className={cn(
            'rounded-full border border-border px-3.5 py-1.5 text-[15px] font-extrabold text-ink',
            expense.status === 'REJECTED' && 'text-muted-foreground line-through',
          )}
        />
        {expense.status === 'DRAFT' && pendingSubmit && (
          <span role="status" className="max-w-44 text-xs text-muted-foreground">
            {t('fund.expenseForm.lockedDraft')}
          </span>
        )}
        {expense.status === 'DRAFT' && !pendingSubmit && (mine || isOwner) && (
          <>
            <AttachReceipt tripId={tripId} expense={expense} />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => run('submit')}
              disabled={act.isPending}
            >
              <Send aria-hidden="true" />
              {t('fund.expenses.submit')}
            </Button>
            <button
              type="button"
              aria-label={t('fund.expenses.delete', { title: expense.title })}
              onClick={() => run('delete')}
              disabled={act.isPending}
              className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          </>
        )}
        {expense.status === 'SUBMITTED' && isHolder && (
          <>
            <Button size="sm" onClick={() => run('confirm')} loading={act.isPending}>
              <Check aria-hidden="true" />
              {t('fund.expenses.confirm')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setRejecting(true)}
              disabled={act.isPending}
            >
              <X aria-hidden="true" />
              {t('fund.expenses.reject')}
            </Button>
          </>
        )}
      </div>
      <ReasonDialog
        open={rejecting}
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

export function ExpenseList({
  tripId,
  recoveryKey,
  expenses,
  timeZone,
  people,
  isHolder,
  isOwner,
}: {
  tripId: string;
  recoveryKey: string;
  expenses: Expense[];
  timeZone: string;
  people: People;
  isHolder: boolean;
  isOwner: boolean;
}) {
  const { t, i18n } = useTranslation();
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
  return (
    <div className="grid gap-7">
      {groupExpensesByDay(expenses, timeZone).map(([day, list]) => {
        const spent = sum(
          list.filter((item) => item.status === 'CONFIRMED').map((item) => item.amount),
        );
        return (
          <section key={day} aria-labelledby={`expenses-${day}`}>
            <div className="mb-4 flex items-center gap-2">
              <h3
                id={`expenses-${day}`}
                className="text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase"
              >
                {formatPlanDay(day, i18n.language, {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </h3>
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-surface-muted px-1.5 text-[10px] font-bold text-muted-foreground">
                {list.length}
              </span>
              {spent > 0n && (
                <span className="ml-auto rounded-full bg-surface-muted px-2.5 py-1 text-[11px] font-bold text-ink">
                  {t('fund.expenses.spent')} <Money value={spent} />
                </span>
              )}
            </div>
            <ul className="grid gap-4">
              {list.map((expense) => (
                <ExpenseCard
                  key={expense.id}
                  pendingSubmit={expense.id === pendingDraft}
                  tripId={tripId}
                  expense={expense}
                  people={people}
                  isHolder={isHolder}
                  isOwner={isOwner}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
