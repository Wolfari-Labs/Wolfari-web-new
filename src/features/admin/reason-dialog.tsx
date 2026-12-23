import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';

const MIN = 10;
const MAX = 500;

/** Asks why before an operator acts. The reason goes to the audit log, never to the URL. */
export function ReasonDialog({
  title,
  description,
  confirm,
  variant,
  pending,
  done,
  error,
  children,
  onSubmit,
  onClose,
}: {
  title: string;
  description?: string;
  confirm: string;
  variant?: ButtonProps['variant'];
  pending: boolean;
  /** It worked, so the button that opened this may be gone: focus goes to the page instead. */
  done: boolean;
  error: unknown;
  children: ReactNode;
  onSubmit: (reason: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  // Opened from state, without a DialogTrigger, so the way back to the button is kept here.
  const [opener] = useState(() => document.activeElement);
  const [reason, setReason] = useState('');
  const [refused, setRefused] = useState(false);
  const length = [...reason.trim()].length;
  const invalid = length < MIN || length > MAX;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (invalid) return setRefused(true);
    onSubmit(reason.trim());
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent
        title={title}
        description={description}
        closeDisabled={pending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const back = done ? document.getElementById('main') : opener;
          if (back instanceof HTMLElement) back.focus();
        }}
      >
        <form onSubmit={submit} className="grid gap-4" noValidate>
          {children}
          <Field
            label={t('admin.actions.reason')}
            hint={t('admin.actions.reasonHint', { length, max: MAX })}
            error={refused && invalid && t('admin.actions.reasonError')}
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
          {Boolean(error) && (
            <p role="alert" className="text-sm font-medium text-danger">
              {t(errorMessageKey(error))}
            </p>
          )}
          <DialogActions>
            <Button variant="outline" disabled={pending} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant={variant} loading={pending}>
              {confirm}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
