import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { CalendarClock, Info, ListChecks, Trash2, UserRound } from '@/components/brand/icons';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { retryAction, toast, undoAction } from '@/components/ui/toaster';
import { localDate } from '@/features/plan/itinerary-model';
import { formatPlanDay } from '@/features/plan/format';
import { useTrip, useTripMembers } from '@/features/trips/queries';
import type { Membership } from '@/features/trips/trips-repository';
import type { TaskChange, TripTask } from '../tasks-repository';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import { useTaskWrites, useTasks } from '../queries';
import { sortTasks } from '../tasks-model';

type Filter = 'open' | 'mine' | 'done';

/**
 * The trip's to-do list: what needs doing before and during the trip, who took it and by when.
 * Mock-only (no backend yet): in the real-API build with the flag on, kept in this browser.
 */
export function TasksPage() {
  const { t, i18n } = useTranslation();
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const members = useTripMembers(tripId);
  const tasks = useTasks(tripId);
  const writes = useTaskWrites(tripId);
  const [filter, setFilter] = useState<Filter>('open');
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('');
  const [due, setDue] = useState('');

  if (trip.isError || tasks.isError)
    return (
      <div className="p-6">
        <ErrorState
          error={trip.error ?? tasks.error}
          onRetry={() => void (trip.isError ? trip.refetch() : tasks.refetch())}
        />
      </div>
    );
  if (trip.isPending || tasks.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-3 p-6">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-16 rounded-[18px]" />
        ))}
      </div>
    );

  const me = trip.data.current_membership.id;
  const timeZone = trip.data.timezone;
  const today = localDate(new Date(), timeZone);
  const crew = (members.data ?? []).filter((member) => member.left_at === null);
  const byId = new Map<string, Membership>(crew.map((member) => [member.id, member]));
  const readOnly = Boolean(trip.data.archived_at);
  const all = sortTasks(tasks.data);
  const done = all.filter((task) => task.done).length;
  const shown = all.filter((task) =>
    filter === 'done'
      ? task.done
      : filter === 'mine'
        ? !task.done && task.assignee_member_id === me
        : !task.done,
  );
  const failed = (retry?: () => void) =>
    toast({
      title: t('tasks.failed'),
      tone: 'error',
      action: retry ? retryAction(retry) : undefined,
    });
  const update = (id: string, change: TaskChange) =>
    writes.update.mutate({ id, change }, { onError: () => failed(() => update(id, change)) });

  /** Deletes a task; "Undo" puts it back with the same title, owner, due date and state. */
  function remove(task: TripTask) {
    writes.remove.mutate(task.id, {
      onSuccess: () =>
        toast({
          title: t('tasks.removed', { title: task.title }),
          tone: 'success',
          action: undoAction(() =>
            writes.create.mutate(
              {
                title: task.title,
                assigneeMemberId: task.assignee_member_id,
                dueDate: task.due_date,
              },
              {
                onSuccess: (created) => task.done && update(created.id, { done: true }),
                onError: () => failed(),
              },
            ),
          ),
        }),
      onError: () => failed(() => remove(task)),
    });
  }

  function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    writes.create.mutate(
      { title, assigneeMemberId: assignee || null, dueDate: due || null },
      {
        onSuccess: () => {
          setTitle('');
          setAssignee('');
          setDue('');
          setFilter('open');
        },
        onError: () => failed(),
      },
    );
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1000px] gap-5 p-4 sm:p-6 lg:p-8">
        <header className="flex items-center gap-4">
          <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
            <ListChecks className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[30px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
              {t('tasks.title')}
            </h2>
            <p className="text-[15px] text-muted-foreground">
              {t('tasks.progress', { done, total: all.length })}
            </p>
          </div>
        </header>

        {config.dataMode === 'api' && (
          <p className="flex items-start gap-2 rounded-2xl bg-info-soft px-4 py-3 text-sm text-info">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t('tasks.localOnly')}
          </p>
        )}

        {!readOnly && (
          <form
            onSubmit={add}
            aria-label={t('tasks.add')}
            className="grid items-end gap-3 rounded-[22px] border border-border bg-surface p-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_11rem_15rem_auto]"
          >
            <label className="grid gap-1.5 text-sm font-semibold text-ink">
              {t('tasks.fields.title')}
              <Input
                value={title}
                maxLength={200}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t('tasks.fields.titlePlaceholder')}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-ink">
              {t('tasks.fields.assignee')}
              <select
                value={assignee}
                onChange={(event) => setAssignee(event.target.value)}
                className="min-h-11 rounded-xl border border-input bg-surface px-3 text-sm font-normal"
              >
                <option value="">{t('tasks.nobody')}</option>
                {crew.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.id === me ? t('tasks.you') : (member.display_name ?? '?')}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-1.5 text-sm font-semibold text-ink">
              <span id="task-due-label">{t('tasks.fields.due')}</span>
              <DatePicker
                label={t('tasks.fields.due')}
                aria-describedby="task-due-label"
                value={due}
                onChange={setDue}
                placeholder={t('tasks.noDue')}
              />
            </div>
            <Button type="submit" disabled={!title.trim() || writes.create.isPending}>
              <Plus aria-hidden="true" />
              {t('tasks.add')}
            </Button>
          </form>
        )}

        <div
          role="tablist"
          aria-label={t('tasks.filters.label')}
          className="flex w-fit gap-1 rounded-full border border-border bg-surface p-1"
        >
          {(['open', 'mine', 'done'] as const).map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={filter === item}
              onClick={() => setFilter(item)}
              className={cn(
                'h-9 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-foreground',
                filter === item &&
                  'bg-primary-soft text-primary-soft-foreground hover:text-primary-soft-foreground',
              )}
            >
              {t(`tasks.filters.${item}`)}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <p
            role="status"
            className="rounded-[18px] border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground"
          >
            {t(`tasks.empty.${filter}`)}
          </p>
        ) : (
          <ul aria-label={t('tasks.listLabel')} className="grid gap-2">
            {shown.map((task) => {
              const owner = task.assignee_member_id ? byId.get(task.assignee_member_id) : undefined;
              const late = !task.done && task.due_date !== null && task.due_date < today;
              return (
                <li
                  key={task.id}
                  className="flex flex-wrap items-center gap-3 rounded-[18px] border border-border bg-surface px-4 py-3"
                >
                  <input
                    type="checkbox"
                    checked={task.done}
                    disabled={readOnly}
                    aria-label={t(task.done ? 'tasks.reopen' : 'tasks.complete', {
                      title: task.title,
                    })}
                    onChange={() => update(task.id, { done: !task.done })}
                    className="size-5 shrink-0 accent-primary"
                  />
                  <span className="grid min-w-[12rem] flex-1 gap-0.5">
                    <span
                      className={cn(
                        'text-[15px] font-semibold text-ink',
                        task.done && 'text-muted-foreground line-through',
                      )}
                    >
                      {task.title}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        {owner ? (
                          <Avatar
                            name={owner.display_name ?? '?'}
                            size="sm"
                            className="size-5 text-[8px]"
                          />
                        ) : (
                          <UserRound className="size-3.5" aria-hidden="true" />
                        )}
                        {owner
                          ? owner.id === me
                            ? t('tasks.you')
                            : owner.display_name
                          : t('tasks.nobody')}
                      </span>
                      {task.due_date && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1',
                            late && 'font-bold text-danger',
                          )}
                        >
                          <CalendarClock className="size-3.5" aria-hidden="true" />
                          {late
                            ? t('tasks.late', {
                                date: formatPlanDay(task.due_date, i18n.language),
                              })
                            : t('tasks.due', {
                                date: formatPlanDay(task.due_date, i18n.language),
                              })}
                        </span>
                      )}
                    </span>
                  </span>
                  {/* Wraps under the text on narrow screens, kept to the right. */}
                  <span className="ml-auto flex items-center gap-1">
                    {/* Only an unclaimed task can be taken; someone else's stays theirs. */}
                    {!readOnly && !task.done && task.assignee_member_id === null && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => update(task.id, { assignee_member_id: me })}
                      >
                        {t('tasks.take')}
                      </Button>
                    )}
                    {!readOnly && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t('tasks.remove', { title: task.title })}
                        onClick={() => remove(task)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
