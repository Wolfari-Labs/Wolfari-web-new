import { useTranslation } from 'react-i18next';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import type { AdminUserDetail, UserAction } from './admin-repository';
import { useAccountImpact, useAdminUserAction } from './queries';
import { ReasonDialog } from './reason-dialog';

/** What the lock leaves behind. An unread count is said to be unread, never shown as zero. */
function LockImpact({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const impact = useAccountImpact(userId, true);
  const trips = impact.data?.owned_trips ?? null;
  const funds = impact.data?.held_funds ?? null;
  if (trips === 0 && funds === 0 && !impact.isFetching)
    return <p className="text-sm text-muted-foreground">{t('admin.actions.lock.noImpact')}</p>;
  return (
    <div className="grid gap-1 rounded-md bg-warning-soft px-3.5 py-3 text-sm text-warning">
      {impact.isFetching ? (
        <p role="status">{t('admin.actions.lock.checking')}</p>
      ) : (
        <ul className="font-semibold">
          <li>
            {trips === null
              ? t('admin.actions.lock.tripsUnknown')
              : t('admin.actions.lock.trips', { count: trips })}
          </li>
          <li>
            {funds === null
              ? t('admin.actions.lock.fundsUnknown')
              : t('admin.actions.lock.funds', { count: funds })}
          </li>
        </ul>
      )}
      <p>{t('admin.actions.lock.roles')}</p>
    </div>
  );
}

/** Names the account and the consequence before an account changes. */
export function UserActionDialog({
  user,
  action,
  onClose,
}: {
  user: AdminUserDetail;
  action: UserAction;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const mutation = useAdminUserAction();
  const name = user.full_name;
  return (
    <ReasonDialog
      title={t(`admin.actions.${action}.title`, { name })}
      description={user.email}
      confirm={t(`admin.actions.${action}.confirm`)}
      variant={action === 'unlock' ? 'primary' : 'danger'}
      pending={mutation.isPending}
      done={mutation.isSuccess}
      error={mutation.error}
      onClose={onClose}
      onSubmit={(reason) =>
        mutation.mutate(
          { user, action, reason },
          {
            onSuccess: () => {
              toast({ title: t(`admin.actions.${action}.done`, { name }), tone: 'success' });
              onClose();
            },
            onError: (error) => {
              // Someone changed the account meanwhile: show its new state and ask again from there.
              if (!isApiError(error) || error.status !== 409) return;
              toast({ title: t('admin.actions.conflict'), tone: 'error' });
              onClose();
            },
          },
        )
      }
    >
      <p className="text-sm">{t(`admin.actions.${action}.effect`)}</p>
      {action === 'lock' && <LockImpact userId={user.id} />}
    </ReasonDialog>
  );
}
