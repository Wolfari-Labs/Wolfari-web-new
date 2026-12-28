import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import type { Membership } from '@/features/trips/trips-repository';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { formatWhen, HANDOVER_TONE, type Viewer } from '../advanced-model';
import type { Handover, HandoverSnapshot } from '../advanced-repository';
import { useWho, type People } from '../fund-helpers';
import { useFundMotion } from '../fund-motion';
import type { Fund } from '../fund-repository';
import {
  activeHandover,
  endedAt,
  handoverDuty,
  handoverMoney,
  handoverStop,
  handoverStory,
  isConfirmedOnce,
  pastHandovers,
  snapshotSeen,
} from '../handover-model';
import { failedToLoad, useHandovers } from '../queries';
import { ActionButton, ListState } from './advanced-shared';
import { Face, FacePicker, Money, StatusChip } from './fund-shared';
import styles from './fund.module.css';

function Nominate({
  tripId,
  candidates,
  people,
  available,
}: {
  tripId: string;
  candidates: Membership[];
  people: People;
  available: boolean;
}) {
  const { t } = useTranslation();
  const [nominee, setNominee] = useState('');
  return (
    <ActionButton
      tripId={tripId}
      available={available}
      label={t('fundAdvanced.handover.nominate')}
      title={t('fundAdvanced.handover.nominateTitle')}
      ready={Boolean(nominee)}
      done={t('fundAdvanced.handover.nominated')}
      onOpenChange={() => setNominee('')}
      run={(repository, fund) => repository.createHandover(fund, nominee)}
    >
      <FacePicker
        label={t('fundAdvanced.handover.candidate')}
        userIds={candidates.map((item) => item.user_id)}
        people={people}
        value={nominee}
        onChange={setNominee}
      />
    </ActionButton>
  );
}

/** How far the key is between the two Holders, in percent. */
const keyAt = (handover: Handover | undefined) =>
  !handover || handover.status === 'NOMINATED'
    ? 0
    : handover.status === 'COMPLETED'
      ? 100
      : handover.old_holder_confirmed_at || handover.new_holder_confirmed_at
        ? 67
        : 34;

/** Why the money to hand over is not simply the balance. */
function MoneyNotes({ snapshot }: { snapshot: HandoverSnapshot }) {
  const { t, i18n } = useTranslation();
  const { refunds, transfers } = handoverMoney(snapshot);
  const amount = (value: string) => formatVnd(value, i18n.language);
  if (refunds === '0' && transfers === '0') return null;
  return (
    <ul className="grid gap-1 text-[13px] leading-5 text-muted-foreground">
      {refunds !== '0' && (
        <li>{t('fundAdvanced.handover.whyRefunds', { amount: amount(refunds) })}</li>
      )}
      {transfers !== '0' && (
        <li>{t('fundAdvanced.handover.whyTransfers', { amount: amount(transfers) })}</li>
      )}
    </ul>
  );
}

/**
 * The buttons of one hand-over. Every hand-over keeps its own, so a dialog that is open when the
 * hand-over moves on stays there and says so instead of vanishing with what was typed.
 */
