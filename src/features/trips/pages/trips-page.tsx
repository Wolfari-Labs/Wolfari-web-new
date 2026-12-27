import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Archive, ChevronDown, LayoutGrid, List, Plus, Ticket } from 'lucide-react';
import { Search } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { EmailVerificationBanner } from '@/features/auth/email-verification';
import { PendingInvitations } from '@/features/crew/components/pending-invitations';
import { useSession } from '@/features/auth/session';
import { cn } from '@/lib/utils';
import { CreateTripDialog } from '../components/create-trip-dialog';
import { DashboardStats, DashboardWidgets } from '../components/dashboard-widgets';
import { TripCard, TripRow } from '../components/trip-card';
import { TripSpotlight } from '../components/trip-spotlight';
import { foldText, orderTrips } from '../dashboard-model';
import { useArchivedTrips, useTripList } from '../queries';
import type { Trip } from '../trips-repository';

type View = 'grid' | 'list';
const viewKey = 'wolfari.dashboard.view';

function initialView(): View {
  try {
    return localStorage.getItem(viewKey) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function greetingKey(hour = new Date().getHours()) {
  if (hour < 11) return 'dashboard.greeting.morning' as const;
  if (hour < 18) return 'dashboard.greeting.afternoon' as const;
  return 'dashboard.greeting.evening' as const;
}

function Greeting() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const name = profile?.full_name?.trim().split(/\s+/).at(-1);
  return (
    <div className="mb-5">
      <p className="text-xs font-medium text-muted-foreground">{t(greetingKey())}</p>
      {name && (
        <p className="text-[22px] leading-tight font-extrabold tracking-[-0.025em] text-ink">
          {name}
        </p>
      )}
    </div>
  );
}

function LoadingDashboard() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('common.loading')} className="grid gap-6">
      <Skeleton className="h-[340px] rounded-3xl" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className="overflow-hidden rounded-2xl border border-border bg-surface">
            <Skeleton className="h-[140px] rounded-none" />
            <div className="grid gap-2 p-4">
              <Skeleton className="h-3.5 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyDashboard() {
  const { t } = useTranslation();
  return (
    <EmptyState
      size="page"
      scene="trips"
      title={t('trips.emptyTitle')}
      body={t('trips.emptyBody')}
      action={
        <CreateTripDialog
          trigger={
            <Button size="lg">
              <Plus aria-hidden="true" />
              {t('dashboard.createTile')}
            </Button>
          }
        />
      }
    />
  );
}

