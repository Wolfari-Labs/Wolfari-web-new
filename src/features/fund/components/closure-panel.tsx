import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CLOSURE_CONDITIONS, type Viewer } from '../advanced-model';
import type { Closure, ClosureBlockerKind, ClosureReadiness } from '../advanced-repository';
import { useWho, type People } from '../fund-helpers';
import { useFundMotion } from '../fund-motion';
import type { Fund } from '../fund-repository';
import { failedToLoad, useClosureReadiness, useClosures } from '../queries';
import { ActionButton } from './advanced-shared';
import { Face, StatusChip } from './fund-shared';
import styles from './fund.module.css';

const ROUND = 490;

/** Where each unfinished condition is dealt with. */
export type ClosureTarget = 'expenses' | 'contributions' | 'refunds' | 'reconcile' | 'manage';
const TARGET: Record<ClosureBlockerKind, ClosureTarget> = {
  BALANCE_NOT_ZERO: 'refunds',
  CONTRIBUTIONS_OPEN: 'contributions',
  EXPENSES_OPEN: 'expenses',
  REFUNDS_OPEN: 'refunds',
  PAYMENTS_OPEN: 'reconcile',
  PAYMENT_WEBHOOKS_OPEN: 'reconcile',
  BANK_TRANSFERS_REVIEW: 'reconcile',
  HOLDER_HANDOVER_OPEN: 'manage',
};

/** The ring fills as conditions are met, then as members confirm; closed, a padlock drops in. */
function Gauge({ part, text, shut }: { part: number; text: string; shut: boolean }) {
  const motion = useFundMotion();
  const lock = useRef<HTMLSpanElement>(null);
  const last = useRef(shut);
  useLayoutEffect(() => {
    if (last.current === shut) return;
    last.current = shut;
    motion.go(
      lock.current,
      [
        { opacity: 0, transform: 'translateY(-46px) scale(1.3)' },
        { opacity: 1, transform: 'translateY(3px) scale(.94)', offset: 0.65 },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 520, delay: 480 },
    );
  }, [shut, motion]);
  return (
    <div className={styles.gau}>
      <svg width="180" height="180" viewBox="0 0 180 180" aria-hidden="true">
        <circle cx="90" cy="90" r="78" stroke="var(--surface-sunken)" />
        <circle
          className={styles.g}
          cx="90"
          cy="90"
          r="78"
          transform="rotate(-90 90 90)"
          style={{
            strokeDasharray: `${ROUND}px`,
            strokeDashoffset: `${ROUND * (1 - part)}px`,
            opacity: part > 0 ? 1 : 0,
          }}
        />
      </svg>
      <div>
        {shut ? (
          <span ref={lock}>
            <BrandIcon name="padlock" className={styles.icon} />
          </span>
        ) : (
          <b className="tabular-nums">{text}</b>
        )}
      </div>
    </div>
  );
}

