import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { restrictToVerticalAxis, restrictToParentElement } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ArrowDown, ArrowUp, GripVertical, ListTodo, MoreVertical } from 'lucide-react';
import {
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  MapPin,
  Pencil,
  Trash2,
} from '@/components/brand/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/toaster';
import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import type { Plan, RouteMode, RouteResult } from '../plan-repository';
import {
  isVersionConflict,
  planKeys,
  usePlanWriteConflict,
  useRemoveLocation,
  useReorderLocations,
} from '../queries';
import { formatDistance, formatDuration, formatPlanDay } from '../format';
import { ModeIcon, RouteCredits } from './route-mode';

const columns =
  'grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-4 sm:grid-cols-[minmax(0,1fr)_7.5rem_8.5rem_2.5rem]';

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
  const status = isApiError(leg.error) ? leg.error.status : null;
  const message =
    status === 503
      ? 'planTools.route.modeUnavailable'
      : status === 429
        ? 'planSafety.routeLimited'
        : leg.isError
          ? 'planSafety.routeFailed'
          : 'planTools.route.noRoute';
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
        <span>{t(message)}</span>
      )}
    </span>
  );
}

/** Number, name and the days the place is planned on. */
function StopTitle({ stop }: { stop: Stop }) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-primary text-xs font-extrabold text-primary">
        {stop.number}
      </span>
      <span className="min-w-0">
        <span title={stop.location.name} className="block truncate text-[15px] font-bold text-ink">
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
    </>
  );
}

