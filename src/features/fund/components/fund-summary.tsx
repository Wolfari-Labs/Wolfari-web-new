import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Landmark, ShieldAlert } from 'lucide-react';
import { BadgeCheck } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { memberTotals, ratio, receivingAccount, spentByCategory, sum } from '../fund-model';
import type { ContributionRequest, Destination, Expense, Fund } from '../fund-repository';
import { useFundWrite } from '../queries';
import { Money, Person } from './fund-shared';
import { useFailureToast, type People } from '../fund-helpers';

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[24px] border border-border bg-surface p-5">
      <h3 className="mb-3 text-lg font-bold text-ink">{title}</h3>
      {children}
    </section>
  );
}

/** Where the money went: only the categories that were paid for. */
export function SpendingSummary({ expenses }: { expenses: Expense[] }) {
  const { t } = useTranslation();
  const categories = spentByCategory(expenses).filter((item) => item.amount > 0n);
  const spent = sum(
    expenses.filter((item) => item.status === 'CONFIRMED').map((item) => item.amount),
  );
  return (
    <Card title={t('fund.summary.byCategory')}>
      {categories.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('fund.summary.nothingSpent')}</p>
      ) : (
        <ul className="grid gap-3.5">
          {categories.map(({ category, amount }) => (
            <li key={category.id} className="flex items-center gap-3">
              <span
                className={cn(
                  'grid size-9 shrink-0 place-items-center rounded-full',
                  category.tone,
                )}
              >
                <category.icon className="size-4.5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap justify-between gap-x-3 text-[15px]">
                  <span>{t(`fund.categories.${category.id}`)}</span>
                  <Money value={amount} className="font-semibold text-ink" />
                </span>
                <span className="mt-1.5 block h-[5px] overflow-hidden rounded-full bg-surface-sunken">
                  <span
                    className="fill-in block h-full rounded-full bg-primary"
                    style={{ width: `${ratio(amount, spent) * 100}%` }}
                  />
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** What each member put in and still owes, over every contribution request. */
export function MemberSummary({
  requests,
  requestStatus,
  people,
}: {
  requests: ContributionRequest[];
  requestStatus: ReactNode;
  people: People;
}) {
  const { t } = useTranslation();
  const totals = memberTotals(requests).sort((first, second) =>
    second.paid > first.paid ? 1 : -1,
  );
  const top = totals.reduce((max, item) => (item.paid > max ? item.paid : max), 0n);
  return (
    <Card title={t('fund.summary.members')}>
      {requestStatus ??
        (totals.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('fund.summary.noMembers')}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3">
            {totals.map((item) => (
              <li key={item.userId}>
                <div className="flex items-center justify-between gap-2 text-sm font-semibold text-ink">
                  <Person userId={item.userId} people={people} />
                  <Money value={item.paid} className="shrink-0 font-bold text-success" />
                </div>
                <div className="mt-1.5 flex items-center gap-2 pl-10">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                    <span
                      className="fill-in block h-full rounded-full bg-success"
                      style={{ width: `${ratio(item.paid, top) * 100}%` }}
                    />
                  </span>
                  {item.due > 0n && (
                    <span className="text-[11px] font-semibold text-warning">
                      {t('fund.summary.owes')} <Money value={item.due} />
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ))}
    </Card>
  );
}

/** Who keeps the money and the account it goes to. */
export function HolderSummary({
  tripId,
  fund,
  destinations,
  destinationStatus,
  people,
  isHolder,
}: {
  tripId: string;
  fund: Fund;
  destinations: Destination[];
  destinationStatus: ReactNode;
  people: People;
  isHolder: boolean;
}) {
  const { t } = useTranslation();
  const failed = useFailureToast();
  const confirmDestination = useFundWrite(tripId, (repo, current, destination: Destination) =>
    repo.confirmDestination(current, destination),
  );
  const destination = receivingAccount(destinations);
  return (
    <Card title={t('fund.summary.holder')}>
      <div className="text-sm font-semibold text-ink">
        <Person userId={fund.holder_user_id} people={people} />
      </div>
      {destinationStatus}
      {!destinationStatus && !destination && (
        <p className="mt-3 rounded-2xl bg-surface-muted p-3 text-sm text-muted-foreground">
          {t('fundAdvanced.destinations.noneActive')}
        </p>
      )}
      {!destinationStatus && destination && (
        <div className="mt-3 rounded-2xl bg-surface-muted p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <Landmark className="size-4 text-muted-foreground" aria-hidden="true" />
            {destination.destination_type === 'VIETQR'
              ? `${destination.bank_code ?? ''} · ${destination.account_number ?? '•••'}`
              : `MoMo · ${destination.momo_phone ?? '•••'}`}
          </p>
          {destination.account_name && (
            <p className="mt-0.5 pl-6 text-xs text-muted-foreground">{destination.account_name}</p>
          )}
          {destination.confirmed_by_holder_at ? (
            <p className="mt-2 inline-flex items-center gap-1.5 pl-6 text-xs font-semibold text-success">
              <BadgeCheck className="size-3.5" aria-hidden="true" />
              {t('fund.summary.destinationConfirmed')}
            </p>
          ) : (
            <div className="mt-2 grid gap-2 pl-6">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning">
                <ShieldAlert className="size-3.5" aria-hidden="true" />
                {t('fund.summary.destinationPending')}
              </p>
              {isHolder && (
                <Button
                  size="sm"
                  loading={confirmDestination.isPending}
                  onClick={() =>
                    confirmDestination.mutate(destination, {
                      onSuccess: () =>
                        toast({ title: t('fund.summary.destinationDone'), tone: 'success' }),
                      onError: failed,
                    })
                  }
                >
                  {t('fund.summary.confirmDestination')}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
