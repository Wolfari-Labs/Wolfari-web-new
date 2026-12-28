import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import { Button } from '@/components/ui/button';
import { formatVnd } from '@/lib/format';
import type { People } from '../fund-helpers';
import { handoverMoney } from '../handover-model';
import type { Task, Waiting } from '../todo-model';

/** What the reader has to do now, each with one way to where it is done; then who else is awaited. */
export function TodoBox({
  tasks,
  waiting,
  people,
  holderId,
  ownerId,
  onGo,
}: {
  tasks: Task[];
  waiting: Waiting | null;
  people: People;
  holderId: string;
  ownerId: string | null;
  onGo: (task: Task) => void;
}) {
  const { t, i18n } = useTranslation();
  if (tasks.length === 0 && !waiting) return null;

  const names = (handover: { old_holder_user_id: string; new_holder_user_id: string }) => ({
    from: people.whom(handover.old_holder_user_id),
    to: people.whom(handover.new_holder_user_id),
  });
  const words = (task: Task) => {
    switch (task.kind) {
      case 'accept':
      case 'refresh':
      case 'handOver':
      case 'receive': {
        const { snapshot } = task.handover;
        const values = {
          ...names(task.handover),
          amount: formatVnd(snapshot ? handoverMoney(snapshot).cash : '0', i18n.language),
        };
        return {
          title: t(`fundAdvanced.todo.${task.kind}.title`, values),
          body: t(`fundAdvanced.todo.${task.kind}.body`, values),
          go: t(`fundAdvanced.todo.${task.kind}.go`),
        };
      }
      case 'newCodes':
      case 'review':
        return {
          title: t(`fundAdvanced.todo.${task.kind}.title`),
          body: t(`fundAdvanced.todo.${task.kind}.body`, { total: task.count }),
          go: t(`fundAdvanced.todo.${task.kind}.go`),
        };
      case 'takeBack':
      case 'answerReversal': {
        const { refund } = task;
        const values = {
          amount: formatVnd(refund.amount, i18n.language),
          name: people.whom(refund.member_user_id),
          payer: people.whom(refund.payer_user_id ?? null),
          reason: refund.reversal_reason ?? '',
        };
        return {
          title: t(`fundAdvanced.todo.${task.kind}.title`),
          body: t(`fundAdvanced.todo.${task.kind}.body`, values),
          go: t(`fundAdvanced.todo.${task.kind}.go`),
        };
      }
      case 'closure':
        return {
          title: t('fundAdvanced.todo.closure.title'),
          body: t('fundAdvanced.todo.closure.body'),
          go: t('fundAdvanced.todo.closure.go'),
        };
      default:
        return {
          title: t('fundAdvanced.destinations.prompt.title'),
          before: task.afterHandover && t('fundAdvanced.destinations.prompt.afterHandover'),
          body: t(`fundAdvanced.destinations.prompt.${task.kind}`),
          go: t(`fundAdvanced.destinations.prompt.go.${task.kind}`),
        };
    }
  };
  const waitingFor = (item: Waiting) => {
    if (item.kind === 'handover')
      return t(`fundAdvanced.handover.story.turn.${item.turn}`, names(item.handover));
    if (item.kind === 'closure')
      return t('fundAdvanced.todo.waitClosure', {
        names: item.userIds.map((userId) => people.name(userId)).join(', '),
      });
    return t(`fundAdvanced.todo.waitAccount.${item.state}`, {
      owner: people.whom(ownerId),
      holder: people.whom(holderId),
    });
  };

  return (
    <section
      aria-labelledby="fund-todo"
      className="rounded-[20px] border border-border bg-surface px-4 py-3 text-sm text-foreground sm:px-5"
    >
      <h3 id="fund-todo" className="text-[15px] font-bold text-ink">
        {t(tasks.length > 0 ? 'fundAdvanced.todo.title' : 'fundAdvanced.todo.waitingTitle')}
      </h3>
      {tasks.length > 0 && (
        <ul className="divide-y divide-border">
          {tasks.map((task) => {
            const { title, before, body, go } = { before: false as const, ...words(task) };
            return (
              <li
                key={'refund' in task ? task.kind + task.refund.id : task.kind}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5"
              >
                <BrandIcon name="tasks" className="size-6 shrink-0" />
                <div className="min-w-[12rem] flex-1 [overflow-wrap:anywhere]">
                  <p className="font-semibold text-ink">{title}</p>
                  <p className="text-muted-foreground">
                    {before && <>{before} </>}
                    {body}
                  </p>
                </div>
                <Button size="sm" onClick={() => onGo(task)}>
                  {go}
                  <ArrowRight aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {waiting && (
        <p role="status" className="py-1 text-muted-foreground">
          {waitingFor(waiting)}
        </p>
      )}
    </section>
  );
}
