import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Backpack,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Compass,
  ListChecks,
  Route,
  MoreHorizontal,
  Settings,
  Shirt,
  UserPlus,
  Users,
  Vote,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { AccountMenu } from '@/components/layout/account-menu';
import { NotificationBell } from '@/features/account/components/notification-bell';
import { Logo } from '@/components/brand/logo';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { InviteDialog } from '@/features/crew/components/crew-dialogs';
import { activityDate, tripDates } from '@/features/plan/itinerary-model';
import { usePlan } from '@/features/plan/queries';
import { config, type MockOnlyFeature } from '@/lib/config';
import { formatTripRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import { TripSettingsDialog } from '../components/trip-settings-dialog';
import { useWorkspaceBadges } from '../workspace-badges';
import { useTrip, useTripList, useTripMembers } from '../queries';
import type { Trip } from '../trips-repository';

export type WorkspaceTab =
  'itinerary' | 'crew' | 'budget' | 'packing' | 'explore' | 'polls' | 'tasks';
type Group = 'plan' | 'together' | 'discover';
type TabId = WorkspaceTab | 'dress-code';

const TABS: { id: TabId; icon: LucideIcon; group: Group; flag?: MockOnlyFeature }[] = [
  { id: 'itinerary', icon: Route, group: 'plan' },
  { id: 'packing', icon: Backpack, group: 'plan' },
  { id: 'dress-code', icon: Shirt, group: 'plan' },
  { id: 'tasks', icon: ListChecks, group: 'plan', flag: 'tasks' },
  { id: 'crew', icon: Users, group: 'together' },
  { id: 'budget', icon: Wallet, group: 'together' },
  { id: 'polls', icon: Vote, group: 'together', flag: 'polls' },
  { id: 'explore', icon: Compass, group: 'discover' },
];
const GROUPS: Group[] = ['plan', 'together', 'discover'];

export function visibleTabs(features = config.features) {
  return TABS.filter((tab) => !tab.flag || features[tab.flag]);
}

const collapseKey = 'wolfari.workspace.collapsed';
/** Remembered choice; without one, start compact on laptop-width screens. */
function initialCollapsed() {
  try {
    const saved = localStorage.getItem(collapseKey);
    if (saved !== null) return saved === '1';
  } catch {
    // Fall through to the screen-size default.
  }
  return typeof window !== 'undefined' && window.innerWidth >= 1024 && window.innerWidth < 1280;
}

function Ring({ share }: { share: number }) {
  const radius = 7;
  const length = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 18 18" className="size-[18px] -rotate-90" aria-hidden="true">
      <circle cx="9" cy="9" r={radius} fill="none" strokeWidth={2.5} className="stroke-border" />
      <circle
        cx="9"
        cy="9"
        r={radius}
        fill="none"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeDasharray={`${share * length} ${length}`}
        className="stroke-primary"
      />
    </svg>
  );
}

const chip =
  'inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-[13px] font-semibold text-ink';

