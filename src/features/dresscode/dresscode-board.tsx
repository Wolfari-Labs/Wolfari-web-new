import { useId, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ArrowUpDown,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  EllipsisVertical,
  Eye,
  Filter,
  LayoutGrid,
  MapPin,
  Palette,
  Plus,
  Route,
  Search,
  Shirt,
  SlidersHorizontal,
  Trash2,
  Vote,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatPlanDay } from '@/features/plan/format';
import { splitPalette } from '@/features/plan/dress-style';
import { tripDates } from '@/features/plan/itinerary-model';
import type { Trip } from '@/features/trips/trips-repository';
import { cn } from '@/lib/utils';
import { useDresscodeCopy, type DresscodeCopy } from './dresscode-copy';
import { combinedOptions, latestRound, outfitDisplayName } from './dresscode-model';
import {
  buildDresscodeBoardItems,
  buildDresscodeTimeline,
  filterDresscodeBoardItems,
  sortDresscodeBoardItems,
  type BoardItem,
} from './dresscode-board-model';
import { OutfitThumbnail } from './outfit-thumbnail';
import type { Activity, DresscodeRepository, Option, Workflow } from './dresscode-types';

type Sort = 'TIME' | 'SCOPE' | 'STATUS';
type Direction = 'ASC' | 'DESC';
const focusRing = 'focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none';
const selectClass =
  'h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25 disabled:opacity-50';
const toolbarSelectClass = cn(selectClass, 'min-h-10 appearance-none pr-9 pl-9 text-xs');
const dropdownArrowClass =
  'pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground';

function itemName(item: BoardItem, copy: DresscodeCopy) {
  if (!item.garment || item.status === 'VOTING' || item.status === 'CLOSED') return item.title;
  const rule = item.garment.value;
  return 'name' in rule ? outfitDisplayName(rule.name) : copy.modes[rule.mode];
}

function itemStatus(item: BoardItem, copy: DresscodeCopy) {
  return {
    SAVED: copy.active,
    CONFIRMED: copy.confirmed,
    VOTING: copy.voting,
    CLOSED: copy.closed,
    DRAFT: copy.draft,
    CANCELLED: copy.cancelled,
  }[item.status];
}

function Status({ item, compact = false }: { item: BoardItem; compact?: boolean }) {
  const { copy } = useDresscodeCopy();
  return (
    <Badge
      tone={
        item.decision || item.status === 'SAVED'
          ? 'success'
          : item.status === 'VOTING'
            ? 'sun'
            : 'neutral'
      }
      className={cn(
        'max-w-full text-[11px]',
        compact && '[overflow-wrap:anywhere] whitespace-normal',
      )}
    >
      {itemStatus(item, copy)}
    </Badge>
  );
}

function ColorSummary({ item }: { item: BoardItem }) {
  const { copy, language } = useDresscodeCopy();
  const proposal = item.proposal;
  const round = proposal && latestRound(proposal);
  const questions = round?.questions ?? proposal?.questions ?? [];
  const pairs = combinedOptions(questions);
  const polling =
    !item.decision &&
    (item.status === 'VOTING' ||
      item.status === 'CLOSED' ||
      questions.some((question) => question.options.length > 1));
  if (polling) {
    const count =
      pairs.length || (questions.length === 1 ? (questions[0]?.options.length ?? 0) : null);
    const options =
      count !== null
        ? `${count} ${language === 'en' ? (count === 1 ? 'option' : 'options') : 'phương án'}`
        : questions
            .map(
              (question) =>
                `${question.options.length} ${question.attribute === 'COLOR' ? copy.colorOptions : copy.outfitOptions}`,
            )
            .join(' · ');
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Vote className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
        <span>
          {options}
          {round && ` · ${round.completed_member_count} ${copy.votes}`}
        </span>
      </span>
    );
  }
  if (item.color?.mode === 'FREE')
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <span
          className="grid size-3.5 shrink-0 place-items-center rounded-full border border-ink/10"
          style={{
            background:
              'conic-gradient(#ef8f8f, #ead878, #8ac5ae, #85a6dc, #bd98db, #ef8f8f)',
          }}
          aria-hidden="true"
        >
          <Palette className="size-2.5 text-white" />
        </span>
        <span>{copy.modes.FREE}</span>
      </span>
    );
  const color =
    item.color?.mode === 'FIXED'
      ? { name: item.color.primary_color.name_vi, hex: item.color.primary_color.hex }
      : item.legacy
        ? splitPalette(item.legacy.description ?? item.legacy.public_description).colors[0]
        : undefined;
  if (color)
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <span
          className="size-3.5 shrink-0 rounded border border-ink/10"
          style={{ backgroundColor: color.hex }}
          aria-hidden="true"
        />
        <span className="truncate">{color.name || color.hex}</span>
      </span>
    );
  if (item.color) return <span>{copy.modes[item.color.mode]}</span>;
  return null;
}

