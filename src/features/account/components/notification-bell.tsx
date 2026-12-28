import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Popover } from 'radix-ui';
import { ArrowRight, CheckCheck } from 'lucide-react';
import { Bell } from '@/components/brand/icons';
import { BrandIcon } from '@/components/brand/brand-icon';
import { useRepositories } from '@/app/repositories';
import { GrowCard, GrowRing } from '@/components/ui/grow-card';
import grow from '@/components/ui/grow.module.css';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import type { AppNotification } from '../account-repository';
import { notificationKind, notificationLink, relativeTime } from '../notification-model';
import { useMarkRead, useNotifications, useUnreadCount } from '../queries';

/** One notification: icon by kind, title, body, time, unread dot and a link to its trip page. */
export function NotificationItem({
  notification,
  onOpen,
  compact = false,
}: {
  notification: AppNotification;
  onOpen: (notification: AppNotification) => void;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const kind = notificationKind(notification.type);
  const link = notificationLink(notification);
  const unread = !notification.read_at;
  return (
    <li
      data-row=""
      className={cn(
        'relative flex gap-3.5 border-b border-border px-5 py-4 last:border-b-0',
        unread && 'bg-primary-soft/25',
      )}
    >
      <span className={cn('grid size-11 shrink-0 place-items-center rounded-2xl', kind.tone)}>
        <BrandIcon name={kind.icon} className="size-7" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-[15px] font-bold text-ink">{notification.title}</p>
          <time
            dateTime={notification.created_at}
            className="shrink-0 pt-0.5 text-xs text-muted-foreground"
          >
            {relativeTime(notification.created_at, i18n.language)}
          </time>
          {unread && (
            <span
              role="img"
              className="mt-1.5 size-2 shrink-0 rounded-full bg-ink"
              aria-label={t('notifications.unread')}
            />
          )}
        </div>
        <p className={cn('mt-0.5 text-sm text-muted-foreground', compact && 'line-clamp-2')}>
          {notification.body}
        </p>
        {link ? (
          <Link
            to={link}
            onClick={() => onOpen(notification)}
            className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink hover:bg-surface-muted"
          >
            {t('notifications.open')}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        ) : (
          unread && (
            <button
              type="button"
              onClick={() => onOpen(notification)}
              className="mt-2 text-xs font-semibold text-primary hover:underline"
            >
              {t('notifications.markOne')}
            </button>
          )
        )}
      </div>
    </li>
  );
}

/**
 * When the unread count goes up after the first load, the newest notification slides in as a
 * popup with "View" (opens its trip page and marks it read). Only one, however many arrived.
 */
function usePopupOnNew(count: number | undefined, onOpen: (item: AppNotification) => void) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { account } = useRepositories();
  const last = useRef<number | undefined>(undefined);
  const shown = useRef<string | null>(null);
  const open = useRef(onOpen);
  useEffect(() => {
    open.current = onOpen;
  });
  useEffect(() => {
    const before = last.current;
    last.current = count;
    if (before === undefined || count === undefined || count <= before) return;
    const controller = new AbortController();
    void account
      .notifications({ unread: true, limit: 1 }, controller.signal)
      .then(({ items: [item] }) => {
        if (!item || item.id === shown.current) return;
        shown.current = item.id;
        const kind = notificationKind(item.type);
        const link = notificationLink(item);
        toast({
          title: item.title,
          description: item.body,
          variant: 'notice',
          notice: { icon: kind.icon, tile: kind.tone, eyebrow: t('notifications.popupEyebrow') },
          action: link
            ? {
                label: t('notifications.popupOpen'),
                onClick: () => {
                  open.current(item);
                  void navigate(link);
                },
              }
            : undefined,
        });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [account, count, navigate, t]);
}

/** Header bell: unread count, and the latest notifications in a panel. */
export function NotificationBell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();
  const latest = useNotifications('all', 10);
  const markRead = useMarkRead();
  const items = latest.data?.pages.flatMap((page) => page.items) ?? [];
  const count = unread.data?.count ?? 0;
  const label = count > 99 || unread.data?.more ? '99+' : String(count);
  usePopupOnNew(unread.data?.count, (item) => markRead.mutate(item));
  // Ring the bell (and pop the badge) each time the unread count goes up.
  const [seen, setSeen] = useState(count);
  const [rings, setRings] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  if (count !== seen) {
    if (count > seen) setRings(rings + 1);
    setSeen(count);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        ref={button}
        aria-label={count ? t('notifications.bellUnread', { count }) : t('notifications.title')}
        className={cn(
          grow.face,
          'grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground',
        )}
      >
        <GrowRing />
        <span className={cn(grow.nod, 'grid')}>
          <span key={rings} className={rings ? 'icon-ring-once grid' : 'grid'}>
            <Bell className="size-5" aria-hidden="true" />
          </span>
        </span>
        {count > 0 && (
          <span
            key={`badge-${rings}`}
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-extrabold text-white ring-2 ring-surface motion-safe:animate-[icon-pop_420ms_ease-out]"
          >
            {label}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={10}
          collisionPadding={8}
          aria-label={t('notifications.title')}
          className={cn(grow.frame, 'z-50 w-[min(94vw,26rem)] [--corner:24px]')}
        >
          <GrowCard button={button} className="flex max-h-[min(80dvh,40rem)] flex-col">
            <div data-row="" className="flex items-center gap-3 border-b border-border px-5 py-4">
              <span className="grid size-10 place-items-center rounded-2xl bg-surface-muted">
                <Bell className="size-5 text-ink" aria-hidden="true" />
              </span>
              <h2 className="flex-1 text-lg font-extrabold text-ink">
                {t('notifications.title')}
                {count > 0 && (
                  <span className="ml-2 rounded-full bg-ink px-2 py-0.5 align-middle text-xs text-surface">
                    {label}
                  </span>
                )}
              </h2>
              <button
                type="button"
                disabled={count === 0 || !items.length || markRead.isPending}
                onClick={() => items[0] && markRead.mutate({ newestId: items[0].id })}
                aria-label={t('notifications.markAll')}
                title={t('notifications.markAll')}
                className="grid size-9 place-items-center rounded-xl border border-border text-muted-foreground hover:bg-surface-muted hover:text-foreground disabled:opacity-40"
              >
                <CheckCheck className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {latest.isPending ? (
                <p className="px-5 py-10 text-center text-sm text-muted-foreground">
                  {t('common.loading')}
                </p>
              ) : items.length === 0 ? (
                <div className="px-5 py-12 text-center">
                  <Bell className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
                  <p className="mt-3 font-bold text-ink">{t('notifications.emptyTitle')}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t('notifications.emptyBody')}
                  </p>
                </div>
              ) : (
                <ul aria-label={t('notifications.latest')}>
                  {items.map((item) => (
                    <NotificationItem
                      key={item.id}
                      notification={item}
                      compact
                      onOpen={(target) => {
                        markRead.mutate(target);
                        setOpen(false);
                      }}
                    />
                  ))}
                </ul>
              )}
            </div>
            <div data-row="" className="border-t border-border p-3">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/app/notifications');
                }}
                className="h-11 w-full rounded-2xl bg-surface-muted text-sm font-bold text-ink hover:bg-surface-sunken"
              >
                {t('notifications.showAll')}
              </button>
            </div>
          </GrowCard>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
