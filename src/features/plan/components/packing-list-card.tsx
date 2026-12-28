import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarClock,
  Check,
  ChevronDown,
  Minus,
  MoreHorizontal,
  Plus,
  UserRoundCheck,
} from 'lucide-react';
import { Pencil, Trash2, UserRound } from '@/components/brand/icons';
import { MemberAvatar } from '@/features/account/components/profile-avatar';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useRepositories } from '@/app/repositories';
import { cn } from '@/lib/utils';
import type { Membership, Trip } from '@/features/trips/trips-repository';
import { deadlineInstant } from '../itinerary-model';
import {
  isPacked,
  listIcon,
  packingRows,
  parseItem,
  quantityLabel,
  type PackingList,
  type PackingRow,
} from '../packing-model';
import { DeadlineField, DeadlineLabel, ItemDeadline } from './packing-deadline';
import type { PackingItem } from '../plan-repository';
import { usePlanSteps } from '../queries';

export interface PackingAccess {
  trip: Trip;
  now: number;
  mine: boolean;
  canEdit: boolean;
  canComplete: boolean;
  /** The viewer's trip membership id: they may tick items given to them or to nobody. */
  myMemberId: string;
}

function mayPack(access: PackingAccess, item: PackingItem) {
  return (
    access.canComplete &&
    (item.can_change_completion ??
      (access.canEdit || !item.assigned_member_id || item.assigned_member_id === access.myMemberId))
  );
}

function assignment(ids: string[]) {
  const [first, ...extra] = ids;
  return {
    assignedMemberId: first ?? null,
    ...(extra.length ? { additionalMemberIds: extra } : {}),
  };
}

/** The draft lives in the menu. Escape or an outside click discards it. */
function CarrierChoices({
  members,
  initial,
  viewer,
  onSave,
}: {
  members: Membership[];
  initial: string[];
  viewer: string;
  onSave: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(initial);
  const all = members.length > 0 && members.every(({ id }) => selected.includes(id));
  const changed =
    initial.length !== selected.length || initial.some((id) => !selected.includes(id));
  function save() {
    // Preserve the original carrier's row and completion when adding more people.
    const original = initial[0];
    onSave(
      original && selected.includes(original)
        ? [original, ...selected.filter((id) => id !== original)]
        : selected,
    );
  }
  return (
    <>
      <DropdownMenuLabel>{t('packing.item.bringer')}</DropdownMenuLabel>
      <DropdownMenuCheckboxItem
        checked={all ? true : selected.length ? 'indeterminate' : false}
        disabled={!members.length}
        onSelect={(event) => event.preventDefault()}
        onCheckedChange={() => setSelected(all ? [] : members.map(({ id }) => id))}
      >
        {t('packing.item.selectAll')}
      </DropdownMenuCheckboxItem>
      <div className="max-h-[min(32dvh,15rem)] overflow-y-auto overscroll-contain">
        {members.map((member) => (
          <DropdownMenuCheckboxItem
            key={member.id}
            checked={selected.includes(member.id)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) =>
              setSelected(
                checked ? [...selected, member.id] : selected.filter((id) => id !== member.id),
              )
            }
          >
            <span className="truncate">
              {member.display_name ?? member.user_id.slice(0, 8)}
              {member.id === viewer && ` (${t('fund.you')})`}
            </span>
          </DropdownMenuCheckboxItem>
        ))}
      </div>
      <DropdownMenuItem
        className="justify-center rounded-lg bg-primary-soft font-bold text-primary-soft-foreground"
        disabled={!changed}
        onSelect={save}
      >
        {selected.length
          ? t('packing.item.assign', { count: selected.length })
          : t('packing.item.clear')}
      </DropdownMenuItem>
    </>
  );
}

