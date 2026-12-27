import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Plus, RotateCw } from 'lucide-react';
import { Info } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { retryAction, toast, undoAction } from '@/components/ui/toaster';
import { useSession } from '@/features/auth/session';
import { useTrip } from '@/features/trips/queries';
import { tripSpan } from '@/features/trips/trip-calendar-model';
import { airportDirectory } from '../airports';
import { WatchCard } from '../components/watch-card';
import { WatchFormDialog } from '../components/watch-form-dialog';
import { abilities, isLive, routeOf, watchErrorKey } from '../price-watch-model';
import type { PriceWatch, WatchCommand } from '../price-watch-repository';
import { priceWatchKeys, useCapabilities, useWatchCommand, useWatches } from '../queries';

export function PriceWatchPage() {
  const { t } = useTranslation();
  const { tripId = '' } = useParams();
  const { profile } = useSession();
  const trip = useTrip(tripId);
  const capabilities = useCapabilities();
  const airports = useMemo(
    () => airportDirectory(capabilities.data?.airports),
    [capabilities.data?.airports],
  );
  const watches = useWatches(tripId);
  const command = useWatchCommand(tripId);
  /** The open ticket: the first one until the member opens another (or closes it: null). */
  const [openId, setOpenId] = useState<string | null>();
  // Ids, so the dialogs always act on the version the list shows now.
  const [form, setForm] = useState<{ watchId: string | null } | null>(null);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  if (trip.isPending || watches.isPending)
    return (
      <div
        role="status"
        aria-label={t('common.loading')}
        className="mx-auto grid max-w-[1160px] gap-4 p-4 sm:p-7"
      >
        <Skeleton className="mb-1 h-11 w-40 rounded-full" />
        <Skeleton className="h-96 rounded-[22px]" />
        <Skeleton className="h-32 rounded-[22px]" />
        <Skeleton className="h-32 rounded-[22px]" />
      </div>
    );
  if (trip.isError || watches.isError)
    return (
      <div className="p-4 sm:p-6">
        <ErrorState
          error={trip.error ?? watches.error}
          onRetry={() => void (trip.isError ? trip.refetch() : watches.refetch())}
        />
      </div>
    );

  const current = trip.data;
  const timeZone = current.timezone;
  const me = profile?.id ?? current.current_membership.user_id;
  const isOwner = current.current_membership.role === 'OWNER';
  const writable = !current.archived_at && current.lifecycle !== 'ARCHIVED';
  const source = capabilities.isError ? undefined : capabilities.data;
  const createBlocked = !writable
    ? null
    : capabilities.isError
      ? 'capabilitiesError'
      : source && !source.available
        ? 'sourceUnavailable'
        : null;
  const canCreate = writable && !createBlocked && Boolean(source?.available);

  const all = [
    ...new Map(
      watches.data.pages.flatMap((page) => page.items).map((item) => [item.id, item]),
    ).values(),
  ];
  // Running watches first; the API's newest-first order is kept inside each group.
  const items = [...all.filter(isLive), ...all.filter((item) => !isLive(item))];
  const shownId = openId === undefined ? items[0]?.id : openId;
  const editing = form?.watchId ? (all.find((item) => item.id === form.watchId) ?? null) : null;
  const stopping = all.find((item) => item.id === stoppingId) ?? null;

  function run(watch: PriceWatch, action: WatchCommand) {
    if (action === 'stop' && stoppingId !== watch.id) {
      setStoppingId(watch.id);
      return;
    }
    send(watch, action);
  }

  function send(watch: PriceWatch, action: WatchCommand) {
    // A stopped watch moves to the end of the list; its ticket stays the open one.
    setOpenId(watch.id);
    command.mutate(
      { watch, command: action },
      {
        onSuccess: (saved) => {
          setStoppingId(null);
          toast({
            title: t(`priceWatch.done.${action}`, { route: routeOf(saved, airports) }),
            tone: 'success',
            // Pausing and resuming undo each other; stopping is final.
            action:
              action === 'stop'
                ? undefined
                : undoAction(() => send(saved, action === 'pause' ? 'resume' : 'pause')),
          });
        },
        onError: (error) => {
          setStoppingId(null);
          toast({
            title: t(watchErrorKey(error)),
            tone: 'error',
            action: retryAction(() => send(watch, action)),
          });
        },
      },
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="@container/prices mx-auto grid max-w-[1160px] grid-cols-1 gap-5 p-4 pb-10 sm:p-7 sm:pb-10">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[28px] leading-tight font-extrabold tracking-[-0.02em] text-ink">
            {t('priceWatch.title')}
          </h2>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label={t('priceWatch.refresh')}
              title={t('priceWatch.refresh')}
              onClick={() => void queryClient.invalidateQueries({ queryKey: priceWatchKeys.all })}
              loading={watches.isRefetching}
            >
              <RotateCw aria-hidden="true" />
            </Button>
            {writable && (
              <Button
                className="px-4 sm:px-5"
                disabled={!canCreate}
                aria-describedby={createBlocked ? 'price-watch-blocked' : undefined}
                onClick={() => setForm({ watchId: null })}
              >
                <Plus aria-hidden="true" />
                {t('priceWatch.create')}
              </Button>
            )}
          </div>
        </div>

        {!writable && (
          <p className="flex gap-2.5 rounded-2xl bg-info-soft p-4 text-sm text-info">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t('priceWatch.reasons.archived')}
          </p>
        )}
        {createBlocked && (
          <div
            id="price-watch-blocked"
            className="flex flex-wrap items-center gap-3 rounded-2xl bg-warning-soft p-4 text-sm text-warning"
          >
            <Info className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t(`priceWatch.reasons.${createBlocked}`)}</span>
            {capabilities.isError && (
              <Button variant="outline" size="sm" onClick={() => void capabilities.refetch()}>
                {t('common.retry')}
              </Button>
            )}
          </div>
        )}

        {items.length === 0 ? (
          <EmptyState
            scene="price"
            title={t('priceWatch.empty.title')}
            body={t(writable ? 'priceWatch.empty.body' : 'priceWatch.empty.readOnly')}
            action={
              canCreate ? (
                <Button onClick={() => setForm({ watchId: null })}>
                  <Plus aria-hidden="true" />
                  {t('priceWatch.create')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <ul aria-label={t('priceWatch.listLabel')} className="trail grid gap-4">
              {items.map((watch) => (
                <WatchCard
                  key={watch.id}
                  airports={airports}
                  watch={watch}
                  timeZone={timeZone}
                  allowed={abilities(watch, { me, isOwner, writable, capabilities: source })}
                  open={shownId === watch.id}
                  busy={command.isPending}
                  onToggle={() => setOpenId(shownId === watch.id ? null : watch.id)}
                  onEdit={() => setForm({ watchId: watch.id })}
                  onCommand={(action) => run(watch, action)}
                />
              ))}
            </ul>
            {watches.hasNextPage && (
              <Button
                variant="outline"
                className="justify-self-start"
                loading={watches.isFetchingNextPage}
                onClick={() => void watches.fetchNextPage()}
              >
                {t('priceWatch.loadMore')}
              </Button>
            )}
          </>
        )}
      </div>

      <WatchFormDialog
        airports={airports}
        open={form !== null && (form.watchId === null || editing !== null)}
        onOpenChange={(open) => !open && setForm(null)}
        tripId={tripId}
        tripDays={tripSpan(current)}
        timeZone={timeZone}
        capabilities={source}
        watch={editing}
      />

      <Dialog open={stopping !== null} onOpenChange={(open) => !open && setStoppingId(null)}>
        {stopping && (
          <DialogContent
            title={t('priceWatch.stop.title', { route: routeOf(stopping, airports) })}
            description={t('priceWatch.stop.body')}

            badge={{ icon: 'price', tone: 'danger' }}
          >
            <DialogActions>
              <Button
                variant="ghost"
                onClick={() => setStoppingId(null)}
                disabled={command.isPending}
              >
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                loading={command.isPending}
                onClick={() => run(stopping, 'stop')}
              >
                {t('priceWatch.stop.confirm')}
              </Button>
            </DialogActions>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
