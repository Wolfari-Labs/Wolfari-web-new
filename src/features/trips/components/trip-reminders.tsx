import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { Backpack, CalendarClock, Info } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { EmptyRow, ErrorState, errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { deadlineInstant, deadlineLocal } from '@/features/plan/itinerary-model';
import { usePlan } from '@/features/plan/queries';
import { isApiError } from '@/lib/api/client';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useReminders, useReminderWrites } from '../queries';
import {
  LEADS,
  MAX_PENDING_REMINDERS,
  leadIsPast,
  leadTime,
  reminderSources,
  reminderTimeProblem,
  sourceLabel,
  type Lead,
  type ReminderSource,
} from '../reminder-model';
import type { Reminder, Trip } from '../trips-repository';

type Choice = Lead | 'custom';
const LEAD_KEY = { 0: 'start', 15: 'min15', 60: 'hour1', 1440: 'day1' } as const;
const STATUS_TONE = {
  PENDING: 'primary',
  PROCESSING: 'info',
  SENT: 'success',
  CANCELLED: 'neutral',
  FAILED: 'danger',
} as const satisfies Record<Reminder['status'], string>;

function reminderErrorKey(error: unknown) {
  if (isApiError(error) && error.status === 400)
    return 'tripAccount.reminders.errors.time' as const;
  if (isApiError(error, 'STATE_CONFLICT')) return 'tripAccount.reminders.errors.state' as const;
  return errorMessageKey(error);
}

function useWhen(timeZone: string) {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(intlLocale(i18n.language), {
    hour: '2-digit',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
    timeZone,
  });
  return (instant: string) => format.format(new Date(instant));
}

/** The instant a choice stands for, or null while a custom time is incomplete. */
function chosen(choice: Choice, custom: string, sourceAt: string, timeZone: string) {
  if (choice !== 'custom') return leadTime(sourceAt, choice);
  return deadlineInstant(custom, timeZone) ?? null;
}

/** The first lead that is still ahead: an hour before if possible. */
function firstChoice(sourceAt: string): Choice {
  const order: Lead[] = [60, 15, 0, 1440];
  return order.find((lead) => !leadIsPast(sourceAt, lead)) ?? 'custom';
}

/** Pick when to be reminded: a lead before the item, or a date and time of your own. */
function ReminderTime({
  source,
  timeZone,
  choice,
  custom,
  onChoice,
  onCustom,
}: {
  source: ReminderSource;
  timeZone: string;
  choice: Choice;
  custom: string;
  onChoice: (choice: Choice) => void;
  onCustom: (value: string) => void;
}) {
  const { t } = useTranslation();
  const labelId = useId();
  const options: Choice[] = [...LEADS, 'custom'];
  return (
    <div className="grid gap-2">
      <p id={labelId} className="text-sm font-semibold">
        {t('tripAccount.reminders.when')}
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {options.map((option) => {
          const past = option !== 'custom' && leadIsPast(source.at, option);
          const checked = choice === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={past}
              onClick={() => {
                onChoice(option);
                if (option === 'custom' && !custom)
                  onCustom(deadlineLocal(leadTime(source.at, 60), timeZone));
              }}
              className={cn(
                'inline-flex h-10 items-center rounded-full border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                checked
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-surface text-muted-foreground hover:text-foreground',
              )}
            >
              {option === 'custom'
                ? t('tripAccount.reminders.leads.custom')
                : t(`tripAccount.reminders.leads.${LEAD_KEY[option]}`)}
            </button>
          );
        })}
      </div>
      {choice === 'custom' && (
        <Field
          label={t('tripAccount.reminders.customLabel')}
          hint={t('tripAccount.reminders.timezone', { zone: timeZone })}
          className="max-w-xs"
        >
          {(control) => (
            <Input
              {...control}
              type="datetime-local"
              value={custom}
              max={deadlineLocal(source.at, timeZone)}
              onChange={(event) => onCustom(event.target.value)}
            />
          )}
        </Field>
      )}
    </div>
  );
}

/** Validates a time choice the same way the server does, before sending it. */
function useTimeCheck() {
  const { t } = useTranslation();
  return (remindAt: string | null, source: ReminderSource) => {
    if (!remindAt) return t('tripAccount.reminders.errors.pickTime');
    const problem = reminderTimeProblem(remindAt, source.at);
    return problem ? t(`tripAccount.reminders.errors.${problem}`) : null;
  };
}