function ItemRow({
  tripId,
  row,
  members,
  access,
  onFailed,
}: {
  tripId: string;
  row: PackingRow;
  members: Membership[];
  access: PackingAccess;
  onFailed: (error: unknown) => void;
}) {
  const { t } = useTranslation();
  const { plan } = useRepositories();
  const steps = usePlanSteps(tripId);
  const [item, ...others] = row;
  const grouped = row.length > 1;
  const packedCount = row.filter(isPacked).length;
  const packed = packedCount === row.length;
  const assigned = new Set(row.map((entry) => entry.assigned_member_id));
  function carrierFor(entry: PackingItem) {
    const owner = members.find((member) => member.id === entry.assigned_member_id);
    const ownerName = owner?.display_name || owner?.user_id.slice(0, 8) || (grouped ? '?' : null);
    const label = grouped && ownerName ? `${entry.name} · ${ownerName}` : entry.name;
    return { item: entry, owner, ownerName, label };
  }
  const first = carrierFor(item);
  const carriers = [first, ...others.map(carrierFor)];
  const names = carriers
    .map(({ ownerName }) => ownerName)
    .filter(Boolean)
    .join(', ');
  type Carrier = ReturnType<typeof carrierFor>;
  const quantity = Number(item.quantity);
  const run = (step: (version: number) => Promise<number>) =>
    steps.mutate([step], { onError: onFailed });

  function checkbox({ item, label }: Carrier) {
    const packed = isPacked(item);
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={packed}
        aria-label={t('packing.item.toggle', { name: label })}
        title={grouped ? t('packing.item.toggle', { name: label }) : undefined}
        disabled={!mayPack(access, item) || steps.isPending}
        onClick={() => run((version) => plan.setPacked(tripId, version, item.id, !packed))}
        className={cn(
          'grid size-[22px] shrink-0 place-items-center rounded-md border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          packed ? 'border-ink bg-ink text-surface' : 'border-border hover:border-ink',
        )}
      >
        {packed && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
      </button>
    );
  }

  function options({ item, owner, ownerName, label }: Carrier) {
    return access.canEdit ? (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('packing.item.options', { name: label })}
          title={ownerName ?? undefined}
          disabled={steps.isPending}
          className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-surface-muted"
        >
          {ownerName ? (
            <span aria-hidden="true">
              <MemberAvatar
                member={owner}
                name={ownerName}
                size="sm"
                className="size-6 text-[11px] ring-0"
              />
            </span>
          ) : (
            <MoreHorizontal
              className="size-4 text-muted-foreground opacity-60 group-hover:opacity-100"
              aria-hidden="true"
            />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-[var(--radix-dropdown-menu-content-available-height)] max-w-[min(20rem,90vw)] overflow-y-auto">
          {grouped && <DropdownMenuLabel className="text-ink">{label}</DropdownMenuLabel>}
          <CarrierChoices
            members={
              grouped
                ? members.filter(
                    (member) => member.id === item.assigned_member_id || !assigned.has(member.id),
                  )
                : members
            }
            viewer={access.myMemberId}
            initial={item.assigned_member_id ? [item.assigned_member_id] : []}
            onSave={(ids) =>
              run((version) => plan.updatePacking(tripId, version, item.id, assignment(ids)))
            }
          />
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={(event) => {
              event.preventDefault();
              run((version) =>
                plan.updatePacking(tripId, version, item.id, { quantity: String(quantity + 1) }),
              );
            }}
          >
            <Plus aria-hidden="true" />
            {t('packing.item.more')}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={quantity <= 1}
            onSelect={(event) => {
              event.preventDefault();
              run((version) =>
                plan.updatePacking(tripId, version, item.id, {
                  quantity: String(Math.max(1, quantity - 1)),
                }),
              );
            }}
          >
            <Minus aria-hidden="true" />
            {t('packing.item.less')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-danger [&_svg]:text-danger"
            onSelect={() => run((version) => plan.deletePacking(tripId, version, item.id))}
          >
            <Trash2 aria-hidden="true" />
            {t('packing.item.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : (
      ownerName && (
        <span title={ownerName}>
          <MemberAvatar
            member={owner}
            name={ownerName}
            size="sm"
            className="size-6 text-[11px] ring-0"
          />
        </span>
      )
    );
  }

  function deadline({ item, label }: Carrier) {
    return (
      <ItemDeadline
        key={item.due_at ?? 'empty'}
        trip={access.trip}
        now={access.now}
        item={item}
        label={label}
        editable={access.canEdit && !isPacked(item)}
        onFailed={onFailed}
      />
    );
  }

  return (
    <li className="group flex min-h-[52px] items-center gap-3 border-b border-border/70 px-1 last:border-b-0">
      {grouped ? (
        <span className="w-[22px] shrink-0 text-center text-xs font-semibold text-muted-foreground tabular-nums">
          {packedCount}/{row.length}
        </span>
      ) : (
        checkbox(first)
      )}
      <div className="min-w-0 flex-1 py-1">
        <span className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'truncate text-[15px] text-ink',
              packed && 'text-muted-foreground line-through decoration-1',
            )}
          >
            {item.name}
            {item.unit && <span className="text-muted-foreground"> · {item.unit}</span>}
          </span>
          {quantity !== 1 && (
            <span className="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground tabular-nums">
              {quantityLabel(item.quantity)}x
            </span>
          )}
        </span>
        {names && (
          <span className="block truncate text-xs text-muted-foreground" title={names}>
            {names}
          </span>
        )}
        {(item.due_at || (access.canEdit && !packed)) &&
          (grouped ? (
            <details className="group/deadline text-xs text-muted-foreground">
              <summary
                className={cn(
                  'flex cursor-pointer list-none items-center gap-1 py-1 hover:text-primary',
                  item.due_at && !packed && Date.parse(item.due_at) <= access.now && 'text-warning',
                )}
              >
                <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                <DeadlineLabel at={item.due_at} trip={access.trip} />
                <ChevronDown
                  className="size-3.5 shrink-0 group-open/deadline:rotate-180"
                  aria-hidden
                />
              </summary>
              {carriers
                .filter(({ item }) => item.due_at || !isPacked(item))
                .map((carrier) => (
                  <div key={carrier.item.id} className="flex flex-wrap items-center gap-x-2 py-1">
                    <span className="truncate font-medium text-ink">{carrier.ownerName}</span>
                    {deadline(carrier)}
                  </div>
                ))}
            </details>
          ) : (
            deadline(first)
          ))}
      </div>
      {access.canEdit && !item.assigned_member_id && !packed && (
        <button
          type="button"
          disabled={steps.isPending}
          aria-label={t('packing.item.bringLabel', { name: item.name })}
          onClick={() =>
            run((version) =>
              plan.updatePacking(tripId, version, item.id, {
                assignedMemberId: access.myMemberId,
              }),
            )
          }
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-bold text-ink transition-colors hover:border-primary hover:bg-primary-soft/50 hover:text-primary-soft-foreground disabled:opacity-50"
        >
          <UserRoundCheck className="size-3.5" aria-hidden="true" />
          {t('packing.item.bring')}
        </button>
      )}
      {grouped ? (
        <div className="flex max-w-1/2 shrink-0 items-start gap-1 overflow-x-auto py-1">
          {carriers.map((carrier) => (
            <div
              key={carrier.item.id}
              className="flex w-9 shrink-0 flex-col items-center gap-1 pb-1"
            >
              {options(carrier)}
              {checkbox(carrier)}
            </div>
          ))}
        </div>
      ) : (
        options(first)
      )}
    </li>
  );
}

export function PackingListCard({
  tripId,
  list,
  fullList,
  onAdded,
  members,
  access,
  onFailed,
  onRemoveEmpty,
}: {
  tripId: string;
  list: PackingList;
  fullList: PackingList;
  onAdded: () => void;
  members: Membership[];
  access: PackingAccess;
  onFailed: (error: unknown) => void;
  /** Forgets a list that only exists on this screen (it has no items yet). */
  onRemoveEmpty: () => void;
}) {
  const { t } = useTranslation();
  const { plan } = useRepositories();
  const steps = usePlanSteps(tripId);
  const [open, setOpen] = useState(true);
  const [draft, setDraft] = useState('');
  const [due, setDue] = useState('');
  const [carriers, setCarriers] = useState<string[] | null>(null);
  const chosen = carriers ?? (access.mine ? [access.myMemberId] : []);
  const [showDue, setShowDue] = useState(false);
  const dueAt = deadlineInstant(due, access.trip.timezone);
  const [applyAll, setApplyAll] = useState(false);
  const filtered = list.items.length < fullList.items.length;
  const targets = filtered && applyAll ? fullList.items : list.items;
  const pendingItems = targets.filter((item) => !isPacked(item));
  const [renaming, setRenaming] = useState<{ items: PackingItem[]; partial: boolean } | null>(null);
  const renameInput = useRef<HTMLInputElement>(null);
  const label = list.name ?? t('packing.uncategorized');
  const [name, setName] = useState(label);
  const icon = listIcon(label);
  const done = list.items.length > 0 && list.packed === list.items.length;
  const headingId = `packing-${label.replace(/\s+/g, '-')}`;

  function add(event: FormEvent) {
    event.preventDefault();
    const parsed = parseItem(draft);
    if (!parsed.name || steps.isPending || dueAt === undefined) return;
    steps.mutate(
      [
        (version) =>
          plan.createPacking(tripId, version, {
            name: parsed.name,
            quantity: parsed.quantity,
            category: list.name,
            ...assignment(chosen),
            ...(dueAt ? { dueAt } : {}),
          }),
      ],
      {
        onSuccess: () => {
          setDraft('');
          setCarriers(null);
          setDue('');
          setShowDue(false);
          onAdded();
        },
        onError: onFailed,
      },
    );
  }

  function rename(event: FormEvent) {
    event.preventDefault();
    const next = name.trim();
    setRenaming(null);
    if (!renaming || !next || next === list.name) return;
    steps.mutate(
      renaming.items.map(
        (item) => (version: number) =>
          plan.updatePacking(tripId, version, item.id, { category: next }),
      ),
      { onError: onFailed },
    );
  }

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-[22px] border border-border bg-surface shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)]"
    >
      <div className="flex items-center gap-3 bg-surface-muted/70 px-5 py-3.5">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-surface text-lg"
        >
          {icon}
        </span>
        {renaming ? (
          <form onSubmit={rename} className="min-w-0 flex-1">
            <input
              ref={renameInput}
              value={name}
              maxLength={80}
              aria-label={
                renaming.partial ? t('planTools.bulk.destination') : t('packing.list.rename')
              }
              placeholder={renaming.partial ? t('planTools.bulk.destination') : undefined}
              onChange={(event) => setName(event.target.value)}
              onBlur={rename}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setRenaming(null);
              }}
              className="w-full rounded-lg border border-primary bg-surface px-2 py-1 text-[17px] font-bold text-ink outline-none"
            />
          </form>
        ) : (
          <h2 id={headingId} className="min-w-0 flex-1 truncate text-[17px] font-bold text-ink">
            {label}
          </h2>
        )}
        <span
          className={cn(
            'text-xs font-semibold whitespace-nowrap tabular-nums',
            done ? 'text-success' : 'text-muted-foreground',
          )}
        >
          {t('packing.list.packed', { packed: list.packed, total: list.items.length })}
        </span>
        {access.canEdit && (
          <DropdownMenu
            onOpenChange={(next) => {
              if (next) setApplyAll(false);
            }}
          >
            <DropdownMenuTrigger
              disabled={steps.isPending}
              aria-label={t('packing.list.options', { name: label })}
              className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground"
            >
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              onCloseAutoFocus={(event) => {
                if (renameInput.current) {
                  event.preventDefault();
                  renameInput.current.focus();
                  renameInput.current.select();
                }
              }}
            >
              {filtered && (
                <>
                  <DropdownMenuLabel>{t('planTools.bulk.scope')}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={applyAll ? 'all' : 'visible'}
                    onValueChange={(value) => setApplyAll(value === 'all')}
                  >
                    <DropdownMenuRadioItem
                      value="visible"
                      aria-label={t('planTools.bulk.visible', { count: list.items.length })}
                      onSelect={(event) => event.preventDefault()}
                    >
                      {t('planTools.bulk.visible', { count: list.items.length })}
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem
                      value="all"
                      aria-label={t('planTools.bulk.all', { count: fullList.items.length })}
                      onSelect={(event) => event.preventDefault()}
                    >
                      {t('planTools.bulk.all', { count: fullList.items.length })}
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                </>
              )}
              {list.name !== null && list.items.length > 0 && (
                <DropdownMenuItem
                  onSelect={() => {
                    const partial = filtered && !applyAll;
                    setName(partial ? '' : label);
                    setRenaming({ items: targets, partial });
                  }}
                >
                  <Pencil aria-hidden="true" />
                  {filtered && !applyAll
                    ? t('planTools.bulk.move', { count: targets.length })
                    : t('packing.list.rename')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                disabled={
                  !pendingItems.length || pendingItems.some((item) => !mayPack(access, item))
                }
                onSelect={() =>
                  steps.mutate(
                    pendingItems.map(
                      (item) => (version: number) => plan.setPacked(tripId, version, item.id, true),
                    ),
                    { onError: onFailed },
                  )
                }
              >
                <Check aria-hidden="true" />
                {filtered
                  ? t('planTools.bulk.complete', { count: pendingItems.length })
                  : t('packing.list.packAll')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-danger [&_svg]:text-danger"
                onSelect={() => {
                  if (list.items.length === 0) return onRemoveEmpty();
                  if (
                    !window.confirm(
                      filtered && !applyAll
                        ? t('planTools.bulk.deleteConfirm', { name: label, count: targets.length })
                        : t('packing.list.deleteConfirm', { name: label, count: targets.length }),
                    )
                  )
                    return;
                  steps.mutate(
                    targets.map(
                      (item) => (version: number) => plan.deletePacking(tripId, version, item.id),
                    ),
                    { onError: onFailed },
                  );
                }}
              >
                <Trash2 aria-hidden="true" />
                {filtered && !applyAll
                  ? t('planTools.bulk.delete', { count: targets.length })
                  : t('packing.list.delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <button
          type="button"
          aria-expanded={open}
          aria-label={t(open ? 'packing.list.collapse' : 'packing.list.expand', { name: label })}
          onClick={() => setOpen((value) => !value)}
          className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground"
        >
          <ChevronDown
            className={cn('size-4 transition-transform', !open && '-rotate-90')}
            aria-hidden="true"
          />
        </button>
      </div>
      {open && (
        <div className="px-4 pt-1 pb-3">
          {list.items.length > 0 ? (
            <ul aria-labelledby={headingId}>
              {packingRows(list.items).map((row) => (
                <ItemRow
                  key={row[0].id}
                  tripId={tripId}
                  row={row}
                  members={members}
                  access={access}
                  onFailed={onFailed}
                />
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 px-1 py-4 text-sm text-muted-foreground">
              <UserRound className="size-4" aria-hidden="true" />
              {t('packing.list.empty')}
            </p>
          )}
          {access.canEdit && (
            <form
              onSubmit={add}
              className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl bg-surface-muted/70 px-3 py-2"
            >
              <span className="grid size-[22px] shrink-0 place-items-center rounded-md border border-dashed border-muted-foreground/50 text-muted-foreground">
                <Plus className="size-3.5" aria-hidden="true" />
              </span>
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                aria-label={t('packing.item.addTo', { name: label })}
                placeholder={t('packing.item.add')}
                maxLength={200}
                className="min-w-0 flex-1 bg-transparent py-1 text-[15px] placeholder:text-muted-foreground focus:outline-none"
              />
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={t('packing.item.assignNew', { name: label })}
                  title={t('packing.item.bringer')}
                  className={cn(
                    'flex h-8 min-w-8 items-center justify-center gap-1 rounded-full px-1.5 text-xs text-muted-foreground hover:bg-surface',
                    chosen.length > 0 && 'bg-primary-soft text-primary',
                  )}
                >
                  <UserRound className="size-4" aria-hidden />
                  {chosen.length > 0 && chosen.length}
                </DropdownMenuTrigger>
                <DropdownMenuContent className="max-w-[min(20rem,90vw)]">
                  <CarrierChoices
                    members={members}
                    viewer={access.myMemberId}
                    initial={chosen}
                    onSave={setCarriers}
                  />
                </DropdownMenuContent>
              </DropdownMenu>
              <button
                type="button"
                aria-label={t('planTools.deadline.newItem', { name: label })}
                aria-expanded={showDue}
                className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface',
                  showDue && 'bg-primary-soft text-primary',
                )}
                onClick={() => {
                  if (showDue) setDue('');
                  setShowDue(!showDue);
                }}
              >
                <CalendarClock className="size-4" aria-hidden="true" />
              </button>
              {draft.trim() && (
                <button
                  type="submit"
                  disabled={steps.isPending || dueAt === undefined}
                  className="h-8 rounded-full bg-ink px-3.5 text-xs font-bold text-surface disabled:opacity-50"
                >
                  {t('packing.item.addShort')}
                </button>
              )}
              {showDue && (
                <div className="min-w-0 basis-full py-1">
                  <DeadlineField
                    trip={access.trip}
                    now={access.now}
                    value={due}
                    onChange={setDue}
                  />
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </section>
  );
}
