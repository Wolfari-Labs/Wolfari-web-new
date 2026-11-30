import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { newIdempotencyKey } from '@/lib/api/client';
import { useCreateTrip } from '../queries';

type Errors = {
  name?: string;
  startDate?: string;
  endDate?: string;
  budget?: string;
  form?: string;
};

export function CreateTripDialog({
  trigger,
  defaultOpen = false,
  initialName = '',
  onClosed,
}: {
  trigger: ReactNode;
  /** Open immediately, e.g. for a trip idea typed on the landing page. */
  defaultOpen?: boolean;
  initialName?: string;
  onClosed?: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateTrip();
  const [open, setOpen] = useState(defaultOpen);
  const [name, setName] = useState(initialName.slice(0, 200));
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [budget, setBudget] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  // One key per draft: a retry after a network error must not create a second trip.
  const requestId = useRef(newIdempotencyKey());

  function reset() {
    setName('');
    setStartDate('');
    setEndDate('');
    setBudget('');
    setDescription('');
    setErrors({});
    requestId.current = newIdempotencyKey();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {};
    if (!name.trim()) found.name = t('validation.required', { field: t('trips.form.name') });
    if (!startDate)
      found.startDate = t('validation.required', { field: t('trips.form.startDate') });
    if (!endDate) found.endDate = t('validation.required', { field: t('trips.form.endDate') });
    else if (startDate && endDate < startDate) found.endDate = t('validation.endAfterStart');
    const digits = budget.replace(/\D/g, '');
    if (budget && !/^[1-9]\d{0,11}$/.test(digits)) found.budget = t('auth.errors.invalidInput');
    setErrors(found);
    if (Object.keys(found).length) return;
    try {
      const trip = await create.mutateAsync({
        name,
        startDate,
        endDate,
        description,
        requestId: requestId.current,
        ...(digits ? { budgetAmount: digits } : {}),
      });
      toast({ title: t('trips.form.created', { name: trip.name }), tone: 'success' });
      setOpen(false);
      reset();
      navigate(`/app/trips/${trip.id}`);
    } catch (error) {
      setErrors({ form: t(errorMessageKey(error)) });
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next && !create.isPending) reset();
        if (!next) onClosed?.();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={t('trips.form.title')} description={t('trips.form.description')}>
        <form noValidate onSubmit={submit} className="grid gap-4">
          {errors.form && (
            <p
              role="alert"
              className="rounded-md bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger"
            >
              {errors.form}
            </p>
          )}
          <Field label={t('trips.form.name')} error={errors.name}>
            {(control) => (
              <Input
                {...control}
                maxLength={200}
                placeholder={t('trips.form.namePlaceholder')}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('trips.form.startDate')} error={errors.startDate}>
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                />
              )}
            </Field>
            <Field label={t('trips.form.endDate')} error={errors.endDate}>
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  min={startDate || undefined}
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                />
              )}
            </Field>
          </div>
          <Field label={t('trips.form.budget')} error={errors.budget}>
            {(control) => (
              <Input
                {...control}
                inputMode="numeric"
                placeholder="15.000.000"
                value={budget}
                onChange={(event) => setBudget(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('trips.form.notes')}>
            {(control) => (
              <Textarea
                {...control}
                rows={3}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            )}
          </Field>
          <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={create.isPending}>
              {t('trips.form.submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
