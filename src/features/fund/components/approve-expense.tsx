import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, Input } from '@/components/ui/input';
import { deadlineInstant, deadlineLocal } from '@/features/plan/itinerary-model';
import { formatVnd } from '@/lib/format';
import { isPaymentMethod, PAYMENT_METHODS, type PaymentMethod } from '../fund-model';
import type { Expense } from '../fund-repository';
import { ActionButton } from './advanced-shared';
import { Money } from './fund-shared';

/** The Holder approves an expense: when it was paid, how, and what the Fund has left after it. */
export function ApproveExpense({
  tripId,
  expense,
  timeZone,
  left,
  short,
  available,
  onStart,
  onFail,
}: {
  tripId: string;
  expense: Expense;
  timeZone: string;
  /** What the Fund can still spend afterwards; unknown where the list stands alone. */
  left: bigint | null;
  /** The Fund cannot cover it (any more). */
  short: boolean;
  available: boolean;
  onStart: () => void;
  onFail: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [initial, setInitial] = useState('');
  const [paidAt, setPaidAt] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [now, setNow] = useState(0);
  const amount = formatVnd(expense.amount, i18n.language);
  // Untouched, the exact moment already on the expense is kept, seconds included.
  const instant =
    paidAt === initial && expense.paid_at ? expense.paid_at : deadlineInstant(paidAt, timeZone);
  const valid = Boolean(instant) && Date.parse(instant ?? '') <= now;
  return (
    <ActionButton
      tripId={tripId}
      available={available}
      unavailable={short ? t('fundAdvanced.expense.approve.short') : undefined}
      variant="primary"
      label={t('fund.expenses.confirm')}
      title={t('fundAdvanced.expense.approve.title', { title: expense.title })}
      description={t('fundAdvanced.expense.approve.body', { amount })}
      basis={`${expense.version}|${expense.amount}`}
      ready={valid}
      done={t('fund.expenses.done.confirm')}
      onOpenChange={(open) => {
        if (!open) return;
        const moment = Date.now();
        const start =
          expense.paid_at && Date.parse(expense.paid_at) <= moment
            ? expense.paid_at
            : new Date(moment).toISOString();
        const local = deadlineLocal(start, timeZone);
        setNow(moment);
        setInitial(start === expense.paid_at ? local : '');
        setPaidAt(local);
        setMethod(
          isPaymentMethod(expense.payment_method) ? expense.payment_method : PAYMENT_METHODS[0],
        );
      }}
      onStart={onStart}
      onFail={onFail}
      run={(repo, fund) =>
        repo.expenseAction(fund, expense, 'confirm', undefined, {
          paidAt: instant ?? '',
          method,
        })
      }
    >
      <Field
        label={t('fundAdvanced.expense.approve.paidAt')}
        hint={t('fundAdvanced.expense.approve.paidAtHint')}
        error={valid ? undefined : t('fundAdvanced.expense.approve.future')}
      >
        {(control) => (
          <Input
            {...control}
            type="datetime-local"
            value={paidAt}
            max={deadlineLocal(new Date(now).toISOString(), timeZone)}
            onChange={(event) => {
              setNow(Date.now());
              setPaidAt(event.target.value);
            }}
          />
        )}
      </Field>
      <Field label={t('fundAdvanced.expense.approve.method')}>
        {(control) => (
          <select
            {...control}
            className="h-11 w-full rounded-md border border-input bg-surface px-3"
            value={method}
            onChange={(event) => setMethod(event.target.value as PaymentMethod)}
          >
            {PAYMENT_METHODS.map((id) => (
              <option key={id} value={id}>
                {t(`fundAdvanced.expense.approve.methods.${id}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {left !== null && left >= 0n && (
        <p className="flex justify-between gap-3 rounded-2xl bg-surface-muted p-3 text-sm">
          <span>{t('fundAdvanced.expense.balanceAfter')}</span>
          <Money value={left} className="font-bold text-ink" />
        </p>
      )}
    </ActionButton>
  );
}