function Actions({
  tripId,
  handover,
  people,
  viewer,
  open,
}: {
  tripId: string;
  handover: Handover;
  people: People;
  viewer: Viewer;
  open: boolean;
}) {
  const { t, i18n } = useTranslation();
  const from = people.name(handover.old_holder_user_id);
  const to = people.name(handover.new_holder_user_id);
  const next = viewer.me === handover.new_holder_user_id;
  const { turn } = handoverStory(handover, viewer);
  const running = handover.status === 'NOMINATED' || handover.status === 'ACCEPTED';
  const duty = open && running ? handoverDuty(turn) : null;
  const stop = viewer.archived ? null : handoverStop(handover, viewer);
  // What the last stop button was called, for a dialog that outlives it.
  const [stopKind, setStopKind] = useState(stop);
  const [stopping, setStopping] = useState(false);
  if (!stopping && stop?.label !== stopKind?.label) setStopKind(stop);
  const { snapshot } = handover;
  const amount = formatVnd(snapshot ? handoverMoney(snapshot).cash : '0', i18n.language);
  const action = (key: 'accept' | 'refresh' | 'confirmOld' | 'confirmNew') =>
    `fundAdvanced.handover.actions.${key}` as const;
  const stopKey = stopKind && (`fundAdvanced.handover.actions.${stopKind.label}` as const);
  return (
    <>
      {stopKind && stopKey && (
        <ActionButton
          tripId={tripId}
          // Only the action counts: a stale snapshot hides who confirmed and with it the label.
          available={stop?.action === stopKind.action}
          unavailable={
            stopKind.action === 'cancel' && isConfirmedOnce(handover)
              ? t('fund.errors.handoverConfirmed')
              : undefined
          }
          variant="ghost"
          tone="danger"
          label={t(`${stopKey}.label`)}
          title={t(`${stopKey}.label`)}
          description={t(`${stopKey}.body`, { other: next ? from : to })}
          reason={{ label: t('fundAdvanced.common.reason') }}
          done={t(`${stopKey}.done`)}
          onOpenChange={setStopping}
          run={(repository, fund, reason) =>
            repository.handoverAction(fund, handover, stopKind.action, reason)
          }
        />
      )}
      <ActionButton
        tripId={tripId}
        available={duty === 'accept'}
        variant="primary"
        label={t(`${action('accept')}.label`)}
        title={t(`${action('accept')}.title`)}
        description={t(`${action('accept')}.body`)}
        done={t(`${action('accept')}.done`)}
        run={(repository, fund) => repository.handoverAction(fund, handover, 'accept')}
      />
      <ActionButton
        tripId={tripId}
        available={duty === 'refresh'}
        variant="primary"
        label={t(`${action('refresh')}.label`)}
        title={t(`${action('refresh')}.title`)}
        description={t(`${action('refresh')}.body`)}
        done={t(`${action('refresh')}.done`)}
        run={(repository, fund) => repository.handoverAction(fund, handover, 'refresh-snapshot')}
      />
      <ActionButton
        tripId={tripId}
        available={duty === 'handOver'}
        variant="primary"
        label={t(`${action('confirmOld')}.label`)}
        title={t(`${action('confirmOld')}.title`)}
        description={t(`${action('confirmOld')}.body`, { amount, name: to })}
        basis={snapshotSeen(handover)}
        done={t(`${action('confirmOld')}.done`)}
        run={(repository, fund) => repository.handoverAction(fund, handover, 'confirm')}
      >
        {snapshot && <MoneyNotes snapshot={snapshot} />}
      </ActionButton>
      <ActionButton
        tripId={tripId}
        available={duty === 'receive'}
        variant="primary"
        label={t(`${action('confirmNew')}.label`)}
        title={t(`${action('confirmNew')}.title`)}
        description={t(`${action('confirmNew')}.body`, { amount, name: from })}
        basis={snapshotSeen(handover)}
        done={t(`${action('confirmNew')}.done`)}
        run={(repository, fund) => repository.handoverAction(fund, handover, 'confirm')}
      >
        {snapshot && <MoneyNotes snapshot={snapshot} />}
      </ActionButton>
    </>
  );
}

/** Who gives to whom, whose turn it is, and who holds the money until it is done. */
function Story({
  handover,
  people,
  viewer,
}: {
  handover: Handover;
  people: People;
  viewer: Viewer;
}) {
  const { t } = useTranslation();
  const { side, turn } = handoverStory(handover, viewer);
  const names = {
    from: people.name(handover.old_holder_user_id),
    to: people.name(handover.new_holder_user_id),
  };
  const lead = handover.status === 'NOMINATED' ? 'nominated' : 'accepted';
  return (
    <div className="mt-3 grid gap-1 text-sm">
      <p className={cn(turn === 'refresh' && 'font-semibold text-warning')}>
        <b className="text-ink">{t(`fundAdvanced.handover.story.${lead}.${side}`, names)}</b>{' '}
        {t(`fundAdvanced.handover.story.turn.${turn}`, names)}
      </p>
      <p className="text-muted-foreground">
        {t(`fundAdvanced.handover.story.holder.${side === 'giver' ? 'me' : 'other'}`, names)}
      </p>
      {isConfirmedOnce(handover) && (
        <p className="text-muted-foreground">{t('fundAdvanced.handover.locked')}</p>
      )}
    </div>
  );
}

