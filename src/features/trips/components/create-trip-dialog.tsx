import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ImagePlus, MapPin, Plus, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { useSession } from '@/features/auth/session';
import { newIdempotencyKey } from '@/lib/api/client';
import { useTripFollowUps, type FollowUpResult } from '../create-trip-followups';
import { useCreateTrip } from '../queries';
import { TripOverlapNotice } from './trip-overlap-notice';

type Errors = {
  name?: string;
  startDate?: string;
  endDate?: string;
  budget?: string;
  cover?: string;
  form?: string;
};

const MAX_COVER = 5 * 1024 * 1024;
const MAX_DESTINATIONS = 5;
const MAX_INVITES = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Whole days from the first to the last date, both included; null until both are valid. */
function dayCount(start: string, end: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start)
    return null;
  return Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
}

/** Removable pills for destinations and invited emails. */
function Chips({
  items,
  icon: Icon,
  onRemove,
  removeLabel,
}: {
  items: string[];
  icon: typeof MapPin;
  onRemove: (item: string) => void;
  removeLabel: (item: string) => string;
}) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          key={item}
          className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary-soft py-1 pr-1 pl-2.5 text-sm font-semibold text-primary-soft-foreground"
        >
          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{item}</span>
          <button
            type="button"
            onClick={() => onRemove(item)}
            aria-label={removeLabel(item)}
            className="grid size-6 shrink-0 place-items-center rounded-full hover:bg-primary/15"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function CreateTripDialog({
  trigger,
  defaultOpen = false,
  initialName = '',
  initialStartDate = '',
  initialEndDate = '',
  onClosed,
}: {
  /** Omit when the dialog is opened from elsewhere (with `defaultOpen`). */
  trigger?: ReactNode;
  /** Open immediately, e.g. for a trip idea typed on the landing page. */
  defaultOpen?: boolean;
  initialName?: string;
  /** Dates picked beforehand, e.g. a range chosen on the trip calendar (YYYY-MM-DD). */
  initialStartDate?: string;
  initialEndDate?: string;
  onClosed?: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { profile } = useSession();
  const create = useCreateTrip();
  const followUps = useTripFollowUps();
  const [open, setOpen] = useState(defaultOpen);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(initialName.slice(0, 200));
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [budget, setBudget] = useState('');
  const [description, setDescription] = useState('');
  const [destination, setDestination] = useState('');
  const [destinations, setDestinations] = useState<string[]>([]);
  const [cover, setCover] = useState<File | null>(null);
  const [email, setEmail] = useState('');
  const [emails, setEmails] = useState<string[]>([]);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  // One key per draft: a retry after a network error must not create a second trip.
  const requestId = useRef(newIdempotencyKey());
  const coverInput = useRef<HTMLInputElement>(null);
  const coverUrl = useMemo(() => (cover ? URL.createObjectURL(cover) : null), [cover]);
  useEffect(
    () => () => {
      if (coverUrl) URL.revokeObjectURL(coverUrl);
    },
    [coverUrl],
  );
  const days = dayCount(startDate, endDate);

  function reset() {
    setName('');
    setStartDate('');
    setEndDate('');
    setBudget('');
    setDescription('');
    setDestination('');
    setDestinations([]);
    setCover(null);
    setEmail('');
    setEmails([]);
    setEmailError(null);
    setErrors({});
    requestId.current = newIdempotencyKey();
  }

  function changeOpen(next: boolean) {
    if (!next && busy) return;
    setOpen(next);
    if (!next && !create.isPending) reset();
    if (!next) onClosed?.();
  }

  function addDestination() {
    const value = destination.trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!value) return;
    if (
      destinations.length < MAX_DESTINATIONS &&
      !destinations.some((item) => item.toLowerCase() === value.toLowerCase())
    )
      setDestinations([...destinations, value]);
    setDestination('');
  }

  function addEmail() {
    const value = email.trim().toLowerCase();
    if (!value) return;
    if (!EMAIL.test(value)) return setEmailError(t('trips.form.inviteInvalid'));
    if (value === profile?.email.toLowerCase()) return setEmailError(t('trips.form.inviteSelf'));
    if (!emails.includes(value) && emails.length < MAX_INVITES) setEmails([...emails, value]);
    setEmail('');
    setEmailError(null);
  }

  /** Enter adds a pill instead of submitting the whole form. */
  const onEnter = (add: () => void) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    add();
  };

  function pickCover(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > MAX_COVER) {
      setErrors((current) => ({ ...current, cover: t('trips.form.coverInvalid') }));
      return;
    }
    setErrors(({ cover: _drop, ...rest }) => rest);
    setCover(file);
  }

  function reportFollowUps(result: FollowUpResult) {
    const problems = [
      result.coverFailed && t('trips.form.partialCover'),
      result.invitesFailed.length > 0 &&
        t('trips.form.partialInvites', { emails: result.invitesFailed.join(', ') }),
      result.placesFailed.length > 0 &&
        t('trips.form.partialPlaces', { names: result.placesFailed.join(', ') }),
    ].filter((item): item is string => Boolean(item));
    if (problems.length)
      toast({
        title: t('trips.form.partial'),
        description: problems.join('; ') + '.',
        tone: 'info',
      });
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
    // A destination or email still typed in its box counts too.
    const places = destination.trim() ? [...destinations, destination.trim()] : destinations;
    const invites =
      email.trim() && EMAIL.test(email.trim()) ? [...emails, email.trim().toLowerCase()] : emails;
    setBusy(true);
    try {
      const trip = await create.mutateAsync({
        name,
        startDate,
        endDate,
        description,
        requestId: requestId.current,
        ...(digits ? { budgetAmount: digits } : {}),
      });
      const result = await followUps(trip, { cover, emails: invites, destinations: places });
      toast({ title: t('trips.form.created', { name: trip.name }), tone: 'success' });
      reportFollowUps(result);
      setBusy(false);
      setOpen(false);
      reset();
      onClosed?.();
      navigate(`/app/trips/${trip.id}`);
    } catch (error) {
      setBusy(false);
      setErrors({ form: t(errorMessageKey(error)) });
    }
  }

  const coverPanel = (
    <div className="grid gap-2">
      <span className="text-sm font-semibold">{t('trips.form.cover')}</span>
      {coverUrl ? (
        <div className="relative overflow-hidden rounded-2xl">
          <img src={coverUrl} alt="" className="aspect-[4/3] w-full object-cover" />
          <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1.5 bg-gradient-to-t from-black/50 to-transparent p-3 pt-10">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => coverInput.current?.click()}
            >
              {t('trips.form.coverChange')}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setCover(null)}>
              {t('trips.form.coverRemove')}
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => coverInput.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            pickCover(event.dataTransfer.files[0]);
          }}
          className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-surface px-6 text-center text-sm font-semibold text-muted-foreground transition-colors hover:border-primary hover:text-primary"
        >
          <span className="grid size-12 place-items-center rounded-full bg-primary-soft text-primary">
            <ImagePlus className="size-6" aria-hidden="true" />
          </span>
          {t('trips.form.coverPick')}
        </button>
      )}
      <input
        ref={coverInput}
        type="file"
        accept="image/jpeg,image/png"
        className="sr-only"
        tabIndex={-1}
        aria-label={t('trips.form.cover')}
        onChange={(event) => {
          pickCover(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {errors.cover && <p className="text-sm font-medium text-danger">{errors.cover}</p>}
    </div>
  );

  const invitePanel = (
    <section aria-labelledby="create-trip-invite" className="grid content-start gap-3">
      <h3 id="create-trip-invite" className="flex items-center gap-2 text-sm font-semibold">
        <UserPlus className="size-4 text-muted-foreground" aria-hidden="true" />
        {t('trips.form.inviteTitle')}
      </h3>
      <div className="flex gap-2">
        <Input
          type="email"
          value={email}
          aria-label={t('trips.form.inviteEmail')}
          aria-invalid={emailError ? true : undefined}
          placeholder="ban@email.com"
          disabled={emails.length >= MAX_INVITES}
          onChange={(event) => {
            setEmail(event.target.value);
            setEmailError(null);
          }}
          onKeyDown={onEnter(addEmail)}
          className="min-w-0 flex-1 bg-surface"
        />
        <Button
          type="button"
          variant="outline"
          className="shrink-0"
          disabled={!email.trim()}
          onClick={addEmail}
        >
          {t('trips.form.inviteAdd')}
        </Button>
      </div>
      {emailError && <p className="text-sm font-medium text-danger">{emailError}</p>}
      {emails.length ? (
        <Chips
          items={emails}
          icon={UserPlus}
          onRemove={(item) => setEmails(emails.filter((entry) => entry !== item))}
          removeLabel={(item) => t('trips.form.removeChip', { name: item })}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{t('trips.form.inviteEmpty')}</p>
      )}
      <p className="text-xs text-muted-foreground">{t('trips.form.inviteHint')}</p>
    </section>
  );

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        title={t('trips.form.title')}
        description={t('trips.form.description')}
        className="sm:w-[min(94vw,64rem)] lg:p-9"
      >
        <form noValidate onSubmit={submit}>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-8">
            <div className="grid min-w-0 content-start gap-5">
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
                    className="h-12 text-base font-semibold"
                  />
                )}
              </Field>

              <Field
                label={t('trips.form.destinations')}
                hint={
                  destinations.length >= MAX_DESTINATIONS
                    ? t('trips.form.destinationsFull', { count: MAX_DESTINATIONS })
                    : t('trips.form.destinationsHint')
                }
              >
                {(control) => (
                  <div className="grid gap-2">
                    <div className="flex gap-2">
                      <div className="relative min-w-0 flex-1">
                        <MapPin
                          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <Input
                          {...control}
                          value={destination}
                          maxLength={120}
                          disabled={destinations.length >= MAX_DESTINATIONS}
                          placeholder={t('trips.form.destinationsPlaceholder')}
                          onChange={(event) => setDestination(event.target.value)}
                          onKeyDown={onEnter(addDestination)}
                          className="pl-10"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        className="shrink-0"
                        disabled={!destination.trim()}
                        onClick={addDestination}
                        aria-label={t('trips.form.addDestination')}
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </div>
                    <Chips
                      items={destinations}
                      icon={MapPin}
                      onRemove={(item) =>
                        setDestinations(destinations.filter((entry) => entry !== item))
                      }
                      removeLabel={(item) => t('trips.form.removeChip', { name: item })}
                    />
                  </div>
                )}
              </Field>

              <div className="grid gap-2">
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-start">
                  <Field label={t('trips.form.startDate')} error={errors.startDate}>
                    {(control) => (
                      <DatePicker
                        {...control}
                        label={t('trips.form.startDate')}
                        value={startDate}
                        rangeEnd={endDate}
                        onChange={(day) => {
                          setStartDate(day);
                          // A start after the end leaves the end to be picked again.
                          if (day && endDate && endDate < day) setEndDate('');
                        }}
                      />
                    )}
                  </Field>
                  <ArrowRight
                    className="hidden size-5 text-muted-foreground sm:mt-10 sm:block"
                    aria-hidden="true"
                  />
                  <Field label={t('trips.form.endDate')} error={errors.endDate}>
                    {(control) => (
                      <DatePicker
                        {...control}
                        label={t('trips.form.endDate')}
                        value={endDate}
                        min={startDate || undefined}
                        rangeStart={startDate}
                        onChange={setEndDate}
                      />
                    )}
                  </Field>
                </div>
                {days !== null && (
                  <p className="text-sm font-semibold text-muted-foreground">
                    {t('trips.form.days', { count: days })}
                  </p>
                )}
                <TripOverlapNotice startDate={startDate} endDate={endDate} />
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
                    rows={4}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                )}
              </Field>
            </div>

            <aside className="grid min-w-0 content-start gap-6 rounded-2xl bg-surface-muted p-5">
              {coverPanel}
              {invitePanel}
            </aside>
          </div>

          <div className="mt-7 flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-end">
            <Button variant="ghost" disabled={busy} onClick={() => changeOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={busy}>
              {t('trips.form.submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
