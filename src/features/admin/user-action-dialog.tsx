import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import type { AdminUserDetail, UserAction } from './admin-repository';
import { useAdminUserAction } from './queries';

const MIN = 10;
const MAX = 500;

/** Names the account and the consequence, and asks why. The reason goes to the audit log. */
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
  // Opened from state, without a DialogTrigger, so the way back to the button is kept here.
  const [opener] = useState(() => document.activeElement);
  const [reason, setReason] = useState('');
  const [tooShort, setTooShort] = useState(false);
  const length = [...reason.trim()].length;
  const name = user.full_name;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (length < MIN || length > MAX) return setTooShort(true);
    mutation.mutate(
      { user, action, reason: reason.trim() },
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
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent
        title={t(`admin.actions.${action}.title`, { name })}
        description={user.email}
        closeDisabled={mutation.isPending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // After a change the button that opened this is replaced by another one.
          const back = mutation.isSuccess ? document.getElementById('main') : opener;
          if (back instanceof HTMLElement) back.focus();
        }}
      >
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <p className="text-sm">{t(`admin.actions.${action}.effect`)}</p>
          {action === 'lock' && (
            <p className="rounded-md bg-warning-soft px-3.5 py-3 text-sm text-warning">
              {t('admin.actions.lock.roles')}
            </p>
          )}
          <Field
            label={t('admin.actions.reason')}
            hint={t('admin.actions.reasonHint', { length, max: MAX })}
            error={tooShort && (length < MIN || length > MAX) && t('admin.actions.reasonError')}
          >
            {(control) => (
              <Textarea
                {...control}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </Field>
          {mutation.isError && (
            <p role="alert" className="text-sm font-medium text-danger">
              {t(errorMessageKey(mutation.error))}
            </p>
          )}
          <DialogActions>
            <Button variant="outline" disabled={mutation.isPending} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant={action === 'unlock' ? 'primary' : 'danger'}
              loading={mutation.isPending}
            >
              {t(`admin.actions.${action}.confirm`)}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
