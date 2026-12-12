import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, HandCoins, History, Landmark, Undo2, type LucideIcon } from 'lucide-react';
import { Receipt, UserRound, Users } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { formatPlanDay } from '@/features/plan/format';
import { cn } from '@/lib/utils';
import type { ContributionRequest, Expense } from '../fund-repository';
import type { People } from '../fund-helpers';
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

const GROUP_ICONS: Record<HistoryGroup, LucideIcon> = {
  fund: Landmark,
  contributions: HandCoins,
  expenses: Receipt,
  refunds: Undo2,
  payments: Bot,
  members: Users,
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

  if (history.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-2">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-16 rounded-2xl" />
        ))}
      </div>
    );
  if (history.isError)
    return <ErrorState error={history.error} onRetry={() => void history.refetch()} />;

  const entries = history.data.pages.flatMap((page) => page.items);
  if (entries.length === 0)
    return (
      <div className="rounded-[20px] border border-dashed border-border px-6 py-14 text-center">
        <History className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 font-bold text-ink">{t('fundHistory.emptyTitle')}</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          {t('fundHistory.emptyBody')}
        </p>
      </div>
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
  const version = (entry: FundAuditEntry) =>
    entry.to_version === null
      ? null
      : entry.from_version === null
        ? t('fundHistory.firstVersion', { to: entry.to_version })
        : t('fundHistory.version', { from: entry.from_version, to: entry.to_version });

  return (
    <section aria-label={t('fundHistory.label')} className="grid gap-4">
      <p className="text-sm text-muted-foreground">{t('fundHistory.intro')}</p>
      <div
        role="radiogroup"
        aria-label={t('fundHistory.filter')}
        className="flex flex-wrap gap-1.5"
      >
        {(['all', ...HISTORY_GROUPS.filter((item) => present.has(item))] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={group === item}
            onClick={() => setGroup(item)}
            className={cn(
              'h-8 rounded-full border border-border px-3 text-xs font-semibold text-muted-foreground hover:text-foreground',
              group === item && 'border-primary/50 bg-primary-soft text-primary-soft-foreground',
            )}
          >
            {item === 'all' ? t('fundHistory.all') : t(`fundHistory.groups.${item}`)}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-2xl bg-surface-muted px-4 py-6 text-center text-sm text-muted-foreground">
          {t('fundHistory.emptyFiltered')}
        </p>
      ) : (
        <div className="grid gap-5">
          {byDay(shown, timeZone).map(({ date, entries: day }) => (
            <div key={date}>
              <h3 className="mb-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                {formatPlanDay(date, i18n.language, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </h3>
              <ol className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface">
                {day.map((entry) => {
                  const kind = historyGroup(entry.action);
                  const Icon = entry.system_actor ? Bot : (GROUP_ICONS[kind] ?? UserRound);
                  const subject = entry.entity_id ? subjects.get(entry.entity_id) : undefined;
                  const step = version(entry);
                  return (
                    <li key={entry.id} className="flex items-start gap-3.5 px-4 py-3.5 sm:px-5">
                      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="text-sm font-bold text-ink">
                          {isHistoryAction(entry.action)
                            ? t(`fundHistory.actions.${entry.action}`)
                            : humanizeAction(entry.action)}
                          {subject && (
                            <span className="font-medium text-muted-foreground"> · {subject}</span>
                          )}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {actor(entry)}
                          {step && ` · ${step}`}
                        </span>
                        {entry.reason && (
                          <span className="text-xs break-words text-ink">
                            {t('fundHistory.reason', { reason: entry.reason })}
                          </span>
                        )}
                      </span>
                      <time
                        dateTime={entry.occurred_at}
                        className="shrink-0 pt-0.5 text-xs font-semibold text-muted-foreground tabular-nums"
                      >
                        {time.format(new Date(entry.occurred_at))}
                      </time>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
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
