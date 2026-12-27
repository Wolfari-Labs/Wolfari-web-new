import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import { Button } from '@/components/ui/button';
import type { PlannerState } from './use-planner';

/** Above the itinerary: the plan was used (and can be taken back), or its answer never came. */
export function PlannerNotice({ planner }: { planner: PlannerState }) {
  const { t } = useTranslation();
  const { applied, pending, open, task } = planner;
  if (pending && !open)
    return (
      <div
        role="status"
        className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-warning-soft px-4 py-3 text-[15px]"
      >
        <p className="min-w-0 flex-1 basis-60 text-ink">{t('planner.problem.unsure')}</p>
        <Button size="sm" loading={task === 'using'} onClick={() => void planner.use()}>
          {t('planner.problem.retry')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={task === 'using'}
          onClick={() => planner.forget()}
        >
          {t('planner.problem.reload')}
        </Button>
      </div>
    );
  if (!applied || open) return null;
  return (
    <div
      role="status"
      className="mt-4 flex items-center gap-3 rounded-xl bg-primary-soft py-2 pr-2 pl-4 text-[15px] motion-safe:animate-pop-in"
    >
      <BrandIcon name="success" className="size-6" />
      <p className="min-w-0 flex-1 font-semibold text-primary-soft-foreground">
        {applied.count
          ? t('planner.applied.title', { count: applied.count })
          : t('planner.applied.again')}
      </p>
      <Button
        size="sm"
        variant="outline"
        loading={task === 'undoing'}
        onClick={() => void planner.undo()}
      >
        {t('planner.applied.undo')}
      </Button>
      <button
        type="button"
        aria-label={t('planner.applied.dismiss')}
        onClick={planner.dismiss}
        className="grid size-9 shrink-0 place-items-center rounded-full text-primary-soft-foreground hover:bg-surface/60"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
