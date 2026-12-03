import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ListTodo,
  MapPin,
  MoreVertical,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/toaster';
import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import type { RouteMode, RouteResult } from '../plan-repository';
import { isVersionConflict, useRemoveLocation } from '../queries';
import { formatDistance, formatDuration, formatPlanDay } from '../format';
import { ModeIcon, RouteCredits } from './route-mode';

const columns =
  'grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-4 sm:grid-cols-[minmax(0,1fr)_6.5rem_8.5rem_2.5rem]';

export interface LegState {
  data?: RouteResult | null;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
}

function Leg({ leg, mode }: { leg: LegState | undefined; mode: RouteMode }) {
  const { t } = useTranslation();
  if (!leg || (!leg.data && !leg.isLoading && !leg.isError)) return null;
  const route = leg.data?.leg;
  // 503: no route server for this way of travelling, or it is down for now.
  const missing = leg.isError && isApiError(leg.error) && leg.error.status === 503;
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[11px] font-semibold text-muted-foreground shadow-sm">
      <ModeIcon mode={mode} className="size-3.5" />
      <span className="sr-only">{t(`planTools.route.modes.${mode}`)}</span>
      {route ? (
        <>
          <span>~{formatDuration(route.duration_seconds, t)}</span>
          <span aria-hidden="true">·</span>
          <span className="text-ink">{formatDistance(route.distance_m)}</span>
        </>
      ) : leg.isLoading ? (
        <span className="h-2 w-16 animate-pulse rounded-full bg-surface-sunken" />
      ) : (
        <span>{t(missing ? 'planTools.route.modeUnavailable' : 'planTools.route.noRoute')}</span>
      )}
    </span>
  );
}

export function RouteList({
  tripId,
  stops,
  legs,
  mode = 'DRIVING',
  canEdit,
  activeId,
  onActivate,
  onShowDays,
  onEdit,
}: {
  tripId: string;
  stops: Stop[];
  legs: LegState[];
  mode?: RouteMode;
  canEdit: boolean;
  activeId: string | null;
  onActivate: (locationId: string | null) => void;
  onShowDays: () => void;
  /** Opens the place's name, address and coordinates for editing. */
  onEdit?: (stop: Stop) => void;
}) {
  const { t, i18n } = useTranslation();
  const remove = useRemoveLocation(tripId);

  return (
    <div>
      <div
        className={cn(
          columns,
          'border-b border-border px-5 py-3 text-xs font-bold tracking-[0.02em] text-ink',
        )}
      >
        <span className="flex items-center gap-2">
          <MapPin className="size-4 text-primary" aria-hidden="true" />
          {t('itinerary.route.destination')}
        </span>
        <span className="hidden items-center gap-2 sm:flex">
          <CalendarDays className="size-4 text-info" aria-hidden="true" />
          {t('itinerary.route.days')}
        </span>
        <span className="hidden items-center gap-2 sm:flex">
          <ListTodo className="size-4 text-accent" aria-hidden="true" />
          {t('itinerary.route.activities')}
        </span>
      </div>
      {stops.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
            <MapPin className="size-6" aria-hidden="true" />
          </span>
          <p className="mt-3 font-bold text-ink">{t('itinerary.route.emptyTitle')}</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">
            {t('itinerary.route.emptyBody')}
          </p>
        </div>
      ) : (
        <ol aria-label={t('itinerary.route.label')}>
          {stops.map((stop, index) => {
            const previous = stops[index - 1];
            const previousLast = previous?.dates.at(-1);
            const first = stop.dates[0];
            const outOfOrder = Boolean(previousLast && first && first < previousLast);
            const leg = index > 0 ? legs[index - 1] : undefined;
            const done = stop.activities.filter((item) => item.status === 'COMPLETED').length;
            return (
              <li
                key={stop.location.id}
                id={`stop-${stop.location.id}`}
                onMouseEnter={() => onActivate(stop.location.id)}
                onMouseLeave={() => onActivate(null)}
              >
                {index > 0 && (leg?.data || leg?.isLoading || leg?.isError || outOfOrder) && (
                  <div className="relative flex h-0 items-center justify-center gap-2">
                    <Leg leg={leg} mode={mode} />
                    {outOfOrder && (
                      <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-danger px-3 text-[11px] font-bold text-white shadow-sm">
                        <AlertTriangle className="size-3.5" aria-hidden="true" />
                        {t('itinerary.route.outOfOrder')}
                      </span>
                    )}
                  </div>
                )}
                <div
                  className={cn(
                    columns,
                    'border-b border-border px-5 py-5 transition-colors',
                    activeId === stop.location.id && 'bg-primary-soft/40',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-primary text-xs font-extrabold text-primary">
                      {stop.number}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold text-ink">
                        {stop.location.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {stop.dates.length
                          ? [...new Set([stop.dates[0], stop.dates.at(-1)])]
                              .filter((date) => date !== undefined)
                              .map((date) => formatPlanDay(date, i18n.language))
                              .join(' – ')
                          : (stop.location.address ?? t('itinerary.route.unscheduled'))}
                      </span>
                    </span>
                  </div>
                  <span className="hidden sm:block">
                    {stop.dates.length > 0 ? (
                      <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full border border-border px-3 text-sm font-bold text-ink tabular-nums">
                        {t('itinerary.route.dayCount', { count: stop.dates.length })}
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={onShowDays}
                    className="hidden items-center gap-1.5 justify-self-start rounded-full px-2 py-1 text-sm font-semibold text-ink hover:bg-surface-muted sm:inline-flex"
                  >
                    {stop.activities.length > 0 && done === stop.activities.length && (
                      <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                    )}
                    {t('itinerary.route.activityCount', { count: stop.activities.length })}
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label={t('itinerary.route.actions', { name: stop.location.name })}
                      className="grid size-9 place-items-center justify-self-end rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                    >
                      <MoreVertical className="size-4" aria-hidden="true" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onSelect={onShowDays}>
                        <CalendarDays aria-hidden="true" />
                        {t('itinerary.route.openDays')}
                      </DropdownMenuItem>
                      {canEdit && onEdit && (
                        <DropdownMenuItem onSelect={() => onEdit(stop)}>
                          <Pencil aria-hidden="true" />
                          {t('planTools.pin.edit')}
                        </DropdownMenuItem>
                      )}
                      {canEdit && (
                        <DropdownMenuItem
                          className="text-danger [&_svg]:text-danger"
                          onSelect={() =>
                            remove.mutate(stop.location.id, {
                              onSuccess: () =>
                                toast({
                                  title: t('itinerary.route.removed', {
                                    name: stop.location.name,
                                  }),
                                }),
                              onError: (error) =>
                                toast({
                                  title: t(
                                    isVersionConflict(error)
                                      ? 'itinerary.conflict'
                                      : errorMessageKey(error),
                                  ),
                                  tone: 'error',
                                }),
                            })
                          }
                        >
                          <Trash2 aria-hidden="true" />
                          {t('itinerary.route.remove')}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <RouteCredits results={legs.map((leg) => leg.data)} className="px-5 pt-2" />
    </div>
  );
}
