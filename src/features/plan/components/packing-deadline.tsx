import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { BellPlus, CalendarClock, Moon } from 'lucide-react';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { PackingReminderForm } from '@/features/trips/components/trip-reminders';
import type { Trip } from '@/features/trips/trips-repository';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { deadlineInstant, deadlineLocal } from '../itinerary-model';
import { eveningBefore } from '../packing-model';
import type { PackingItem } from '../plan-repository';
import { usePlanSteps } from '../queries';

export function DeadlineField({
  trip,
  now,
  value,
  onChange,
}: {
  trip: Trip;
  now: number;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const preset = eveningBefore(trip.start_at, trip.timezone);
  const presetAt = deadlineInstant(preset, trip.timezone);
  const at = deadlineInstant(value, trip.timezone);
  return (
    <div className="grid min-w-0 gap-2">
      <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">
        {t('planTools.deadline.label')}
        <input
          type="datetime-local"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 min-w-0 rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-primary focus:outline-none"
        />
      </label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          disabled={!presetAt || Date.parse(presetAt) <= now}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary-soft-foreground disabled:opacity-50"
          onClick={() => onChange(preset)}
        >
          <Moon aria-hidden="true" className="size-3.5" />
          {t('planTools.deadline.evening')}
        </button>
        {value && (
          <button
            type="button"
            className="text-xs font-semibold text-muted-foreground hover:text-danger"
            onClick={() => onChange('')}
          >
            {t('planTools.deadline.clear')}
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {t('tripAccount.reminders.timezone', { zone: trip.timezone })}
      </p>
      {at === undefined && (
        <p role="alert" className="text-xs text-danger">
          {t('planTools.deadline.invalid')}
        </p>
      )}
      {at && Date.parse(at) <= now && (
        <p role="status" className="text-xs text-warning">
          {t('planTools.deadline.past')}
        </p>
      )}
    </div>
  );
}

export function DeadlineLabel({ at, trip }: { at: string | null; trip: Trip }) {
  const { t, i18n } = useTranslation();
  if (!at) return t('planTools.deadline.add');
  return new Intl.DateTimeFormat(intlLocale(i18n.language), {
    timeZone: trip.timezone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at));
}

export function ItemDeadline({
  trip,
  now,
  item,
  label = item.name,
  editable,
  onFailed,
}: {
  trip: Trip;
  now: number;
  item: PackingItem;
  label?: string;
  editable: boolean;
  onFailed: (error: unknown) => void;
}) {
  const { t } = useTranslation();
  const { plan } = useRepositories();
  const steps = usePlanSteps(trip.id);
  const [open, setOpen] = useState<'edit' | 'remind' | null>(null);
  const [draft, setDraft] = useState('');
  const dueAt = deadlineInstant(draft, trip.timezone);
  const title = t('planTools.deadline.edit', { name: label });
  const future = item.due_at && Date.parse(item.due_at) > now;
  const reminder =
    !trip.archived_at && item.status === 'TODO' && item.due_at && future
      ? { type: 'PACKING' as const, id: item.id, label: item.name, at: item.due_at }
      : null;
  const value = <DeadlineLabel at={item.due_at} trip={trip} />;

  function save(event: FormEvent) {
    event.preventDefault();
    if (!editable || dueAt === undefined || steps.isPending) return;
    if (draft === deadlineLocal(item.due_at, trip.timezone)) return setOpen(null);
    steps.mutate([(version) => plan.updatePacking(trip.id, version, item.id, { dueAt })], {
      onSuccess: () => setOpen(null),
      onError: onFailed,
    });
  }
  if (!editable && !item.due_at) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {editable ? (
        <button
          type="button"
          aria-label={title}
          title={title}
          onClick={() => {
            setDraft(deadlineLocal(item.due_at, trip.timezone));
            setOpen('edit');
          }}
          className={cn(
            'inline-flex items-center gap-1 py-1 text-muted-foreground hover:text-primary',
            item.due_at && !future && item.status === 'TODO' && 'text-warning',
          )}
        >
          <CalendarClock className="size-3.5" aria-hidden="true" />
          {value}
        </button>
      ) : (
        <span className="text-muted-foreground">{value}</span>
      )}
      {reminder && (
        <button
          type="button"
          aria-label={t('planTools.deadline.remindName', { name: label })}
          onClick={() => setOpen('remind')}
          className="inline-flex items-center gap-1 py-1 font-semibold text-primary hover:underline"
        >
          <BellPlus className="size-3.5" aria-hidden="true" />
          {t('planTools.deadline.remind')}
        </button>
      )}
      <Dialog
        open={(open === 'edit' && editable) || (open === 'remind' && Boolean(reminder))}
        onOpenChange={(next) => {
          if (!next && !steps.isPending) setOpen(null);
        }}
      >
        <DialogContent
          title={open === 'edit' ? title : t('tripAccount.reminders.newTitle')}
          closeDisabled={steps.isPending}
        >
          {open === 'edit' && (
            <form className="grid gap-4" onSubmit={save}>
              <DeadlineField trip={trip} now={now} value={draft} onChange={setDraft} />
              <Button type="submit" disabled={dueAt === undefined} loading={steps.isPending}>
                {t('planTools.deadline.save')}
              </Button>
            </form>
          )}
          {open === 'remind' && reminder && (
            <PackingReminderForm
              key={reminder.at}
              trip={trip}
              source={reminder}
              onCreated={() => setOpen(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
