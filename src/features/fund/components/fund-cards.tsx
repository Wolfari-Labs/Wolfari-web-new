import { useCallback, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandIcon, type BrandIconName } from '@/components/brand/brand-icon';
import { Skeleton } from '@/components/ui/card';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { coinsIn, SLOTS, useCoins, useFundMotion } from '../fund-motion';
import type { CategoryId } from '../fund-model';
import styles from './fund.module.css';

/** What the expense list is pointing out: one category, or all that wait or were paid. */
export type Look = CategoryId | 'wait' | 'paid';

/** An amount whose digits roll to their new value, each on its own reel. */
function Cash({ card, value }: { card: string; value: bigint }) {
  const { i18n } = useTranslation();
  const text = formatVnd(value, i18n.language);
  return (
    <>
      <p className="sr-only">{text}</p>
      <div className={styles.cash} aria-hidden="true" data-num={card}>
        {/* Counted from the right, so the same digit keeps its reel when the amount grows. */}
        {[...text].reverse().map((character, index) => (
          <span key={index} className={styles.dg}>
            {/\d/.test(character) ? (
              <span
                className={styles.reel}
                style={{ transform: `translateY(calc(var(--dh) * -${character}))` }}
              >
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                  <i key={digit}>{digit}</i>
                ))}
              </span>
            ) : (
              <i>{character}</i>
            )}
          </span>
        ))}
      </div>
    </>
  );
}

const GLASS = 'M15 9C15 16 3 17 3 28v58a11 11 0 0 0 11 11h44a11 11 0 0 0 11-11V28C69 17 57 16 57 9';

