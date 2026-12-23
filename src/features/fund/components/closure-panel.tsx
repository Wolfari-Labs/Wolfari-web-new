import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Circle } from 'lucide-react';
import { BellRing, CheckCircle2, Lock, XCircle } from '@/components/brand/icons';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  CLOSURE_CONDITIONS,
  CLOSURE_TONE,
  formatWhen,
  shortId,
  type Viewer,
} from '../advanced-model';
import type { Closure, ClosureReadiness } from '../advanced-repository';
import type { Fund } from '../fund-repository';
import type { People } from '../fund-helpers';
import { useClosureReadiness, useClosures } from '../queries';
import { ActionButton, ListState, Panel } from './advanced-shared';
import { Money, Person, StatusChip } from './fund-shared';

function Checklist({ readiness, people }: { readiness: ClosureReadiness; people: People }) {
  const { t, i18n } = useTranslation();
  return (
    <ul aria-label={t('fundAdvanced.closure.readiness')} className="grid gap-1.5">
      {CLOSURE_CONDITIONS.map((kind) => {
        const blocker = readiness.blockers.find((item) => item.kind === kind);
        const done = !blocker;
        const Icon = done ? CheckCircle2 : Circle;
        return (
          <li key={kind} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Icon
              className={cn('size-4 shrink-0', done ? 'text-success' : 'text-warning')}
              aria-hidden="true"
            />
            <span className={cn('flex-1', done ? 'text-muted-foreground' : 'text-ink')}>
              {t(`fundAdvanced.closure.conditions.${kind}`)}
            </span>
            <span className={cn('text-xs font-semibold', done ? 'text-success' : 'text-warning')}>
              {done
                ? t('fundAdvanced.closure.done')
                : kind === 'BALANCE_NOT_ZERO'
                  ? t('fundAdvanced.closure.balanceNow', {
                      amount: formatVnd(readiness.current_balance, i18n.language),
                    })
                  : t('fundAdvanced.closure.remaining', { count: blocker.count })}
            </span>
            {blocker?.items && blocker.items.length > 0 && (
              <details className="w-full pl-7 text-xs text-muted-foreground">
                <summary className="cursor-pointer py-1 font-semibold text-primary">
                  {t('fundAdvanced.closure.details')}
                </summary>
                <ul className="grid gap-1">
                  {blocker.items.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-2">
                      <code title={item.id}>{shortId(item.id)}</code>
                      <span>{t(`fundAdvanced.closure.role.${item.required_role}`)}</span>
                      {item.required_user_id && <span>{people.name(item.required_user_id)}</span>}
                      {item.amount !== null && (
                        <Money value={item.amount} className="ml-auto font-semibold" />
                      )}
                    </li>
                  ))}
                </ul>
                {blocker.has_more_items && <p>{t('fundAdvanced.closure.more')}</p>}
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ClosureItem({
  tripId,
  closure,
  people,
  viewer,
  timeZone,
  fundStatus,
}: {
  tripId: string;
  closure: Closure;
  people: People;
  viewer: Viewer;
  timeZone: string;
  fundStatus: Fund['status'];
}) {
  const { t, i18n } = useTranslation();
  const [reviewed, setReviewed] = useState(false);
  const when = (value: string) => formatWhen(value, timeZone, i18n.language);
  const pending = closure.status === 'PENDING_CONFIRMATIONS' && fundStatus === 'CLOSING';
  const confirmed = closure.confirmations.filter((item) => item.confirmed_at).length;
  const mine = closure.confirmations.find((item) => item.user_id === viewer.me);
  const checkboxId = `closure-reviewed-${closure.id}`;
  const action = (key: 'confirm' | 'cancel' | 'remind') =>
    `fundAdvanced.closure.actions.${key}` as const;
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip tone={CLOSURE_TONE[closure.status]}>
          {t(`fundAdvanced.closure.status.${closure.status}`)}
        </StatusChip>
        <span className="min-w-0 flex-1 text-xs text-muted-foreground">
          {t('fundAdvanced.closure.requested', {
            time: when(closure.requested_at),
            name: people.name(closure.requested_by_user_id),
          })}
        </span>
      </div>
      <dl className="grid gap-2 rounded-2xl bg-surface-muted p-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">
            {t('fundAdvanced.closure.snapshotBalance')}
          </dt>
          <dd className="font-bold text-ink">
            <Money value={closure.snapshot.fund.current_balance} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t('fundAdvanced.closure.hash')}</dt>
          <dd
            className="font-mono text-xs font-semibold break-all text-ink"
            title={closure.snapshot_hash}
          >
            {shortId(closure.snapshot_hash)}
          </dd>
        </div>
        {closure.snapshot.financial_notes.length > 0 && (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">{t('fundAdvanced.closure.notes')}</dt>
            <dd className="font-bold text-ink">
              {t('fundAdvanced.closure.notesCount', {
                count: closure.snapshot.financial_notes.length,
              })}
            </dd>
          </div>
        )}
      </dl>
      <div>
        <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
          {t('fundAdvanced.closure.confirmations', {
            done: confirmed,
            total: closure.confirmations.length,
          })}
        </p>
        <ul className="grid gap-1.5">
          {closure.confirmations.map((item) => (
            <li key={item.user_id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 font-medium text-ink">
                <Person userId={item.user_id} people={people} size="xs" />
              </span>
              <span
                className={cn(
                  'text-xs',
                  item.confirmed_at ? 'text-success' : 'text-muted-foreground',
                )}
              >
                {item.confirmed_at
                  ? t('fundAdvanced.closure.confirmedAt', { time: when(item.confirmed_at) })
                  : t('fundAdvanced.closure.waiting')}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {closure.status === 'CANCELLED' && closure.cancelled_reason && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <XCircle className="size-4" aria-hidden="true" />
          {t('fundAdvanced.closure.cancelledBecause', { reason: closure.cancelled_reason })}
        </p>
      )}
      {closure.status === 'COMPLETED' && closure.closed_at && (
        <p className="flex items-center gap-2 text-sm font-semibold text-success">
          <Lock className="size-4" aria-hidden="true" />
          {t('fundAdvanced.closure.closedAt', { time: when(closure.closed_at) })}
        </p>
      )}
      {pending && !viewer.archived && (
        <div className="flex flex-wrap justify-end gap-2">
          {mine && !mine.confirmed_at && (
            <ActionButton
              badge="closure"
              tripId={tripId}
              variant="primary"
              label={t(`${action('confirm')}.label`)}
              title={t(`${action('confirm')}.title`)}
              description={t(`${action('confirm')}.body`)}
              ready={reviewed}
              celebrateOnDone
              done={t(`${action('confirm')}.done`)}
              onOpenChange={(open) => {
                if (!open) setReviewed(false);
              }}
              run={(repository) => repository.closureAction(closure, 'confirm')}
            >
              <div className="flex items-start gap-3 rounded-2xl bg-surface-muted p-3 text-sm">
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={reviewed}
                  onChange={(event) => setReviewed(event.target.checked)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <label htmlFor={checkboxId}>
                  {t('fundAdvanced.closure.reviewed', { hash: shortId(closure.snapshot_hash) })}
                </label>
              </div>
            </ActionButton>
          )}
          {viewer.isOwner && (
            <>
              <ActionButton
                badge="closure"
                tripId={tripId}
                icon={BellRing}
                label={t(`${action('remind')}.label`)}
                title={t(`${action('remind')}.title`)}
                description={t(`${action('remind')}.body`)}
                done={t(`${action('remind')}.done`)}
                run={(repository) => repository.closureAction(closure, 'remind')}
              />
              <ActionButton
                badge="closure"
                tripId={tripId}
                tone="danger"
                label={t(`${action('cancel')}.label`)}
                title={t(`${action('cancel')}.title`)}
                description={t(`${action('cancel')}.body`)}
                reason={{ label: t('fundAdvanced.common.reason') }}
                done={t(`${action('cancel')}.done`)}
                run={(repository, _fund, reason) =>
                  repository.closureAction(closure, 'cancel', reason)
                }
              />
            </>
          )}
        </div>
      )}
    </li>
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
  timeZone,
}: {
  tripId: string;
  fund: Fund;
  people: People;
  viewer: Viewer;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const readiness = useClosureReadiness(tripId, fund.id);
  const closures = useClosures(tripId, fund.id);
  const rows = closures.data ?? [];
  const status = readiness.data?.fund_status ?? fund.status;
  const label =
    status === 'CLOSED'
      ? 'closed'
      : status === 'CLOSING'
        ? 'closing'
        : readiness.data?.ready
          ? 'ready'
          : 'notReady';
  return (
    <Panel
      headingId="fund-closure"
      icon={Lock}
      title={t('fundAdvanced.closure.title')}
      description={t('fundAdvanced.closure.intro')}
    >
      <section aria-labelledby="fund-closure-readiness" className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h4
            id="fund-closure-readiness"
            className="flex-1 text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase"
          >
            {t('fundAdvanced.closure.readiness')}
          </h4>
          {readiness.data && (
            <StatusChip
              tone={
                label === 'ready' || label === 'closed'
                  ? 'success'
                  : label === 'closing'
                    ? 'info'
                    : 'warning'
              }
            >
              {t(`fundAdvanced.closure.readinessLabel.${label}`)}
            </StatusChip>
          )}
        </div>
        {readiness.isPending ? (
          <Skeleton className="h-40 rounded-2xl" />
        ) : readiness.isError ? (
          <ErrorState error={readiness.error} onRetry={() => void readiness.refetch()} />
        ) : (
          <>
            {status === 'OPEN' && <Checklist readiness={readiness.data} people={people} />}
            {status === 'OPEN' && !viewer.archived && (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-muted p-3">
                <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                  {readiness.data.ready
                    ? t(
                        viewer.isOwner
                          ? 'fundAdvanced.closure.readyOwner'
                          : 'fundAdvanced.closure.readyMember',
                      )
                    : t('fundAdvanced.closure.notReady')}
                </p>
                {viewer.isOwner && (
                  <ActionButton
                    badge="closure"
                    tripId={tripId}
                    icon={Lock}
                    variant="primary"
                    label={t('fundAdvanced.closure.start')}
                    title={t('fundAdvanced.closure.startTitle')}
                    description={t('fundAdvanced.closure.startBody')}
                    disabled={!readiness.data.ready}
                    done={t('fundAdvanced.closure.started')}
                    run={(repository, current) => repository.createClosure(current)}
                  />
                )}
              </div>
            )}
          </>
        )}
      </section>
      <section aria-labelledby="fund-closure-history" className="mt-5 grid gap-3">
        <h4
          id="fund-closure-history"
          className="text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase"
        >
          {t('fundAdvanced.closure.history')}
        </h4>
        {rows.length === 0 ? (
          <ListState query={closures} icon="closure" empty={t('fundAdvanced.closure.empty')} />
        ) : (
          <ul aria-label={t('fundAdvanced.closure.history')} className="divide-y divide-border">
            {rows.map((closure) => (
              <ClosureItem
                key={closure.id}
                tripId={tripId}
                closure={closure}
                people={people}
                viewer={viewer}
                timeZone={timeZone}
                fundStatus={fund.status}
              />
            ))}
          </ul>
        )}
      </section>
    </Panel>
  );
}
