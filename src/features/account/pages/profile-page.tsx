import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, MailWarning, Plus, type LucideIcon } from 'lucide-react';
import { BadgeCheck, Bell, Lock, Settings } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useSession } from '@/features/auth/session';
import { beginGoogleOAuth, googleOAuthEnabled } from '@/features/auth/google-oauth';
import { usePageRestored } from '@/features/auth/use-page-restored';
import { toast } from '@/components/ui/toaster';
import { CreateTripDialog } from '@/features/trips/components/create-trip-dialog';
import { TripRow } from '@/features/trips/components/trip-card';
import { daysTravelled, orderTrips } from '@/features/trips/dashboard-model';
import { useTripList, useTripStats } from '@/features/trips/queries';
import { cn } from '@/lib/utils';
import { MyAvatar } from '../components/profile-avatar';
import { useUnreadCount } from '../queries';

type Filter = 'all' | 'upcoming' | 'past';

function QuickLink({
  to,
  icon: Icon,
  label,
  note,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  note?: string;
}) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-2xl px-3 py-3 hover:bg-surface-muted">
      <span className="grid size-10 place-items-center rounded-full bg-surface-muted text-ink">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-ink">{label}</span>
        {note && <span className="block text-xs text-muted-foreground">{note}</span>}
      </span>
      <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}

