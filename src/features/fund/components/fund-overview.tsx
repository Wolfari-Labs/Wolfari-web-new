import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { Clock3 } from '@/components/brand/icons';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ratio } from '../fund-model';
import { Money } from './fund-shared';

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;

/** An amount that runs to its new value when it changes; it never runs on arrival. */
function RunningMoney({ value, className }: { value: bigint; className?: string }) {
  const [shown, setShown] = useState(value);
  const last = useRef(value);
  useEffect(() => {
    const from = last.current;
    if (from === value) return;
    const began = performance.now();
    const step = (now: number) => {
      const part = still() ? 1 : Math.min(1, Math.max(0, (now - began) / 600));
      const eased = 1 - (1 - part) ** 3;
      const next =
        part === 1 ? value : from + ((value - from) * BigInt(Math.round(eased * 1000))) / 1000n;
      last.current = next;
      setShown(next);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <Money value={shown} className={className} />;
}

type Part = 'spent' | 'pending' | 'left';
const PAINT: Record<Part, string> = {
  spent: 'bg-primary',
  pending: 'bg-sun',
  left: 'bg-surface-sunken inset-ring inset-ring-input',
};

/** What the Fund holds, where the reader stands, and how far the budget has gone: each once. */
export function FundOverview({
  balance,
  available,
  budget,
  spent,
  pending,
  expenseStatus,
  mine,
}: {
  balance: bigint;
  available: bigint;
  budget: bigint | null;
  spent: bigint;
  pending: bigint;
  /** Shown in place of the budget while the expenses are not all there. */
  expenseStatus: ReactNode;
  mine: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const [look, setLook] = useState<Part | null>(null);
  const used = spent + pending;
  const whole = budget !== null && budget > used ? budget : used;
  const left = budget === null ? null : budget - used;
  const parts: { id: Part; label: string; amount: bigint; over?: boolean }[] = [
    { id: 'spent', label: t('fund.summary.paid'), amount: spent },
    { id: 'pending', label: t('fund.summary.pending'), amount: pending },
    ...(left === null
      ? []
      : [
          {
            id: 'left' as const,
            label: t(left < 0n ? 'fund.summary.over' : 'fund.summary.unused'),
            amount: left < 0n ? -left : left,
            over: left < 0n,
          },
        ]),
  ];
  return (
    <section
      aria-label={t('fund.summary.overview')}
      className="grid items-center gap-x-12 gap-y-6 rounded-[24px] border border-border bg-surface p-5 @min-[52rem]/fund:grid-cols-[auto_minmax(0,1fr)] @min-[52rem]/fund:px-7 @min-[52rem]/fund:py-6"
    >
      <div className="grid min-w-0 gap-1">
        <p className="text-[15px] font-medium text-muted-foreground">{t('fund.kpi.balance')}</p>
        <RunningMoney
          value={balance}
          className="text-[clamp(1.75rem,8cqi,2.375rem)] leading-tight font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere] text-ink"
        />
        {available !== balance && (
          <p className="text-sm text-muted-foreground">
            {t('fund.kpi.available')} <Money value={available} className="font-semibold text-ink" />
          </p>
        )}
        <div className="text-sm">{mine}</div>
      </div>
      {expenseStatus ? (
        <div className="text-sm text-muted-foreground">{expenseStatus}</div>
      ) : (
        <div className="grid min-w-0 gap-3">
          <p className="text-[15px] font-semibold text-ink">
            {budget === null
              ? t('fund.summary.noBudget')
              : t('fund.summary.budget', { amount: formatVnd(budget, i18n.language) })}
          </p>
          <div
            {...(budget === null
              ? { 'aria-hidden': true }
              : {
                  role: 'img',
                  'aria-label': t('fund.summary.chart', {
                    percent: budget > 0n ? Math.round(ratio(spent, budget) * 100) : 0,
                  }),
                })}
            className="fill-in flex h-[18px] gap-[3px] overflow-hidden rounded-full bg-surface-sunken"
          >
            {parts
              .filter((part) => part.id !== 'left')
              .map((part) => (
                <span
                  key={part.id}
                  className={cn(
                    'block h-full transition-[width,opacity] duration-500 ease-out motion-reduce:transition-none',
                    PAINT[part.id],
                    look && look !== part.id && 'opacity-25',
                  )}
                  style={{ width: `${ratio(part.amount, whole) * 100}%` }}
                />
              ))}
          </div>
          <div className="grid gap-x-2 gap-y-1 sm:-ml-2.5 sm:flex sm:flex-wrap">
            {parts.map((part) => (
              <button
                key={part.id}
                type="button"
                aria-pressed={look === part.id}
                onClick={() => setLook(look === part.id ? null : part.id)}
                className="flex min-h-9 items-center gap-2 rounded-[10px] text-left text-[15px] transition-colors hover:bg-surface-muted focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none aria-pressed:bg-surface-muted sm:px-2.5"
              >
                <span
                  className={cn(
                    'size-3 shrink-0 rounded',
                    part.over ? 'bg-danger' : PAINT[part.id],
                  )}
                  aria-hidden="true"
                />
                <span className="flex-1">{part.label}</span>
                <RunningMoney
                  value={part.amount}
                  className={cn('font-semibold', part.over ? 'text-danger' : 'text-ink')}
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** The reader's own contributions in one line. */
export function MyShare({
  due,
  awaiting,
  paid,
  onOpen,
}: {
  due: bigint;
  awaiting: bigint;
  paid: bigint;
  onOpen: () => void;
}) {
  const { t, i18n } = useTranslation();
  const money = (value: bigint) => formatVnd(value, i18n.language);
  if (due > 0n)
    return (
      <p className="flex flex-wrap items-center gap-x-3 font-medium text-warning">
        {t('fund.kpi.owe', { amount: money(due) })}
        <button
          type="button"
          onClick={onOpen}
          className="min-h-9 font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t('fund.kpi.see')}
        </button>
      </p>
    );
  if (awaiting > 0n)
    return (
      <p className="flex items-center gap-1.5 font-medium text-muted-foreground">
        <Clock3 className="size-4" aria-hidden="true" />
        {t('fund.kpi.checking', { amount: money(awaiting) })}
      </p>
    );
  if (paid === 0n) return <p className="text-muted-foreground">{t('fund.kpi.nothing')}</p>;
  return (
    <p className="flex items-center gap-1.5 font-medium text-success">
      <Check className="size-4" aria-hidden="true" />
      {t('fund.kpi.settled', { amount: money(paid) })}
    </p>
  );
}
