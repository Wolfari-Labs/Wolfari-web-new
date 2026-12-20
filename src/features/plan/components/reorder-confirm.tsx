import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { localTime } from '../itinerary-model';
import { useSaveCheck } from '../dss/save-check';
import type { Activity } from '../plan-repository';

/**
 * Asks before a move that makes the server clear times: a day keeps its start times in order, so
 * an activity moved after a later start loses its time (it stays on the same day).
 */
export function ReorderConfirm({
  cleared,
  timeZone,
  pending,
  onConfirm,
  onCancel,
}: {
  /** The activities that would lose their times; the dialog is open while there are any. */
  cleared: Activity[];
  timeZone: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const review = useSaveCheck();
  return (
    <Dialog open={cleared.length > 0} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent
        title={t('planTools.move.confirmTitle')}
        description={t('planTools.move.confirmBody', { count: cleared.length })}

        badge={{ icon: 'clock', tone: 'warning' }}
      >
        {review && (
          <p className="mb-3 text-sm">
            {i18n.language.startsWith('en')
              ? 'DSS cannot check a move that clears saved times.'
              : 'DSS chưa kiểm tra được thao tác làm mất giờ đã đặt.'}
          </p>
        )}
        <ul className="mb-5 grid gap-1.5 text-sm">
          {cleared.map((activity) => (
            <li key={activity.id} className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-xs font-bold text-muted-foreground tabular-nums">
                {activity.starts_at ? localTime(activity.starts_at, timeZone) : ''}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                {activity.title}
              </span>
            </li>
          ))}
        </ul>
        <DialogActions>
          <Button variant="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button loading={pending} onClick={onConfirm}>
            {t('planTools.move.confirm')}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
