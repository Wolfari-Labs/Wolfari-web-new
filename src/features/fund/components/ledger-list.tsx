import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyRow } from '@/components/ui/states';
import { formatPlanDay } from '@/features/plan/format';
import { localDate } from '@/features/plan/itinerary-model';
import { cn } from '@/lib/utils';
import type { Refund } from '../advanced-repository';
import { useWho, type People } from '../fund-helpers';
import { useFundMotion } from '../fund-motion';
import type { ContributionRequest, Expense, LedgerEntry } from '../fund-repository';
import { Money } from './fund-shared';
import styles from './fund.module.css';

/** The Fund's ledger, newest first, exactly as the server recorded it, on one thread. */
export function LedgerList({
  entries,
  expenses,
  requests,
  refunds,
  people,
  timeZone,
}: {
  entries: LedgerEntry[];
  expenses: Expense[];
  requests: ContributionRequest[];
  refunds: Refund[];
  people: People;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const motion = useFundMotion();
  const who = useWho(people);
  const list = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => motion.thread(list.current), [motion]);
  if (entries.length === 0) return <EmptyRow icon="export" title={t('fund.ledger.emptyTitle')} />;
  const expenseTitle = new Map(expenses.map((item) => [item.id, item.title]));
  const refunded = new Map(refunds.map((item) => [item.id, item.member_user_id]));
  const contributed = new Map(
    requests.flatMap((request) =>
      request.contributions.map(
        (item) => [item.id, `${request.title} · ${who(item.member_user_id)}`] as const,
      ),
    ),
  );
  const nameOf = (entry: LedgerEntry) => {
    const type = t(`fund.ledger.type.${entry.transaction_type}`);
    const person = refunded.get(entry.refund_id ?? '');
    const subject =
      expenseTitle.get(entry.expense_id ?? '') ??
      contributed.get(entry.contribution_id ?? '') ??
      (person && who(person));
    if (entry.transaction_type === 'EXPENSE' || entry.transaction_type === 'CONTRIBUTION')
      return subject ?? type;
    return [type, subject ?? entry.reason].filter(Boolean).join(' · ');
  };

  return (
    <section className={cn(styles.card, styles.box)} data-slide="">
      <h3>{t('fund.ledger.label')}</h3>
      <ol ref={list} aria-label={t('fund.ledger.label')} className={styles.led}>
        <li className={styles.wire} data-thread="" aria-hidden="true" />
        {entries.map((entry) => {
          const incoming = entry.direction === 'IN';
          return (
            <li key={entry.id} className={styles.ent} data-line="">
              <span className={styles.dot} aria-hidden="true">
                <i className={incoming ? undefined : styles.out} data-dot="">
                  {incoming ? '+' : '−'}
                </i>
              </span>
              <div className={styles.tx} data-text="">
                <b>{nameOf(entry)}</b>
                <small>
                  {formatPlanDay(localDate(entry.created_at, timeZone), i18n.language, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </small>
              </div>
              <div className="text-right" data-sum="">
                <b className={incoming ? 'text-success' : 'text-ink'}>
                  <Money value={entry.amount} signed={entry.direction} />
                </b>
                <small className="block text-[13px] text-muted-foreground">
                  {t('fund.ledger.balanceAfter')} <Money value={entry.balance_after} />
                </small>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
