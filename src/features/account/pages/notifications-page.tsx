import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CheckCheck } from 'lucide-react';
import { Bell } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { cn } from '@/lib/utils';
import { NotificationItem } from '../components/notification-bell';
import type { AppNotification } from '../account-repository';
import { notificationDay } from '../notification-model';
import { useMarkRead, useNotifications, useUnreadCount } from '../queries';

type Filter = 'all' | 'unread';

export function NotificationsPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const filter: Filter = params.get('filter') === 'unread' ? 'unread' : 'all';
  const list = useNotifications(filter);
  const unread = useUnreadCount();
  const markRead = useMarkRead();
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const groups = new Map<string, AppNotification[]>();
  for (const item of items) {
    const day = notificationDay(item);
    groups.set(day, [...(groups.get(day) ?? []), item]);
  }
  const dayLabel = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-5 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
          <Bell className="size-6" aria-hidden="true" />
        </span>
        <div className="flex-1">
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
            {t('notifications.title')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t('notifications.unreadCount', { count: unread.data?.count ?? 0 })}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!unread.data?.count || markRead.isPending}
          onClick={() => markRead.mutate(items)}
        >
          <CheckCheck aria-hidden="true" />
          {t('notifications.markAll')}
        </Button>
      </header>

      <div
        role="tablist"
        aria-label={t('notifications.filter')}
        className="flex gap-1 self-start rounded-full border border-border bg-surface p-1"
      >
        {(['all', 'unread'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={filter === value}
            onClick={() => setParams(value === 'all' ? {} : { filter: value }, { replace: true })}
            className={cn(
              'h-9 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-foreground',
              filter === value &&
                'bg-primary-soft text-primary-soft-foreground hover:text-primary-soft-foreground',
            )}
          >
            {t(`notifications.tabs.${value}`)}
          </button>
        ))}
      </div>

      {list.isPending ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-24 rounded-[20px]" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-border px-6 py-16 text-center">
          <Bell className="mx-auto size-9 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 font-bold text-ink">
            {t(filter === 'unread' ? 'notifications.allRead' : 'notifications.emptyTitle')}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{t('notifications.emptyBody')}</p>
        </div>
      ) : (
        <div className="grid gap-6">
          {[...groups].map(([day, entries]) => (
            <section key={day} aria-label={dayLabel.format(new Date(day))}>
              <h2 className="mb-2 text-xs font-extrabold tracking-[0.1em] text-muted-foreground uppercase">
                {dayLabel.format(new Date(day))}
              </h2>
              <ul className="overflow-hidden rounded-[22px] border border-border bg-surface">
                {entries.map((item) => (
                  <NotificationItem
                    key={item.id}
                    notification={item}
                    onOpen={(target) => markRead.mutate([target])}
                  />
                ))}
              </ul>
            </section>
          ))}
          {list.hasNextPage && (
            <Button
              variant="outline"
              className="justify-self-center"
              loading={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              {t('notifications.loadMore')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
