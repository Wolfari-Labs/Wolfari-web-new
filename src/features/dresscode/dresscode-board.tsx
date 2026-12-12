import { useId, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  CalendarDays,
  CircleCheck,
  CircleX,
  ChevronRight,
  Clock3,
  EllipsisVertical,
  Eye,
  EyeOff,
  LayoutGrid,
  MapPin,
  Palette,
  Pencil,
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
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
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
import {
  hiddenDresscodesKey,
  readHiddenDresscodes,
  saveHiddenDresscodes,
} from './dresscode-visibility';
import styles from './dresscode-surface.module.css';
import type { LegacyDresscode } from './legacy-dresscodes';
import type { Activity, DresscodeRepository, Option, Workflow } from './dresscode-types';

type LegacyCover = (dress: LegacyDresscode) => ReactNode;
const focusRing = 'focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none';

function itemName(item: BoardItem, copy: DresscodeCopy) {
  if (!item.garment || item.status === 'VOTING' || item.status === 'CLOSED') return item.title;
  const rule = item.garment.value;
  return 'name' in rule ? outfitDisplayName(rule.name) : copy.modes[rule.mode];
}

function itemStatus(item: BoardItem, copy: DresscodeCopy) {
  if (item.status === 'CLOSED' && item.proposal?.replacement_vote?.deadline_reached) {
    if (item.proposal.cannot_confirm_reason === 'DRESSCODE_UNCHANGED') return copy.replacementKept;
    if (!item.proposal.replacement_vote.has_majority) return copy.replacementInsufficient;
  }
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
            background: 'conic-gradient(#ef8f8f, #ead878, #8ac5ae, #85a6dc, #bd98db, #ef8f8f)',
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

function CardSwatch({ item }: { item: BoardItem }) {
  const { copy } = useDresscodeCopy();
  if (!item.decision && ['VOTING', 'CLOSED'].includes(item.status)) return null;
  const color =
    item.color?.mode === 'FIXED'
      ? { name: item.color.primary_color.name_vi, hex: item.color.primary_color.hex }
      : item.legacy
        ? splitPalette(item.legacy.description ?? item.legacy.public_description).colors[0]
        : undefined;
  const free = item.color?.mode === 'FREE';
  if (!color && !free) return null;
  return (
    <span
      aria-hidden="true"
      title={free ? copy.modes.FREE : color?.name || color?.hex}
      className="size-[22px] shrink-0 rounded-full border-2 border-surface ring-1 ring-border"
      style={{
        background: free
          ? 'conic-gradient(#ef8f8f, #ead878, #8ac5ae, #85a6dc, #bd98db, #ef8f8f)'
          : color?.hex,
      }}
    />
  );
}

function CardPreview({
  item,
  state,
  repository,
  renderLegacyCover,
}: {
  item: BoardItem;
  state: Workflow;
  repository: DresscodeRepository;
  renderLegacyCover?: LegacyCover;
}) {
  const { copy } = useDresscodeCopy();
  const round = item.proposal && latestRound(item.proposal);
  const questions = round?.questions ?? item.proposal?.questions ?? [];
  const canPreviewOptions = !item.decision && ['DRAFT', 'VOTING', 'CLOSED'].includes(item.status);
  const garments: Option[] = canPreviewOptions
    ? (questions.find((question) => question.attribute === 'GARMENT')?.options ?? []).slice(0, 2)
    : item.garment
      ? [item.garment]
      : [];
  const colorOptions = canPreviewOptions
    ? (questions.find((question) => question.attribute === 'COLOR')?.options ?? [])
    : [];
  const hasImage = garments.some(
    (option) =>
      option.media_ids?.length || option.reference_image?.usage_status === 'REFERENCE_ONLY',
  );
  const legacyCover = item.legacy && renderLegacyCover?.(item.legacy);
  return (
    <span className="relative flex h-[225px] shrink-0 gap-1 overflow-hidden rounded-t-[14px] bg-surface-muted @xl:h-[195px] @4xl:h-[225px]">
      {legacyCover ? (
        <span aria-hidden="true" className="size-full">
          {legacyCover}
        </span>
      ) : garments.length > 0 ? (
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
            fit="cover"
            className="h-full w-0 min-w-0 flex-1 rounded-none bg-transparent [&>svg]:size-12 [&>svg]:text-primary/35"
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
      <span
        className={cn(
          'absolute top-3 left-3 inline-flex max-w-[calc(100%-4rem)] items-center gap-1.5 rounded-full bg-surface/95 px-2.5 py-1.5 text-xs leading-none font-semibold shadow-sm',
          item.decision || item.status === 'SAVED'
            ? 'text-success'
            : item.status === 'VOTING'
              ? 'text-warning'
              : 'text-muted-foreground',
        )}
      >
        {item.decision || item.status === 'SAVED' ? (
          <CircleCheck className="size-3 shrink-0" aria-hidden="true" />
        ) : item.status === 'DRAFT' ? (
          <Pencil className="size-3 shrink-0" aria-hidden="true" />
        ) : (
          <Clock3 className="size-3 shrink-0" aria-hidden="true" />
        )}
        <span className="truncate">{itemStatus(item, copy)}</span>
      </span>
      {!hasImage && !legacyCover && (
        <span className="absolute inset-x-3 bottom-3 text-center text-xs leading-normal font-medium text-muted-foreground min-[661px]:text-[13px]">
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
  renderLegacyCover,
}: {
  item: BoardItem;
  state: Workflow;
  repository: DresscodeRepository;
  trip: Trip;
  label: string;
  onOpen: (item: BoardItem, origin?: HTMLButtonElement) => void;
  renderLegacyCover?: LegacyCover;
}) {
  const { copy, language } = useDresscodeCopy();
  const summaryId = useId();
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={summaryId}
      onClick={(event) => onOpen(item, event.currentTarget)}
      className={cn(
        'flex h-full w-full cursor-pointer flex-col rounded-[14px] text-left font-sans font-normal',
        focusRing,
      )}
    >
      <CardPreview
        item={item}
        state={state}
        repository={repository}
        renderLegacyCover={renderLegacyCover}
      />
      <span className="flex min-h-[88px] min-w-0 flex-1 flex-col px-4 pt-3.5 pb-4">
        <span className="mb-2 flex min-w-0 items-center gap-3">
          <strong className="line-clamp-2 min-w-0 flex-1 text-[17px] leading-[1.5] font-bold tracking-[-0.4px] break-words text-ink">
            {itemName(item, copy)}
          </strong>
          <CardSwatch item={item} />
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs leading-normal font-medium text-muted-foreground min-[661px]:text-[13px]">
          <CalendarDays className="size-3 shrink-0" aria-hidden="true" />
          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">
            {itemWhen(item, state, trip, copy, language)}
            {(item.scope_type === 'TRIP' || item.scope_type === 'DAY') &&
              ` · ${copy.scopes[item.scope_type]}`}
            {item.selection_mode === 'SELECTED' &&
              ` · ${item.activity_ids.length} ${copy.activity.toLowerCase()}`}
          </span>
        </span>
        <span id={summaryId} className="sr-only">
          <ColorSummary item={item} />
        </span>
      </span>
    </button>
  );
}

type DresscodeBoardProps = {
  state: Workflow;
  repository: DresscodeRepository;
  trip: Trip;
  onOpen: (item: BoardItem, origin?: HTMLButtonElement) => void;
  onProposeChange?: (item: BoardItem, origin?: HTMLButtonElement) => void;
  onCancel: (item: BoardItem, origin?: HTMLButtonElement) => void;
  onDelete: (item: BoardItem, origin?: HTMLButtonElement) => void;
  onCreateActivity: (activity: Activity, origin?: HTMLButtonElement) => void;
  onCreate?: (origin?: HTMLButtonElement) => void;
  now?: number;
  busy?: boolean;
  renderLegacyCover?: LegacyCover;
  footer?: ReactNode;
};

export function DresscodeBoard(props: DresscodeBoardProps) {
  const visibilityKey = hiddenDresscodesKey(
    props.state.trip_id,
    props.trip.current_membership.user_id,
  );
  return <DresscodeBoardContent key={visibilityKey} {...props} visibilityKey={visibilityKey} />;
}

function DresscodeBoardContent({
  state,
  repository,
  trip,
  onOpen,
  onProposeChange,
  onCancel,
  onDelete,
  onCreateActivity,
  onCreate,
  now,
  busy = false,
  renderLegacyCover,
  footer,
  visibilityKey,
}: DresscodeBoardProps & { visibilityKey: string }) {
  const { copy, language } = useDresscodeCopy();
  const [view, setView] = useState<'LIST' | 'ITINERARY'>('LIST');
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [mountedAt] = useState(Date.now);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [hiddenKeys, setHiddenKeys] = useState(() => readHiddenDresscodes(visibilityKey));
  const [visibilityMessage, setVisibilityMessage] = useState('');
  const filterButton = useRef<HTMLButtonElement>(null);
  const actionButtons = useRef(new Map<string, HTMLButtonElement>());
  const items = buildDresscodeBoardItems(state);
  const shownItems = items.filter((item) => !hiddenKeys.has(item.key));
  const defaultItems = shownItems.filter((item) => item.status !== 'CANCELLED');
  const allItemsHidden = items.length > 0 && shownItems.length === 0;
  const defaultItemsEmpty = items.length > 0 && defaultItems.length === 0;
  const needsVote = (item: BoardItem) => {
    if (!state.permissions.can_vote || item.status !== 'VOTING' || !item.proposal) return false;
    const round = latestRound(item.proposal);
    return Boolean(
      round?.status === 'OPEN' &&
      round.eligible !== false &&
      new Date(round.closes_at).getTime() > (now ?? mountedAt) &&
      round.attributes.some((attribute) => !round.my_answers?.[attribute]),
    );
  };
  const pendingVotes = shownItems.filter(needsVote).length;
  const candidates =
    status === 'HIDDEN'
      ? items.filter((item) => hiddenKeys.has(item.key))
      : status === 'CANCELLED'
        ? items.filter((item) => item.status === 'CANCELLED')
        : status === 'NEEDS_VOTE'
          ? shownItems.filter(needsVote)
          : status === 'ALL'
            ? defaultItems
            : shownItems;
  const visible = sortDresscodeBoardItems(
    filterDresscodeBoardItems(
      candidates,
      state,
      {
        status: status === 'NEEDS_VOTE' || status === 'HIDDEN' ? 'ALL' : status,
        scope: 'ALL',
        date: 'ALL',
        search: search.trim(),
      },
      copy,
    ),
    state,
    'TIME',
    'ASC',
  );
  const dates = tripDates(trip);
  const itineraryItems = visible.filter(
    (item) => item.status !== 'CANCELLED' || status === 'CANCELLED' || status === 'HIDDEN',
  );
  const timeline = buildDresscodeTimeline(itineraryItems, state, dates);
  const filtered = status !== 'ALL' || Boolean(search.trim());
  const showAllDays = !search.trim() && ['ALL', 'CANCELLED', 'HIDDEN'].includes(status);
  const itemLabel = (item: BoardItem) =>
    [
      item.title,
      itemName(item, copy) !== item.title ? itemName(item, copy) : null,
      copy.scopes[item.scope_type],
      itemWhen(item, state, trip, copy, language),
      itemStatus(item, copy),
      hiddenKeys.has(item.key) ? copy.hidden : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const statusOptions = [
    ['ALL', copy.all],
    ['NEEDS_VOTE', language === 'en' ? 'Waiting for your vote' : 'Chưa bình chọn'],
    ['CONFIRMED', copy.confirmed],
    ['VOTING', copy.voting],
    ['DRAFT', copy.draft],
    ['CLOSED', copy.closed],
    ['CANCELLED', copy.cancelled],
    ['HIDDEN', copy.hidden],
  ];
  function setItemHidden(item: BoardItem, hidden: boolean) {
    if (busy) return;
    const next = new Set(hiddenKeys);
    if (hidden) next.add(item.key);
    else next.delete(item.key);
    saveHiddenDresscodes(visibilityKey, next);
    setHiddenKeys(next);
    setVisibilityMessage(hidden ? copy.hiddenMessage : copy.shownMessage);
  }
  const renderViewTabs = () => (
    <div
      className={cn(
        'flex min-h-11 min-w-0 flex-1 gap-1 rounded-xl border p-[3px] @3xl:flex-none',
        styles.viewTabs,
      )}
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
            'min-h-9 min-w-0 flex-1 rounded-lg px-2 text-xs min-[661px]:text-sm @3xl:flex-none @3xl:px-4',
            view === value && 'bg-surface text-ink shadow-sm hover:bg-surface',
          )}
        >
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 whitespace-normal @3xl:whitespace-nowrap">{label}</span>
        </Button>
      ))}
    </div>
  );
  const createButton =
    state.permissions.can_edit && onCreate ? (
      <button
        type="button"
        disabled={busy}
        onClick={(event) => onCreate(event.currentTarget)}
        className={cn(
          'flex h-full min-h-[200px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-primary/30 p-6 text-sm font-semibold text-primary transition-colors hover:border-primary hover:bg-primary-soft/60 disabled:cursor-not-allowed disabled:opacity-50',
          focusRing,
        )}
      >
        <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-primary-soft-foreground">
          <Plus className="size-5" aria-hidden="true" />
        </span>
        {language === 'en' ? 'New dress code' : 'Trang phục mới'}
      </button>
    ) : null;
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
            'grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-surface-muted hover:text-ink',
            focusRing,
          )}
        >
          <EllipsisVertical className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (!actionButtons.current.get(item.key)?.isConnected) {
            event.preventDefault();
            filterButton.current?.focus();
          }
        }}
      >
        <DropdownMenuItem onSelect={() => onOpen(item, actionButtons.current.get(item.key))}>
          <Eye aria-hidden="true" />
          {copy.viewDetails}
        </DropdownMenuItem>
        {state.permissions.can_edit &&
          item.status === 'CONFIRMED' &&
          item.proposal &&
          item.decision?.active &&
          onProposeChange && (
            <DropdownMenuItem
              disabled={busy}
              onSelect={() => onProposeChange(item, actionButtons.current.get(item.key))}
            >
              <Pencil aria-hidden="true" />
              {copy.proposeEdit}
            </DropdownMenuItem>
          )}
        <DropdownMenuItem
          disabled={busy}
          onSelect={() => setItemHidden(item, !hiddenKeys.has(item.key))}
        >
          {hiddenKeys.has(item.key) ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
          {hiddenKeys.has(item.key) ? copy.showDresscode : copy.hideDresscode}
        </DropdownMenuItem>
        {state.permissions.can_edit && item.proposal && (
          <DropdownMenuItem
            disabled={busy}
            className="text-danger"
            onSelect={() => {
              const origin = actionButtons.current.get(item.key);
              if (item.status === 'CANCELLED') onDelete(item, origin);
              else onCancel(item, origin);
            }}
          >
            {item.status === 'CANCELLED' ? (
              <Trash2 aria-hidden="true" />
            ) : (
              <CircleX aria-hidden="true" />
            )}
            {item.status === 'CANCELLED'
              ? copy.deleteDresscode
              : item.status === 'VOTING' || item.status === 'CLOSED'
                ? copy.cancelProposal
                : copy.cancelDresscode}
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
          'flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg p-1 text-left hover:bg-primary-soft/30',
          activity && 'flex items-center gap-1.5 p-0.5 sm:p-1',
          focusRing,
        )}
      >
        {activity && (
          <span className="flex w-6 shrink-0 items-center justify-center self-stretch border-r border-border pr-1 text-center text-xs leading-relaxed font-medium [overflow-wrap:anywhere] text-muted-foreground sm:w-16 sm:pr-3">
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
        <span className="flex shrink-0 flex-col items-end gap-1">
          <Status item={item} compact />
          {hiddenKeys.has(item.key) && <Badge tone="neutral">{copy.hidden}</Badge>}
        </span>
      </button>
      {activity && allowActivityCreate && renderActivityCreate(activity)}
      {renderActions(item)}
    </div>
  );
  const emptyFeedback = !visible.length ? (
    <div className="p-6">
      <EmptyState
        icon={<Shirt className="size-7" aria-hidden="true" />}
        title={
          filtered
            ? copy.noFilterResults
            : allItemsHidden
              ? copy.allHidden
              : defaultItemsEmpty
                ? copy.noVisibleDresscodes
                : copy.empty
        }
        body={
          filtered
            ? copy.noFilterResultsHint
            : allItemsHidden
              ? copy.allHiddenHint
              : defaultItemsEmpty
                ? copy.noVisibleDresscodesHint
                : copy.emptyBody
        }
      />
    </div>
  ) : null;
  return (
    <section className="@container min-w-0">
      <header className="sticky top-0 z-20 border-b border-border bg-surface px-4 py-2 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex w-full min-w-0 items-center gap-2 @3xl:w-auto @3xl:flex-1 @3xl:gap-4">
            {renderViewTabs()}
            <DropdownMenu open={showFilters} onOpenChange={setShowFilters}>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={filterButton}
                  size="sm"
                  variant="ghost"
                  className={cn(
                    'h-10 shrink-0 rounded-[10px] px-1.5 text-xs font-semibold text-muted-foreground min-[661px]:text-sm @3xl:px-2.5',
                    (showFilters || status !== 'ALL') && 'bg-primary-soft text-primary',
                  )}
                >
                  <SlidersHorizontal className="size-[18px]" aria-hidden="true" />
                  {copy.moreFilters}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="bottom"
                align="start"
                collisionPadding={8}
                aria-label={copy.status}
                aria-labelledby={undefined}
                className="max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto"
              >
                <DropdownMenuLabel>{copy.status}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={status} onValueChange={setStatus}>
                  {statusOptions.map(([value = 'ALL', label]) => (
                    <DropdownMenuRadioItem
                      key={value}
                      value={value}
                      className="text-xs font-semibold min-[661px]:text-sm"
                    >
                      {value === 'ALL' ? `${copy.all} ${copy.status.toLowerCase()}` : label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <label className="relative w-full @3xl:ml-auto @3xl:w-[214px] @3xl:shrink-0">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label={language === 'en' ? 'Search dress codes' : 'Tìm trang phục'}
              placeholder={language === 'en' ? 'Search dress codes…' : 'Tìm trang phục…'}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className={cn(
                'h-10 w-full rounded-full border border-input bg-surface pr-4 pl-10 text-xs text-ink placeholder:text-muted-foreground min-[661px]:text-[15px]',
                focusRing,
              )}
            />
          </label>
        </div>
      </header>
      <p role="status" className="sr-only">
        {visibilityMessage}
      </p>
      {pendingVotes > 0 && (
        <div className="mx-4 mt-5 flex items-center justify-between gap-3 rounded-xl border border-primary/15 bg-primary-soft/35 px-4 py-3 text-xs text-primary sm:mx-5">
          <p className="flex min-w-0 items-center gap-2.5">
            <Bell className="size-[18px] shrink-0" aria-hidden="true" />
            <span>
              {language === 'en' ? 'You have ' : 'Bạn có '}
              <strong>
                {pendingVotes} {language === 'en' ? 'dress codes' : 'phương án'}
              </strong>
              {language === 'en' ? ' waiting for your vote.' : ' chờ bình chọn.'}
            </span>
          </p>
          <button
            type="button"
            className={cn('shrink-0 rounded-md py-1 font-semibold hover:underline', focusRing)}
            onClick={() => {
              setStatus(status === 'NEEDS_VOTE' ? 'ALL' : 'NEEDS_VOTE');
              setSearch('');
            }}
          >
            {status === 'NEEDS_VOTE'
              ? language === 'en'
                ? 'View all'
                : 'Xem tất cả'
              : language === 'en'
                ? 'View now'
                : 'Xem ngay'}{' '}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
      {view === 'LIST' ? (
        <div className={cn('p-4 sm:p-5', !footer && 'pb-28 sm:pb-28')}>
          {emptyFeedback}
          <ul
            className="grid grid-cols-1 gap-[17px] @xl:grid-cols-2 @4xl:grid-cols-3"
            aria-label={copy.title}
          >
            {visible.map((item) => (
              <li
                key={item.key}
                className="dresscode-card group relative min-w-0 rounded-[14px] border border-border/70 bg-surface shadow-[0_4px_16px_rgba(5,41,27,0.055)] transition-[transform,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-card motion-reduce:transform-none motion-reduce:transition-none"
              >
                <BoardCard
                  item={item}
                  state={state}
                  repository={repository}
                  trip={trip}
                  label={itemLabel(item)}
                  onOpen={onOpen}
                  renderLegacyCover={renderLegacyCover}
                />
                {hiddenKeys.has(item.key) && (
                  <Badge tone="neutral" className="absolute top-12 left-3 gap-1">
                    <EyeOff className="size-3" aria-hidden="true" />
                    {copy.hidden}
                  </Badge>
                )}
                <div className="absolute top-3 right-3 overflow-hidden rounded-full bg-surface/95 shadow-sm [&_button]:size-8 [&_button]:rounded-full">
                  {renderActions(item)}
                </div>
              </li>
            ))}
            {!search.trim() && createButton && <li>{createButton}</li>}
          </ul>
        </div>
      ) : (
        <div
          className={cn('grid gap-3 p-4 sm:p-5', !footer && 'pb-28 sm:pb-28')}
          aria-label={copy.itinerary}
        >
          {emptyFeedback}
          {timeline.trip.map((item) =>
            renderTreeCard(
              item,
              `${copy.scopes.TRIP} · ${itemWhen(item, state, trip, copy, language)}`,
              'border-primary/15 bg-primary-soft/40',
            ),
          )}
          <div className="grid gap-3">
            {timeline.days
              .filter((day) => showAllDays || day.items.length > 0 || timeline.trip.length > 0)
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
                                      <span className="min-w-10 shrink-0 text-xs font-medium text-muted-foreground sm:min-w-16">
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
      {footer && <div className="min-w-0 px-4 pt-2 pb-24 sm:px-5">{footer}</div>}
    </section>
  );
}
