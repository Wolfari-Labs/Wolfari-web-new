import { useTranslation } from 'react-i18next';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ratio } from '../fund-model';
import styles from './fund.module.css';

/** The Fund's figures an expense is weighed against. */
export interface Outlook {
  budget: bigint | null;
  paid: bigint;
  waiting: bigint;
  available: bigint;
}

/** What the amount being typed does: a striped piece grows on the budget, and one line says it. */
export function BudgetPreview({ outlook, amount }: { outlook: Outlook; amount: bigint }) {
  const { t, i18n } = useTranslation();
  const { budget, paid, waiting, available } = outlook;
  const money = (value: bigint) => formatVnd(value, i18n.language);
  const left = budget === null ? null : budget - paid - waiting;
  const over = left !== null && amount > left;
  const short = amount > available;
  const share = (value: bigint) => (budget === null ? 0 : ratio(value, budget) * 100);
  const end = Math.min(100, share(paid + waiting + amount));
  const room = left !== null && left > 0n ? left : 0n;
  return (
    <div className={styles.see} aria-live="polite">
      {budget !== null && (
        <>
          <div className={styles.rail}>
            {amount > 0n ? (
              <span
                className={cn(styles.tag, 'tabular-nums')}
                style={{ left: `${end}%`, transform: `translateX(-${end}%)` }}
              >
                + {money(amount)}
              </span>
            ) : (
              <span className="text-[13px] font-semibold text-ink">
                {t('fund.summary.budget', { amount: money(budget) })}
              </span>
            )}
          </div>
          <div className={styles.bar} aria-hidden="true">
            <i style={{ width: `${Math.min(100, share(paid))}%` }} />
            <i style={{ width: `${Math.min(100, share(waiting))}%`, background: 'var(--sun)' }} />
            <i
              className={cn(styles.neu, over && styles.over)}
              style={{ width: `${share(amount < room ? amount : room)}%`, minWidth: 0 }}
            />
          </div>
        </>
      )}
      <p className={cn('tabular-nums', over ? styles.over : short && styles.low)}>
        {amount === 0n
          ? t('fund.preview.empty')
          : over
            ? t('fund.preview.over', { amount: money(amount - left) })
            : short
              ? t('fund.preview.short', { amount: money(amount - available) })
              : t('fund.preview.enough', { amount: money(available - amount) })}
      </p>
    </div>
  );
}
