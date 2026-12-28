import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '@/features/account/components/profile-avatar';
import { cn } from '@/lib/utils';
import type { Membership } from '@/features/trips/trips-repository';
import {
  isPacked,
  listColor,
  TEMPLATES,
  type PackingList,
  type TemplateId,
} from '../packing-model';
import type { PackingItem } from '../plan-repository';

function Bar({ share, className }: { share: number; className?: string }) {
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-surface-sunken">
      <span
        className={cn('fill-in block h-full rounded-full transition-[width]', className)}
        style={{ width: `${Math.round(share * 100)}%` }}
      />
    </span>
  );
}

const heading = 'mb-3 text-[15px] font-bold text-ink';

/** Suggested lists as small chips; a used one is disabled. */
export function TemplateChips({
  lists,
  pending,
  onPick,
  className,
}: {
  lists: PackingList[];
  pending: TemplateId | null;
  onPick: (id: TemplateId) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <ul className={cn('flex flex-wrap gap-2', className)}>
      {TEMPLATES.map((template) => {
        const name = t(`packing.templates.${template.id}.name`);
        const used = lists.some((list) => list.name === name);
        const count = t(`packing.templates.${template.id}.items`).split('|').length;
        return (
          <li key={template.id}>
            <button
              type="button"
              disabled={used || pending !== null}
              onClick={() => onPick(template.id)}
              aria-label={t('packing.templates.add', { name })}
              title={used ? t('packing.templates.used') : t('packing.templates.count', { count })}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-semibold text-ink transition-colors hover:border-primary hover:bg-primary-soft/40 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-border disabled:hover:bg-surface',
                pending === template.id && 'animate-pulse',
              )}
            >
              <span aria-hidden="true">{template.icon}</span>
              {name}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function PackingSidebar({
  lists,
  items,
  members,
  myMemberId,
  canEdit,
  pendingTemplate,
  onTemplate,
}: {
  lists: PackingList[];
  items: PackingItem[];
  members: Membership[];
  myMemberId: string;
  canEdit: boolean;
  pendingTemplate: TemplateId | null;
  onTemplate: (id: TemplateId) => void;
}) {
  const { t } = useTranslation();
  const packed = items.filter(isPacked).length;
  const left = items.length - packed;
  const unassigned = items.filter((item) => !item.assigned_member_id && !isPacked(item)).length;
  const status =
    items.length === 0
      ? t('packing.summary.none')
      : packed === 0
        ? t('packing.summary.nothingPacked')
        : left === 0
          ? t('packing.summary.allPacked')
          : t('packing.summary.left', { count: left });
  // You always appear first, then everyone who has been given something.
  const people = members
    .map((member) => {
      const theirs = items.filter((item) => item.assigned_member_id === member.id);
      return { member, total: theirs.length, packed: theirs.filter(isPacked).length };
    })
    .filter((entry) => entry.total > 0 || entry.member.id === myMemberId)
    .sort((first, second) =>
      first.member.id === myMemberId ? -1 : second.member.id === myMemberId ? 1 : 0,
    );

  return (
    <aside className="grid content-start gap-6" aria-label={t('packing.summary.label')}>
      <section>
        <p className="flex items-baseline gap-2">
          <span className="text-[40px] leading-none font-extrabold tracking-[-0.04em] text-ink tabular-nums">
            {t('packing.summary.count', { packed, total: items.length })}
          </span>
          <span className="text-lg text-muted-foreground">{t('packing.summary.packed')}</span>
        </p>
        <p className="mt-3 text-[15px] leading-relaxed text-ink">
          {status}
          {unassigned > 0 && <> {t('packing.summary.unassigned', { count: unassigned })}</>}
        </p>
        <ul className="mt-4 grid gap-3">
          {people.map(({ member, total, packed: done }) => {
            const name = member.display_name ?? member.user_id.slice(0, 8);
            const me = member.id === myMemberId;
            return (
              <li key={member.id} className="flex items-center gap-3 text-[15px]">
                <span aria-hidden="true">
                  <MemberAvatar
                    member={member}
                    name={name}
                    size="sm"
                    className="size-7 text-[11px] ring-0"
                  />
                </span>
                <span className="min-w-0 flex-1 truncate font-medium text-ink">
                  {me ? t('packing.summary.you') : name}
                </span>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {total === 0
                    ? t('packing.summary.nothingYet')
                    : t('packing.summary.personPacked', { packed: done, total })}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {lists.length > 1 && (
        <section className="border-t border-border pt-6">
          <h2 className={heading}>{t('packing.summary.lists')}</h2>
          <ul className="grid gap-3.5">
            {lists.map((list) => {
              const label = list.name ?? t('packing.uncategorized');
              const color = listColor(label);
              return (
                <li key={label}>
                  <div className="mb-1.5 flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink">{label}</span>
                    <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                      {list.packed}/{list.items.length}
                    </span>
                  </div>
                  <Bar
                    share={list.items.length ? list.packed / list.items.length : 0}
                    className={color.bar}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {canEdit && (
        <section className="border-t border-border pt-6">
          <h2 className={heading}>{t('packing.templates.title')}</h2>
          <TemplateChips lists={lists} pending={pendingTemplate} onPick={onTemplate} />
        </section>
      )}
    </aside>
  );
}