function activityTime(activity: Activity, trip: Trip, language: string) {
  const format = (value: unknown) =>
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) &&
    Number.isFinite(Date.parse(value))
      ? new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          timeZone: trip.timezone,
        }).format(new Date(value))
      : null;
  const start = format(activity.starts_at);
  const end = format(activity.ends_at);
  if (start) return end ? `${start}–${end}` : start;
  // local_hour represents an hour bucket, not a precise start minute.
  return typeof activity.local_hour === 'number' &&
    Number.isFinite(activity.local_hour) &&
    activity.local_hour >= 0 &&
    activity.local_hour < 24
    ? `${String(Math.floor(activity.local_hour)).padStart(2, '0')}h`
    : null;
}

function shortDate(value: string, includeYear = false) {
  const [year, month, day] = value.split('-');
  return [day, month, includeYear ? year : null].filter(Boolean).join('/');
}

function itemWhen(
  item: BoardItem,
  state: Workflow,
  trip: Trip,
  copy: DresscodeCopy,
  language: string,
) {
  const date = item.plan_date ? shortDate(item.plan_date) : null;
  if (item.scope_type === 'TRIP') {
    const dates = tripDates(trip);
    const first = dates[0];
    const last = dates.at(-1);
    if (!first || !last) return copy.scopes.TRIP;
    const sameYear = first.slice(0, 4) === last.slice(0, 4);
    const format = (value: string) => shortDate(value, !sameYear);
    if (first === last) return format(first);
    const start = first.slice(0, 7) === last.slice(0, 7) ? first.slice(8, 10) : format(first);
    return `${start}–${format(last)}`;
  }
  if (item.scope_type === 'ACTIVITY') {
    const activity = state.activities.find((value) => value.id === item.target_id);
    return [
      date,
      activity ? activityTime(activity, trip, language) : null,
      activity?.title ?? copy.unscheduled,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  return [date ?? copy.unscheduled, item.session ? copy.sessions[item.session] : null]
    .filter(Boolean)
    .join(' · ');
}

function ItemIdentity({
  item,
  state,
  repository,
  eyebrow,
  activityTitle,
}: {
  item: BoardItem;
  state: Workflow;
  repository: DresscodeRepository;
  eyebrow?: string;
  activityTitle?: string;
}) {
  const { copy } = useDresscodeCopy();
  const name = itemName(item, copy);
  const thumbnail =
    item.garment ??
    (!item.decision && ['DRAFT', 'VOTING', 'CLOSED'].includes(item.status)
      ? (combinedOptions(item.proposal?.questions ?? [])[0]?.garment ??
        item.proposal?.questions.find((question) => question.attribute === 'GARMENT')?.options[0])
      : undefined);
  return (
    <span className={cn('flex min-w-0 items-center gap-3', activityTitle && 'gap-1.5 sm:gap-3')}>
      <OutfitThumbnail
        name={name}
        tripId={state.trip_id}
        repository={repository}
        version={state.plan_version}
        mediaId={thumbnail?.media_ids?.[0]}
        referenceImage={thumbnail?.reference_image}
        free={thumbnail?.value.mode === 'FREE'}
        className={activityTitle ? 'h-10 w-8 sm:h-14 sm:w-12' : undefined}
      />
      <span className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
        {activityTitle && (
          <span className="flex min-w-0 items-start gap-1 text-xs leading-snug font-medium break-words text-ink">
            <MapPin className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{activityTitle}</span>
          </span>
        )}
        {eyebrow && !activityTitle && (
          <span className="text-[10px] leading-snug font-semibold tracking-wide text-primary uppercase">
            {eyebrow}
          </span>
        )}
        <strong className="line-clamp-2 text-sm leading-snug font-semibold break-words text-ink">
          {name}
        </strong>
        <span className="text-xs text-muted-foreground">
          <ColorSummary item={item} />
        </span>
      </span>
    </span>
  );
}

function ScopeChip({ item }: { item: BoardItem }) {
  const { copy } = useDresscodeCopy();
  return (
    <span
      className={cn(
        'inline-flex w-fit max-w-full items-center rounded-lg px-2 py-1 text-[11px] font-semibold',
        item.scope_type === 'ACTIVITY'
          ? 'bg-accent-soft text-accent-soft-foreground'
          : 'bg-primary-soft text-primary-soft-foreground',
      )}
    >
      {copy.scopes[item.scope_type]}
      {item.selection_mode === 'SELECTED' && (
        <span className="ml-1">· {item.activity_ids.length}</span>
      )}
    </span>
  );
}

function CardPreview({
  item,
  state,
  repository,
}: {
  item: BoardItem;
  state: Workflow;
  repository: DresscodeRepository;
}) {
  const { copy } = useDresscodeCopy();
  const round = item.proposal && latestRound(item.proposal);
  const questions = round?.questions ?? item.proposal?.questions ?? [];
  const canPreviewOptions =
    !item.decision && ['DRAFT', 'VOTING', 'CLOSED'].includes(item.status);
  const garments: Option[] = item.garment
    ? [item.garment]
    : canPreviewOptions
      ? (questions.find((question) => question.attribute === 'GARMENT')?.options ?? []).slice(
          0,
          2,
        )
      : [];
  const colorOptions = canPreviewOptions
    ? (questions.find((question) => question.attribute === 'COLOR')?.options ?? [])
    : [];
  const hasImage = garments.some(
    (option) => option.media_ids?.length || option.reference_image?.usage_status === 'REFERENCE_ONLY',
  );
  return (
    <span className="relative flex h-52 shrink-0 gap-1 overflow-hidden rounded-t-2xl bg-surface-muted sm:h-56">
      {garments.length > 0 ? (
        garments.map((option) => (
          <OutfitThumbnail
            key={option.id}
            name={'name' in option.value ? option.value.name : copy.modes[option.value.mode]}
            tripId={state.trip_id}
            repository={repository}
            version={state.plan_version}
            mediaId={option.media_ids?.[0]}
            referenceImage={option.reference_image}
            free={option.value.mode === 'FREE'}
            fit="contain"
            className="h-full w-0 min-w-0 flex-1 rounded-none bg-transparent p-2 [&>svg]:size-12 [&>svg]:text-primary/35"
          />
        ))
      ) : (
        <span
          aria-hidden="true"
          className="flex min-w-0 flex-1 flex-col items-center justify-center gap-4"
        >
          <span className="grid size-20 place-items-center rounded-full bg-surface/80 text-primary/45">
            {colorOptions.length || item.color ? (
              <Palette className="size-9" />
            ) : (
              <Shirt className="size-9" />
            )}
          </span>
          <span className="flex gap-2">
            {(item.color ? [item.color] : colorOptions.map((option) => option.value))
              .slice(0, 5)
              .map((color, index) => (
                <span
                  key={index}
                  className="size-6 rounded-full border border-ink/10 shadow-sm"
                  style={{
                    background:
                      color.mode === 'FIXED'
                        ? color.primary_color.hex
                        : color.mode === 'FREE'
                          ? 'conic-gradient(#ef8f8f, #ead878, #8ac5ae, #85a6dc, #bd98db, #ef8f8f)'
                          : undefined,
                  }}
                />
              ))}
          </span>
        </span>
      )}
      <span className="absolute top-3 left-3 max-w-[calc(100%-4rem)] rounded-full bg-surface/95 shadow-sm">
        <Status item={item} />
      </span>
      {hasImage && (
        <span className="absolute inset-x-0 bottom-0 bg-surface/90 px-3 py-1.5 text-center text-[10px] leading-snug text-muted-foreground">
          {copy.cardImageHint}
        </span>
      )}
      {!hasImage && (
        <span className="absolute inset-x-3 bottom-3 text-center text-[11px] text-muted-foreground">
          {garments.some((option) => option.value.mode === 'FREE')
            ? copy.modes.FREE
            : copy.noCardImage}
        </span>
      )}
    </span>
  );
}

function BoardCard({
  item,
  state,
  repository,
  trip,
  label,
  onOpen,
}: {
  item: BoardItem;
  state: Workflow;
  repository: DresscodeRepository;
  trip: Trip;
  label: string;
  onOpen: (item: BoardItem, origin?: HTMLButtonElement) => void;
}) {
  const { copy, language } = useDresscodeCopy();
  const summaryId = useId();
  const round = item.proposal && latestRound(item.proposal);
  const voted =
    item.status === 'VOTING' &&
    Boolean(round?.attributes.length && round.attributes.every((attribute) => round.my_answers[attribute]));
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={summaryId}
      onClick={(event) => onOpen(item, event.currentTarget)}
      className={cn('flex h-full w-full flex-col rounded-2xl text-left', focusRing)}
    >
      <CardPreview item={item} state={state} repository={repository} />
      <span className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <ScopeChip item={item} />
        <strong className="line-clamp-2 min-h-11 text-base leading-snug font-bold tracking-[-0.02em] break-words text-ink">
          {itemName(item, copy)}
        </strong>
        <span id={summaryId} className="grid min-w-0 gap-2 text-xs text-muted-foreground">
          <ColorSummary item={item} />
          {voted && (
            <span className="inline-flex items-center gap-1.5 text-success">
              <Check className="size-3.5 shrink-0" aria-hidden="true" />
              {copy.ballotSaved}
            </span>
          )}
        </span>
        <span className="flex min-w-0 items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <CalendarDays className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {itemWhen(item, state, trip, copy, language)}
          </span>
        </span>
        <span className="mt-auto flex items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs font-semibold text-primary">
          <span>{copy.viewDetails}</span>
          <span
            className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-soft-foreground"
            aria-hidden="true"
          >
            <ArrowUpRight className="size-4" />
          </span>
        </span>
      </span>
    </button>
  );
}

export function DresscodeBoard({
  state,
  repository,
  trip,
  onOpen,
  onDelete,
  onCreateActivity,
  busy = false,
}: {
  state: Workflow;
  repository: DresscodeRepository;
  trip: Trip;
  onOpen: (item: BoardItem, origin?: HTMLButtonElement) => void;
  onDelete: (item: BoardItem, origin?: HTMLButtonElement) => void;
  onCreateActivity: (activity: Activity, origin?: HTMLButtonElement) => void;
  busy?: boolean;
}) {
  const { copy, language } = useDresscodeCopy();
  const [view, setView] = useState<'LIST' | 'ITINERARY'>('LIST');
  const [status, setStatus] = useState('ALL');
  const [scope, setScope] = useState('ALL');
  const [date, setDate] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('TIME');
  const [direction, setDirection] = useState<Direction>('ASC');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const actionButtons = useRef(new Map<string, HTMLButtonElement>());
  const items = buildDresscodeBoardItems(state);
  const visible = sortDresscodeBoardItems(
    filterDresscodeBoardItems(items, state, { status, scope, date, search }, copy),
    state,
    sort,
    direction,
  );
  const dates = tripDates(trip);
  const timeline = buildDresscodeTimeline(
    visible.filter((item) => item.status !== 'CANCELLED' || status === 'CANCELLED'),
    state,
    dates,
  );
  const filtered = status !== 'ALL' || scope !== 'ALL' || date !== 'ALL' || Boolean(search);
  const narrowResults = status !== 'ALL' || scope !== 'ALL' || Boolean(search);
  const itemLabel = (item: BoardItem) =>
    [
      item.title,
      itemName(item, copy) !== item.title ? itemName(item, copy) : null,
      copy.scopes[item.scope_type],
      itemWhen(item, state, trip, copy, language),
      itemStatus(item, copy),
    ]
      .filter(Boolean)
      .join(' · ');
  const statusOptions = [
    ['ALL', copy.all],
    ['CONFIRMED', copy.confirmed],
    ['VOTING', copy.voting],
    ['DRAFT', copy.draft],
    ['CLOSED', copy.closed],
    ['CANCELLED', copy.cancelled],
  ];
  const renderActivityCreate = (activity: Activity) => (
    <button
      type="button"
      aria-label={`${copy.addActivityDresscode}: ${activity.title}`}
      disabled={busy}
      onClick={(event) => onCreateActivity(activity, event.currentTarget)}
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-lg text-primary hover:bg-primary-soft disabled:opacity-50',
        focusRing,
      )}
    >
      <Plus className="size-4" aria-hidden="true" />
    </button>
  );
  const renderActions = (item: BoardItem) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          ref={(button) => {
            if (button) actionButtons.current.set(item.key, button);
            else actionButtons.current.delete(item.key);
          }}
          type="button"
          aria-label={`${copy.actions}: ${item.title}`}
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-surface-muted hover:text-ink',
            focusRing,
          )}
        >
          <EllipsisVertical className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onOpen(item, actionButtons.current.get(item.key))}>
          <Eye aria-hidden="true" />
          {copy.viewDetails}
        </DropdownMenuItem>
        {state.permissions.can_edit && item.proposal && item.status !== 'CANCELLED' && (
          <DropdownMenuItem
            disabled={busy}
            className="text-danger"
            onSelect={() => onDelete(item, actionButtons.current.get(item.key))}
          >
            <Trash2 aria-hidden="true" />
            {copy.deleteDresscode}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const renderTreeCard = (
    item: BoardItem,
    scopeLabel?: string,
    className?: string,
    activity?: Activity,
    allowActivityCreate = false,
  ) => (
    <div
      key={item.key}
      className={cn(
        'group flex min-w-0 items-center gap-1 rounded-xl border border-border bg-surface-muted/40 p-2 transition-colors hover:border-primary/30 sm:gap-2',
        className,
      )}
    >
      <button
        type="button"
        aria-label={itemLabel(item)}
        onClick={(event) => onOpen(item, event.currentTarget)}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left hover:bg-primary-soft/30',
          activity && 'flex items-center gap-1.5 p-0.5 sm:p-1',
          focusRing,
        )}
      >
        {activity && (
          <span className="flex w-6 shrink-0 items-center justify-center self-stretch border-r border-border pr-1 text-center text-[10px] leading-relaxed font-medium [overflow-wrap:anywhere] text-muted-foreground sm:w-16 sm:pr-3 sm:text-[11px]">
            {activityTime(activity, trip, language) ?? copy.noVisitTime}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <ItemIdentity
            item={item}
            state={state}
            repository={repository}
            eyebrow={scopeLabel ?? itemWhen(item, state, trip, copy, language)}
            activityTitle={activity?.title}
          />
        </span>
        <span className="shrink-0">
          <Status item={item} compact />
        </span>
      </button>
      {activity && allowActivityCreate && renderActivityCreate(activity)}
      {renderActions(item)}
    </div>
  );
  return (
    <section className="@container min-w-0 overflow-hidden bg-surface">
      <div
        className="flex flex-wrap items-center gap-2 border-b border-border p-3 sm:px-4"
        role="group"
        aria-label={copy.quickFilters}
      >
        <div
          className="flex shrink-0 gap-1 rounded-xl bg-surface-muted p-1"
          role="group"
          aria-label={copy.viewMode}
        >
          {(
            [
              ['LIST', copy.cardView, LayoutGrid],
              ['ITINERARY', copy.itineraryView, Route],
            ] as const
          ).map(([value, label, Icon]) => (
            <Button
              key={value}
              size="sm"
              variant="ghost"
              aria-pressed={view === value}
              onClick={() => setView(value)}
              className={cn(
                'min-h-9 rounded-lg px-3 text-xs',
                view === value && 'bg-surface text-ink shadow-sm hover:bg-surface',
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </Button>
          ))}
        </div>
        <label className="relative w-40 shrink-0">
          <span className="sr-only">{copy.scope}</span>
          <SlidersHorizontal
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <select
            className={toolbarSelectClass}
            value={scope}
            onChange={(event) => setScope(event.target.value)}
          >
            <option value="ALL">
              {copy.all} {copy.scope.toLowerCase()}
            </option>
            {Object.entries(copy.scopes).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown className={dropdownArrowClass} aria-hidden="true" />
        </label>
        <label className="relative w-44 shrink-0">
          <span className="sr-only">{copy.status}</span>
          <Filter
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <select
            className={toolbarSelectClass}
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            {statusOptions.map(([value = 'ALL', label]) => (
              <option key={value} value={value}>
                {value === 'ALL' ? `${copy.all} ${copy.status.toLowerCase()}` : label}
              </option>
            ))}
          </select>
          <ChevronDown className={dropdownArrowClass} aria-hidden="true" />
        </label>
        <label className="relative w-44 shrink-0">
          <span className="sr-only">{copy.day}</span>
          <CalendarDays
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <select
            className={toolbarSelectClass}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          >
            <option value="ALL">
              {copy.all} {copy.day.toLowerCase()}
            </option>
            {dates.map((value) => (
              <option key={value} value={value}>
                {formatPlanDay(value, language)}
              </option>
            ))}
          </select>
          <ChevronDown className={dropdownArrowClass} aria-hidden="true" />
        </label>
        {view === 'LIST' && (
          <label className="relative hidden w-48 shrink-0 @7xl:block">
            <span className="sr-only">{copy.sortBy}</span>
            <ArrowUpDown
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <select
              className={toolbarSelectClass}
              value={`${sort}:${direction}`}
              onChange={(event) => {
                const [nextSort, nextDirection] = event.target.value.split(':');
                setSort(nextSort as Sort);
                setDirection(nextDirection as Direction);
              }}
            >
              {(
                [
                  ['TIME', copy.sortTime],
                  ['SCOPE', copy.scope],
                  ['STATUS', copy.status],
                ] as const
              ).flatMap(([value, label]) =>
                (
                  [
                    ['ASC', copy.sortAscending],
                    ['DESC', copy.sortDescending],
                  ] as const
                ).map(([order, orderLabel]) => (
                  <option key={`${value}:${order}`} value={`${value}:${order}`}>
                    {label} {orderLabel.toLowerCase()}
                  </option>
                )),
              )}
            </select>
            <ChevronDown className={dropdownArrowClass} aria-hidden="true" />
          </label>
        )}
        <label className="relative min-w-40 flex-1">
          <span className="sr-only">{copy.search}</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={copy.search}
            className={cn(selectClass, 'min-h-10 pl-9 text-xs')}
          />
        </label>
      </div>
      {!visible.length && (view === 'LIST' || filtered) ? (
        <div className="p-6">
          <EmptyState
            icon={<Shirt className="size-7" aria-hidden="true" />}
            title={filtered ? copy.noFilterResults : copy.empty}
            body={filtered ? copy.noFilterResultsHint : copy.emptyBody}
          />
        </div>
      ) : view === 'LIST' ? (
        <div className="py-4">
          <ul
            className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3"
            aria-label={copy.title}
          >
            {visible.map((item) => (
              <li
                key={item.key}
                className="dresscode-card group relative min-w-0 rounded-2xl border border-border bg-surface shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-pop motion-reduce:transform-none motion-reduce:transition-none"
              >
                <BoardCard
                  item={item}
                  state={state}
                  repository={repository}
                  trip={trip}
                  label={itemLabel(item)}
                  onOpen={onOpen}
                />
                <div className="absolute top-2 right-2 rounded-xl bg-surface/95 shadow-sm">
                  {renderActions(item)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="grid gap-3 p-2 sm:p-4" aria-label={copy.itinerary}>
          {timeline.trip.map((item) =>
            renderTreeCard(
              item,
              `${copy.scopes.TRIP} · ${itemWhen(item, state, trip, copy, language)}`,
              'border-primary/15 bg-primary-soft/40',
            ),
          )}
          <div className="grid gap-3">
            {timeline.days
              .filter((day) => date === 'ALL' || day.date === date)
              .filter((day) => !narrowResults || day.items.length > 0 || timeline.trip.length > 0)
              .map((day) => {
                const open = collapsed[day.date] !== true;
                const dayItems = day.items.filter((item) => item.scope_type === 'DAY');
                const sessionItems = day.items.filter((item) => item.scope_type === 'SESSION');
                const activityItems = day.items.filter((item) => item.scope_type === 'ACTIVITY');
                return (
                  <section
                    key={day.date}
                    className={cn(
                      'relative min-w-0 pl-7 sm:pl-8',
                      open &&
                        'before:absolute before:top-12 before:bottom-1 before:left-3 before:w-px before:bg-border',
                    )}
                  >
                    <button
                      type="button"
                      aria-label={`${open ? copy.collapseDay : copy.expandDay}: ${day.date}`}
                      aria-expanded={open}
                      aria-controls={`dresscode-day-${day.date}`}
                      onClick={() => setCollapsed((current) => ({ ...current, [day.date]: open }))}
                      className={cn(
                        'absolute top-4 left-0 grid h-8 w-6 place-items-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-ink',
                        focusRing,
                      )}
                    >
                      <ChevronRight
                        className={cn('size-4', open && 'rotate-90')}
                        aria-hidden="true"
                      />
                    </button>
                    <div className="overflow-hidden rounded-xl border border-border bg-surface">
                      <div className="min-w-0 rounded-xl bg-surface-muted/40 p-3">
                        <div className="grid min-w-0 gap-2">
                          {dayItems.length > 0 ? (
                            dayItems.map((item) =>
                              renderTreeCard(
                                item,
                                `${formatPlanDay(day.date, language)} · ${copy.scopes.DAY}`,
                                'rounded-lg border-0 bg-transparent p-0 hover:bg-transparent',
                              ),
                            )
                          ) : (
                            <span className="flex min-w-0 items-center gap-3">
                              <span className="grid h-14 w-12 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                                <CalendarDays className="size-5" aria-hidden="true" />
                              </span>
                              <span className="grid min-w-0 gap-1">
                                <strong className="text-sm font-semibold text-ink">
                                  {formatPlanDay(day.date, language)}
                                </strong>
                                <span className="text-[11px] text-muted-foreground">
                                  {day.activities.length} {copy.stopCount}
                                </span>
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                      {open && (
                        <div
                          id={`dresscode-day-${day.date}`}
                          className="grid gap-3 border-t border-border p-2 sm:p-3"
                        >
                          {sessionItems.map((item) =>
                            renderTreeCard(
                              item,
                              `${copy.scopes.SESSION} · ${itemWhen(item, state, trip, copy, language)}`,
                            ),
                          )}
                          <div className="border-l border-border pl-2 sm:ml-2 sm:pl-4">
                            {day.activities.map((activity) => {
                              const applied = activityItems.filter(
                                (item) => item.target_id === activity.id,
                              );
                              const hasOwnDresscode = items.some(
                                (item) =>
                                  item.scope_type === 'ACTIVITY' &&
                                  item.target_id === activity.id &&
                                  (['DRAFT', 'VOTING', 'CLOSED', 'SAVED'].includes(item.status) ||
                                    Boolean(item.decision)),
                              );
                              return (
                                <div
                                  key={activity.id}
                                  className={cn(
                                    'relative grid gap-2 py-2 before:absolute before:top-1/2 before:-left-[13px] before:size-2 before:-translate-y-1/2 before:rounded-full before:border-2 before:border-primary/40 before:bg-surface last:pb-1 sm:before:-left-[21px]',
                                    !applied.length &&
                                      'border-b border-border/60 py-3 last:border-0',
                                  )}
                                >
                                  {!applied.length && (
                                    <div className="flex min-w-0 items-center gap-3 text-xs">
                                      <span className="min-w-10 shrink-0 text-[11px] font-medium text-muted-foreground sm:min-w-16">
                                        {activityTime(activity, trip, language) ?? copy.noVisitTime}
                                      </span>
                                      <strong className="flex min-w-0 flex-1 items-start gap-1.5 font-medium [overflow-wrap:anywhere] break-words text-ink">
                                        <MapPin
                                          className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                                          aria-hidden="true"
                                        />
                                        {activity.title}
                                      </strong>
                                      {state.permissions.can_edit &&
                                        !hasOwnDresscode &&
                                        renderActivityCreate(activity)}
                                    </div>
                                  )}
                                  {applied.map((item, index) =>
                                    renderTreeCard(
                                      item,
                                      copy.scopes.ACTIVITY,
                                      undefined,
                                      activity,
                                      state.permissions.can_edit && !hasOwnDresscode && index === 0,
                                    ),
                                  )}
                                </div>
                              );
                            })}
                            {!day.activities.length && (
                              <p className="py-1 text-xs text-muted-foreground">{copy.noStops}</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </section>
                );
              })}
          </div>
          {timeline.unassigned.length > 0 && (
            <div className="grid gap-2 border-t border-border pt-3">
              <p className="text-xs font-semibold text-muted-foreground">{copy.unscheduled}</p>
              {timeline.unassigned.map((item) =>
                renderTreeCard(
                  item,
                  `${copy.scopes[item.scope_type]} · ${itemWhen(item, state, trip, copy, language)}`,
                ),
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
