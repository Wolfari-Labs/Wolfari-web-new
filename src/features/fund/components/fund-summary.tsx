import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Landmark, ShieldAlert } from 'lucide-react';
import { BadgeCheck } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { memberTotals, spentByCategory, sum } from '../fund-model';
import type { ContributionRequest, Destination, Expense, Fund } from '../fund-repository';
import { useFundWrite } from '../queries';
import { Money, Person } from './fund-shared';
import { useFailureToast, type People } from '../fund-helpers';

function Donut({ parts, label }: { parts: { value: number; className: string }[]; label: string }) {
  const radius = 52;
  const length = 2 * Math.PI * radius;
  const dashes = parts.map((part) => Math.max(0, Math.min(1, part.value)) * length);
  const offsets = dashes.map((_, index) =>
    dashes.slice(0, index).reduce((total, dash) => total + dash, 0),
  );
  return (
    <svg viewBox="0 0 128 128" className="size-44 -rotate-90" role="img" aria-label={label}>
      <circle
        cx="64"
        cy="64"
        r={radius}
        fill="none"
        strokeWidth={11}
        className="stroke-surface-sunken"
      />
      {parts.map((part, index) => {
        const dash = dashes[index] ?? 0;
        return (
          <circle
            key={index}
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            strokeWidth={11}
            strokeLinecap={dash > 0 ? 'round' : 'butt'}
            strokeDasharray={`${dash} ${length}`}
            strokeDashoffset={-(offsets[index] ?? 0)}
            className={part.className}
          />
        );
      })}
    </svg>
  );
}

const ratio = (part: bigint, whole: bigint) =>
  whole > 0n ? Number((part * 10_000n) / whole) / 10_000 : 0;

export function FundSummary({
  tripId,
  expenseStatus,
  requestStatus,
  destinationStatus,
  fund,
  expenses,
  requests,
  destinations,
  people,
  isHolder,
}: {
  tripId: string;
  expenseStatus: ReactNode;
  requestStatus: ReactNode;
  destinationStatus: ReactNode;
  fund: Fund;
  expenses: Expense[];
  requests: ContributionRequest[];
  destinations: Destination[];
  people: People;
  isHolder: boolean;
}) {
  const { t } = useTranslation();
  const failed = useFailureToast();
  const confirmDestination = useFundWrite(tripId, (repo, current, destination: Destination) =>
    repo.confirmDestination(current, destination),
  );
  const spent = sum(
    expenses.filter((item) => item.status === 'CONFIRMED').map((item) => item.amount),
  );
  const pending = sum(
    expenses.filter((item) => item.status === 'SUBMITTED').map((item) => item.amount),
  );
  const budget = fund.budget_amount === null ? null : BigInt(fund.budget_amount);
  const whole = budget && budget > 0n ? budget : spent + pending;
  const categories = spentByCategory(expenses);
  const totals = memberTotals(requests).sort((first, second) =>
    second.paid > first.paid ? 1 : -1,
  );
  const top = totals.reduce((max, item) => (item.paid > max ? item.paid : max), 0n);
  // Only an active account can receive money or be confirmed; inactive ones are history.
  const destination =
    destinations.find((item) => item.is_default && item.active) ??
    destinations.find((item) => item.active);

  return (
    <aside className="grid content-start gap-4" aria-label={t('fund.summary.label')}>
      {expenseStatus ? (
        <section className="rounded-[22px] border border-border bg-surface p-5 text-sm">
          {expenseStatus}
        </section>
      ) : (
        <>
          {' '}
          <section className="rounded-[22px] border border-border bg-surface p-5">
            <div className="relative mx-auto grid size-44 place-items-center">
              <Donut
                label={t('fund.summary.chart', { percent: Math.round(ratio(spent, whole) * 100) })}
                parts={[
                  { value: ratio(spent, whole), className: 'stroke-sun' },
                  { value: ratio(pending, whole), className: 'stroke-sun/35' },
                ]}
              />
              <span className="absolute inset-0 grid place-content-center text-center">
                <Money
                  value={spent}
                  className="text-xl font-extrabold tracking-[-0.02em] text-ink"
                />
                <span className="text-[11px] text-muted-foreground">
                  {budget !== null ? (
                    <>
                      / <Money value={budget} />
                    </>
                  ) : (
                    t('fund.summary.spent')
                  )}
                </span>
              </span>
            </div>
            <dl className="mt-4 divide-y divide-border text-sm">
              <div className="flex items-center gap-2 py-2.5">
                <span className="size-2 rounded-full bg-sun/35" aria-hidden="true" />
                <dt className="flex-1 text-muted-foreground">{t('fund.summary.pending')}</dt>
                <dd className="font-bold text-ink">
                  <Money value={pending} />
                </dd>
              </div>
              <div className="flex items-center gap-2 py-2.5">
                <span className="size-2 rounded-full bg-sun" aria-hidden="true" />
                <dt className="flex-1 text-muted-foreground">{t('fund.summary.paid')}</dt>
                <dd className="font-bold text-sun-soft-foreground">
                  <Money value={spent} />
                </dd>
              </div>
              {budget !== null && (
                <div className="flex items-center gap-2 py-2.5">
                  <span className="size-2 rounded-full bg-surface-sunken" aria-hidden="true" />
                  <dt className="flex-1 text-muted-foreground">{t('fund.summary.left')}</dt>
                  <dd className={cn('font-bold', budget - spent < 0n ? 'text-danger' : 'text-ink')}>
                    <Money value={budget - spent} />
                  </dd>
                </div>
              )}
            </dl>
          </section>
          <section className="rounded-[22px] border border-border bg-surface p-5">
            <h2 className="mb-3 text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
              {t('fund.summary.byCategory')}
            </h2>
            <ul className="grid gap-1">
              {categories.map(({ category, amount }) => (
                <li key={category.id} className="flex items-center gap-3 py-1.5">
                  <span
                    className={cn(
                      'grid size-8 shrink-0 place-items-center rounded-full',
                      category.tone,
                    )}
                  >
                    <category.icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between text-sm">
                      <span className="font-medium text-ink">
                        {t(`fund.categories.${category.id}`)}
                      </span>
                      <Money value={amount} className="font-bold text-ink" />
                    </span>
                    <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-sunken">
                      <span
                        className={cn('block h-full rounded-full', category.bar)}
                        style={{ width: `${ratio(amount, spent) * 100}%` }}
                      />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}{' '}
      <section className="rounded-[22px] border border-border bg-surface p-5">
        <h2 className="mb-3 text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
          {t('fund.summary.members')}
        </h2>
        {requestStatus ??
          (totals.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('fund.summary.noMembers')}</p>
          ) : (
            <ul className="grid gap-3">
              {totals.map((item) => (
                <li key={item.userId}>
                  <div className="flex items-center justify-between gap-2 text-sm font-semibold text-ink">
                    <Person userId={item.userId} people={people} />
                    <Money value={item.paid} className="font-extrabold text-success" />
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 pl-10">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                      <span
                        className="block h-full rounded-full bg-success"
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
      </section>
      <section className="rounded-[22px] border border-border bg-surface p-5">
        <h2 className="mb-3 text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
          {t('fund.summary.holder')}
        </h2>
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
              <p className="mt-0.5 pl-6 text-xs text-muted-foreground">
                {destination.account_name}
              </p>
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
      </section>
    </aside>
  );
}
