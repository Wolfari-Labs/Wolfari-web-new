import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { usePlan, usePlanWriteConflict } from '../queries';

/**
 * Shown after a Plan write is refused because someone else saved first (409 VERSION_CONFLICT).
 * The latest Plan is already being read again; the user checks it and redoes their change.
 */
export function PlanConflictNotice({ tripId }: { tripId: string; className?: string }) {
  const { t } = useTranslation();
  const { conflicted, dismiss } = usePlanWriteConflict(tripId);
  const plan = usePlan(tripId);
  return (
    <Dialog open={conflicted} onOpenChange={(open) => !open && dismiss()}>
      <DialogContent
        role="alertdialog"
        title={t('planTools.conflict.title')}
        description={t('planTools.conflict.body')}
        badge={{ icon: 'sync', tone: 'info' }}
      >
        <DialogActions>
          <Button loading={plan.isFetching} onClick={() => void plan.refetch().then(dismiss)}>
            {t('planTools.conflict.reload')}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
