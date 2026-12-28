import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useFundMotion } from '../fund-motion';
import { CATEGORIES, ratio, spendingByCategory, type CategoryId } from '../fund-model';
import type { Expense } from '../fund-repository';
import type { Look } from './fund-cards';
import styles from './fund.module.css';

const TURN = 2 * Math.PI * 96;

/**
 * Where the money went, as a ring around the budget: paid in full colour, waiting for approval
 * thinner and paler. Pointing at a part tells its amount; choosing one points out its expenses.
 */
export function SpendingRing({
  expenses,
  budget,
  look,
  onLook,
}: {
  expenses: Expense[];
  budget: bigint | null;
  look: Look | null;
  onLook: (look: Look) => void;
}) {
  const { t, i18n } = useTranslation();
  const motion = useFundMotion();
  const [peek, setPeek] = useState<CategoryId | null>(null);
  const ring = useRef<HTMLDivElement>(null);
  const money = (amount: bigint) => formatVnd(amount, i18n.language);
  const parts = spendingByCategory(expenses);
  const paid = parts.reduce((total, part) => total + part.paid, 0n);
  const waiting = parts.reduce((total, part) => total + part.waiting, 0n);
  const used = paid + waiting;
  const whole = budget !== null && budget > used ? budget : used;
  const eye = peek ?? look;

  // The ring draws itself once, when the page opens or this tab comes back.
  useLayoutEffect(() => {
    ring.current?.querySelectorAll<SVGCircleElement>('[data-arc]').forEach((arc) =>
      motion.go(
        arc,
        [
          { strokeDasharray: `0px ${TURN}px`, strokeDashoffset: 0 },
          {
            strokeDasharray: arc.style.strokeDasharray,
            strokeDashoffset: arc.style.strokeDashoffset,
          },
        ],
        { duration: 800, delay: 80 },
      ),
    );
  }, [motion]);

  const lengths = (['paid', 'waiting'] as const).flatMap((kind) =>
    CATEGORIES.map((category) => ({
      kind,
      category,
      length:
        ratio(parts.find((part) => part.category.id === category.id)?.[kind] ?? 0n, whole) * TURN,
    })),
  );
  const arcs = lengths.map((arc, index) => ({
    ...arc,
    start: lengths.slice(0, index).reduce((total, item) => total + item.length, 0),
    lit: !eye || eye === arc.category.id || eye === (arc.kind === 'paid' ? 'paid' : 'wait'),
  }));

  const chosen = parts.find((part) => part.category.id === eye);
  const middle = chosen
    ? {
        name: t(`fund.categories.${chosen.category.id}`),
        amount: chosen.paid,
        note:
          chosen.waiting > 0n
            ? t('fund.ring.waiting', { amount: money(chosen.waiting) })
            : paid > 0n
              ? t('fund.ring.share', { percent: Math.round(ratio(chosen.paid, paid) * 100) })
              : '',
      }
    : eye === 'wait'
      ? {
          name: t('fund.expenses.status.SUBMITTED'),
          amount: waiting,
          note: t('fund.expenses.count', {
            count: expenses.filter((item) => item.status === 'SUBMITTED').length,
          }),
        }
      : {
          name: t('fund.kpi.paid'),
          amount: paid,
          note: budget === null ? '' : `/ ${money(budget)}`,
        };
  const left = budget === null ? null : budget - used;

  return (
    <section className={cn(styles.card, styles.ring)} data-slide="">
      <h3>{t('fund.summary.byCategory')}</h3>
      <div ref={ring} className={styles.donut} onPointerLeave={() => setPeek(null)}>
        <svg
          width="228"
          height="228"
          viewBox="0 0 228 228"
          role="img"
          aria-label={t('fund.ring.label', { paid: money(paid), waiting: money(waiting) })}
        >
          <circle cx="114" cy="114" r="96" stroke="var(--surface-sunken)" strokeWidth="26" />
          {/* The same choices are the buttons below; these are a shortcut for the pointer. */}
          {arcs.map(({ kind, category, length, start, lit }) => (
            <circle
              key={`${category.id}-${kind}`}
              data-arc=""
              className={styles.arc}
              cx="114"
              cy="114"
              r="96"
              transform="rotate(-90 114 114)"
              strokeWidth={kind === 'paid' ? 26 : 12}
              style={{
                stroke: category.color,
                strokeDasharray: `${Math.max(0, length > 4 ? length - 2 : length).toFixed(1)}px ${TURN.toFixed(1)}px`,
                strokeDashoffset: `${(-start).toFixed(1)}px`,
                opacity: (kind === 'paid' ? 1 : 0.5) * (lit ? 1 : 0.22),
                display: length > 0 ? undefined : 'none',
              }}
              onPointerEnter={() => setPeek(category.id)}
              onClick={() => onLook(category.id)}
            />
          ))}
        </svg>
        <div className={cn(styles.mid, 'tabular-nums')}>
          <em>{middle.name}</em>
          <b>{money(middle.amount)}</b>
          <span>{middle.note}</span>
        </div>
      </div>
      <ul className={styles.leg}>
        {parts.map(({ category, paid: amount, waiting: pending }) => (
          <li key={category.id}>
            <button
              type="button"
              aria-pressed={look === category.id}
              onPointerEnter={() => setPeek(category.id)}
              onPointerLeave={() => setPeek(null)}
              onClick={() => onLook(category.id)}
            >
              <u style={{ background: category.color }} />
              <span>{t(`fund.categories.${category.id}`)}</span>{' '}
              <span className="tabular-nums">
                <b>{money(amount)}</b>{' '}
                {pending > 0n && (
                  <small>{t('fund.ring.pending', { amount: money(pending) })}</small>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {left !== null && (
        <p className={cn(styles.rest, 'tabular-nums', left < 0n && styles.over)}>
          <span>{t(left < 0n ? 'fund.summary.over' : 'fund.ring.left')}</span>
          <b>{money(left < 0n ? -left : left)}</b>
        </p>
      )}
    </section>
  );
}
