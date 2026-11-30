import { Link, NavLink, Outlet, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Backpack,
  CalendarDays,
  Compass,
  ListChecks,
  Route,
  Users,
  Vote,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Badge, Skeleton } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { config, type MockOnlyFeature } from '@/lib/config';
import { formatTripRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useTrip } from '../queries';

export type WorkspaceTab =
  'itinerary' | 'crew' | 'budget' | 'packing' | 'explore' | 'polls' | 'tasks';

const TABS: { id: WorkspaceTab; icon: LucideIcon; flag?: MockOnlyFeature }[] = [
  { id: 'itinerary', icon: Route },
  { id: 'crew', icon: Users },
  { id: 'budget', icon: Wallet },
  { id: 'packing', icon: Backpack },
  { id: 'explore', icon: Compass },
  { id: 'polls', icon: Vote, flag: 'polls' },
  { id: 'tasks', icon: ListChecks, flag: 'tasks' },
];

export function visibleTabs(features = config.features) {
  return TABS.filter((tab) => !tab.flag || features[tab.flag]);
}

export function TripWorkspacePage() {
  const { t, i18n } = useTranslation();
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const tabs = visibleTabs();

  if (trip.isError)
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorState error={trip.error} onRetry={() => void trip.refetch()} />
      </div>
    );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <Link
        to="/app"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('nav.myTrips')}
      </Link>
      <header className="mt-2 mb-6">
        {trip.isPending ? (
          <div className="grid gap-2">
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="h-5 w-1/3" />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-extrabold tracking-tight">{trip.data.name}</h1>
              <Badge tone="primary">{t(`trips.lifecycle.${trip.data.lifecycle}`)}</Badge>
            </div>
            <p className="mt-1.5 flex items-center gap-2 text-muted-foreground">
              <CalendarDays className="size-4" aria-hidden="true" />
              {formatTripRange(
                trip.data.start_at,
                trip.data.end_at,
                trip.data.timezone,
                i18n.language,
              )}
            </p>
          </>
        )}
      </header>
      <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
        <nav
          aria-label={t('workspace.sectionLabel')}
          className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0"
        >
          <p className="mb-2 hidden text-xs font-bold tracking-wide text-muted-foreground uppercase lg:block">
            {t('workspace.sectionLabel')}
          </p>
          <ul className="flex gap-2 lg:flex-col lg:gap-1">
            {tabs.map((tab) => (
              <li key={tab.id} className="shrink-0">
                <NavLink
                  to={tab.id}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-11 items-center gap-2.5 rounded-full px-4 font-semibold whitespace-nowrap text-muted-foreground hover:bg-surface-muted hover:text-foreground lg:rounded-lg',
                      isActive &&
                        'bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft',
                    )
                  }
                >
                  <tab.icon className="size-5" aria-hidden="true" />
                  {t(`workspace.tabs.${tab.id}`)}
                  {tab.flag && (
                    <Badge tone="sun" className="ml-auto">
                      {t('common.mockBadge')}
                    </Badge>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <section className="min-w-0">
          <Outlet />
        </section>
      </div>
    </div>
  );
}

/** Placeholder until the module is built in its phase. */
export function WorkspaceTabPlaceholder({ tab }: { tab: WorkspaceTab }) {
  const { t } = useTranslation();
  return <EmptyState title={t(`workspace.tabs.${tab}`)} body={t('workspace.comingSoon')} />;
}
