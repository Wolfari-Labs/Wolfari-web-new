import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { CreateTripDialog } from '../components/create-trip-dialog';
import { TripCard } from '../components/trip-card';
import { useTripList } from '../queries';

function TripGridSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-label={t('common.loading')}
      className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
    >
      {[0, 1, 2].map((index) => (
        <Card key={index} className="overflow-hidden">
          <Skeleton className="h-32 rounded-none" />
          <div className="grid gap-3 p-5">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </Card>
      ))}
    </div>
  );
}

export function TripsPage() {
  const { t } = useTranslation();
  const list = useTripList();
  const [params, setParams] = useSearchParams();
  // A trip idea typed on the landing page arrives as ?draft=… and opens the create dialog.
  const draft = params.get('draft')?.trim() ?? '';
  const trips = list.data?.pages.flatMap((page) => page.items) ?? [];
  const newTrip = (
    <CreateTripDialog
      trigger={
        <Button>
          <Plus aria-hidden="true" />
          {t('trips.newTrip')}
        </Button>
      }
    />
  );
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">{t('trips.title')}</h1>
          <p className="mt-1 text-muted-foreground">{t('trips.subtitle')}</p>
        </div>
        <CreateTripDialog
          key={draft}
          defaultOpen={draft.length > 0}
          initialName={draft}
          onClosed={() => draft && setParams({}, { replace: true })}
          trigger={
            <Button>
              <Plus aria-hidden="true" />
              {t('trips.newTrip')}
            </Button>
          }
        />
      </div>
      {list.isPending ? (
        <TripGridSkeleton />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : trips.length === 0 ? (
        <EmptyState title={t('trips.emptyTitle')} body={t('trips.emptyBody')} action={newTrip} />
      ) : (
        <>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {trips.map((trip) => (
              <li key={trip.id}>
                <TripCard trip={trip} />
              </li>
            ))}
          </ul>
          {list.hasNextPage && (
            <div className="mt-8 flex justify-center">
              <Button
                variant="outline"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {t('trips.loadMore')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
