import { useTranslation } from 'react-i18next';
import { RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { usePlan, usePlanWriteConflict } from '../queries';

/**
 * Shown after a Plan write is refused because someone else saved first (409 VERSION_CONFLICT).
 * The latest Plan is already being read again; the user checks it and redoes their change.
 */
export function PlanConflictNotice({ tripId, className }: { tripId: string; className?: string }) {
  const { t } = useTranslation();
  const { conflicted, dismiss } = usePlanWriteConflict(tripId);
  const plan = usePlan(tripId);
  if (!conflicted) return null;
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-start gap-3 rounded-2xl border border-info/30 bg-info-soft px-4 py-3',
        className,
      )}
    >
      <RefreshCw className="mt-0.5 size-5 shrink-0 text-info" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold text-ink">{t('planTools.conflict.title')}</p>
        <p className="text-muted-foreground">{t('planTools.conflict.body')}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          size="sm"
          variant="outline"
          loading={plan.isFetching}
          onClick={() => void plan.refetch()}
        >
          {t('planTools.conflict.reload')}
        </Button>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('planTools.conflict.dismiss')}
          className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
