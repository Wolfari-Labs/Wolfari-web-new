import { useTranslation } from 'react-i18next';
import { ArrowDownLeft, ArrowUpRight, BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ContributionRequest, Expense, LedgerEntry } from '../fund-repository';
import { Money } from './fund-shared';
import { type People } from '../fund-helpers';

/** The Fund's ledger, newest first, exactly as the server recorded it. */
export function LedgerList({
  entries,
  expenses,
  requests,
  people,
  timeZone,
}: {
  entries: LedgerEntry[];
  expenses: Expense[];
  requests: ContributionRequest[];
  people: People;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  if (entries.length === 0)
    return (
      <div className="rounded-[20px] border border-dashed border-border px-6 py-14 text-center">
        <BookOpen className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 font-bold text-ink">{t('fund.ledger.emptyTitle')}</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          {t('fund.ledger.emptyBody')}
        </p>
      </div>
    );
  const expenseTitle = new Map(expenses.map((item) => [item.id, item.title]));
  const contributor = new Map(
    requests.flatMap((request) =>
      request.contributions.map((item) => [item.id, item.member_user_id] as const),
    ),
  );
  const when = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'vi-VN', {
    timeZone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="overflow-hidden rounded-[20px] border border-border bg-surface">
      <ol aria-label={t('fund.ledger.label')} className="divide-y divide-border">
        {entries.map((entry) => {
          const incoming = entry.direction === 'IN';
          const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
          const subject =
            (entry.expense_id && expenseTitle.get(entry.expense_id)) ||
            (entry.contribution_id &&
              t('fund.ledger.from', {
                name: people.name(contributor.get(entry.contribution_id) ?? null),
              })) ||
            entry.reason ||
            '';
          return (
            <li key={entry.id} className="flex items-center gap-4 px-5 py-3.5">
              <span
                className={cn(
                  'grid size-10 shrink-0 place-items-center rounded-full',
                  incoming ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-ink">
                  {t(`fund.ledger.type.${entry.transaction_type}`)}
                  {subject && (
                    <span className="font-medium text-muted-foreground"> · {subject}</span>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">
                  #{entry.sequence} · {when.format(new Date(entry.created_at))}
                </span>
              </span>
              <span className="text-right">
                <Money
                  value={entry.amount}
                  signed={entry.direction}
                  className={cn(
                    'block text-sm font-extrabold',
                    incoming ? 'text-success' : 'text-danger',
                  )}
                />
                <span className="text-[11px] text-muted-foreground">
                  {t('fund.ledger.balanceAfter')} <Money value={entry.balance_after} />
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