function Checklist({
  readiness,
  onOpen,
}: {
  readiness: ClosureReadiness;
  /** Opens where a condition is dealt with; none where this viewer may not go. */
  onOpen: (target: ClosureTarget) => (() => void) | undefined;
}) {
  const { t, i18n } = useTranslation();
  const left = (kind: ClosureBlockerKind) => {
    const blocker = readiness.blockers.find((item) => item.kind === kind);
    if (!blocker) return null;
    return kind === 'BALANCE_NOT_ZERO'
      ? t('fundAdvanced.closure.balanceNow', {
          amount: formatVnd(readiness.current_balance, i18n.language),
        })
      : t('fundAdvanced.closure.remaining', { count: blocker.count });
  };
  return (
    <ul aria-label={t('fundAdvanced.closure.readiness')} className={styles.chk}>
      {CLOSURE_CONDITIONS.map((kind) => {
        const name = t(`fundAdvanced.closure.conditions.${kind}`);
        const rest = left(kind);
        if (rest === null)
          return (
            <li key={kind}>
              <div className={styles.ck}>
                <span className={styles.tk}>
                  <Check className="size-3.25" strokeWidth={3.6} aria-hidden="true" />
                </span>
                <span>{name}</span>
                <span className="sr-only">{t('fundAdvanced.closure.done')}</span>
              </div>
            </li>
          );
        const open = onOpen(TARGET[kind]);
        return (
          <li key={kind}>
            <button type="button" disabled={!open} onClick={open}>
              <span>{name}</span>
              <span className={cn(styles.cn, 'tabular-nums')}>{rest}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Everyone who has to confirm the closing figures; a ring closes around those who did. */
function Signers({ closure, people }: { closure: Closure; people: People }) {
  const { t } = useTranslation();
  const motion = useFundMotion();
  const who = useWho(people);
  const list = useRef<HTMLUListElement>(null);
  const signed = closure.confirmations.filter((item) => item.confirmed_at);
  const last = useRef(new Set(signed.map((item) => item.user_id)));
  const key = signed.map((item) => item.user_id).join();
  useLayoutEffect(() => {
    list.current?.querySelectorAll('[data-signer]').forEach((face, index) =>
      motion.go(
        face,
        [
          { opacity: 0, transform: 'scale(.6)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 320, delay: index * 70 },
      ),
    );
  }, [motion]);
  useLayoutEffect(() => {
    const now = new Set(key ? key.split(',') : []);
    for (const userId of now)
      if (!last.current.has(userId))
        motion.go(
          list.current?.querySelector(`[data-signed="${userId}"]`),
          [{ strokeDashoffset: 210 }, { strokeDashoffset: 0 }],
          { duration: 460, easing: 'ease-out' },
        );
    last.current = now;
  }, [key, motion]);
  return (
    <ul
      ref={list}
      aria-label={t('fundAdvanced.closure.confirmations', {
        done: signed.length,
        total: closure.confirmations.length,
      })}
      className={styles.sig}
    >
      {closure.confirmations.map((item) => (
        <li key={item.user_id}>
          <Face userId={item.user_id} people={people} data-signer="">
            {item.confirmed_at && (
              <>
                <svg className={styles.rg} width="70" height="70" viewBox="0 0 70 70">
                  <circle
                    data-signed={item.user_id}
                    cx="35"
                    cy="35"
                    r="33"
                    transform="rotate(-90 35 35)"
                    style={{ strokeDasharray: '210px' }}
                  />
                </svg>
                <em>
                  <Check className="size-2.75" strokeWidth={4.5} />
                </em>
              </>
            )}
          </Face>
          <span>
            {who(item.user_id)}
            <span className="sr-only">
              {' '}
              {t(
                item.confirmed_at ? 'fundAdvanced.closure.signed' : 'fundAdvanced.closure.waiting',
              )}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What the Owner and each member may do about one closing round, kept while a dialog is open. */
function SigningActions({
  tripId,
  closure,
  viewer,
  open,
}: {
  tripId: string;
  closure: Closure;
  viewer: Viewer;
  /** This round is the one being signed now. */
  open: boolean;
}) {
  const { t } = useTranslation();
  const mine = closure.confirmations.find((item) => item.user_id === viewer.me);
  const action = (key: 'confirm' | 'cancel' | 'remind') =>
    `fundAdvanced.closure.actions.${key}` as const;
  return (
    <>
      <ActionButton
        tripId={tripId}
        available={open && viewer.isOwner}
        variant="ghost"
        tone="danger"
        label={t(`${action('cancel')}.label`)}
        title={t(`${action('cancel')}.title`)}
        description={t(`${action('cancel')}.body`)}
        reason={{ label: t('fundAdvanced.common.reason') }}
        done={t(`${action('cancel')}.done`)}
        run={(repository, _fund, reason) => repository.closureAction(closure, 'cancel', reason)}
      />
      <ActionButton
        tripId={tripId}
        available={open && viewer.isOwner}
        label={t(`${action('remind')}.label`)}
        title={t(`${action('remind')}.title`)}
        description={t(`${action('remind')}.body`)}
        done={t(`${action('remind')}.done`)}
        run={(repository) => repository.closureAction(closure, 'remind')}
      />
      <ActionButton
        tripId={tripId}
        available={open && Boolean(mine) && !mine?.confirmed_at}
        variant="primary"
        label={t(`${action('confirm')}.label`)}
        title={t(`${action('confirm')}.title`)}
        description={t(`${action('confirm')}.body`)}
        basis={closure.snapshot_hash}
        done={t(`${action('confirm')}.done`)}
        run={(repository) => repository.closureAction(closure, 'confirm')}
      />
    </>
  );
}

/**
 * Closing the Fund: the server's checklist, the Owner's snapshot and every member's confirmation of
 * that exact snapshot. A closed Fund is read-only and never reopens.
 */
export function ClosurePanel({
  tripId,
  fund,
  people,
  viewer,
  ownerId,
  onOpen,
}: {
  tripId: string;
  fund: Fund;
  people: People;
  viewer: Viewer;
  ownerId: string | null;
  onOpen: (target: ClosureTarget) => (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const readiness = useClosureReadiness(tripId, fund.id);
  const closures = useClosures(tripId, fund.id);
  const status = readiness.data?.fund_status ?? fund.status;
  const shut = status === 'CLOSED';
  const signing = status !== 'OPEN';
  const closure = (closures.data ?? []).find(
    (item) => item.status === (shut ? 'COMPLETED' : 'PENDING_CONFIRMATIONS'),
  );
  const signed = closure?.confirmations.filter((item) => item.confirmed_at).length ?? 0;
  const signers = closure?.confirmations.length ?? 0;
  const total = CLOSURE_CONDITIONS.length;
  const met = total - (readiness.data?.blockers.length ?? total);
  const label = shut
    ? 'closed'
    : signing
      ? 'closing'
      : readiness.data?.ready
        ? 'ready'
        : 'notReady';
  const query = failedToLoad(readiness) ? readiness : closures;
  const live = !viewer.archived;
  // Only the Owner starts closing, so only they are told why the button beside it is off.
  const reasons =
    live && status === 'OPEN' && viewer.isOwner
      ? CLOSURE_CONDITIONS.filter((kind) =>
          readiness.data?.blockers.some((item) => item.kind === kind),
        )
      : [];

  return (
    <section
      aria-labelledby="fund-closure"
      className={cn(styles.card, styles.wide)}
      data-slide=""
      data-part="closure"
    >
      <div className={styles.sh}>
        <h3 id="fund-closure">{t('fundAdvanced.closure.title')}</h3>
        {readiness.data && (
          <StatusChip tone={label === 'ready' || label === 'closed' ? 'success' : 'warning'}>
            {t(`fundAdvanced.closure.readinessLabel.${label}`)}
          </StatusChip>
        )}
      </div>
      {readiness.isPending || closures.isPending ? (
        <Skeleton className="mt-2 h-50 rounded-2xl" />
      ) : failedToLoad(query) ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className={styles.clo}>
          <Gauge
            shut={shut}
            part={shut ? 1 : signing ? signed / Math.max(1, signers) : met / total}
            text={signing ? `${signed}/${signers}` : `${met}/${total}`}
          />
          <div>
            {!signing && readiness.data && <Checklist readiness={readiness.data} onOpen={onOpen} />}
            {signing && closure && <Signers closure={closure} people={people} />}
            {reasons.length > 0 && (
              <div id="fund-closure-why" className="mt-3 text-[13px] leading-5">
                <p className="font-semibold text-ink">{t('fundAdvanced.blocked.closure.intro')}</p>
                <ul className="mt-1 grid list-disc gap-1 pl-5 text-muted-foreground">
                  {reasons.map((kind) => (
                    <li key={kind}>
                      {t(`fundAdvanced.blocked.closure.${kind}`, {
                        owner: people.whom(ownerId),
                        holder: people.whom(fund.holder_user_id),
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className={cn(styles.acts, 'empty:hidden')}>
              <ActionButton
                tripId={tripId}
                available={live && status === 'OPEN' && viewer.isOwner}
                variant="primary"
                label={t('fundAdvanced.closure.start')}
                title={t('fundAdvanced.closure.startTitle')}
                description={t('fundAdvanced.closure.startBody')}
                disabled={!readiness.data?.ready}
                describedBy={reasons.length > 0 ? 'fund-closure-why' : undefined}
                ready={Boolean(readiness.data?.ready)}
                done={t('fundAdvanced.closure.started')}
                run={(repository, current) => repository.createClosure(current)}
              />
              {(closures.data ?? []).map((item) => (
                <SigningActions
                  key={item.id}
                  tripId={tripId}
                  closure={item}
                  viewer={viewer}
                  open={live && status === 'CLOSING' && item === closure}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
