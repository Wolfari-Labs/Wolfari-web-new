import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, ChevronLeft, ChevronsLeft, type LucideIcon } from 'lucide-react';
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
import { formatTripDays } from '@/lib/format';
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

const STAGE_TONE = {
  UPCOMING: 'bg-info-soft text-info',
  ONGOING: 'bg-primary-soft text-primary',
  COMPLETED: 'bg-surface-muted text-muted-foreground',
  ARCHIVED: 'bg-surface-muted text-muted-foreground',
} as const satisfies Record<Trip['lifecycle'], string>;

/** When the trip is, in small quiet text beside its name; left out where the bar is narrow. */
const dates =
  'hidden h-8 shrink-0 items-center gap-1.5 text-[14.5px] whitespace-nowrap text-muted-foreground @min-[52rem]:inline-flex';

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
            <DropdownMenuTrigger className="group inline-flex h-11 min-w-0 items-center gap-2 rounded-lg px-2 transition-colors duration-150 hover:bg-surface-muted aria-expanded:bg-surface-muted">
              <span
                ref={name}
                id={id}
                className="truncate text-[19px] leading-8 font-extrabold tracking-[-0.02em] text-ink @min-[44rem]:text-[23px]"
              >
                {trip.name}
              </span>
              <span className="sr-only">{t('workspace.switchTrip')}</span>
              <ChevronDown
                className="size-[18px] shrink-0 text-ink transition-[rotate] duration-200 group-aria-expanded:rotate-180"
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
  const canInvite =
    trip.permissions.can_invite && !trip.archived_at && trip.lifecycle !== 'COMPLETED';
  const canEditDates = settingsSections(trip).includes('details');
  const range = formatTripDays(trip.start_at, trip.end_at, trip.timezone, i18n.language);

  return (
    <header className="@container z-30 flex min-h-15 items-center gap-2 border-b border-border bg-surface pr-2.5 pl-4 max-lg:sticky max-lg:top-0 sm:pr-6 sm:pl-7.5 lg:col-start-2 lg:row-start-1 lg:min-h-18">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <TripSwitcher trip={trip} />
        <span
          className={cn(
            'hidden shrink-0 rounded-full px-3 py-[3px] text-[13px] leading-5.5 font-semibold @min-[44rem]:block',
            STAGE_TONE[trip.lifecycle],
          )}
        >
          {t(`workspace.stage.${trip.lifecycle}`)}
        </span>
        {canEditDates ? (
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
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {/* On a phone the name needs the room; inviting is one tap away under Members. */}
        {canInvite && (
          <InviteDialog
            tripId={trip.id}
            trigger={
              <Button className="mr-1 hidden text-[15px] sm:inline-flex">
                {t('workspace.invite')}
              </Button>
            }
          />
        )}
        <div className="flex items-center sm:gap-1 [&>button]:size-11 [&>button:last-of-type]:ml-1 [&>button:last-of-type>span>*]:size-9.5!">
          <TripMenu trip={trip} onOpen={onSettings} />
          <NotificationBell />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}

/** How the sidebar folds: everything that moves shares this pace; the names fade ahead of it. */
const fold = 'duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';
const fade = 'lg:transition-opacity lg:duration-150 motion-reduce:transition-none';

/** The open sidebar (228px) less the folded one (74px). */
const FOLD_BY = 154;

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
}: {
  trip: Trip | undefined;
  collapsed: boolean;
  onCollapse: (collapsed: boolean) => void;
}) {
  const { t } = useTranslation();
  const badges = useWorkspaceBadges(trip);
  const tabs = visibleTabs();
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
  }, [pathname, collapsed]);

  return (
    <nav
      ref={nav}
      aria-label={t('workspace.sectionLabel')}
      className={cn(
        'isolate flex [scrollbar-width:none] items-center gap-0.5 overflow-x-auto border-b border-border bg-surface px-2.5 py-1.5 max-lg:sticky max-lg:top-15 max-lg:z-20',
        'lg:relative lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:min-h-0 lg:flex-col lg:items-stretch lg:gap-0 lg:overflow-visible lg:border-r lg:border-b-0 lg:py-4',
        // Folded, exactly one icon wide, so the icons stay where they are.
        fold,
        'lg:justify-self-start lg:px-3 lg:transition-[width]',
        collapsed ? 'lg:w-18.5' : 'lg:w-57',
      )}
    >
      <div className="relative z-10 mb-5 hidden h-11 shrink-0 lg:block">
        <Link
          to="/app"
          aria-label={t('nav.myTrips')}
          className={cn('block rounded-lg py-0.5 pl-1.5', collapsed ? 'w-12.5' : 'w-fit')}
        >
          <Logo folded={collapsed} />
        </Link>
      </div>
      {/* Only the links scroll on short desktops. Keep the logo and the toggle within reach. */}
      <div
        ref={links}
        className="contents lg:relative lg:isolate lg:-mx-1.5 lg:block lg:min-h-0 lg:flex-1 lg:[scrollbar-width:none] lg:overflow-x-hidden lg:overflow-y-auto lg:overscroll-contain lg:px-1.5"
      >
        <Glide className="rounded-full bg-primary-soft" />
        {GROUPS.map((group) => {
          const items = tabs.filter((tab) => tab.group === group);
          if (items.length === 0) return null;
          return (
            <ul
              key={group}
              aria-label={t(`workspace.groups.${group}`)}
              className="contents lg:grid lg:grid-cols-[minmax(0,1fr)] lg:gap-1 lg:not-first-of-type:relative lg:not-first-of-type:mt-3.5 lg:not-first-of-type:pt-3.5 lg:not-first-of-type:before:absolute lg:not-first-of-type:before:inset-x-3.5 lg:not-first-of-type:before:top-0 lg:not-first-of-type:before:h-px lg:not-first-of-type:before:bg-border lg:not-first-of-type:before:content-['']"
            >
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
                      title={label}
                      className={({ isActive }) =>
                        cn(
                          'relative flex h-11 w-11.5 items-center justify-center rounded-full text-[15px] font-medium whitespace-nowrap text-foreground transition-colors hover:bg-surface-muted lg:h-11.5 lg:w-auto lg:justify-start lg:gap-3.5 lg:overflow-hidden lg:px-3.5',
                          !isActive && 'brand-quiet',
                          isActive && 'font-semibold text-primary hover:bg-transparent',
                        )
                      }
                    >
                      <tab.icon className="size-5.5 shrink-0" aria-hidden="true" />
                      <span
                        className={cn(
                          'max-lg:sr-only lg:min-w-0 lg:flex-1 lg:truncate',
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
                              'absolute top-0.5 right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#c94f27] px-1.25 text-[11px] font-bold text-white tabular-nums',
                              'lg:top-[13px] lg:right-3.5 lg:transition-[top,right]',
                              fold,
                              collapsed && 'lg:top-0.5 lg:right-0.5 lg:h-4.5 lg:min-w-4.5 lg:px-1',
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
                            '-mr-1.5 -ml-1.5 shrink-0 px-1 text-[11px] tracking-[-0.03em] max-lg:hidden',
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
          );
        })}
      </div>
      {/* Beside the logo; folded, at the foot of the sidebar. The trip's settings are in the header's
          menu. */}
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={collapseLabel}
        title={collapsed ? undefined : collapseLabel}
        data-tip={collapsed ? collapseLabel : undefined}
        onClick={() => onCollapse(!collapsed)}
        className={cn(
          'absolute z-10 hidden size-11 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground lg:grid',
          collapsed ? 'bottom-4 left-[15px]' : 'top-4 right-1.5',
        )}
      >
        <ChevronsLeft
          className={cn('size-[18px] transition-[rotate]', fold, collapsed && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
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
        'grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr] bg-background max-lg:[--shell-top:7.375rem] lg:h-full lg:min-h-0 lg:grid-rows-[auto_minmax(0,1fr)] lg:overflow-x-clip',
        collapsed
          ? 'lg:grid-cols-[4.625rem_minmax(0,1fr)]'
          : 'lg:grid-cols-[14.25rem_minmax(0,1fr)]',
      )}
    >
      {trip.isPending ? (
        <div className="flex min-h-15 items-center border-b border-border bg-surface px-4 sm:px-7.5 lg:col-start-2 lg:row-start-1 lg:min-h-18">
          <Skeleton className="h-6 w-1/3" />
        </div>
      ) : (
        <TripHeader trip={trip.data} onSettings={setSettings} />
      )}
      <Sidebar trip={trip.data} collapsed={collapsed} onCollapse={collapse} />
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