/** Hand-overs that are over, folded away so none of them reads as the current one. */
function Past({ rows, people, timeZone }: { rows: Handover[]; people: People; timeZone: string }) {
  const { t, i18n } = useTranslation();
  const who = useWho(people);
  if (rows.length === 0) return null;
  return (
    <details className="group mt-4 border-t border-border pt-2 text-sm">
      <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 font-semibold text-primary [&::-webkit-details-marker]:hidden">
        {t('fundAdvanced.handover.history', { total: rows.length })}
        <ChevronDown
          className="size-4 transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <ul
        aria-label={t('fundAdvanced.handover.history', { total: rows.length })}
        className="mt-1 grid gap-2.5"
      >
        {rows.map((row) => (
          <li key={row.id} className="[overflow-wrap:anywhere]">
            <p className="font-semibold text-ink">
              {t(
                row.status === 'COMPLETED'
                  ? 'fundAdvanced.handover.past'
                  : 'fundAdvanced.handover.cancelled',
                { from: who(row.old_holder_user_id), to: who(row.new_holder_user_id) },
              )}
            </p>
            <p className="text-[13px] text-muted-foreground">
              <time dateTime={endedAt(row)}>
                {formatWhen(endedAt(row), timeZone, i18n.language)}
              </time>
              {row.status === 'CANCELLED' && row.cancellation_reason && (
                <>
                  {' · '}
                  {t('fundAdvanced.handover.cancelReason', { reason: row.cancellation_reason })}
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Holder hand-over: the Owner nominates, the nominee accepts (the balance is frozen in a snapshot),
 * then the old and new Holder both confirm that same snapshot. The key travels from one to the
 * other with every step. Money moves outside the app.
 */
export function HandoverPanel({
  tripId,
  fund,
  members,
  people,
  viewer,
  timeZone,
  wide,
}: {
  tripId: string;
  fund: Fund;
  members: Membership[];
  people: People;
  viewer: Viewer;
  timeZone: string;
  /** Alone on its line, for those who do not see the receiving accounts beside it. */
  wide: boolean;
}) {
  const { t } = useTranslation();
  const motion = useFundMotion();
  const who = useWho(people);
  const handovers = useHandovers(tripId, fund.id);
  const open = fund.status === 'OPEN' && !viewer.archived;
  const rows = handovers.data ?? [];
  const active = activeHandover(rows);

  // The key is seen arriving for a moment before the new Holder takes the old one's place.
  const [watched, setWatched] = useState<string | null>(null);
  if (active && active.id !== watched) setWatched(active.id);
  const landed = active
    ? undefined
    : rows.find((row) => row.id === watched && row.status === 'COMPLETED');
  if (!active && watched && !landed) setWatched(null);
  const shown = active ?? landed;
  const settle = (key: HTMLElement | null) => {
    if (key && landed) motion.later(1000, () => setWatched(null));
  };

  const candidates = members.filter((member) => member.user_id !== fund.holder_user_id);
  const canNominate = viewer.isOwner && open && handovers.data !== undefined && !shown;
  const at = keyAt(shown);
  const snapshot = shown?.snapshot;
  const from = shown?.old_holder_user_id ?? fund.holder_user_id;
  return (
    <section
      aria-labelledby="fund-handover"
      data-part="handover"
      className={cn(styles.card, wide && styles.wide)}
      data-slide=""
    >
      <div className={styles.sh}>
        <h3 id="fund-handover">{t('fundAdvanced.handover.title')}</h3>
        <Nominate
          tripId={tripId}
          candidates={candidates}
          people={people}
          available={canNominate && candidates.length > 0}
        />
        {shown && (
          <StatusChip tone={HANDOVER_TONE[shown.status]}>
            {t(`fundAdvanced.handover.status.${shown.status}`)}
          </StatusChip>
        )}
      </div>
      {failedToLoad(handovers) ? (
        <ListState query={handovers} icon="crew" empty="" />
      ) : (
        <div className={styles.hand}>
          <i className={styles.ln} />
          <i className={cn(styles.ln, styles.go)} style={{ transform: `scaleX(${at / 100})` }} />
          <div className={styles.p}>
            <Face userId={from} people={people} />
            <span>{who(from)}</span>
          </div>
          <div className={styles.lane} aria-hidden="true">
            <span
              key={landed ? 'landed' : 'moving'}
              ref={settle}
              className={styles.env}
              style={{ left: `${at}%` }}
            >
              <BrandIcon name="key" className={styles.icon} />
            </span>
          </div>
          <div className={cn(styles.p, !shown && styles.none)}>
            {shown ? (
              <>
                <Face userId={shown.new_holder_user_id} people={people} />
                <span>{who(shown.new_holder_user_id)}</span>
              </>
            ) : (
              <span className={styles.face} aria-hidden="true">
                ?
              </span>
            )}
          </div>
        </div>
      )}
      {active && <Story handover={active} people={people} viewer={viewer} />}
      {snapshot && shown?.status === 'ACCEPTED' && (
        <>
          <dl
            aria-label={t('fundAdvanced.handover.snapshot')}
            className={cn(styles.snap, 'tabular-nums')}
          >
            <div className="col-span-full">
              <dt>{t('fundAdvanced.handover.cash')}</dt>
              <dd className="text-lg">
                <Money value={handoverMoney(snapshot).cash} />
              </dd>
            </div>
            {(
              [
                ['balance', snapshot.current_balance],
                ['reserved', snapshot.reserved_refund],
                ['available', snapshot.available_balance],
              ] as const
            ).map(([key, value]) => (
              <div key={key}>
                <dt>{t(`fundAdvanced.handover.${key}`)}</dt>
                <dd>
                  <Money value={value} />
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-2 empty:hidden">
            <MoneyNotes snapshot={snapshot} />
          </div>
        </>
      )}
      <div className={cn(styles.acts, 'empty:hidden')}>
        {rows.map((row) => (
          <Actions
            key={row.id}
            tripId={tripId}
            handover={row}
            people={people}
            viewer={viewer}
            open={open}
          />
        ))}
      </div>
      <Past
        rows={pastHandovers(rows).filter((row) => row !== landed)}
        people={people}
        timeZone={timeZone}
      />
    </section>
  );
}
