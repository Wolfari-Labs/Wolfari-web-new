import { useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MoreHorizontal, Plus, Sparkles } from 'lucide-react';
import { Clock3, Lock, Pencil, Shirt, Trash2 } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState, ErrorState, errorMessageKey } from '@/components/ui/states';
import { retryAction, toast } from '@/components/ui/toaster';
import { useTrip } from '@/features/trips/queries';
import { cn } from '@/lib/utils';
import { DressCodeDialog, type DressDraft } from '../components/dress-code-dialog';
import { DressCover } from '../components/dress-image';
import { dressStyle, splitPalette } from '../dress-style';
import { PlanConflictNotice } from '../components/plan-conflict-notice';
import { SuggestionsButton } from '../components/suggestions-dialog';
import { formatPlanDay } from '../format';
import { activityDate, byTimeThenPosition, localTime, tripDates } from '../itinerary-model';
import { pill, pillState } from '../map-model';
import type { DressCode, DressScope } from '../plan-repository';
import { isVersionConflict, useDeleteDressCode, usePlan } from '../queries';
import { useRepositories } from '@/app/repositories';
import { DresscodeWorkspace } from '@/features/dresscode/dresscode-workspace';
import { readOutfitDiscoveryIntent } from '@/features/dresscode/outfit-discovery-model';

type Filter = 'ALL' | DressScope;
const FILTERS: Filter[] = ['ALL', 'TRIP', 'DAY', 'ACTIVITY'];

const overlayButton =
  'grid size-9 place-items-center rounded-full bg-white/90 text-[#1b1f24] shadow-sm backdrop-blur transition-colors hover:bg-white disabled:opacity-50';

/**
 * One look as a portrait card: the photo (the group's own, or an illustration of the style), where
 * it applies, its name, its colours as swatches and at most two lines of advice.
 */