export function ProfilePage() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const [linking, setLinking] = useState(false);
  usePageRestored(() => setLinking(false));
  const list = useTripList();
  const { data: totals } = useTripStats();
  const unread = useUnreadCount();
  const [filter, setFilter] = useState<Filter>('all');
  const trips = orderTrips(list.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (trip) => trip.lifecycle !== 'ARCHIVED',
  );
  const upcoming = trips.filter(
    (trip) => trip.lifecycle === 'UPCOMING' || trip.lifecycle === 'ONGOING',
  );
  const past = trips.filter((trip) => trip.lifecycle === 'COMPLETED');
  const shown = filter === 'upcoming' ? upcoming : filter === 'past' ? past : trips;
  const total = totals?.total ?? trips.length;
  const upcomingCount = totals ? totals.ongoing + totals.upcoming : upcoming.length;
  const days =
    totals?.days_travelled ?? trips.reduce((total, trip) => total + daysTravelled(trip), 0);
  const stats = [
    { label: t('profile.stats.trips', { count: total }), value: total },
    { label: t('profile.stats.upcoming', { count: upcomingCount }), value: upcomingCount },
    { label: t('profile.stats.days', { count: days }), value: days },
  ];

  return (
    <div className="mx-auto grid w-full max-w-[1680px] grid-cols-1 items-start gap-5 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:px-10 xl:gap-8">
      <div className="grid min-w-0 grid-cols-1 gap-4">
        <section className="rounded-[26px] border border-border bg-surface p-6">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
            <div className="flex min-w-0 items-center gap-4">
              <MyAvatar size="lg" className="size-20 text-2xl ring-4 ring-primary/80" />
              <div className="min-w-0">
                <h1 className="truncate text-2xl font-extrabold tracking-[-0.02em] text-ink">
                  {profile?.full_name}
                </h1>
                <p className="truncate text-sm text-muted-foreground">{profile?.email}</p>
                {profile?.email_verified_at ? (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-success">
                    <BadgeCheck className="size-3.5" aria-hidden="true" />
                    {t('profile.verified')}
                  </p>
                ) : (
                  <Link
                    to="/app/settings#verify-email"
                    className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-warning underline-offset-4 hover:underline"
                  >
                    <MailWarning className="size-3.5" aria-hidden="true" />
                    {t('profile.unverified')}
                  </Link>
                )}
              </div>
            </div>
            <dl className="flex flex-1 justify-around gap-2 sm:justify-end">
              {stats.map((stat) => (
                <div
                  key={stat.label}
                  className="grid min-w-20 justify-items-center px-3 text-center sm:border-l sm:border-border"
                >
                  <dt className="order-2 text-xs text-muted-foreground">{stat.label}</dt>
                  <dd className="order-1 text-2xl font-extrabold text-ink tabular-nums">
                    {list.isPending ? '–' : stat.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {googleOAuthEnabled() && profile?.google_linked && (
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-success">
                <BadgeCheck className="size-4" aria-hidden="true" />
                {t('auth.googleLinked')}
              </span>
            )}
            {googleOAuthEnabled() && profile?.email_verified_at && !profile.google_linked && (
              <Button
                size="sm"
                variant="secondary"
                loading={linking}
                onClick={async () => {
                  setLinking(true);
                  try {
                    await beginGoogleOAuth('link', '/app/profile', profile.id);
                  } catch {
                    setLinking(false);
                    toast({ title: t('auth.googleFailed'), tone: 'error' });
                  }
                }}
              >
                {t('auth.googleLink')}
              </Button>
            )}
            <Button asChild size="sm" variant="secondary">
              <Link to="/app/settings">
                <Settings aria-hidden="true" />
                {t('profile.edit')}
              </Link>
            </Button>
          </div>
        </section>

        <CreateTripDialog
          trigger={
            <button
              type="button"
              className="flex items-center gap-4 rounded-[22px] border border-border bg-surface px-5 py-4 text-left hover:bg-surface-muted"
            >
              <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground">
                <Plus className="size-5" aria-hidden="true" />
              </span>
              <span className="flex-1 text-[15px] font-bold text-ink">{t('profile.newTrip')}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          }
        />

        <div role="tablist" aria-label={t('profile.filter')} className="flex flex-wrap gap-2">
          {(['all', 'upcoming', 'past'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={cn(
                'h-10 rounded-full border border-border bg-surface px-5 text-sm font-semibold text-muted-foreground hover:text-foreground',
                filter === value && 'border-ink bg-ink text-surface hover:text-surface',
              )}
            >
              {t(`profile.tabs.${value}`)}
            </button>
          ))}
        </div>

        {list.isPending ? (
          <div className="grid gap-2">
            {[0, 1].map((index) => (
              <Skeleton key={index} className="h-20 rounded-[18px]" />
            ))}
          </div>
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : shown.length === 0 ? (
          <EmptyState scene="trips" title={t(`profile.empty.${filter}`)} />
        ) : (
          <ul className="grid grid-cols-1 gap-2" aria-label={t(`profile.tabs.${filter}`)}>
            {shown.map((trip) => (
              <li key={trip.id}>
                <TripRow trip={trip} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <aside className="grid grid-cols-1 content-start gap-4" aria-label={t('profile.account')}>
        <section className="overflow-hidden rounded-[26px] border border-border bg-surface">
          <div className="relative h-32 bg-[url('/media/img/terraces-640.webp')] bg-cover bg-center">
            <span className="absolute inset-0 bg-linear-to-t from-black/60 to-transparent" />
            <p className="absolute bottom-3 left-4 text-lg font-extrabold text-white">
              {t('profile.journey', { name: profile?.full_name.split(/\s+/).at(-1) ?? '' })}
            </p>
          </div>
          <dl className="grid grid-cols-2 divide-x divide-border border-b border-border text-center">
            <div className="py-3">
              <dt className="text-xs text-muted-foreground">{t('profile.past')}</dt>
              <dd className="text-xl font-extrabold text-ink">
                {totals?.completed ?? past.length}
              </dd>
            </div>
            <div className="py-3">
              <dt className="text-xs text-muted-foreground">{t('profile.upcoming')}</dt>
              <dd className="text-xl font-extrabold text-ink">{upcomingCount}</dd>
            </div>
          </dl>
          <nav aria-label={t('profile.account')} className="grid p-2">
            <QuickLink to="/app/settings" icon={Settings} label={t('profile.links.settings')} />
            <QuickLink
              to="/app/notifications"
              icon={Bell}
              label={t('profile.links.notifications')}
              note={t('notifications.unreadCount', { count: unread.data?.count ?? 0 })}
            />
            <QuickLink
              to="/app/settings?tab=security"
              icon={Lock}
              label={t('profile.links.security')}
            />
          </nav>
        </section>
      </aside>
    </div>
  );
}
