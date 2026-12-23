import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, UserRoundCog } from 'lucide-react';
import { Field } from '@/components/ui/input';
import { formatVnd } from '@/lib/format';
import type { Membership } from '@/features/trips/trips-repository';
import { HANDOVER_TONE, formatWhen, type Viewer } from '../advanced-model';
import type { Handover } from '../advanced-repository';
import type { Fund } from '../fund-repository';
import type { People } from '../fund-helpers';
import { useHandovers } from '../queries';
import { ActionButton, ListState, Panel } from './advanced-shared';
import { Money, Person, StatusChip } from './fund-shared';
import { MemberSelect } from './refund-panel';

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
      icon={UserRoundCog}
      variant="primary"
      label={t('fundAdvanced.handover.nominate')}
      title={t('fundAdvanced.handover.nominateTitle')}
      description={t('fundAdvanced.handover.nominateBody')}
      ready={Boolean(nominee)}
      done={t('fundAdvanced.handover.nominated')}
      onOpenChange={(open) => {
        if (!open) setNominee('');
      }}
      run={(repository, fund) => repository.createHandover(fund, nominee)}
    >
      <Field label={t('fundAdvanced.handover.candidate')}>
        {(control) => (
          <MemberSelect
            control={control}
            value={nominee}
            onChange={setNominee}
            placeholder={t('fundAdvanced.refunds.pickMember')}
            members={candidates.map((item) => ({
              id: item.user_id,
              name: people.name(item.user_id),
            }))}
          />
        )}
      </Field>
    </ActionButton>
  );
}