function LookCard({
  tripId,
  dress,
  where,
  canEdit,
  onEdit,
}: {
  tripId: string;
  dress: DressCode;
  /** Short chip text ("Cả chuyến", "Ngày 2 · 21/12", "Ngày 3 · 18:30") and the full version. */
  where: { short: string; full: string };
  canEdit: boolean;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const remove = useDeleteDressCode(tripId);
  const palette = splitPalette(dress.description);
  const style = dressStyle(dress.label, dress.description);
  return (
    <li className="group relative isolate aspect-[4/5] overflow-hidden rounded-[24px] bg-surface-muted shadow-card">
      <DressCover
        tripId={tripId}
        dressCode={dress}
        style={style}
        className="absolute inset-0 -z-10 size-full transition-transform duration-500 group-hover:scale-[1.03]"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/15 to-black/10" />
      <div className="flex items-start gap-1.5 p-2.5 sm:gap-2 sm:p-3">
        <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full bg-white/90 px-2 py-1 text-xs font-bold text-[#1b1f24] backdrop-blur sm:px-2.5">
          {dress.scope_type === 'ACTIVITY' && (
            <Clock3 className="hidden size-3.5 shrink-0 sm:block" aria-hidden="true" />
          )}
          <span className="truncate" title={where.full}>
            {where.short}
          </span>
        </span>
        {dress.source === 'DSS' && (
          <span
            className="grid size-7 shrink-0 place-items-center rounded-full bg-sun text-[#1b1f24]"
            title={t('planTools.dress.fromSuggestion')}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span className="sr-only">{t('planTools.dress.fromSuggestion')}</span>
          </span>
        )}
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={t('planTools.dress.options', { label: dress.label })}
                className={cn(
                  overlayButton,
                  'ml-auto size-7 shrink-0 transition-opacity data-[state=open]:opacity-100 sm:size-9 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100',
                )}
              >
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil aria-hidden="true" />
                {t('planTools.dress.editShort')}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={remove.isPending}
                className="text-danger"
                onSelect={function removeDress() {
                  remove.mutate(dress.id, {
                    onSuccess: () =>
                      toast({ title: t('planTools.dress.deleted', { label: dress.label }) }),
                    onError: (error) =>
                      !isVersionConflict(error) &&
                      toast({
                        title: t(errorMessageKey(error)),
                        tone: 'error',
                        action: retryAction(removeDress),
                      }),
                  });
                }}
              >
                <Trash2 aria-hidden="true" />
                {t('planTools.dress.deleteShort')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="absolute inset-x-0 bottom-0 grid gap-1.5 p-4 text-white">
        {palette.colors.length > 0 && (
          <p
            className="flex gap-1.5"
            aria-label={t('planTools.ideas.palette', {
              colors: palette.colors.map((color) => color.name).join(', '),
            })}
          >
            {palette.colors.map((color) => (
              <span
                key={color.id}
                title={color.name}
                className="size-5 rounded-full shadow-sm ring-2 ring-white/85"
                style={{ backgroundColor: color.hex }}
              />
            ))}
          </p>
        )}
        <h4 className="text-lg leading-tight font-bold tracking-tight text-balance">
          {dress.label}
        </h4>
        {palette.text && (
          <p className="line-clamp-2 text-[13px] leading-snug text-white/85">{palette.text}</p>
        )}
      </div>
    </li>
  );
}

/**
 * What the group plans to wear: for the whole trip, one day or one activity, with an optional
 * reference photo. Members read; Plan editors add, edit and remove. Built-in outfit ideas help
 * fill the form, and the server can suggest dress codes for planned activities.
 */
export function DressCodePage() {
  const { dresscode } = useRepositories();
  const { tripId = '' } = useParams();
  const location = useLocation();
  const trip = useTrip(tripId);
  if (dresscode && trip.data)
    return (
      <DresscodeWorkspace
        repository={dresscode}
        trip={trip.data}
        initialDiscovery={readOutfitDiscoveryIntent(location.state)}
        fallback={<LegacyDressCodePage readOnly />}
        renderLegacyCover={(dress, version) => (
          <DressCover
            tripId={tripId}
            dressCode={{
              id: dress.id,
              label: dress.title,
              plan_version: version,
              reference_image_available: dress.reference_image_available,
            }}
            style={dressStyle(dress.title, dress.description ?? dress.public_description)}
            className="size-full object-cover"
          />
        )}
      />
    );
  return <LegacyDressCodePage />;
}

function LegacyDressCodePage({ readOnly = false }: { readOnly?: boolean }) {
  const { t, i18n } = useTranslation();
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [draft, setDraft] = useState<DressDraft | null>(null);

  if (plan.isPending || trip.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-4 p-6">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-32 rounded-[22px]" />
        ))}
      </div>
    );
  if (plan.isError || trip.isError)
    return (
      <div className="p-6">
        <ErrorState error={plan.error ?? trip.error} onRetry={() => void plan.refetch()} />
      </div>
    );

  const timeZone = trip.data.timezone;
  const dates = tripDates(trip.data);
  const writer = plan.data.capabilities.dress_codes_write;
  const canEdit = !readOnly && plan.data.permissions.can_edit && writer;
  const activities = new Map(plan.data.activities.map((activity) => [activity.id, activity]));
  const all = plan.data.dress_codes;
  const shown = all.filter((dress) => filter === 'ALL' || dress.scope_type === filter);
  const dayOf = (dress: DressCode) => {
    if (dress.scope_type === 'DAY') return dress.plan_date;
    const activity = activities.get(dress.activity_id ?? '');
    return dress.scope_type === 'ACTIVITY' && activity ? activityDate(activity, timeZone) : null;
  };
  /** Whole trip first, then by trip day; unscheduled activities last. */
  const rank = (dress: DressCode) => {
    if (dress.scope_type === 'TRIP') return -1;
    const index = dates.indexOf(dayOf(dress) ?? '');
    return index < 0 ? dates.length : index;
  };
  // Within a day: the day's own look first, then each activity's in time order.
  const order = (first: DressCode, second: DressCode) => {
    const byDay = rank(first) - rank(second);
    if (byDay !== 0) return byDay;
    if (first.scope_type !== second.scope_type) return first.scope_type === 'DAY' ? -1 : 1;
    const a = activities.get(first.activity_id ?? '');
    const b = activities.get(second.activity_id ?? '');
    return a && b ? byTimeThenPosition(a, b) : 0;
  };
  const looks = [...shown].sort(order);
  const where = (dress: DressCode) => {
    if (dress.scope_type === 'TRIP') {
      const label = t('planTools.dress.scopes.TRIP');
      return { short: label, full: label };
    }
    const day = dayOf(dress);
    const index = day ? dates.indexOf(day) : -1;
    const dayLabel = index >= 0 ? t('tripMap.dayNumber', { number: index + 1 }) : null;
    if (dress.scope_type === 'DAY') {
      const date = day
        ? formatPlanDay(day, i18n.language, { day: 'numeric', month: 'numeric' })
        : null;
      const label = [dayLabel, date].filter(Boolean).join(' · ') || t('planTools.dress.scopes.DAY');
      return { short: label, full: label };
    }
    const activity = activities.get(dress.activity_id ?? '');
    const time = activity?.starts_at ? localTime(activity.starts_at, timeZone) : null;
    const short =
      [dayLabel, time].filter(Boolean).join(' · ') ||
      activity?.title ||
      t('planTools.dress.scopes.ACTIVITY');
    return { short, full: [dayLabel, time, activity?.title].filter(Boolean).join(' · ') || short };
  };

  const openNew = (scope: DressScope, planDate = '') =>
    setDraft({ dress: null, scope, planDate, activityId: '' });

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-5 p-4 sm:p-6 lg:p-8">
        <header className="flex flex-wrap items-center gap-3">
          <h2 className="min-w-48 flex-1 text-[32px] leading-tight font-bold tracking-[-0.03em] text-ink">
            {t('planTools.dress.title')}
          </h2>
          <SuggestionsButton
            tripId={tripId}
            kind="DRESS_CODE"
            plan={plan.data}
            dates={dates}
            canWrite={canEdit}
          />
          {canEdit && (
            <Button className="hidden sm:inline-flex" onClick={() => openNew('TRIP')}>
              <Plus aria-hidden="true" />
              {t('planTools.dress.add')}
            </Button>
          )}
        </header>

        <PlanConflictNotice tripId={tripId} />
        {!canEdit && (
          <p className="flex items-center gap-2 rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            {t(writer ? 'planTools.dress.readOnly' : 'planTools.dress.noWriter')}
          </p>
        )}

        {all.length === 0 ? (
          <EmptyState
            icon={<Shirt className="size-7" aria-hidden="true" />}
            title={t('planTools.dress.emptyTitle')}
            body={t('planTools.dress.emptyBody')}
            action={
              canEdit ? (
                <Button onClick={() => openNew('TRIP')}>
                  <Plus aria-hidden="true" />
                  {t('planTools.dress.add')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div
              role="group"
              aria-label={t('planTools.dress.filter')}
              className="flex flex-wrap gap-1.5"
            >
              {FILTERS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                  className={cn(pill, pillState(filter === value))}
                >
                  {t(`planTools.dress.filters.${value}`)}
                </button>
              ))}
            </div>
            {looks.length === 0 ? (
              <p
                role="status"
                className="rounded-[22px] border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground"
              >
                {t('planTools.dress.noneInFilter')}
              </p>
            ) : (
              <ul
                aria-label={t('planTools.dress.title')}
                className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4"
              >
                {looks.map((dress) => (
                  <LookCard
                    key={dress.id}
                    tripId={tripId}
                    dress={dress}
                    where={where(dress)}
                    canEdit={canEdit}
                    onEdit={() =>
                      setDraft({
                        dress,
                        scope: dress.scope_type,
                        planDate: dress.plan_date ?? '',
                        activityId: dress.activity_id ?? '',
                      })
                    }
                  />
                ))}
                {canEdit && (
                  <li className="aspect-[4/5]">
                    <button
                      type="button"
                      onClick={() => openNew('TRIP')}
                      className="grid size-full place-content-center justify-items-center gap-2 rounded-[24px] border-2 border-dashed border-border text-sm font-bold text-muted-foreground transition-colors hover:border-primary hover:bg-primary-soft/40 hover:text-primary"
                    >
                      <span className="grid size-11 place-items-center rounded-full bg-surface shadow-sm">
                        <Plus className="size-5" aria-hidden="true" />
                      </span>
                      {t('planTools.dress.add')}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </>
        )}
      </div>
      <DressCodeDialog
        tripId={tripId}
        trip={trip.data}
        plan={plan.data}
        dates={dates}
        draft={draft}
        onClose={() => setDraft(null)}
      />
    </div>
  );
}