function NewReminder({
  trip,
  sources,
  blocked,
  fixedSource,
  onCreated,
}: {
  trip: Trip;
  sources: ReminderSource[];
  blocked: string | null;
  fixedSource?: ReminderSource;
  onCreated?: () => void;
}) {
  const { t } = useTranslation();
  const when = useWhen(trip.timezone);
  const check = useTimeCheck();
  const { create } = useReminderWrites(trip.id);
  const [key, setKey] = useState('');
  const [choice, setChoice] = useState<Choice>(() =>
    fixedSource ? firstChoice(fixedSource.at) : 60,
  );
  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const source = fixedSource ?? sources.find((item) => `${item.type}:${item.id}` === key);
  const groups = [
    { type: 'ACTIVITY', label: t('tripAccount.reminders.activities') },
    { type: 'PACKING', label: t('tripAccount.reminders.packing') },
  ] as const;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!source) return setError(t('tripAccount.reminders.errors.pickSource'));
    const remindAt = chosen(choice, custom, source.at, trip.timezone);
    const problem = check(remindAt, source);
    if (problem || !remindAt) return setError(problem);
    setError(null);
    create.mutate(
      { sourceType: source.type, sourceId: source.id, remindAt, sourceAt: source.at },
      {
        onSuccess: () => {
          toast({ title: t('tripAccount.reminders.created'), tone: 'success' });
          setKey('');
          setCustom('');
          onCreated?.();
        },
        onError: (failure) => setError(t(reminderErrorKey(failure))),
      },
    );
  }

  if (blocked)
    return (
      <p className="rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
        {blocked}
      </p>
    );

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={t('tripAccount.reminders.newTitle')}
      className="grid gap-4 rounded-2xl border border-border p-4 sm:p-5"
    >
      {fixedSource ? (
        <p className="font-semibold text-ink">
          {t('tripAccount.reminders.sourceOption', {
            label: fixedSource.label,
            time: when(fixedSource.at),
          })}
        </p>
      ) : (
        <>
          <h4 className="text-[15px] font-bold text-ink">{t('tripAccount.reminders.newTitle')}</h4>
          <Field label={t('tripAccount.reminders.source')}>
            {(control) => (
              <select
                {...control}
                value={key}
                onChange={(event) => {
                  setKey(event.target.value);
                  setError(null);
                  const next = sources.find(
                    (item) => `${item.type}:${item.id}` === event.target.value,
                  );
                  if (next) {
                    setChoice(firstChoice(next.at));
                    setCustom('');
                  }
                }}
                className="min-h-11 w-full rounded-md border border-input bg-surface px-3 text-base text-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
              >
                <option value="">{t('tripAccount.reminders.sourcePlaceholder')}</option>
                {groups.map((group) => {
                  const items = sources.filter((item) => item.type === group.type);
                  return items.length === 0 ? null : (
                    <optgroup key={group.type} label={group.label}>
                      {items.map((item) => (
                        <option key={item.id} value={`${item.type}:${item.id}`}>
                          {t('tripAccount.reminders.sourceOption', {
                            label: item.label,
                            time: when(item.at),
                          })}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            )}
          </Field>
        </>
      )}
      {source && (
        <ReminderTime
          source={source}
          timeZone={trip.timezone}
          choice={choice}
          custom={custom}
          onChoice={setChoice}
          onCustom={setCustom}
        />
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" loading={create.isPending}>
          <Plus aria-hidden="true" />
          {t('tripAccount.reminders.submit')}
        </Button>
      </div>
    </form>
  );
}

/** Reuse the settings form for a single item, without asking the user to find it again. */
export function PackingReminderForm({
  trip,
  source,
  onCreated,
}: {
  trip: Trip;
  source: ReminderSource;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const list = useReminders(trip.id);
  if (list.isPending) return <Skeleton className="h-28 rounded-2xl" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const waiting = list.data.items.filter(
    (item) => item.status === 'PENDING' || item.status === 'PROCESSING',
  );
  const blocked = trip.archived_at
    ? t('tripAccount.reminders.archived')
    : waiting.length >= MAX_PENDING_REMINDERS
      ? t('tripAccount.reminders.limit')
      : null;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        {t('tripAccount.reminders.timezone', { zone: trip.timezone })}
      </p>
      <NewReminder
        trip={trip}
        sources={[source]}
        fixedSource={source}
        blocked={blocked}
        onCreated={onCreated}
      />
      {!list.data.deliveryEnabled && (
        <p className="text-xs text-muted-foreground">{t('tripAccount.reminders.disabled')}</p>
      )}
    </div>
  );
}

function ReminderRow({
  trip,
  reminder,
  label,
  source,
}: {
  trip: Trip;
  reminder: Reminder;
  label: string | null;
  source: ReminderSource | undefined;
}) {
  const { t } = useTranslation();
  const when = useWhen(trip.timezone);
  const check = useTimeCheck();
  const { cancel, reschedule } = useReminderWrites(trip.id);
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<Choice>(60);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const waiting = reminder.status === 'PENDING';
  const Icon = reminder.source_type === 'PACKING' ? Backpack : CalendarClock;
  const name = label ?? t('tripAccount.reminders.removedSource');

  function save(event: FormEvent) {
    event.preventDefault();
    if (!source) return;
    const remindAt = chosen(choice, custom, source.at, trip.timezone);
    const problem = check(remindAt, source);
    if (problem || !remindAt) return setError(problem);
    setError(null);
    reschedule.mutate(
      { reminder, remindAt, sourceAt: source.at },
      {
        onSuccess: ({ cancelled }) => {
          setEditing(false);
          toast(
            cancelled
              ? { title: t('tripAccount.reminders.rescheduled'), tone: 'success' }
              : { title: t('tripAccount.reminders.oldKept'), tone: 'error' },
          );
        },
        onError: (failure) => setError(t(reminderErrorKey(failure))),
      },
    );
  }

  return (
    <li className="grid gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="grid min-w-0 flex-1 basis-48 gap-0.5">
          <p className={cn('truncate text-sm font-bold text-ink', !label && 'italic')}>{name}</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            {t('tripAccount.reminders.at', { time: when(reminder.remind_at) })}
            <Badge tone={STATUS_TONE[reminder.status]} className="px-2 py-px text-[11px]">
              {t(`tripAccount.reminders.status.${reminder.status}`)}
            </Badge>
          </p>
          {reminder.cancel_reason === 'TOO_LATE' && (
            <p className="text-xs text-muted-foreground">{t('tripAccount.reminders.tooLate')}</p>
          )}
          {reminder.status === 'CANCELLED' &&
            (reminder.cancel_reason === 'SOURCE_CHANGED' ||
              reminder.cancel_reason === 'SOURCE_UNAVAILABLE' ||
              reminder.last_error === 'SOURCE_CHANGED_OR_UNAVAILABLE') && (
              <p className="text-xs text-muted-foreground">
                {t('tripAccount.reminders.autoCancelled')}
              </p>
            )}
        </div>
        {waiting && (
          <div className="flex gap-1.5">
            {source && (
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={editing}
                aria-label={`${t('tripAccount.reminders.reschedule')}: ${name}`}
                onClick={() => {
                  setEditing((open) => !open);
                  setChoice(firstChoice(source.at));
                  setCustom('');
                  setError(null);
                }}
              >
                {t('tripAccount.reminders.reschedule')}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              aria-label={`${t('tripAccount.reminders.cancel')}: ${name}`}
              loading={cancel.isPending && cancel.variables === reminder.id}
              onClick={() =>
                cancel.mutate(reminder.id, {
                  onSuccess: () => toast({ title: t('tripAccount.reminders.cancelled') }),
                  onError: (failure) =>
                    toast({
                      title: t(
                        isApiError(failure) && failure.status === 404
                          ? 'tripAccount.reminders.errors.gone'
                          : errorMessageKey(failure),
                      ),
                      tone: 'error',
                    }),
                })
              }
            >
              {t('tripAccount.reminders.cancel')}
            </Button>
          </div>
        )}
      </div>
      {editing && source && (
        <form
          noValidate
          onSubmit={save}
          aria-label={`${t('tripAccount.reminders.reschedule')}: ${name}`}
          className="grid gap-3 rounded-2xl bg-surface-muted p-3 sm:p-4"
        >
          <ReminderTime
            source={source}
            timeZone={trip.timezone}
            choice={choice}
            custom={custom}
            onChoice={setChoice}
            onCustom={setCustom}
          />
          <p className="text-xs text-muted-foreground">
            {t('tripAccount.reminders.rescheduleHint')}
          </p>
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={reschedule.isPending}>
              {t('tripAccount.reminders.save')}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}

/** Settings → Reminders: your own reminders for timed activities and packing deadlines. */
export function TripReminders({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const plan = usePlan(trip.id);
  const list = useReminders(trip.id);
  const sources = reminderSources(plan.data);
  const reminders = list.data?.items ?? [];
  const waiting = reminders.filter(
    (item) => item.status === 'PENDING' || item.status === 'PROCESSING',
  ).length;
  const blocked = trip.archived_at
    ? t('tripAccount.reminders.archived')
    : waiting >= MAX_PENDING_REMINDERS
      ? t('tripAccount.reminders.limit')
      : plan.isSuccess && sources.length === 0
        ? t('tripAccount.reminders.noSources')
        : null;

  return (
    <div className="grid gap-6">
      {plan.isPending ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : (
        <NewReminder trip={trip} sources={sources} blocked={blocked} />
      )}
      <section aria-labelledby="reminder-list" className="grid gap-2">
        <h4
          id="reminder-list"
          className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase"
        >
          {t('tripAccount.reminders.listTitle', { count: reminders.length })}
        </h4>
        {list.isPending ? (
          <Skeleton className="h-24 rounded-2xl" />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : reminders.length === 0 ? (
          <EmptyRow icon="clock" title={t('tripAccount.reminders.empty')} />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
            {reminders.map((reminder) => (
              <ReminderRow
                key={reminder.id}
                trip={trip}
                reminder={reminder}
                label={sourceLabel(plan.data, reminder)}
                source={sources.find(
                  (item) => item.type === reminder.source_type && item.id === reminder.source_id,
                )}
              />
            ))}
          </ul>
        )}
      </section>
      <div className="flex gap-3 rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          {t(
            list.data?.deliveryEnabled === false
              ? 'tripAccount.reminders.disabled'
              : 'tripAccount.reminders.delivery',
          )}
        </p>
      </div>
    </div>
  );
}
