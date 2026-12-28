import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot } from 'lucide-react';
import { BrandIcon, type BrandIconName } from '@/components/brand/brand-icon';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { EmptyRow, ErrorState } from '@/components/ui/states';
import { formatPlanDay } from '@/features/plan/format';
import { cn } from '@/lib/utils';
import type { People } from '../fund-helpers';
import { useFundMotion } from '../fund-motion';
import type { ContributionRequest, Expense } from '../fund-repository';
import {
  byDay,
  historyGroup,
  humanizeAction,
  isHistoryAction,
  HISTORY_GROUPS,
  SYSTEM_ACTORS,
  systemActorKey,
  type FundAuditEntry,
  type HistoryGroup,
  type SystemActor,
} from '../history-model';
import { useFundHistory } from '../queries';
import { Face } from './fund-shared';
import styles from './fund.module.css';

const GROUP_ICONS: Record<HistoryGroup, BrandIconName> = {
  fund: 'fund',
  contributions: 'invitation',
  expenses: 'receipt',
  refunds: 'sync',
  payments: 'qr',
  members: 'crew',
};

/**
 * Who changed what in the Fund and when (API162), newest first, a page at a time. Each row names
 * the record it touched when this page knows it (an expense's title, whose contribution) and the
 * reason given; old and new values are not part of the history.
 */
export function HistoryList({
  tripId,
  fundId,
  expenses,
  requests,
  people,
  timeZone,
}: {
  tripId: string;
  fundId: string;
  expenses: Expense[];
  requests: ContributionRequest[];
  people: People;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const history = useFundHistory(tripId, fundId);
  const [group, setGroup] = useState<HistoryGroup | 'all'>('all');
  const motion = useFundMotion();
  const log = useRef<HTMLElement>(null);
  const loaded = history.data !== undefined;
  useLayoutEffect(() => {
    if (loaded) motion.thread(log.current);
  }, [loaded, group, motion]);

  if (history.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-2">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-16 rounded-2xl" />
        ))}
      </div>
    );
  if (!history.data)
    return <ErrorState error={history.error} onRetry={() => void history.refetch()} />;

  const entries = history.data.pages.flatMap((page) => page.items);
  if (entries.length === 0)
    return (
      <EmptyRow
        icon="clock"
        title={t('fundHistory.emptyTitle')}
        body={t('fundHistory.emptyBody')}
      />
    );

  const subjects = new Map<string, string>([
    ...expenses.map((item) => [item.id, item.title] as const),
    ...requests.map((item) => [item.id, item.title] as const),
    ...requests.flatMap((request) =>
      request.contributions.map(
        (item) =>
          [
            item.id,
            t('fund.ledger.from', { name: people.name(item.member_user_id) }) +
              (request.title ? ` · ${request.title}` : ''),
          ] as const,
      ),
    ),
  ]);
  const present = new Set(entries.map((entry) => historyGroup(entry.action)));
  const shown =
    group === 'all' ? entries : entries.filter((entry) => historyGroup(entry.action) === group);
  const time = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'vi-VN', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  });

  const actor = (entry: FundAuditEntry) => {
    if (entry.actor_user_id)
      return entry.actor_user_id === people.me
        ? t('fundHistory.you')
        : people.name(entry.actor_user_id);
    if (entry.system_actor && (SYSTEM_ACTORS as readonly string[]).includes(entry.system_actor))
      return t('fundHistory.system', {
        name: t(`fundHistory.systemActors.${systemActorKey(entry.system_actor as SystemActor)}`),
      });
    return t('fundHistory.unknownActor');
  };

  return (
    <section ref={log} aria-label={t('fundHistory.label')} className="grid gap-5">
      <div
        role="radiogroup"
        aria-label={t('fundHistory.filter')}
        className={styles.fil}
        data-slide=""
      >
        {(['all', ...HISTORY_GROUPS.filter((item) => present.has(item))] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={group === item}
            onClick={() => setGroup(item)}
          >
            {item !== 'all' && <BrandIcon name={GROUP_ICONS[item]} className={styles.icon} />}
            {item === 'all' ? t('fundHistory.all') : t(`fundHistory.groups.${item}`)}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-2xl bg-surface-muted px-4 py-6 text-center text-sm text-muted-foreground">
          {t('fundHistory.emptyFiltered')}
        </p>
      ) : (
        byDay(shown, timeZone).map(({ date, entries: day }) => (
          <div key={date} className={styles.grp} data-slide="">
            <div className={styles.gh}>
              <h3>
                {formatPlanDay(date, i18n.language, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </h3>
            </div>
            <ol className={cn(styles.card, styles.lg)}>
              {day.map((entry) => {
                const subject = entry.entity_id ? subjects.get(entry.entity_id) : undefined;
                return (
                  <li key={entry.id} data-line="">
                    <span className={styles.who} data-dot="" aria-hidden="true">
                      {entry.actor_user_id ? (
                        <Face userId={entry.actor_user_id} people={people} />
                      ) : (
                        <span className={styles.face}>
                          <Bot className="static! size-5" />
                        </span>
                      )}
                      <span className={styles.bdg}>
                        <BrandIcon
                          name={GROUP_ICONS[historyGroup(entry.action)]}
                          className={styles.icon}
                        />
                      </span>
                    </span>
                    <div className={styles.tx} data-text="">
                      <b>
                        {isHistoryAction(entry.action)
                          ? t(`fundHistory.actions.${entry.action}`)
                          : humanizeAction(entry.action)}
                        {subject && <em> · {subject}</em>}
                      </b>
                      <small>{actor(entry)}</small>
                      {entry.reason && (
                        <p className="text-sm break-words">
                          {t('fundHistory.reason', { reason: entry.reason })}
                        </p>
                      )}
                    </div>
                    <time dateTime={entry.occurred_at} className="tabular-nums" data-sum="">
                      {time.format(new Date(entry.occurred_at))}
                    </time>
                  </li>
                );
              })}
            </ol>
          </div>
        ))
      )}
      {history.hasNextPage ? (
        <Button
          variant="outline"
          className="justify-self-center"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {history.isFetchingNextPage ? t('fundHistory.loadingMore') : t('fundHistory.more')}
        </Button>
      ) : (
        <p className="text-center text-xs text-muted-foreground">{t('fundHistory.end')}</p>
      )}
    </section>
  );
}