/** The jar: its coins, with those kept aside for refunds on top in their own colour. */
export function Jar({
  coins,
  kept,
  live = false,
  label,
}: {
  coins: number;
  kept: number;
  /** The one coins fly to and from. */
  live?: boolean;
  label?: string;
}) {
  return (
    <div
      className={styles.jar}
      data-jar={live ? '' : undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg width="72" height="100" viewBox="0 0 72 100" aria-hidden="true">
        <path d={`${GLASS}z`} fill="var(--surface)" />
        <path d={`${GLASS}z`} fill="var(--info-soft)" fillOpacity=".7" />
      </svg>
      {SLOTS.slice(0, coins).map((slot, index) => (
        <i
          key={index}
          data-slot=""
          className={cn(styles.xu, index >= coins - kept && styles.hold)}
          style={{ left: slot.x, bottom: slot.y }}
        />
      ))}
      <svg width="72" height="100" viewBox="0 0 72 100" fill="none" aria-hidden="true">
        <path d={GLASS} stroke="var(--info)" strokeOpacity=".5" strokeWidth="2" />
        <rect
          x="11"
          y="2"
          width="50"
          height="7"
          rx="3.5"
          fill="var(--info-soft)"
          stroke="var(--info)"
          strokeOpacity=".5"
          strokeWidth="2"
        />
        <path
          d="M10 34v34"
          stroke="var(--surface)"
          strokeOpacity=".8"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

function Card({
  id,
  icon,
  name,
  value,
  busy = false,
  extra,
  note,
  action,
  children,
}: {
  id: 'owe' | 'bal' | 'wait' | 'paid';
  icon: BrandIconName;
  name: string;
  value: bigint;
  /** The amount is not known yet; `note` says why. */
  busy?: boolean;
  extra?: ReactNode;
  note?: ReactNode;
  action?: { label: string; pressed?: boolean; onClick: () => void };
  children?: ReactNode;
}) {
  return (
    <article
      className={cn(
        styles.kpi,
        styles[id],
        action?.pressed && styles.on,
        value === 0n && id !== 'bal' && styles.zero,
      )}
    >
      <h3>
        <span className={styles.ki} aria-hidden="true">
          <BrandIcon name={icon} className={styles.icon} />
        </span>
        {name}
      </h3>
      <div className={styles.kb}>
        <div className="flex">
          {busy ? <Skeleton className="my-1 h-6.5 w-28" /> : <Cash card={id} value={value} />}
          {extra}
        </div>
        <div className={styles.ks}>
          {note && <span className="tabular-nums">{note}</span>}
          {action && (
            <button type="button" aria-pressed={action.pressed} onClick={action.onClick}>
              {action.label}
            </button>
          )}
        </div>
      </div>
      {children}
    </article>
  );
}

/** What you owe, what the Fund holds, what waits for approval and what was paid: each once. */
export function FundCards({
  balance,
  reserved,
  mine,
  mineStatus,
  waiting,
  paid,
  expenseStatus,
  look,
  onLook,
  onGuide,
}: {
  balance: bigint;
  reserved: bigint;
  /** The reader's own contributions. */
  mine: { due: bigint; awaiting: bigint; paid: bigint };
  mineStatus: ReactNode;
  waiting: { total: bigint; count: number };
  paid: { total: bigint; count: number };
  /** Shown in place of the expense figures while they are not all there. */
  expenseStatus: ReactNode;
  look: Look | null;
  onLook: (look: Look) => void;
  onGuide: () => void;
}) {
  const { t, i18n } = useTranslation();
  const motion = useFundMotion();
  const { value, coins, kept } = useCoins(balance, reserved);
  const money = (amount: bigint) => formatVnd(amount, i18n.language);

  const last = useRef(balance);
  useLayoutEffect(() => {
    const before = last.current;
    if (before === balance) return;
    last.current = balance;
    motion.pour(coinsIn(before, value), coins);
  }, [balance, value, coins, motion]);

  const see = (kind: 'wait' | 'paid', count: number) =>
    count > 0
      ? {
          label: t('fund.kpi.seeExpenses', { count }),
          pressed: look === kind,
          onClick: () => onLook(kind),
        }
      : undefined;
  return (
    <section aria-label={t('fund.summary.overview')} className={styles.kpis}>
      <Card
        id="owe"
        icon="invitation"
        name={t('fund.kpi.owe')}
        value={mine.due}
        busy={Boolean(mineStatus)}
        extra={
          !mineStatus &&
          mine.due === 0n &&
          mine.awaiting === 0n &&
          mine.paid > 0n && (
            <BrandIcon name="success" className={styles.yes} label={t('fund.kpi.settled')} />
          )
        }
        note={
          mineStatus ??
          (mine.due === 0n &&
            mine.awaiting > 0n &&
            t('fund.kpi.checking', { amount: money(mine.awaiting) }))
        }
        action={
          !mineStatus && mine.due > 0n ? { label: t('fund.kpi.see'), onClick: onGuide } : undefined
        }
      />
      <Card id="bal" icon="fund" name={t('fund.kpi.balance')} value={balance}>
        <Jar coins={coins} kept={kept} live label={t('fund.kpi.jar', { amount: money(balance) })} />
      </Card>
      <Card
        id="wait"
        icon="clock"
        name={t('fund.kpi.waiting')}
        value={waiting.total}
        busy={Boolean(expenseStatus)}
        note={expenseStatus}
        action={expenseStatus ? undefined : see('wait', waiting.count)}
      />
      <Card
        id="paid"
        icon="receipt"
        name={t('fund.kpi.paid')}
        value={paid.total}
        busy={Boolean(expenseStatus)}
        action={expenseStatus ? undefined : see('paid', paid.count)}
      />
    </section>
  );
}

/** What flies over the page: an amount, a paper plane and a jarful of coins. Unseen at rest. */
function Flying() {
  return (
    <>
      <span className={cn(styles.fly, styles.n)} data-ghost="" aria-hidden="true">
        <span className="tabular-nums" />
      </span>
      <span className={cn(styles.fly, styles.p)} data-plane="" aria-hidden="true">
        <svg
          width="40"
          height="40"
          viewBox="0 0 24 24"
          fill="currentColor"
          stroke="var(--surface)"
          strokeWidth="1"
          strokeLinejoin="round"
        >
          <path d="m22 2-7 20-4-9-9-4zM22 2 11 13" />
        </svg>
      </span>
      {SLOTS.map((_, index) => (
        <span key={index} className={cn(styles.fly, styles.c)} data-coin="" aria-hidden="true">
          <i className={styles.xu} />
        </span>
      ))}
    </>
  );
}

/** The page everything flies over; positions are measured from its corner. */
export function Stage({ children }: { children: ReactNode }) {
  const motion = useFundMotion();
  const attach = useCallback((root: HTMLDivElement | null) => motion.attach(root), [motion]);
  return (
    <div ref={attach} className={styles.stage}>
      {children}
      <Flying />
    </div>
  );
}
