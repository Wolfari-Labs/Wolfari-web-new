import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSaveCheck } from '../dss/save-check';
import { Trash2 } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import type { Workflow } from '@/features/dresscode/dresscode-types';
import type { Activity, Plan } from '../plan-repository';
import { activityDate, localDate, localTime } from '../itinerary-model';
import { isVersionConflict, useDeleteActivity } from '../queries';

export function DeleteActivityDialog({
  activity,
  version,
  plan,
  workflow,
  checkingOutfits,
  outfitsUnavailable,
  timeZone,
  onClose,
}: {
  activity: Activity;
  version: number;
  plan: Plan;
  workflow: Workflow | null | undefined;
  checkingOutfits: boolean;
  outfitsUnavailable: boolean;
  timeZone: string;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const review = useSaveCheck();
  const remove = useDeleteActivity(plan.trip_id);
  const sending = useRef(false);
  const changed = version !== plan.plan_version || !plan.permissions.can_edit;
  const day = activityDate(activity, timeZone);
  const place = plan.selected_locations.find((item) => item.id === activity.selected_location_id);
  // Typed proposals are kept separately from the legacy Plan dress codes. A
  // day, session or whole-trip decision may apply here but survives this delete.
  const outfits = new Set(
    plan.dress_codes
      .filter((item) => item.scope_type === 'ACTIVITY' && item.activity_id === activity.id)
      .map((item) => item.label),
  );
  const active = new Set(
    workflow?.decisions.filter((item) => item.active).map((item) => item.proposal_id),
  );
  for (const proposal of workflow?.proposals ?? []) {
    if (proposal.scope_type !== 'ACTIVITY' || proposal.target_id !== activity.id) continue;
    if (
      proposal.status === 'CANCELLED' ||
      (proposal.status === 'CONFIRMED' && !active.has(proposal.id))
    )
      continue;
    outfits.add(proposal.title);
  }
  const until = activity.ends_at ? localDate(activity.ends_at, timeZone) : null;
  function confirm() {
    if (changed || checkingOutfits || sending.current) return;
    sending.current = true;
    remove.mutate(
      { id: activity.id, version },
      {
        onError: (error) => {
          if (!isVersionConflict(error)) toast({ title: t(errorMessageKey(error)), tone: 'error' });
        },
        onSettled: onClose,
      },
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !sending.current) onClose();
      }}
    >
      <DialogContent
        role="alertdialog"
        title={t('planSafety.deleteTitle', { title: activity.title })}
        description={t('planSafety.deleteBody')}
        icon={Trash2}
        closeDisabled={remove.isPending}
      >
        <div className="mb-5 grid gap-2 text-sm break-words">
          <p>
            {day ?? t('itinerary.days.unscheduled')}{' '}
            {activity.starts_at && localTime(activity.starts_at, timeZone)}
            {activity.ends_at &&
              ` – ${until !== day ? until + ' ' : ''}${localTime(activity.ends_at, timeZone)}`}
          </p>
          {place && <p>{place.name}</p>}
          {review && (
            <p>
              {i18n.language.startsWith('en')
                ? 'DSS cannot check a deletion before saving.'
                : 'DSS chưa kiểm tra được việc xóa hoạt động trước khi lưu.'}
            </p>
          )}
          {outfits.size > 0 && (
            <p>
              {t('planSafety.deleteOutfits', {
                items: [...outfits].join(', '),
              })}
            </p>
          )}
          {checkingOutfits && !remove.isPending && <p role="status">{t('common.loading')}</p>}
          {outfitsUnavailable && !checkingOutfits && (
            <p role="alert">{t('planSafety.outfitsUnavailable')}</p>
          )}
          {changed && !remove.isPending && <p role="alert">{t('planSafety.changed')}</p>}
        </div>
        <DialogActions>
          <Button variant="ghost" onClick={onClose} disabled={remove.isPending}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={confirm}
            disabled={changed || checkingOutfits}
            loading={remove.isPending}
          >
            {t('planSafety.deleteConfirm')}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
