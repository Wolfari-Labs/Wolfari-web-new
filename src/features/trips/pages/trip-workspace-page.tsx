import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronsLeft,
  Settings,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import {
  Backpack,
  Overview,
  PriceWatch,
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
import { Glide } from '@/components/ui/glide';
import { ErrorState } from '@/components/ui/states';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { InviteDialog } from '@/features/crew/components/crew-dialogs';
import { config, type MockOnlyFeature } from '@/lib/config';
import { formatTripRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ArchivedTripNotice } from '../components/trip-lifecycle';
import { NavTip } from '../components/nav-tip';
import { TripMenu } from '../components/trip-menu';
import { TripSettingsDialog } from '../components/trip-settings-dialog';
import { settingsSections, type TripSettingsSection } from '../trip-settings-sections';
import { useWorkspaceBadges } from '../workspace-badges';
import { useTrip, useTripList } from '../queries';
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

const LIFECYCLE_TONE = {
  UPCOMING: 'info',
  ONGOING: 'primary',
  COMPLETED: 'neutral',
  ARCHIVED: 'neutral',
} as const satisfies Record<Trip['lifecycle'], string>;

/** When the trip is, in small quiet text beside its name; left out where the bar is narrow. */
const dates =
  'hidden h-8 shrink-0 items-center gap-1.5 px-1 text-sm font-medium text-muted-foreground @min-[56rem]:inline-flex';

/**
 * The trip's name, which is also the way to another trip: the same section opens there, without
 * going back to the trip list. A name too long for the bar is told in full when pointed at.
 */
function TripSwitcher({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const id = useId();
  const name = useRef<HTMLSpanElement>(null);
  const [told, setTold] = useState(false);
  const list = useTripList();
  const section = pathname.split('/')[4] ?? 'overview';
  const others = (list.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (item) => item.lifecycle !== 'ARCHIVED',
  );
  const tell = (next: boolean) => {
    const text = name.current;
    setTold(
      next &&
        text !== null &&
        text.scrollWidth > text.clientWidth &&
        // Closing the menu hands focus back to the name; that alone is not asking for it.
        Boolean(text.closest('button')?.matches(':hover, :focus-visible')),
    );
  };
  return (
    <DropdownMenu>
      <Tooltip open={told} onOpenChange={tell}>
        <h1 aria-labelledby={id} className="-mr-2 -ml-2 flex min-w-0">
          <TooltipTrigger asChild>
            <DropdownMenuTrigger className="group inline-flex h-10 min-w-0 items-center gap-1.5 rounded-lg px-2 transition-colors duration-150 hover:bg-surface-muted aria-expanded:bg-surface-muted">
              <span
                ref={name}
                id={id}
                className="truncate text-lg leading-8 font-bold tracking-[-0.02em] text-ink @min-[44rem]:text-[22px]"
              >
                {trip.name}
              </span>
              <span className="sr-only">{t('workspace.switchTrip')}</span>
              <ChevronDown
                className="size-[18px] shrink-0 text-muted-foreground transition-[rotate] duration-200 group-aria-expanded:rotate-180"
                aria-hidden="true"
              />
            </DropdownMenuTrigger>
          </TooltipTrigger>
        </h1>
        <TooltipContent side="bottom" align="start">
          {trip.name}
        </TooltipContent>
      </Tooltip>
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
  const { pathname } = useLocation();
  const canInvite = trip.permissions.can_invite && !trip.archived_at;
  const canEditDates = settingsSections(trip).includes('details');
  const range = formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language);

  return (
    <header className="@container flex min-h-16 items-center gap-3 border-b border-border bg-surface px-4 sm:px-6 lg:col-start-2 lg:row-start-1">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {/* Back to the trip list where the sidebar, whose logo does the same, is not there. */}
        <Link
          to="/app"
          aria-label={t('workspace.allTrips')}
          title={t('workspace.allTrips')}
          className="-ml-2 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground lg:hidden"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
        <TripSwitcher trip={trip} />
        <Badge
          tone={LIFECYCLE_TONE[trip.lifecycle]}
          className="ml-2 hidden shrink-0 gap-1.5 text-[13px] leading-5 @min-[44rem]:inline-flex"
        >
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {t(`trips.lifecycle.${trip.lifecycle}`)}
        </Badge>
        {/* The overview opens with the dates itself. */}
        {pathname.split('/')[4] !== 'overview' &&
          (canEditDates ? (
            // The dates decide the itinerary's days: change them in the trip's details.
            <button
              type="button"
              onClick={() => onSettings('details')}
              title={t('workspace.changeDates')}
              aria-label={`${range} · ${t('workspace.changeDates')}`}
              className={cn(dates, 'group rounded-lg hover:text-foreground hover:underline')}
            >
              {range}
              <Pencil
                className="size-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                aria-hidden="true"
              />
            </button>
          ) : (
            <span className={dates}>{range}</span>
          ))}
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

/** How the sidebar folds: everything that moves shares this pace; the names fade ahead of it. */
const fold = 'duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';
const fade = 'lg:transition-opacity lg:duration-150 motion-reduce:transition-none';

const FOLD_BY = 171;

/**
 * The page takes its new width at once when the sidebar folds, then slides along with it. Resizing
 * it on every frame would lay out the whole page, map included, over and over.
 */
function useSlideWithSidebar(collapsed: boolean) {
  const frame = useRef<HTMLDivElement>(null);
  const shown = useRef(collapsed);
  useLayoutEffect(() => {
    if (shown.current === collapsed) return;
    shown.current = collapsed;
    if (typeof Element.prototype.animate !== 'function') return;
    if (matchMedia('(prefers-reduced-motion: reduce), (max-width: 63.99rem)').matches) return;
    const by = collapsed ? FOLD_BY : -FOLD_BY;
    for (const part of frame.current?.querySelectorAll(':scope > :not(nav)') ?? [])
      part.animate([{ transform: `translateX(${by}px)` }, { transform: 'none' }], {
        duration: 320,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      });
  }, [collapsed]);
  return frame;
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
  const nav = useRef<HTMLElement>(null);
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
      ref={nav}
      aria-label={t('workspace.sectionLabel')}
      className={cn(
        'relative isolate flex items-center gap-1 overflow-x-auto border-b border-border bg-surface px-3 py-2',
        'lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:min-h-0 lg:flex-col lg:items-stretch lg:gap-0 lg:overflow-visible lg:border-r lg:border-b-0 lg:py-3',
        // Folded, exactly one icon wide, so the icons stay where they are.
        fold,
        'lg:justify-self-start lg:px-3 lg:transition-[width]',
        collapsed ? 'lg:w-[4.3125rem]' : 'lg:w-60',
      )}
    >
      <div className="relative z-10 mb-2 hidden h-13 shrink-0 lg:block">
        <Link
          to="/app"
          aria-label={t('nav.myTrips')}
          className={cn('block rounded-lg px-0.5 py-1.5', collapsed ? 'w-11' : 'w-fit')}
        >
          <Logo folded={collapsed} />
        </Link>
      </div>
      {/* Only the links scroll on short desktops. Keep the logo and settings within reach. */}
      <div
        ref={links}
        className="contents lg:relative lg:isolate lg:-mx-1.5 lg:block lg:min-h-0 lg:flex-1 lg:overflow-x-hidden lg:overflow-y-auto lg:overscroll-contain lg:px-1.5"
      >
        <Glide className="rounded-xl bg-primary-soft" />
        {GROUPS.map((group, index) => {
          const items = tabs.filter((tab) => tab.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="contents lg:block lg:pt-2">
              <p
                className={cn(
                  'relative hidden px-3 pt-2 pb-1.5 text-[11px] font-extrabold tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase lg:block lg:overflow-hidden',
                  // Folded, a short line keeps the groups apart where their names were.
                  index > 0 &&
                    "after:absolute after:inset-x-3 after:top-1/2 after:h-px after:bg-border after:transition-opacity after:duration-150 after:content-[''] motion-reduce:after:transition-none",
                  !collapsed && 'after:opacity-0',
                )}
              >
                <span className={cn(fade, collapsed && 'lg:opacity-0')}>
                  {t(`workspace.groups.${group}`)}
                </span>
              </p>
              <ul className="contents lg:grid lg:grid-cols-[minmax(0,1fr)] lg:gap-0.5">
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
                        data-tip={collapsed ? label : undefined}
                        className={({ isActive }) =>
                          cn(
                            'relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground lg:min-h-11 lg:overflow-hidden',
                            !isActive && 'brand-quiet',
                            isActive &&
                              'text-primary-soft-foreground hover:bg-transparent hover:text-primary-soft-foreground',
                          )
                        }
                      >
                        <tab.icon className="size-5 shrink-0" aria-hidden="true" />
                        <span
                          className={cn(
                            'lg:min-w-0 lg:flex-1 lg:truncate',
                            fade,
                            count > 0 && 'lg:mr-7',
                            collapsed && 'lg:opacity-0',
                          )}
                        >
                          {label}
                        </span>
                        {count > 0 && (
                          <>
                            <span className="sr-only">
                              {t(warning ? 'workspace.conflicts' : 'workspace.todo', { count })}
                            </span>
                            <span
                              aria-hidden="true"
                              className={cn(
                                'ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-extrabold text-white tabular-nums',
                                'lg:absolute lg:top-3 lg:right-3 lg:ml-0 lg:transition-[top,right]',
                                fold,
                                warning && 'bg-warning',
                                collapsed &&
                                  'lg:top-1 lg:right-1 lg:h-4 lg:min-w-4 lg:px-1 lg:text-[11px]',
                              )}
                            >
                              {count > 9 ? '9+' : count}
                            </span>
                          </>
                        )}
                        {tab.flag && (
                          <Badge
                            tone="sun"
                            className={cn(
                              '-mr-1.5 -ml-1.5 shrink-0 px-1 text-[11px] tracking-[-0.03em]',
                              fade,
                              collapsed && 'lg:opacity-0',
                            )}
                          >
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
      {/* Settings and the toggle that folds this sidebar share one line. Folded, the toggle steps up
          above the settings, whose icon stays where it is. */}
      <div
        className={cn('relative hidden shrink-0 pt-2 lg:block', collapsed && isOwner && 'pt-13')}
      >
        {isOwner ? (
          <button
            type="button"
            onClick={onSettings}
            aria-label={t('workspace.settings.open')}
            data-tip={collapsed ? t('workspace.settings.open') : undefined}
            className={cn(
              'flex min-h-11 items-center gap-3 overflow-hidden rounded-xl px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:bg-surface-muted hover:text-foreground',
              collapsed ? 'w-full' : 'w-[calc(100%-2.75rem)]',
            )}
          >
            <Settings className="size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className={cn(fade, collapsed && 'opacity-0')}>
              {t('workspace.settings.short')}
            </span>
          </button>
        ) : (
          <div className="h-11" />
        )}
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={collapseLabel}
          title={collapsed ? undefined : collapseLabel}
          data-tip={collapsed ? collapseLabel : undefined}
          onClick={() => onCollapse(!collapsed)}
          className={cn(
            'absolute bottom-0 left-0 grid size-11 place-items-center rounded-xl text-muted-foreground transition-[translate] hover:bg-surface-muted hover:text-foreground',
            fold,
            collapsed ? isOwner && '-translate-y-11' : 'translate-x-[171px]',
          )}
        >
          <ChevronsLeft
            className={cn('size-[18px] transition-[rotate]', fold, collapsed && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
      </div>
      {collapsed && <NavTip nav={nav} />}
    </nav>
  );
}

export function TripWorkspacePage() {
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [settings, setSettings] = useState<TripSettingsSection | null>(null);
  const frame = useSlideWithSidebar(collapsed);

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
    <div
      ref={frame}
      className={cn(
        'grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr] bg-background lg:h-full lg:min-h-0 lg:grid-rows-[auto_minmax(0,1fr)] lg:overflow-x-clip',
        collapsed ? 'lg:grid-cols-[4.3125rem_minmax(0,1fr)]' : 'lg:grid-cols-[15rem_minmax(0,1fr)]',
      )}
    >
      {trip.isPending ? (
        <div className="flex min-h-16 items-center border-b border-border bg-surface px-4 sm:px-6 lg:col-start-2 lg:row-start-1">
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
