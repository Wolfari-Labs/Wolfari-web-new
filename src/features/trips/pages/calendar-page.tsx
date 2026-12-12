import { useTranslation } from 'react-i18next';
import { CalendarDays } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { TripCalendar } from '../components/trip-calendar';
import { useTripList } from '../queries';

export function CalendarPage() {
  const { t } = useTranslation();
  const list = useTripList();
  const trips = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="mx-auto w-full max-w-[1680px] px-4 pt-6 pb-16 sm:px-6 sm:pt-8 lg:px-10">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
          <CalendarDays className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
            {t('dashboard.calendar.title')}
          </h1>
          <p className="text-sm text-muted-foreground">{t('dashboard.calendar.subtitle')}</p>
        </div>
        {list.hasNextPage && (
          <Button
            variant="outline"
            size="sm"
            loading={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {t('trips.loadMore')}
          </Button>
        )}
      </header>

      {list.isPending ? (
        <div
          className="flex flex-col gap-6 lg:flex-row"
          role="status"
          aria-label={t('common.loading')}
        >
          <Skeleton className="h-96 w-full rounded-[22px] lg:w-[300px]" />
          <div className="grid flex-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <Skeleton key={index} className="h-72 rounded-[22px]" />
            ))}
          </div>
        </div>
      ) : list.isError && !list.data ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          {list.hasNextPage && (
            <p className="mb-4 text-xs text-muted-foreground">{t('dashboard.partial')}</p>
          )}
          <TripCalendar trips={trips} />
        </>
      )}
    </div>
  );
}