/** "Schedule": pick one of the trip's days to plan something at this place. */
function ScheduleMenu({
  stop,
  dates,
  onSchedule,
}: {
  stop: Stop;
  dates: string[];
  onSchedule: (date: string) => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('itinerary.route.scheduleFor', { name: stop.location.name })}
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-primary/40 px-3 text-xs font-bold text-primary hover:border-primary hover:bg-primary-soft/60"
      >
        <CalendarPlus className="size-3.5" aria-hidden="true" />
        {t('itinerary.route.schedule')}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
        <DropdownMenuLabel>
          {t('itinerary.route.scheduleFor', { name: stop.location.name })}
        </DropdownMenuLabel>
        {dates.map((date, index) => (
          <DropdownMenuItem key={date} onSelect={() => onSchedule(date)}>
            <span className="w-14 shrink-0 font-bold text-ink">
              {t('itinerary.route.dayNumber', { number: index + 1 })}
            </span>
            <span className="text-muted-foreground capitalize">
              {formatPlanDay(date, i18n.language)}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StopRow({
  stop,
  index,
  total,
  leg,
  outOfOrder,
  mode,
  canEdit,
  draggable,
  dragging,
  active,
  onActivate,
  onShowDays,
  dates,
  onSchedule,
  onEdit,
  onRemove,
  onMove,
}: {
  stop: Stop;
  index: number;
  total: number;
  leg: LegState | undefined;
  outOfOrder: boolean;
  mode: RouteMode;
  canEdit: boolean;
  /** Can be picked up now (an editor, and no write is saving). */
  draggable: boolean;
  /** Some stop is being dragged: legs between rows would point at the wrong pair. */
  dragging: boolean;
  active: boolean;
  onActivate: (locationId: string | null) => void;
  onShowDays: () => void;
  /** The trip's days, offered when the place has none yet. */
  dates: string[];
  /** Opens a new activity at this place on the picked day. */
  onSchedule?: (date: string) => void;
  onEdit?: (stop: Stop) => void;
  onRemove: () => void;
  onMove: (offset: -1 | 1) => void;
}) {
  const { t } = useTranslation();
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: stop.location.id, disabled: !draggable });
  const done = stop.activities.filter((item) => item.status === 'COMPLETED').length;
  return (
    <li
      ref={setNodeRef}
      id={`stop-${stop.location.id}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('relative', isDragging && 'z-10')}
      onMouseEnter={() => onActivate(stop.location.id)}
      onMouseLeave={() => onActivate(null)}
    >
      {index > 0 && !dragging && (leg?.data || leg?.isLoading || leg?.isError || outOfOrder) && (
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
          'group border-b border-border px-5 py-5 transition-colors',
          canEdit && 'pl-2',
          active && 'bg-primary-soft/40',
          // The row stays as a placeholder while its copy follows the pointer.
          isDragging && 'bg-primary-soft/30 opacity-40',
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {draggable && (
            <button
              type="button"
              ref={setActivatorNodeRef}
              {...attributes}
              {...listeners}
              aria-label={t('itinerary.route.handle', { name: stop.location.name })}
              disabled={!draggable}
              className="grid h-9 w-6 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground/50 transition-colors group-hover:text-muted-foreground hover:bg-surface-muted hover:text-foreground focus-visible:text-foreground active:cursor-grabbing disabled:cursor-default disabled:opacity-30"
            >
              <GripVertical className="size-4" aria-hidden="true" />
            </button>
          )}
          <span className="flex min-w-0 items-center gap-3.5">
            <StopTitle stop={stop} />
          </span>
        </div>
        <span className="hidden sm:block">
          {stop.dates.length > 0 ? (
            <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full border border-border px-3 text-sm font-bold text-ink tabular-nums">
              {t('itinerary.route.dayCount', { count: stop.dates.length })}
            </span>
          ) : canEdit && onSchedule && dates.length > 0 ? (
            <ScheduleMenu stop={stop} dates={dates} onSchedule={onSchedule} />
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
            {draggable && index > 0 && (
              <DropdownMenuItem onSelect={() => onMove(-1)}>
                <ArrowUp aria-hidden="true" />
                {t('itinerary.route.moveUp')}
              </DropdownMenuItem>
            )}
            {draggable && index < total - 1 && (
              <DropdownMenuItem onSelect={() => onMove(1)}>
                <ArrowDown aria-hidden="true" />
                {t('itinerary.route.moveDown')}
              </DropdownMenuItem>
            )}
            {canEdit && onEdit && (
              <DropdownMenuItem onSelect={() => onEdit(stop)}>
                <Pencil aria-hidden="true" />
                {t('planTools.pin.edit')}
              </DropdownMenuItem>
            )}
            {canEdit && (
              <DropdownMenuItem className="text-danger [&_svg]:text-danger" onSelect={onRemove}>
                <Trash2 aria-hidden="true" />
                {t('itinerary.route.remove')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

export function RouteList({
  tripId,
  stops,
  legs,
  mode = 'DRIVING',
  onMap,
  canEdit,
  canReorder,
  version,
  activeId,
  onActivate,
  onShowDays,
  dates = [],
  onSchedule,
  onEdit,
}: {
  tripId: string;
  stops: Stop[];
  legs: LegState[];
  mode?: RouteMode;
  /** The map is open beside the list and names the route sources itself. */
  onMap?: boolean;
  canEdit: boolean;
  canReorder: boolean;
  version: number;
  activeId: string | null;
  onActivate: (locationId: string | null) => void;
  onShowDays: () => void;
  /** The trip's days (YYYY-MM-DD), for scheduling a place that has none. */
  dates?: string[];
  /** Opens a new activity at the place on the picked day. */
  onSchedule?: (locationId: string, date: string) => void;
  /** Opens the place's name, address and coordinates for editing. */
  onEdit?: (stop: Stop) => void;
}) {
  const { t } = useTranslation();
  const remove = useRemoveLocation(tripId, version);
  const queryClient = useQueryClient();
  const reorder = useReorderLocations(tripId, version);
  const { conflicted } = usePlanWriteConflict(tripId);
  const [blockedId, setBlockedId] = useState<string | null>(null);
  const blocked =
    !conflicted && stops.find((stop) => stop.location.id === blockedId && stop.activities.length);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragVersion = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const sensors = useSensors(
    // A short drag (not a click) picks the row up; on touch, a press-and-hold, so scrolling works.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = stops.map((stop) => stop.location.id);
  const draggable = canEdit && canReorder && !remove.isPending && !reorder.isPending && !conflicted;
  const dragging = dragId ? stops.find((stop) => stop.location.id === dragId) : undefined;

  const failed = (error: unknown) =>
    toast({
      title: t(isVersionConflict(error) ? 'itinerary.conflict' : errorMessageKey(error)),
      tone: 'error',
    });

  /** Keep the saved order and its routes on screen until the command succeeds. */
  function move(from: number, to: number) {
    const stop = stops[from];
    if (!draggable || !stop || from === to || to < 0 || to >= stops.length) return;
    const order = arrayMove(ids, from, to);
    reorder.mutate(order, {
      onSuccess: () =>
        setAnnouncement(
          t('itinerary.route.moved', {
            name: stop.location.name,
            place: to + 1,
            total: stops.length,
          }),
        ),
      onError: (error) => failed(error),
    });
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragId(null);
    if (!over) return;
    if (dragVersion.current !== version) {
      toast({ title: t('planSafety.changed'), tone: 'error' });
      return;
    }
    move(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
  }

  const nameOf = (id: UniqueIdentifier) =>
    stops.find((stop) => stop.location.id === id)?.location.name ?? '';
  const placeOf = (id: UniqueIdentifier | undefined) => ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('planTools.move.picked', { title: nameOf(active.id) }),
    onDragOver: ({ over }) =>
      over
        ? t('itinerary.route.position', { place: placeOf(over.id), total: stops.length })
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? t('itinerary.route.dropped', {
            name: nameOf(active.id),
            place: placeOf(over.id),
            total: stops.length,
          })
        : t('planTools.move.cancelled', { title: nameOf(active.id) }),
    onDragCancel: ({ active }) => t('planTools.move.cancelled', { title: nameOf(active.id) }),
  };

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
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragStart={({ active }) => {
            dragVersion.current = version;
            setDragId(String(active.id));
          }}

          onDragEnd={onDragEnd}
          onDragCancel={() => setDragId(null)}
          accessibility={{
            announcements,
            screenReaderInstructions: { draggable: t('planTools.move.instructions') },
          }}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ol aria-label={t('itinerary.route.label')} className="relative">
              {stops.map((stop, index) => {
                const previousLast = stops[index - 1]?.dates.at(-1);
                const first = stop.dates[0];
                return (
                  <StopRow
                    key={stop.location.id}
                    stop={stop}
                    index={index}
                    total={stops.length}
                    leg={index > 0 ? legs[index - 1] : undefined}
                    outOfOrder={Boolean(previousLast && first && first < previousLast)}
                    mode={mode}
                    canEdit={canEdit}
                    draggable={draggable}
                    dragging={Boolean(dragging)}
                    active={activeId === stop.location.id}
                    onActivate={onActivate}
                    onShowDays={onShowDays}
                    dates={dates}
                    onSchedule={
                      onSchedule ? (date) => onSchedule(stop.location.id, date) : undefined
                    }
                    onEdit={onEdit}
                    onMove={(offset) => move(index, index + offset)}
                    onRemove={() => {
                      if (remove.isPending || reorder.isPending) return;
                      if (stop.activities.length) {
                        setBlockedId(stop.location.id);
                        return;
                      }
                      remove.mutate(stop.location.id, {
                        onSuccess: () =>
                          toast({
                            title: t('itinerary.route.removed', { name: stop.location.name }),
                          }),
                        onError: (error) => {
                          if (isApiError(error) && error.status === 409) {
                            const fresh = queryClient.getQueryData<Plan>(planKeys.plan(tripId));
                            if (
                              fresh?.activities.some(
                                (item) => item.selected_location_id === stop.location.id,
                              )
                            ) {
                              setBlockedId(stop.location.id);
                              return;
                            }
                          }
                          failed(error);
                        },
                      });
                    }}
                  />
                );
              })}
            </ol>
          </SortableContext>
          <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
            {dragging ? (
              <div className="flex cursor-grabbing items-center gap-3.5 rounded-2xl border border-primary/30 bg-surface px-4 py-4 shadow-pop ring-1 ring-primary/20">
                <GripVertical className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <StopTitle stop={dragging} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {blocked && (
        <Dialog open onOpenChange={(open) => !open && setBlockedId(null)}>
          <DialogContent
            title={t('planSafety.inUse', { name: blocked.location.name })}
            description={t('planSafety.detach')}
          >
            <ul className="mb-4 grid gap-1 text-sm break-words">
              {blocked.activities.map((item) => (
                <li key={item.id}>{item.title}</li>
              ))}
            </ul>
            <DialogActions>
              <Button variant="ghost" onClick={() => setBlockedId(null)}>
                {t('common.close')}
              </Button>
              <Button onClick={onShowDays}>{t('itinerary.route.openDays')}</Button>
            </DialogActions>
          </DialogContent>
        </Dialog>
      )}
      <RouteCredits results={legs.map((leg) => leg.data)} onMap={onMap} className="px-5 pt-2" />
    </div>
  );
}
