import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import type { Membership } from '@/features/trips/trips-repository';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { HANDOVER_TONE, type Viewer } from '../advanced-model';
import type { Handover } from '../advanced-repository';
import { useWho, type People } from '../fund-helpers';
import { useFundMotion } from '../fund-motion';
import type { Fund } from '../fund-repository';
import { useHandovers } from '../queries';
import { ActionButton, ListState } from './advanced-shared';
import { Face, FacePicker, Money, StatusChip } from './fund-shared';
import styles from './fund.module.css';

function Nominate({
  tripId,
  candidates,
  people,
}: {
  tripId: string;
  candidates: Membership[];
  people: People;
}) {
  const { t } = useTranslation();
  const [nominee, setNominee] = useState('');
  return (
    <ActionButton
      tripId={tripId}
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
  const old = viewer.me === handover.old_holder_user_id;
  const next = viewer.me === handover.new_holder_user_id;
  const party = viewer.isOwner || old || next;
  const accepted = handover.status === 'ACCEPTED';
  const fresh = accepted && !handover.snapshot_stale;
  const amount = formatVnd(handover.snapshot?.current_balance ?? '0', i18n.language);
  const action = (key: 'accept' | 'refresh' | 'confirmOld' | 'confirmNew' | 'cancel') =>
    `fundAdvanced.handover.actions.${key}` as const;
  return (
    <div className={cn(styles.acts, 'empty:hidden')}>
      {party && (
        <ActionButton
          tripId={tripId}
          variant="ghost"
          tone="danger"
          label={t(`${action('cancel')}.label`)}
          title={t(`${action('cancel')}.title`)}
          description={t(`${action('cancel')}.body`)}
          reason={{ label: t('fundAdvanced.common.reason') }}
          done={t(`${action('cancel')}.done`)}
          run={(repository, fund, reason) =>
            repository.handoverAction(fund, handover, 'cancel', reason)
          }
        />
      )}
      {open && handover.status === 'NOMINATED' && next && (
        <ActionButton
          tripId={tripId}
          variant="primary"
          label={t(`${action('accept')}.label`)}
          title={t(`${action('accept')}.title`)}
          description={t(`${action('accept')}.body`)}
          done={t(`${action('accept')}.done`)}
          run={(repository, fund) => repository.handoverAction(fund, handover, 'accept')}
        />
      )}
      {accepted && handover.snapshot_stale && party && (
        <ActionButton
          tripId={tripId}
          variant="primary"
          label={t(`${action('refresh')}.label`)}
          title={t(`${action('refresh')}.title`)}
          description={t(`${action('refresh')}.body`)}
          done={t(`${action('refresh')}.done`)}
          run={(repository, fund) => repository.handoverAction(fund, handover, 'refresh-snapshot')}
        />
      )}
      {fresh && old && !handover.old_holder_confirmed_at && (
        <ActionButton
          tripId={tripId}
          variant="primary"
          label={t(`${action('confirmOld')}.label`)}
          title={t(`${action('confirmOld')}.title`)}
          description={t(`${action('confirmOld')}.body`, {
            amount,
            name: people.name(handover.new_holder_user_id),
          })}
          done={t(`${action('confirmOld')}.done`)}
          run={(repository, fund) => repository.handoverAction(fund, handover, 'confirm')}
        />
      )}
      {fresh && next && !handover.new_holder_confirmed_at && (
        <ActionButton
          tripId={tripId}
          variant="primary"
          label={t(`${action('confirmNew')}.label`)}
          title={t(`${action('confirmNew')}.title`)}
          description={t(`${action('confirmNew')}.body`, {
            amount,
            name: people.name(handover.old_holder_user_id),
          })}
          done={t(`${action('confirmNew')}.done`)}
          run={(repository, fund) => repository.handoverAction(fund, handover, 'confirm')}
        />
      )}
    </div>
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
  wide,
}: {
  tripId: string;
  fund: Fund;
  members: Membership[];
  people: People;
  viewer: Viewer;
  /** Alone on its line, for those who do not see the receiving accounts beside it. */
  wide: boolean;
}) {
  const { t } = useTranslation();
  const motion = useFundMotion();
  const who = useWho(people);
  const handovers = useHandovers(tripId, fund.id);
  const open = fund.status === 'OPEN' && !viewer.archived;
  const rows = handovers.data ?? [];
  const active = rows.find((row) => row.status === 'NOMINATED' || row.status === 'ACCEPTED');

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
  const canNominate = viewer.isOwner && open && handovers.isSuccess && !shown;
  const at = keyAt(shown);
  const snapshot = shown?.snapshot;
  const from = shown?.old_holder_user_id ?? fund.holder_user_id;
  return (
    <section
      aria-labelledby="fund-handover"
      className={cn(styles.card, wide && styles.wide)}
      data-slide=""
    >
      <div className={styles.sh}>
        <h3 id="fund-handover">{t('fundAdvanced.handover.title')}</h3>
        {canNominate && candidates.length > 0 && (
          <Nominate tripId={tripId} candidates={candidates} people={people} />
        )}
        {shown && (
          <StatusChip tone={HANDOVER_TONE[shown.status]}>
            {t(`fundAdvanced.handover.status.${shown.status}`)}
          </StatusChip>
        )}
      </div>
      {handovers.isError ? (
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
      {snapshot && shown?.status === 'ACCEPTED' && (
        <dl
          aria-label={t('fundAdvanced.handover.snapshot')}
          className={cn(styles.snap, 'tabular-nums')}
        >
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
      )}
      {active?.status === 'ACCEPTED' &&
        (active.snapshot_stale ? (
          <p className={styles.warnp}>{t('fundAdvanced.handover.stale')}</p>
        ) : (
          (active.old_holder_confirmed_at || active.new_holder_confirmed_at) && (
            <p className={cn(styles.full, 'mt-2.5')}>
              <Check className="size-4" strokeWidth={2.6} aria-hidden="true" />
              {t(
                active.old_holder_confirmed_at
                  ? 'fundAdvanced.handover.oldConfirmed'
                  : 'fundAdvanced.handover.newConfirmed',
              )}
            </p>
          )
        ))}
      {active && !viewer.archived && (
        <Actions tripId={tripId} handover={active} people={people} viewer={viewer} open={open} />
      )}
      {rows
        .filter((row) => row.status === 'COMPLETED' && row !== landed)
        .map((row) => (
          <p key={row.id} className={cn(styles.full, 'mt-2.5 flex!')}>
            <Check className="size-4" strokeWidth={2.6} aria-hidden="true" />
            {t('fundAdvanced.handover.past', {
              from: who(row.old_holder_user_id),
              to: who(row.new_holder_user_id),
            })}
          </p>
        ))}
    </section>
  );
}
