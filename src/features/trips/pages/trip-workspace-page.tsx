import { useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import {
  Backpack,
  CalendarDays,
  Overview,
  PriceWatch,
  Settings,
  Compass,
  ListChecks,
  Route,
  Pencil,
  Shirt,
  Users,
  Wallet,
} from '@/components/brand/icons';
import { AccountMenu } from '@/components/layout/account-menu';
import { NotificationBell } from '@/features/account/components/notification-bell';
import { Logo } from '@/components/brand/logo';
import { PageTransition } from '@/components/brand/motion';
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
import { ErrorState } from '@/components/ui/states';
import { InviteDialog } from '@/features/crew/components/crew-dialogs';
import { activityDate, tripDates } from '@/features/plan/itinerary-model';
import { usePlan } from '@/features/plan/queries';
import { config, type MockOnlyFeature } from '@/lib/config';
import { formatTripRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ArchivedTripNotice } from '../components/trip-lifecycle';
import { LiveDot } from '../components/trip-card';
import { TripMenu } from '../components/trip-menu';
import { TripSettingsDialog } from '../components/trip-settings-dialog';
import { settingsSections, type TripSettingsSection } from '../trip-settings-sections';
import { useWorkspaceBadges } from '../workspace-badges';
import { useTrip, useTripList, useTripMembers } from '../queries';
import type { Trip } from '../trips-repository';

/** What the workspace offers the section inside it. */
export interface WorkspaceContext {
  openSettings: (section: TripSettingsSection) => void;
}

export type WorkspaceTab =
  'overview' | 'itinerary' | 'crew' | 'budget' | 'packing' | 'explore' | 'tasks' | 'prices';
type Group = 'plan' | 'together' | 'discover';
type TabId = WorkspaceTab | 'dress-code';

const TABS: { id: TabId; icon: LucideIcon; group: Group; flag?: MockOnlyFeature }[] = [
  { id: 'overview', icon: Overview, group: 'plan' },
  { id: 'itinerary', icon: Route, group: 'plan' },
  { id: 'packing', icon: Backpack, group: 'plan' },
  { id: 'prices', icon: PriceWatch, group: 'plan' },
  { id: 'dress-code', icon: Shirt, group: 'plan' },
  { id: 'tasks', icon: ListChecks, group: 'plan', flag: 'tasks' },
  { id: 'crew', icon: Users, group: 'together' },
  { id: 'budget', icon: Wallet, group: 'together' },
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

const LIFECYCLE_TONE = {
  UPCOMING: 'primary',
  ONGOING: 'accent',
  COMPLETED: 'neutral',
  ARCHIVED: 'neutral',
} as const satisfies Record<Trip['lifecycle'], string>;

const chip =
  'inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-[13px] font-semibold text-ink';

/** Switch to another trip on the same section, without going back to the trip list. */
function TripSwitcher({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const list = useTripList();
  const section = pathname.split('/')[4] ?? 'overview';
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

function TripHeader({
  trip,
  onSettings,
}: {
  trip: Trip;
  onSettings: (section: TripSettingsSection) => void;
}) {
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
  const canInvite = trip.permissions.can_invite && !trip.archived_at;
  const canEditDates = settingsSections(trip).includes('details');
  const range = formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language);

  return (
    <header className="@container flex flex-wrap items-center gap-x-3 gap-y-2.5 border-b border-border bg-surface px-4 py-3 sm:px-6 lg:col-start-2 lg:row-start-1 lg:min-h-16">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {/* Breadcrumb back to the trip list: a word on wide screens, an arrow on phones. */}
        <Link
          to="/app"
          aria-label={t('workspace.allTrips')}
          title={t('workspace.allTrips')}
          className="-ml-2 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground sm:hidden"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
        <Link
          to="/app"
          className="hidden shrink-0 rounded-lg px-1 text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline sm:inline"
        >
          {t('workspace.breadcrumb')}
        </Link>
        <ChevronRight
          aria-hidden="true"
          className="hidden size-4 shrink-0 text-muted-foreground/60 sm:block"
        />
        <h1 className="truncate text-lg font-extrabold tracking-[-0.02em] text-ink">{trip.name}</h1>
        <TripSwitcher trip={trip} />
        {/* Only a trip under way gets the pulsing dot; the rest just name their state. */}
        <Badge tone={LIFECYCLE_TONE[trip.lifecycle]} className="hidden sm:inline-flex">
          {trip.lifecycle === 'ONGOING' && <LiveDot className="mr-0.5" />}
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
        {canEditDates ? (
          // The dates decide the itinerary's days: change them in the trip's details.
          <button
            type="button"
            onClick={() => onSettings('details')}
            title={t('workspace.changeDates')}
            aria-label={`${range} · ${t('workspace.changeDates')}`}
            className={cn(chip, 'hover:border-primary/40 hover:bg-surface-muted')}
          >
            <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
            {range}
            <Pencil className="size-3 text-muted-foreground" aria-hidden="true" />
          </button>
        ) : (
          <span className={chip}>
            <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
            {range}
          </span>
        )}
        {/* Planning progress means nothing once the trip is over. */}
        {planned !== null && trip.lifecycle !== 'COMPLETED' && trip.lifecycle !== 'ARCHIVED' && (
          <span
            className={chip}
            title={t('workspace.daysPlanned', { planned, total: dates.length })}
          >
            <Ring share={planned / dates.length} />
            <span className="sr-only @min-[70rem]:not-sr-only">
              {t('workspace.daysPlanned', { planned, total: dates.length })}
            </span>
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
        <TripMenu trip={trip} onOpen={onSettings} />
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
  const collapseLabel = t(collapsed ? 'workspace.expand' : 'workspace.collapse');
  const links = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const panel = links.current;
    if (!panel) return;
    const revealCurrent = () => {
      // On mobile this wrapper has display: contents. Never scroll the document on tab changes.
      if (!panel.clientHeight || panel.scrollHeight <= panel.clientHeight) return;
      const current = panel.querySelector('[aria-current="page"]');
      if (!current) return;
      const frame = panel.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      if (item.top < frame.top) panel.scrollTop += item.top - frame.top;
      else if (item.bottom > frame.bottom) panel.scrollTop += item.bottom - frame.bottom;
    };
    revealCurrent();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(revealCurrent);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [pathname, collapsed, isOwner]);

  return (
    <nav
      aria-label={t('workspace.sectionLabel')}
      className={cn(
        'flex items-center gap-1 overflow-x-auto border-b border-border bg-surface px-3 py-2',
        'lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:min-h-0 lg:flex-col lg:items-stretch lg:gap-0 lg:overflow-visible lg:border-r lg:border-b-0 lg:py-3',
        collapsed ? 'lg:w-[4.5rem] lg:px-2' : 'lg:w-60 lg:px-3',
      )}
    >
      {/* Logo and the toggle that folds this sidebar, side by side; stacked once folded. */}
      <div
        className={cn(
          'mb-2 hidden shrink-0 items-center gap-1 lg:flex',
          collapsed ? 'flex-col' : 'justify-between',
        )}
      >
        <Link
          to="/app"
          aria-label={t('nav.myTrips')}
          className={cn('rounded-lg px-2 py-1.5', collapsed && 'px-1')}
        >
          <Logo compact={collapsed} />
        </Link>
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={collapseLabel}
          title={collapseLabel}
          onClick={() => onCollapse(!collapsed)}
          className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-surface-muted hover:text-foreground"
        >
          {collapsed ? (
            <ChevronsRight className="size-[18px]" aria-hidden="true" />
          ) : (
            <ChevronsLeft className="size-[18px]" aria-hidden="true" />
          )}
        </button>
      </div>
      {/* Only the links scroll on short desktops. Keep the logo and settings within reach. */}
      <div
        ref={links}
        className="contents lg:relative lg:-mx-1.5 lg:block lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:px-1.5"
      >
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
                            !isActive && 'brand-quiet',
                            isActive &&
                              'bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft hover:text-primary-soft-foreground',
                          )
                        }
                      >
                        <tab.icon className="size-5 shrink-0" aria-hidden="true" />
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
      </div>
      <div className="mt-auto hidden shrink-0 gap-0.5 border-t border-border pt-3 lg:grid">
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
      </div>
    </nav>
  );
}

export function TripWorkspacePage() {
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [settings, setSettings] = useState<TripSettingsSection | null>(null);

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
    <div className="grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr] bg-background lg:h-full lg:min-h-0 lg:grid-cols-[auto_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)]">
      {trip.isPending ? (
        <div className="flex items-center border-b border-border bg-surface px-6 py-4 lg:col-start-2 lg:row-start-1 lg:min-h-16">
          <Skeleton className="h-6 w-1/3" />
        </div>
      ) : (
        <TripHeader trip={trip.data} onSettings={setSettings} />
      )}
      <Sidebar
        trip={trip.data}
        collapsed={collapsed}
        onCollapse={collapse}
        onSettings={() => setSettings('details')}
      />
      <section className="min-h-0 min-w-0 lg:col-start-2 lg:row-start-2 lg:flex lg:flex-col">
        {trip.data && <ArchivedTripNotice trip={trip.data} />}
        {/* Bound desktop tabs to the space below the header. Anchor absolute screen-reader
            labels to the tab's own scroll area so they can't extend the document. */}
        <PageTransition className="lg:relative lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:[&>.overflow-y-auto]:relative">
          <Outlet context={{ openSettings: setSettings } satisfies WorkspaceContext} />
        </PageTransition>
      </section>
      {trip.data && (
        <TripSettingsDialog trip={trip.data} section={settings} onSectionChange={setSettings} />
      )}
    </div>
  );
}
