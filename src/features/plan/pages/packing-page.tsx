import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';
import { Lock, Search, UserRound, Users } from '@/components/brand/icons';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Glide } from '@/components/ui/glide';
import { Field, Input } from '@/components/ui/input';
import { EmptyScene } from '@/components/brand/empty-scene';
import { EmptyState, ErrorState, errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { useTrip, useTripMembers } from '@/features/trips/queries';
import { PackingListCard, type PackingAccess } from '../components/packing-list-card';
import { PackingSidebar, TemplateChips } from '../components/packing-sidebar';
import { PlanConflictNotice } from '../components/plan-conflict-notice';
import { SuggestionsButton } from '../components/suggestions-dialog';
import { tripDates } from '../itinerary-model';
import { groupPacking, matchesSearch, type TemplateId } from '../packing-model';
import { isVersionConflict, usePlan, usePlanSteps } from '../queries';

type Scope = 'shared' | 'mine';
/** Up to this many lists read best as one wide column; more go side by side. */
const ONE_COLUMN_MAX = 3;

function NewListDialog({
  taken,
  onCreate,
  trigger,
}: {
  taken: string[];
  onCreate: (name: string) => void;
  trigger: ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const duplicate = taken.includes(name.trim());

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || duplicate) return;
    onCreate(name.trim());
    setName('');
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        title={t('packing.newList.title')}
        description={t('packing.newList.description')}
      >
        <form onSubmit={submit} className="grid gap-4">
          <Field
            label={t('packing.newList.name')}
            error={duplicate ? t('packing.newList.duplicate') : undefined}
          >
            {(control) => (
              <Input
                {...control}
                value={name}
                maxLength={80}
                placeholder={t('packing.newList.placeholder')}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <Button type="submit" disabled={!name.trim() || duplicate}>
            {t('packing.newList.save')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PackingPage() {
  const { t } = useTranslation();
  const { tripId = '' } = useParams();
  const { plan: repository } = useRepositories();
  const trip = useTrip(tripId);
  const members = useTripMembers(tripId);
  const plan = usePlan(tripId);
  const steps = usePlanSteps(tripId);
  const [params, setParams] = useSearchParams();
  const scope: Scope = params.get('scope') === 'mine' ? 'mine' : 'shared';
  const [search, setSearch] = useState('');
  // Share a single clock across all rows while this page stays open.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  // Lists made here stay on screen until their first item is saved; the server only knows items.
  const [extra, setExtra] = useState<string[]>([]);
  const [template, setTemplate] = useState<TemplateId | null>(null);

  // A version conflict has its own notice at the top of the page.
  const failed = (error: unknown) => {
    if (!isVersionConflict(error)) toast({ title: t(errorMessageKey(error)), tone: 'error' });
  };

  if (plan.isPending || trip.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-4 p-6">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-40 rounded-[22px]" />
        ))}
      </div>
    );
  if (plan.isError || trip.isError)
    return (
      <div className="p-6">
        <ErrorState error={plan.error ?? trip.error} onRetry={() => void plan.refetch()} />
      </div>
    );

  const myMemberId = trip.data.current_membership.id;
  const access: PackingAccess = {
    now,
    canEdit:
      !trip.data.archived_at &&
      plan.data.permissions.can_edit &&
      plan.data.capabilities.packing_write,
    canComplete:
      !trip.data.archived_at &&
      plan.data.permissions.can_complete &&
      plan.data.capabilities.packing_write,
    myMemberId,
    mine: scope === 'mine',
    trip: trip.data,
  };
  const all = plan.data.packing_items;
  const allLists = groupPacking(all, extra);
  const mine = all.filter((item) => item.assigned_member_id === myMemberId);
  const searching = search.trim().length > 0;
  const visible = (scope === 'mine' ? mine : all).filter(
    (item) => !searching || matchesSearch(item, search),
  );
  const lists = groupPacking(visible, !searching ? extra : []);
  const crew = (members.data ?? []).filter((member) => !member.left_at);
  const empty = all.length === 0 && extra.length === 0;

  function addTemplate(id: TemplateId) {
    const name = t(`packing.templates.${id}.name`);
    const names = t(`packing.templates.${id}.items`).split('|');
    setTemplate(id);
    steps.mutate(
      [
        (version) =>
          repository.createPackingBatch(
            tripId,
            version,
            names.map((item) => ({
              name: item,
              quantity: '1',
              category: name,
              assignedMemberId: access.mine ? myMemberId : null,
            })),
          ),
      ],
      {
        onSuccess: () => {
          setSearch('');
          toast({
            title: t('packing.templates.added', { name, count: names.length }),
            tone: 'success',
          });
        },
        onError: failed,
        onSettled: () => setTemplate(null),
      },
    );
  }

  const newList = (trigger: ReactNode) => (
    <NewListDialog
      taken={allLists.map((list) => list.name ?? '')}
      onCreate={(name) => {
        setSearch('');
        setExtra((current) => [...current, name]);
      }}
      trigger={trigger}
    />
  );

  const scopes = [
    { id: 'shared' as const, icon: Users, count: all.length },
    { id: 'mine' as const, icon: UserRound, count: mine.length },
  ];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1500px] gap-5 p-4 sm:p-6 lg:p-8">
        <header className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
            <h2 className="text-[32px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
              {t('packing.title')}
            </h2>
            <p className="mt-1 text-[15px] text-muted-foreground">
              {t('packing.subtitle', {
                lists: t('packing.listCount', { count: allLists.length }),
                items: t('packing.itemCount', { count: all.length }),
              })}
            </p>
          </div>
          <SuggestionsButton
            tripId={tripId}
            kind="PACKING"
            plan={plan.data}
            dates={tripDates(trip.data)}
            canWrite={access.canEdit}
          />
        </header>

        <PlanConflictNotice tripId={tripId} />

        {!plan.data.capabilities.packing_write && (
          <p className="flex items-center gap-2 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning">
            <Lock className="size-4" aria-hidden="true" />
            {t('packing.readOnly')}
          </p>
        )}

        {empty ? (
          <section className="rounded-[26px] border border-border bg-surface px-6 py-10 text-center">
            <EmptyScene name="packing" className="mx-auto" />
            <h3 className="mt-4 text-lg font-bold text-ink">{t('packing.empty.title')}</h3>
            <p className="mx-auto mt-2 max-w-sm text-[15px] text-muted-foreground">
              {t('packing.empty.body')}
            </p>
            {access.canEdit && (
              <>
                <TemplateChips
                  lists={allLists}
                  pending={template}
                  onPick={addTemplate}
                  className="mt-5 justify-center"
                />
                {newList(
                  <Button className="mt-6">
                    <Plus aria-hidden="true" />
                    {t('packing.newList.create')}
                  </Button>,
                )}
              </>
            )}
          </section>
        ) : (
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_23rem]">
            <div className="grid min-w-0 gap-5">
              <div className="flex flex-wrap items-center gap-3">
                <div
                  role="tablist"
                  aria-label={t('packing.scope.label')}
                  className="relative isolate flex gap-1 rounded-full border border-border bg-surface p-1"
                >
                  <Glide className="rounded-full bg-primary-soft" />
                  {scopes.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={scope === item.id}
                      onClick={() =>
                        setParams(item.id === 'shared' ? {} : { scope: item.id }, {
                          replace: true,
                        })
                      }
                      className={cn(
                        'inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-sm font-semibold text-muted-foreground hover:text-foreground',
                        scope === item.id &&
                          'text-primary-soft-foreground hover:text-primary-soft-foreground',
                      )}
                    >
                      <item.icon className="size-4" aria-hidden="true" />
                      {t(`packing.scope.${item.id}`)}
                      <span className="rounded-full bg-surface/70 px-1.5 text-[11px] font-bold tabular-nums">
                        {item.count}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="relative min-w-48 flex-1 sm:max-w-72">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    aria-label={t('packing.search')}
                    placeholder={t('packing.search')}
                    className="h-11 w-full rounded-full border border-border bg-surface pr-9 pl-10 text-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                  {searching && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label={t('packing.clearSearch')}
                      className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {access.canEdit &&
                  newList(
                    <Button className="ml-auto">
                      <Plus aria-hidden="true" />
                      {t('packing.newList.open')}
                    </Button>,
                  )}
              </div>

              {lists.length === 0 ? (
                <EmptyState
                  role="status"
                  scene={searching ? 'search' : 'packing'}
                  title={
                    searching
                      ? t('packing.noMatch', { query: search.trim() })
                      : t('packing.empty.mineTitle')
                  }
                  body={searching ? undefined : t('packing.empty.mineBody')}
                />
              ) : (
                <div
                  className={cn(
                    'trail grid items-start gap-5',
                    lists.length > ONE_COLUMN_MAX && '2xl:grid-cols-2',
                  )}
                >
                  {lists.map((list) => (
                    <PackingListCard
                      key={JSON.stringify([tripId, scope, list.name])}
                      tripId={tripId}
                      list={list}
                      fullList={allLists.find((entry) => entry.name === list.name) ?? list}
                      onAdded={() => {
                        setSearch('');
                        setExtra((current) => current.filter((name) => name !== list.name));
                      }}
                      members={crew}
                      access={access}
                      onFailed={failed}
                      onRemoveEmpty={() =>
                        setExtra((current) => current.filter((name) => name !== list.name))
                      }
                    />
                  ))}
                </div>
              )}
            </div>
            <PackingSidebar
              lists={allLists}
              items={all}
              members={crew}
              myMemberId={myMemberId}
              canEdit={access.canEdit}
              pendingTemplate={template}
              onTemplate={addTemplate}
            />
          </div>
        )}
      </div>
    </div>
  );
}
