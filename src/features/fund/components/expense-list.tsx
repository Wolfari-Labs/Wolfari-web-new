import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import { Button } from '@/components/ui/button';
import { EmptyRow } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { formatPlanDay } from '@/features/plan/format';
import type { Membership } from '@/features/trips/trips-repository';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { expenseReference, subscribeToExpenseReferences } from '../expense-attempt';
import { useFailureToast, type People } from '../fund-helpers';
import { categoryOf, expenseDay, isPaymentMethod, newestFirst, sum } from '../fund-model';
import { useFundMotion, useHeld } from '../fund-motion';
import type { Expense } from '../fund-repository';
import { useFundWrite } from '../queries';
import { useMovingRows } from '../use-moving-rows';
import { ActionButton } from './advanced-shared';
import type { Look } from './fund-cards';
import { AdvancerField } from './fund-dialogs';
import { ApproveExpense } from './approve-expense';
import { Money, StatusChip } from './fund-shared';
import styles from './fund.module.css';
import { AttachReceipt, ReceiptViewer } from './receipts';

const STATUS_TONE = {
  DRAFT: 'neutral',
  SUBMITTED: 'warning',
  CONFIRMED: 'success',
  REJECTED: 'danger',
  REVERSED: 'neutral',
} as const;

type WriteAction = 'submit' | 'delete' | 'withdraw';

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
  available,
  look,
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
  /** What the Fund can spend now; unknown where the list stands alone. */
  available?: bigint;
  look: Look | null;
}) {
  const { t, i18n } = useTranslation();
  const motion = useFundMotion();
  const failed = useFailureToast();
  const [paying, setPaying] = useState(false);
  const [advancedBy, setAdvancedBy] = useState(expense.advanced_by_user_id ?? '');
  const act = useFundWrite(tripId, (repo, fund, action: WriteAction) =>
    repo.expenseAction(fund, expense, action),
  );
  const category = categoryOf(expense);
  const mine = expense.created_by_user_id === people.me;
  const actions = expense.available_actions;
  const draft = open && expense.status === 'DRAFT' && !pendingSubmit;
  const submitted = open && expense.status === 'SUBMITTED' && !paying;
  const amount = BigInt(expense.amount);
  const short =
    expense.status !== 'SUBMITTED'
      ? 0n
      : expense.shortfall_amount !== undefined && expense.shortfall_amount !== null
        ? BigInt(expense.shortfall_amount)
        : available !== undefined && amount > available
          ? amount - available
          : 0n;
  const canEdit = draft && (actions?.includes('UPDATE') ?? (mine || isOwner));
  const canReject = submitted && (actions?.includes('REJECT') ?? isHolder);
  const canConfirm = submitted && short === 0n && (actions?.includes('CONFIRM') ?? isHolder);
  const hit =
    look === null ||
    (look === 'paid'
      ? expense.status === 'CONFIRMED'
      : look === 'wait'
        ? expense.status === 'SUBMITTED'
        : category.id === look);

  const settle = () => {
    motion.release('spending', 'expenses');
    setPaying(false);
  };
  /** The money pours from the jar to "paid"; the figures follow, then the row changes group. */
  const pay = () => {
    setPaying(true);
    motion.hold('spending', 'expenses');
    motion.expect('[data-num="paid"]', (ms) => {
      motion.later(ms ? 950 : 0, () => motion.release('spending'));
      motion.nod('paid', 1000);
      motion.later(ms, settle);
    });
  };
  const run = async (action: WriteAction) => {
    try {
      await act.mutateAsync(action);
      toast({
        title: t(
          action === 'withdraw' ? 'fundAdvanced.expense.withdrawn' : `fund.expenses.done.${action}`,
        ),
        tone: 'success',
      });
    } catch (error) {
      failed(error);
    }
  };

  const chip =
    expense.status === 'DRAFT' ||
    expense.status === 'REJECTED' ||
    expense.status === 'REVERSED' ||
    (expense.status === 'SUBMITTED' && !canReject && !paying);
  return (
    <li
      data-row={expense.id}
      className={cn(
        styles.it,
        look && (hit ? styles.lit : styles.dimmed),
        (expense.status === 'REJECTED' || expense.status === 'REVERSED') && styles.closed,
      )}
      style={{ '--c': category.color } as CSSProperties}
    >
      <span className={styles.disc} aria-hidden="true">
        <BrandIcon name={category.icon} className={styles.icon} />
      </span>
      <div className={cn(styles.tx, '[overflow-wrap:anywhere]')}>
        <b>{expense.title}</b>
        <small>
          <span>
            {[
              t(`fund.categories.${category.id}`),
              mine ? t('fund.expenses.byYou') : people.name(expense.created_by_user_id),
              formatPlanDay(expenseDay(expense, timeZone), i18n.language, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
              expense.status === 'CONFIRMED' &&
                isPaymentMethod(expense.payment_method) &&
                t(`fundAdvanced.expense.approve.methods.${expense.payment_method}`),
              expense.advanced_by_user_id &&
                t('fundAdvanced.expense.advancedBy', {
                  name: people.name(expense.advanced_by_user_id),
                }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {expense.receipt_available && <ReceiptViewer expense={expense} />}
          {submitted && actions?.includes('WITHDRAW') && (
            <button type="button" disabled={act.isPending} onClick={() => void run('withdraw')}>
              {t('fundAdvanced.expense.withdraw')}
            </button>
          )}
          <AttachReceipt tripId={tripId} expense={expense} available={canEdit} />
          {members.length > 0 && (
            <ActionButton
              tripId={tripId}
              available={canEdit}
              trigger={<button type="button">{t('fundAdvanced.expense.editAdvance')}</button>}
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
          <ActionButton
            tripId={tripId}
            available={
              open && expense.status === 'CONFIRMED' && Boolean(actions?.includes('REVERSE'))
            }
            trigger={<button type="button">{t('fundAdvanced.expense.reverse')}</button>}
            tone="danger"
            label={t('fundAdvanced.expense.reverse')}
            title={t('fundAdvanced.expense.reverse')}
            reason={{ label: t('fundAdvanced.common.reason') }}
            description={t('fundAdvanced.expense.reverseBody', { title: expense.title })}
            done={t('fundAdvanced.expense.reversed')}
            onStart={() => motion.expect('[data-num="paid"]')}
            onFail={() => motion.forget()}
            run={(repo, fund, reason) => repo.expenseAction(fund, expense, 'reverse', reason)}
          />
        </small>
        {expense.rejected_reason && (
          <p className={styles.need}>
            {t('fund.expenses.rejectedBecause', { reason: expense.rejected_reason })}
          </p>
        )}
        {short > 0n && !paying && (
          <p className={cn(styles.need, 'tabular-nums')}>
            {t('fundAdvanced.expense.shortfall')} <Money value={short} />
          </p>
        )}
        {paying && (
          <p role="status" className={cn(styles.need, styles.full)}>
            {t('fund.expenses.paying')}
          </p>
        )}
        {expense.status === 'DRAFT' && pendingSubmit && (
          <p role="status" className={cn(styles.need, styles.full)}>
            {t('fund.expenseForm.lockedDraft')}
          </p>
        )}
      </div>
      <span className={cn(styles.end, (draft || canReject) && styles.wide)}>
        {chip && (
          <StatusChip tone={STATUS_TONE[expense.status]}>
            {t(`fund.expenses.status.${expense.status}`)}
          </StatusChip>
        )}
        {draft && (actions?.includes('DELETE') ?? (mine || isOwner)) && (
          <button
            type="button"
            aria-label={t('fund.expenses.delete', { title: expense.title })}
            onClick={() => void run('delete')}
            disabled={act.isPending}
            className={styles.bin}
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        )}
        {draft && (actions?.includes('SUBMIT') ?? (mine || isOwner)) && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void run('submit')}
            disabled={act.isPending}
          >
            {t('fund.expenses.submit')}
          </Button>
        )}
        <ActionButton
          tripId={tripId}
          available={canReject}
          variant="ghost"
          tone="danger"
          label={t('fund.expenses.reject')}
          title={t('fund.expenses.rejectTitle', { title: expense.title })}
          confirmLabel={t('fund.rejectConfirm')}
          reason={{ label: t('fund.reason'), maxLength: 500 }}
          disabled={act.isPending}
          done={t('fund.expenses.done.reject')}
          run={(repo, fund, reason) => repo.expenseAction(fund, expense, 'reject', reason)}
        />
        <ApproveExpense
          tripId={tripId}
          expense={expense}
          timeZone={timeZone}
          left={available === undefined ? null : available - amount}
          short={expense.status === 'SUBMITTED' && short > 0n}
          available={canConfirm}
          onStart={pay}
          onFail={() => {
            motion.forget();
            settle();
          }}
        />
        <b className={styles.money} data-cost={expense.id}>
          <Money value={expense.amount} />
        </b>
      </span>
    </li>
  );
}

const GROUPS = ['todo', 'waiting', 'paid', 'closed'] as const;

export function ExpenseList({
  tripId,
  members = [],
  open = true,
  recoveryKey,
  expenses: latest,
  timeZone,
  people,
  isHolder,
  isOwner,
  available,
  look = null,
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
  available?: bigint;
  look?: Look | null;
}) {
  const { t, i18n } = useTranslation();
  const motion = useFundMotion();
  const list = useRef<HTMLUListElement>(null);
  const expenses = useHeld('expenses', latest);
  const pendingDraft = useSyncExternalStore(
    subscribeToExpenseReferences,
    () => expenseReference(recoveryKey)?.draftId ?? null,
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
  const groups = GROUPS.map((id) => ({
    id,
    items: ordered.filter((item) => groupOf(item) === id),
  })).filter((group) => group.items.length > 0);
  useMovingRows(
    list,
    groups.map((group) => `${group.id}:${group.items.map((item) => item.id).join()}`).join('|'),
  );

  // An amount the reader just sent for approval flies up to the card that counts it.
  const statuses = useRef<Map<string, Expense['status']> | null>(null);
  useLayoutEffect(() => {
    const before = statuses.current;
    statuses.current = new Map(expenses.map((item) => [item.id, item.status]));
    if (!before) return;
    const sent = expenses.find(
      (item) =>
        item.status === 'SUBMITTED' &&
        item.created_by_user_id === people.me &&
        before.get(item.id) !== 'SUBMITTED',
    );
    if (sent)
      motion.later(260, () => motion.toWaiting(sent.id, formatVnd(sent.amount, i18n.language)));
  }, [expenses, people.me, motion, i18n.language]);

  if (expenses.length === 0)
    return <EmptyRow icon="receipt" title={t('fund.expenses.emptyTitle')} />;
  return (
    // One list for every group: a row that changes group keeps its open dialog and running write.
    <ul ref={list} className="grid grid-cols-1 gap-2.5">
      {groups.flatMap((group, index) => [
        <li key={group.id} className={cn(styles.gh, index > 0 && 'mt-2.5')} data-slide="">
          <h3>{t(`fund.expenses.groups.${group.id}`)}</h3>
          <span className={cn(styles.gs, 'tabular-nums')}>
            {t('fund.expenses.count', { count: group.items.length })} ·{' '}
            <Money value={sum(group.items.map((item) => item.amount))} />
          </span>
        </li>,
        ...group.items.map((expense) => (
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
            available={available}
            look={look}
          />
        )),
      ])}
    </ul>
  );
}