/** Switch to another trip on the same section, without going back to the trip list. */
function TripSwitcher({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const list = useTripList();
  const section = pathname.split('/')[4] ?? 'itinerary';
  const others = (list.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (item) => item.lifecycle !== 'ARCHIVED',
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('workspace.switchTrip')}
        className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
      >
        <ChevronDown className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-96 w-72 overflow-y-auto">
        <DropdownMenuLabel>{t('workspace.switchTrip')}</DropdownMenuLabel>
        {others.map((item) => (
          <DropdownMenuItem
            key={item.id}
            onSelect={() => navigate(`/app/trips/${item.id}/${section}`)}
          >
            <span className="min-w-0 flex-1 truncate">{item.name}</span>
            {item.id === trip.id && <Check className="text-primary!" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/app')}>
          <ChevronLeft aria-hidden="true" />
          {t('workspace.allTrips')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TripHeader({ trip, onSettings }: { trip: Trip; onSettings: () => void }) {
  const { t, i18n } = useTranslation();
  const members = useTripMembers(trip.id);
  const plan = usePlan(trip.id);
  const dates = tripDates(trip);
  const planned = plan.data
    ? new Set(
        plan.data.activities
          .map((activity) => activityDate(activity, trip.timezone))
          .filter((date) => date && dates.includes(date)),
      ).size
    : null;
  const crew = members.data ?? [];
  const isOwner = trip.current_membership.role === 'OWNER';
  const canInvite = trip.permissions.can_invite && !trip.archived_at;

  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-b border-border bg-surface px-4 py-3 sm:px-6 lg:col-start-2 lg:row-start-1 lg:min-h-16">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            'size-2 shrink-0 rounded-full',
            trip.lifecycle === 'ONGOING' ? 'bg-accent' : 'bg-primary',
          )}
        />
        <h1 className="truncate text-lg font-extrabold tracking-[-0.02em] text-ink">{trip.name}</h1>
        <TripSwitcher trip={trip} />
        <Badge tone="primary" className="hidden sm:inline-flex">
          {t(`trips.lifecycle.${trip.lifecycle}`)}
        </Badge>
      </div>
      <div className="hidden min-w-0 items-center gap-2 xl:flex">
        {crew.length > 0 && (
          <Link to="crew" className={cn(chip, 'pl-1.5 hover:bg-surface-muted')}>
            <span className="flex -space-x-2" aria-hidden="true">
              {crew.slice(0, 4).map((member) => (
                <Avatar
                  key={member.id}
                  name={member.display_name ?? '?'}
                  size="sm"
                  className="size-6 text-[9px]"
                />
              ))}
            </span>
            {t('workspace.members', { count: crew.length })}
          </Link>
        )}
        <span className={chip}>
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
          {formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language)}
        </span>
        {planned !== null && (
          <span className={chip}>
            <Ring share={planned / dates.length} />
            {t('workspace.daysPlanned', { planned, total: dates.length })}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {canInvite && (
          <InviteDialog
            tripId={trip.id}
            trigger={
              <Button size="sm" className="rounded-full">
                <UserPlus aria-hidden="true" />
                <span className="hidden sm:inline">{t('workspace.invite')}</span>
              </Button>
            }
          />
        )}
        {isOwner && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t('workspace.more')}
              className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              <MoreHorizontal className="size-5" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={onSettings}>
                <Settings aria-hidden="true" />
                {t('workspace.settings.open')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <NotificationBell />
        <AccountMenu />
      </div>
    </header>
  );
}

function Sidebar({
  trip,
  collapsed,
  onCollapse,
  onSettings,
}: {
  trip: Trip | undefined;
  collapsed: boolean;
  onCollapse: (collapsed: boolean) => void;
  onSettings: () => void;
}) {
  const { t } = useTranslation();
  const badges = useWorkspaceBadges(trip);
  const tabs = visibleTabs();
  const isOwner = trip?.current_membership.role === 'OWNER';

  return (
    <nav
      aria-label={t('workspace.sectionLabel')}
      className={cn(
        'flex items-center gap-1 overflow-x-auto border-b border-border bg-surface px-3 py-2',
        'lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:flex-col lg:items-stretch lg:gap-0 lg:overflow-x-visible lg:overflow-y-auto lg:border-r lg:border-b-0 lg:py-3',
        collapsed ? 'lg:w-[4.5rem] lg:px-2' : 'lg:w-60 lg:px-3',
      )}
    >
      <Link
        to="/app"
        aria-label={t('nav.myTrips')}
        className={cn('mb-3 hidden rounded-lg px-2 py-1.5 lg:block', collapsed && 'px-1')}
      >
        <Logo compact={collapsed} />
      </Link>
      <Link
        to="/app"
        title={collapsed ? t('workspace.allTrips') : undefined}
        className={cn(
          'flex shrink-0 items-center gap-2 rounded-xl px-2 py-1.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground lg:mb-2 lg:border-b lg:border-border lg:pb-3',
          collapsed && 'lg:justify-center',
        )}
      >
        <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
        <span className={cn('text-[13px] font-semibold', collapsed && 'lg:sr-only')}>
          {t('workspace.allTrips')}
        </span>
      </Link>
      {GROUPS.map((group) => {
        const items = tabs.filter((tab) => tab.group === group);
        if (items.length === 0) return null;
        return (
          <div key={group} className="contents lg:block lg:pt-2">
            <p
              className={cn(
                'hidden px-3 pt-2 pb-1.5 text-[10px] font-extrabold tracking-[0.14em] text-muted-foreground uppercase lg:block',
                collapsed && 'lg:sr-only',
              )}
            >
              {t(`workspace.groups.${group}`)}
            </p>
            <ul className="contents lg:grid lg:gap-0.5">
              {items.map((tab) => {
                const count = badges[tab.id] ?? 0;
                const warning = tab.id === 'itinerary';
                const label =
                  tab.id === 'dress-code'
                    ? t('planTools.dress.tab')
                    : t(`workspace.tabs.${tab.id}`);
                return (
                  <li key={tab.id} className="shrink-0">
                    <NavLink
                      to={tab.id}
                      title={collapsed ? label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground lg:min-h-11',
                          collapsed && 'lg:justify-center lg:px-0',
                          isActive &&
                            'bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft hover:text-primary-soft-foreground',
                        )
                      }
                    >
                      <tab.icon className="size-[18px] shrink-0" aria-hidden="true" />
                      <span className={cn(collapsed && 'lg:sr-only')}>{label}</span>
                      {count > 0 && (
                        <>
                          <span className="sr-only">
                            {t(warning ? 'workspace.conflicts' : 'workspace.todo', { count })}
                          </span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[10px] font-extrabold text-white tabular-nums',
                              warning && 'bg-warning',
                              collapsed &&
                                'lg:absolute lg:top-1 lg:right-1.5 lg:ml-0 lg:h-4 lg:min-w-4 lg:px-1 lg:text-[9px]',
                            )}
                          >
                            {count > 9 ? '9+' : count}
                          </span>
                        </>
                      )}
                      {tab.flag && !collapsed && (
                        <Badge tone="sun" className="ml-auto px-1.5 text-[10px]">
                          {t('common.mockBadge')}
                        </Badge>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <div className="mt-auto hidden gap-0.5 border-t border-border pt-3 lg:grid">
        {isOwner && (
          <button
            type="button"
            onClick={onSettings}
            title={collapsed ? t('workspace.settings.open') : undefined}
            className={cn(
              'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-surface-muted hover:text-foreground',
              collapsed && 'justify-center px-0',
            )}
          >
            <Settings className="size-[18px] shrink-0" aria-hidden="true" />
            <span className={cn(collapsed && 'sr-only')}>{t('workspace.settings.open')}</span>
          </button>
        )}
        <button
          type="button"
          aria-expanded={!collapsed}
          title={collapsed ? t('workspace.expand') : undefined}
          onClick={() => onCollapse(!collapsed)}
          className={cn(
            'flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-surface-muted hover:text-foreground',
            collapsed && 'justify-center px-0',
          )}
        >
          {collapsed ? (
            <ChevronsRight className="size-[18px]" aria-hidden="true" />
          ) : (
            <ChevronsLeft className="size-[18px]" aria-hidden="true" />
          )}
          <span className={cn(collapsed && 'sr-only')}>
            {collapsed ? t('workspace.expand') : t('workspace.collapse')}
          </span>
        </button>
      </div>
    </nav>
  );
}

export function TripWorkspacePage() {
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [settingsOpen, setSettingsOpen] = useState(false);

  function collapse(next: boolean) {
    setCollapsed(next);
    try {
      localStorage.setItem(collapseKey, next ? '1' : '0');
    } catch {
      // Not remembered; it still applies now.
    }
  }

  if (trip.isError)
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorState error={trip.error} onRetry={() => void trip.refetch()} />
      </div>
    );

  return (
    <div className="grid min-h-dvh grid-rows-[auto_auto_1fr] bg-background lg:h-full lg:min-h-0 lg:grid-cols-[auto_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)]">
      {trip.isPending ? (
        <div className="flex items-center border-b border-border bg-surface px-6 py-4 lg:col-start-2 lg:row-start-1 lg:min-h-16">
          <Skeleton className="h-6 w-1/3" />
        </div>
      ) : (
        <TripHeader trip={trip.data} onSettings={() => setSettingsOpen(true)} />
      )}
      <Sidebar
        trip={trip.data}
        collapsed={collapsed}
        onCollapse={collapse}
        onSettings={() => setSettingsOpen(true)}
      />
      <section className="min-h-0 min-w-0 lg:col-start-2 lg:row-start-2">
        <Outlet />
      </section>
      {trip.data && trip.data.current_membership.role === 'OWNER' && (
        <TripSettingsDialog trip={trip.data} open={settingsOpen} onOpenChange={setSettingsOpen} />
      )}
    </div>
  );
}

/** Placeholder until the module is built in its phase. */
export function WorkspaceTabPlaceholder({ tab }: { tab: WorkspaceTab }) {
  const { t } = useTranslation();
  return (
    <div className="p-6">
      <EmptyState title={t(`workspace.tabs.${tab}`)} body={t('workspace.comingSoon')} />
    </div>
  );
}