function HandoverItem({
  tripId,
  handover,
  people,
  viewer,
  timeZone,
  open,
}: {
  tripId: string;
  handover: Handover;
  people: People;
  viewer: Viewer;
  timeZone: string;
  open: boolean;
}) {
  const { t, i18n } = useTranslation();
  const when = (value: string) => formatWhen(value, timeZone, i18n.language);
  const old = viewer.me === handover.old_holder_user_id;
  const next = viewer.me === handover.new_holder_user_id;
  const party = viewer.isOwner || old || next;
  const active = handover.status === 'NOMINATED' || handover.status === 'ACCEPTED';
  const accepted = handover.status === 'ACCEPTED';
  const snapshot = handover.snapshot;
  const amount = formatVnd(snapshot?.current_balance ?? '0', i18n.language);
  const action = (key: 'accept' | 'refresh' | 'confirmOld' | 'confirmNew' | 'cancel') =>
    `fundAdvanced.handover.actions.${key}` as const;

  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm font-semibold text-ink">
          <Person userId={handover.old_holder_user_id} people={people} />
          <ArrowRight
            className="size-4 shrink-0 text-muted-foreground"
            aria-label={t('fundAdvanced.handover.to')}
          />
          <Person userId={handover.new_holder_user_id} people={people} />
        </span>
        <StatusChip tone={HANDOVER_TONE[handover.status]}>
          {t(`fundAdvanced.handover.status.${handover.status}`)}
        </StatusChip>
      </div>
      <p className="text-xs text-muted-foreground">
        {t('fundAdvanced.handover.nominatedBy', {
          name: people.name(handover.nominated_by_user_id),
          time: when(handover.created_at),
        })}
      </p>
      {snapshot && (
        <div className="rounded-2xl bg-surface-muted p-3 text-sm">
          <p className="mb-2 text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
            {t('fundAdvanced.handover.snapshot')}
          </p>
          <dl className="grid grid-cols-3 gap-2">
            {(
              [
                ['balance', snapshot.current_balance],
                ['reserved', snapshot.reserved_refund],
                ['available', snapshot.available_balance],
              ] as const
            ).map(([key, value]) => (
              <div key={key}>
                <dt className="text-xs text-muted-foreground">
                  {t(`fundAdvanced.handover.${key}`)}
                </dt>
                <dd className="font-bold text-ink">
                  <Money value={value} />
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">
            {t('fundAdvanced.handover.pending', {
              contributions: snapshot.pending_contribution_ids.length,
              expenses: snapshot.pending_expense_ids.length,
              refunds: snapshot.pending_refund_ids.length,
              payments:
                snapshot.pending_payment_ids.length + snapshot.pending_payment_exception_ids.length,
            })}
          </p>
        </div>
      )}
      {accepted && handover.snapshot_stale && (
        <p className="text-sm font-semibold text-warning">{t('fundAdvanced.handover.stale')}</p>
      )}
      {accepted && !handover.snapshot_stale && (
        <ul className="grid gap-1 text-sm">
          <li
            className={handover.old_holder_confirmed_at ? 'text-success' : 'text-muted-foreground'}
          >
            {t(
              handover.old_holder_confirmed_at
                ? 'fundAdvanced.handover.oldConfirmed'
                : 'fundAdvanced.handover.oldWaiting',
            )}
          </li>
          <li
            className={handover.new_holder_confirmed_at ? 'text-success' : 'text-muted-foreground'}
          >
            {t(
              handover.new_holder_confirmed_at
                ? 'fundAdvanced.handover.newConfirmed'
                : 'fundAdvanced.handover.newWaiting',
            )}
          </li>
        </ul>
      )}
      {handover.status === 'COMPLETED' && handover.completed_at && (
        <p className="text-sm text-success">
          {t('fundAdvanced.handover.completedAt', { time: when(handover.completed_at) })}
        </p>
      )}
      {handover.status === 'CANCELLED' && handover.cancellation_reason && (
        <p className="text-sm text-muted-foreground">
          {t('fundAdvanced.handover.cancelledBecause', { reason: handover.cancellation_reason })}
        </p>
      )}
      {active && !viewer.archived && (
        <div className="flex flex-wrap justify-end gap-2">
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
              run={(repository, fund) =>
                repository.handoverAction(fund, handover, 'refresh-snapshot')
              }
            />
          )}
          {accepted && !handover.snapshot_stale && old && !handover.old_holder_confirmed_at && (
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
          {accepted && !handover.snapshot_stale && next && !handover.new_holder_confirmed_at && (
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
          {party && (
            <ActionButton
              tripId={tripId}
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
        </div>
      )}
    </li>
  );
}

/**
 * Holder hand-over: the Owner nominates, the nominee accepts (the balance is frozen in a snapshot),
 * then the old and new Holder both confirm that same snapshot. Money moves outside the app.
 */
export function HandoverPanel({
  tripId,
  fund,
  members,
  people,
  viewer,
  timeZone,
}: {
  tripId: string;
  fund: Fund;
  members: Membership[];
  people: People;
  viewer: Viewer;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const handovers = useHandovers(tripId, fund.id);
  const open = fund.status === 'OPEN' && !viewer.archived;
  const rows = handovers.data ?? [];
  const active = rows.some((row) => row.status === 'NOMINATED' || row.status === 'ACCEPTED');
  const candidates = members.filter((member) => member.user_id !== fund.holder_user_id);
  const canNominate = viewer.isOwner && open && handovers.isSuccess && !active;
  return (
    <Panel
      headingId="fund-handover"
      icon={UserRoundCog}
      title={t('fundAdvanced.handover.title')}
      description={t('fundAdvanced.handover.intro')}
      actions={
        canNominate && candidates.length > 0 ? (
          <Nominate tripId={tripId} candidates={candidates} people={people} />
        ) : null
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t('fundAdvanced.handover.current')}:</span>
        <span className="font-semibold text-ink">
          <Person userId={fund.holder_user_id} people={people} />
        </span>
      </div>
      {viewer.isOwner && !open && (
        <p className="mb-3 text-sm text-muted-foreground">{t('fundAdvanced.handover.onlyOpen')}</p>
      )}
      {canNominate && candidates.length === 0 && (
        <p className="mb-3 text-sm text-muted-foreground">
          {t('fundAdvanced.handover.noCandidates')}
        </p>
      )}
      <h4 className="mb-2 text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase">
        {t('fundAdvanced.handover.history')}
      </h4>
      {rows.length === 0 ? (
        <ListState query={handovers} icon="crew" empty={t('fundAdvanced.handover.empty')} />
      ) : (
        <ul aria-label={t('fundAdvanced.handover.history')} className="divide-y divide-border">
          {rows.map((handover) => (
            <HandoverItem
              key={handover.id}
              tripId={tripId}
              handover={handover}
              people={people}
              viewer={viewer}
              timeZone={timeZone}
              open={open}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}