function ArchivedSection({
  trips,
  open,
  onToggle,
  more,
}: {
  trips: Trip[];
  open: boolean;
  onToggle: () => void;
  more: ReturnType<typeof useArchivedTrips>;
}) {
  const { t } = useTranslation();
  return (
    <section className="mt-10 border-t border-border pt-6">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="archived-trips"
        onClick={onToggle}
        className="inline-flex items-center gap-2 rounded-lg py-1 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
      >
        <Archive className="size-[15px]" aria-hidden="true" />
        {t('dashboard.archivedCount', { count: trips.length })}
        <ChevronDown
          className={cn('size-4 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
      {open && (
        <ul id="archived-trips" className="mt-3 grid gap-2">
          {trips.map((trip) => (
            <li key={trip.id}>
              <TripRow trip={trip} archived />
            </li>
          ))}
          {more.isFetchNextPageError ? (
            <li>
              <ErrorState error={more.error} onRetry={() => void more.fetchNextPage()} />
            </li>
          ) : (
            more.hasNextPage && (
              <li>
                <Button
                  variant="ghost"
                  size="sm"
                  loading={more.isFetchingNextPage}
                  onClick={() => void more.fetchNextPage()}
                >
                  {t('trips.loadMore')}
                </Button>
              </li>
            )
          )}
        </ul>
      )}
    </section>
  );
}

export function TripsPage() {
  const { t } = useTranslation();
  const list = useTripList();
  // The API lists archived trips only on request: a second, smaller read once the main list is in.
  const archivedList = useArchivedTrips(list.isSuccess);
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [view, setView] = useState(initialView);
  const [archivedOpen, setArchivedOpen] = useState(false);
  // `?draft=` opens the new-trip form, with or without a name in it.
  const draft = params.get('draft')?.trim();
  const calendar = params.get('view') === 'calendar';

  const trips = orderTrips(list.data?.pages.flatMap((page) => page.items) ?? []);
  const active = trips.filter((trip) => trip.lifecycle !== 'ARCHIVED');
  const archived = orderTrips(archivedList.data?.pages.flatMap((page) => page.items) ?? []);
  const terms = foldText(search).split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const matches = (trip: Trip) => {
    const text = foldText(trip.name + ' ' + (trip.description ?? ''));
    return terms.every((term) => text.includes(term));
  };
  const shown = active.filter(matches);
  const shownArchived = archived.filter(matches);
  // The spotlight is the trip happening now, else the next one, else the latest finished one.
  const spotlight = searching ? undefined : active[0];
  const collection = shown.filter((trip) => trip.id !== spotlight?.id);

  function changeView(next: View) {
    setView(next);
    try {
      localStorage.setItem(viewKey, next);
    } catch {
      return;
    }
  }

  // The calendar used to be a view of this page; old links land on its own page.
  if (calendar) return <Navigate to="/app/calendar" replace />;

  return (
    <div className="mx-auto w-full max-w-[1680px] px-4 pt-6 pb-28 sm:px-6 sm:pt-8 lg:px-10">
      <h1 className="sr-only">{t('trips.title')}</h1>
      <div className="md:hidden">
        <Greeting />
      </div>
      <EmailVerificationBanner className="mb-5" />
      <PendingInvitations className="mb-5" />

      {list.isPending ? (
        <LoadingDashboard />
      ) : list.isError && !list.data ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : trips.length === 0 && !archived.length && !archivedList.isError ? (
        <EmptyDashboard />
      ) : (
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:gap-8 xl:gap-10">
          <div className="min-w-0 flex-1">
            {spotlight && <TripSpotlight trip={spotlight} className="mb-5" />}
            {!searching && (
              <div className="mb-10">
                <DashboardStats trips={trips} />
              </div>
            )}
            <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
              <h2 className="text-[26px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
                {t('trips.title')}
              </h2>
              <div className="ml-auto flex w-full items-center gap-1.5 sm:w-auto">
                <div className="relative min-w-0 flex-1 sm:flex-none">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    aria-label={t('dashboard.search')}
                    placeholder={t('dashboard.search')}
                    className="h-9 w-full rounded-full border border-border bg-surface pr-3 pl-9 text-[13px] placeholder:text-muted-foreground focus:border-primary focus:outline-none sm:w-52"
                  />
                </div>
                <div
                  role="group"
                  aria-label={t('dashboard.view')}
                  className="inline-flex shrink-0 rounded-full border border-border bg-surface p-0.5"
                >
                  {(['grid', 'list'] as const).map((mode) => {
                    const Icon = mode === 'grid' ? LayoutGrid : List;
                    const pressed = view === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={pressed}
                        aria-label={t(`dashboard.${mode}`)}
                        title={t(`dashboard.${mode}`)}
                        onClick={() => changeView(mode)}
                        className={cn(
                          'grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground',
                          pressed && 'bg-surface-muted text-primary hover:text-primary',
                        )}
                      >
                        <Icon className="size-[15px]" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            {(list.hasNextPage || (searching && archivedList.hasNextPage)) && (
              <p className="mb-3 text-xs text-muted-foreground">{t('dashboard.partial')}</p>
            )}
            {archivedList.isError && !archivedList.data && (
              <ErrorState error={archivedList.error} onRetry={() => void archivedList.refetch()} />
            )}
            {searching &&
              !list.hasNextPage &&
              archivedList.isSuccess &&
              !archivedList.hasNextPage &&
              shown.length === 0 &&
              shownArchived.length === 0 && (
                <EmptyState role="status" scene="search" title={t('dashboard.noMatch')} />
              )}
            <section aria-labelledby="trip-collection">
              <h2 id="trip-collection" className="sr-only">
                {t('dashboard.collection')}
              </h2>
              <ul
                className={cn(
                  'trail grid',
                  view === 'grid' ? 'gap-4 sm:grid-cols-2 xl:grid-cols-3' : 'gap-2',
                )}
              >
                {collection.map((trip) => (
                  <li key={trip.id} className="min-w-0">
                    {view === 'grid' ? <TripCard trip={trip} /> : <TripRow trip={trip} />}
                  </li>
                ))}
                {!searching && (
                  <li>
                    <CreateTripDialog
                      trigger={
                        <button
                          type="button"
                          className={cn(
                            'flex h-full w-full items-center justify-center gap-3 border-2 border-dashed border-primary/30 text-sm font-semibold text-primary transition-colors hover:border-primary hover:bg-primary-soft/60',
                            view === 'grid'
                              ? 'min-h-[200px] flex-col rounded-2xl'
                              : 'rounded-[14px] px-4 py-3.5',
                          )}
                        >
                          <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-primary-soft-foreground">
                            <Plus className="size-5" aria-hidden="true" />
                          </span>
                          {t('dashboard.createTile')}
                        </button>
                      }
                    />
                  </li>
                )}
              </ul>
            </section>
            {list.isFetchNextPageError ? (
              <ErrorState
                className="mt-6"
                error={list.error}
                onRetry={() => void list.fetchNextPage()}
              />
            ) : (
              list.hasNextPage && (
                <div className="mt-6 flex justify-center">
                  <Button
                    variant="outline"
                    loading={list.isFetchingNextPage}
                    onClick={() => void list.fetchNextPage()}
                  >
                    {t('trips.loadMore')}
                  </Button>
                </div>
              )
            )}
            {(shownArchived.length > 0 || (searching && archivedList.hasNextPage)) && (
              <ArchivedSection
                trips={shownArchived}
                open={archivedOpen || searching}
                onToggle={() => setArchivedOpen((open) => !open)}
                more={archivedList}
              />
            )}
          </div>
          <DashboardWidgets
            trips={trips}
            className="w-full shrink-0 lg:w-[320px] xl:w-[360px] 2xl:w-[400px]"
          />
        </div>
      )}

      <div className="fixed right-3 bottom-5 z-40 flex max-w-[calc(100%-1.5rem)] flex-wrap justify-end gap-2 sm:right-8 sm:bottom-8 sm:gap-3">
        <Button
          asChild
          variant="outline"
          className="h-12 px-3 text-xs shadow-pop sm:px-5 sm:text-sm"
        >
          <Link to="/invitations">
            <Ticket aria-hidden="true" />
            {t('invitation.enter.title')}
          </Link>
        </Button>
        <CreateTripDialog
          key={`${draft ?? ''}:${params.get('sample') ?? ''}`}
          sampleId={params.get('sample')}
          defaultOpen={draft !== undefined}
          initialName={draft}
          onClosed={() => draft !== undefined && setParams({}, { replace: true })}
          trigger={
            <Button className="h-12 px-3 text-xs shadow-pop sm:px-5 sm:text-sm">
              <Plus aria-hidden="true" strokeWidth={2.5} />
              {t('trips.newTrip')}
            </Button>
          }
        />
      </div>
    </div>
  );
}
