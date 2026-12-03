import { useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { BellRing, Info, Plane, Plus, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { useSession } from '@/features/auth/session';
import { useTrip, useTripMembers } from '@/features/trips/queries';
import { PriceHistory } from '../components/price-history';
import { WatchCard } from '../components/watch-card';
import { WatchFormDialog } from '../components/watch-form-dialog';
import { abilities, isLive, routeOf, watchErrorKey } from '../price-watch-model';
import type { PriceWatch, WatchCommand } from '../price-watch-repository';
import { priceWatchKeys, useCapabilities, useWatchCommand, useWatches } from '../queries';

const HISTORY_ID = 'price-history';

/** The alert rules of price-alert.domain.ts, in plain words. */
function HowAlertsWork() {
  const { t } = useTranslation();
  return (
    <details className="group rounded-[22px] border border-border bg-surface px-5 py-3.5">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold text-ink [&::-webkit-details-marker]:hidden">
        <BellRing className="size-4 text-primary" aria-hidden="true" />
        {t('priceWatch.how.title')}
        <span aria-hidden="true" className="ml-auto text-muted-foreground group-open:rotate-90">
          ›
        </span>
      </summary>
      <ul className="mt-3 grid list-disc gap-1.5 pl-5 text-sm text-muted-foreground marker:text-primary">
        {(['check', 'alert', 'cooldown', 'rearm', 'fresh', 'paused'] as const).map((key) => (
          <li key={key}>{t(`priceWatch.how.${key}`)}</li>
        ))}
      </ul>
    </details>
  );
}

export function PriceWatchPage() {
  const { t } = useTranslation();
  const { tripId = '' } = useParams();
  const { profile } = useSession();
  const trip = useTrip(tripId);
  const members = useTripMembers(tripId);
  const capabilities = useCapabilities();
  const watches = useWatches(tripId);
  const command = useWatchCommand(tripId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Ids, so the dialogs always act on the version the list shows now.
  const [form, setForm] = useState<{ watchId: string | null } | null>(null);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const historyHeading = useRef<HTMLHeadingElement>(null);

  if (trip.isPending || watches.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-4 p-4 sm:p-6">
        <Skeleton className="h-16 rounded-[22px]" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-[22px]" />
          <Skeleton className="h-64 rounded-[22px]" />
        </div>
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
  const source = capabilities.data;
  const createBlocked = !writable
    ? null
    : capabilities.isError
      ? 'capabilitiesError'
      : source && !source.available
        ? 'sourceUnavailable'
        : null;
  const canCreate = writable && Boolean(source?.available);

  const all = [
    ...new Map(
      watches.data.pages.flatMap((page) => page.items).map((item) => [item.id, item]),
    ).values(),
  ];
  // Running watches first; the API's newest-first order is kept inside each group.
  const items = [...all.filter(isLive), ...all.filter((item) => !isLive(item))];
  const selected = items.find((item) => item.id === selectedId) ?? items[0] ?? null;
  const names = new Map(
    (members.data ?? []).map((member) => [member.user_id, member.display_name]),
  );
  const nameOf = (userId: string) =>
    names.get(userId) || (members.isPending ? '…' : t('priceWatch.card.formerMember'));
  const editing = form?.watchId ? (all.find((item) => item.id === form.watchId) ?? null) : null;
  const stopping = all.find((item) => item.id === stoppingId) ?? null;

  function select(watch: PriceWatch) {
    setSelectedId(watch.id);
    requestAnimationFrame(() => historyHeading.current?.focus());
  }

  function run(watch: PriceWatch, action: WatchCommand) {
    if (action === 'stop' && stoppingId !== watch.id) {
      setStoppingId(watch.id);
      return;
    }
    command.mutate(
      { watch, command: action },
      {
        onSuccess: (saved) => {
          setStoppingId(null);
          toast({
            title: t(`priceWatch.done.${action}`, { route: routeOf(saved) }),
            tone: 'success',
          });
        },
        onError: (error) => {
          setStoppingId(null);
          toast({ title: t(watchErrorKey(error)), tone: 'error' });
        },
      },
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1500px] gap-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3 rounded-[22px] border border-border bg-surface px-5 py-3.5">
          <div className="grid min-w-0 gap-0.5">
            <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-[-0.02em] text-ink">
              <Plane className="size-5 text-primary" aria-hidden="true" />
              {t('priceWatch.title')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('priceWatch.intro')}</p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {source && (
              <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-muted-foreground">
                {t('priceWatch.source', { name: t(`priceWatch.providers.${source.provider}`) })}
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void queryClient.invalidateQueries({ queryKey: priceWatchKeys.all })}
              loading={watches.isRefetching}
            >
              <RotateCw aria-hidden="true" />
              {t('priceWatch.refresh')}
            </Button>
            {writable && (
              <Button
                size="sm"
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

        <HowAlertsWork />

        {items.length === 0 ? (
          <EmptyState
            icon={<Plane className="size-7" aria-hidden="true" />}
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
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <div className="grid gap-3">
              <ul aria-label={t('priceWatch.listLabel')} className="grid gap-3">
                {items.map((watch) => {
                  const allowed = abilities(watch, {
                    me,
                    isOwner,
                    writable,
                    capabilities: source,
                  });
                  const creator = watch.user_id === me ? null : nameOf(watch.user_id);
                  return (
                    <WatchCard
                      key={watch.id}
                      watch={watch}
                      creator={creator}
                      timeZone={timeZone}
                      allowed={allowed}
                      reason={
                        allowed.reason
                          ? t(`priceWatch.reasons.${allowed.reason}`, { name: creator ?? '' })
                          : null
                      }
                      selected={selected?.id === watch.id}
                      busy={command.isPending}
                      historyId={HISTORY_ID}
                      onHistory={() => select(watch)}
                      onEdit={() => setForm({ watchId: watch.id })}
                      onCommand={(action) => run(watch, action)}
                    />
                  );
                })}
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
            </div>
            <div className="lg:sticky lg:top-6">
              {selected ? (
                <PriceHistory
                  key={selected.id}
                  id={HISTORY_ID}
                  watch={selected}
                  timeZone={timeZone}
                  headingRef={historyHeading}
                />
              ) : (
                <p className="text-sm text-muted-foreground">{t('priceWatch.history.pick')}</p>
              )}
            </div>
          </div>
        )}

        <p className="text-xs text-muted-foreground">{t('priceWatch.reference')}</p>
      </div>

      <WatchFormDialog
        open={form !== null && (form.watchId === null || editing !== null)}
        onOpenChange={(open) => !open && setForm(null)}
        tripId={tripId}
        timeZone={timeZone}
        capabilities={source}
        watch={editing}
      />

      <Dialog open={stopping !== null} onOpenChange={(open) => !open && setStoppingId(null)}>
        {stopping && (
          <DialogContent
            title={t('priceWatch.stop.title', { route: routeOf(stopping) })}
            description={t('priceWatch.stop.body')}
          >
            <div className="flex flex-wrap justify-end gap-2">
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
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
