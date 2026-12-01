import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  ImagePlus,
  PencilLine,
  Trash2,
  type LucideIcon,
  Image as ImageIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { localDate } from '@/features/plan/itinerary-model';
import { cn } from '@/lib/utils';
import { useTripSettings } from '../queries';
import type { Trip, TripChange } from '../trips-repository';
import { Cover as CoverImage } from './trip-card';
import { TripOverlapNotice } from './trip-overlap-notice';

type Section = 'details' | 'cover';
const SECTIONS: { id: Section; icon: LucideIcon }[] = [
  { id: 'details', icon: PencilLine },
  { id: 'cover', icon: ImageIcon },
];
const MAX_COVER = 5 * 1024 * 1024;

/** A readable reason for a rejected trip change; moved dates get their own explanation. */
function settingsError(error: unknown) {
  if (
    isApiError(error, 'STATE_CONFLICT') &&
    (error.details as { reason?: string } | null)?.reason === 'TRIP_RANGE_CONFLICT'
  )
    return 'workspace.settings.rangeConflict' as const;
  if (isApiError(error, 'VERSION_CONFLICT')) return 'workspace.settings.conflict' as const;
  return errorMessageKey(error);
}

function Details({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const { t } = useTranslation();
  const { update } = useTripSettings(trip.id);
  const firstDay = localDate(trip.start_at, trip.timezone);
  const lastDay = localDate(new Date(Date.parse(trip.end_at) - 1), trip.timezone);
  const [name, setName] = useState(trip.name);
  const [description, setDescription] = useState(trip.description ?? '');
  const [start, setStart] = useState(firstDay);
  const [end, setEnd] = useState(lastDay);
  const [budget, setBudget] = useState(trip.budget_amount ?? '');
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError(t('validation.required', { field: t('trips.form.name') }));
    if (end < start) return setError(t('validation.endAfterStart'));
    const change: TripChange = {};
    if (name.trim() !== trip.name) change.name = name;
    if ((description.trim() || null) !== trip.description) change.description = description;
    if (start !== firstDay || end !== lastDay) {
      change.startDate = start;
      change.endDate = end;
    }
    const money = budget.replace(/\D/g, '').replace(/^0+/, '');
    if ((money || null) !== trip.budget_amount) change.budgetAmount = money || null;
    if (Object.keys(change).length === 0) return onDone();
    setError(null);
    update.mutate(
      { trip, change },
      {
        onSuccess: () => {
          toast({ title: t('workspace.settings.saved'), tone: 'success' });
          onDone();
        },
        onError: (failure) => setError(t(settingsError(failure))),
      },
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <Field label={t('trips.form.name')}>
        {(control) => (
          <Input
            {...control}
            value={name}
            maxLength={200}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-start">
        <Field label={t('trips.form.startDate')}>
          {(control) => (
            <DatePicker
              {...control}
              label={t('trips.form.startDate')}
              value={start}
              rangeEnd={end}
              onChange={(day) => {
                setStart(day);
                if (day && end && end < day) setEnd('');
              }}
            />
          )}
        </Field>
        <ArrowRight
          className="hidden size-5 text-muted-foreground sm:mt-10 sm:block"
          aria-hidden="true"
        />
        <Field label={t('trips.form.endDate')}>
          {(control) => (
            <DatePicker
              {...control}
              label={t('trips.form.endDate')}
              value={end}
              min={start || undefined}
              rangeStart={start}
              onChange={setEnd}
            />
          )}
        </Field>
      </div>
      {(start !== firstDay || end !== lastDay) && (
        <TripOverlapNotice startDate={start} endDate={end} excludeId={trip.id} />
      )}
      <Field label={t('trips.form.budget')}>
        {(control) => (
          <Input
            {...control}
            inputMode="numeric"
            value={budget}
            onChange={(event) => setBudget(event.target.value.replace(/\D/g, '').slice(0, 12))}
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
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={update.isPending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}

function Cover({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const { cover } = useTripSettings(trip.id);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  function pick(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type))
      return setError(t('workspace.settings.coverType'));
    if (file.size > MAX_COVER) return setError(t('workspace.settings.coverSize'));
    setError(null);
    cover.mutate(file, {
      onSuccess: () => toast({ title: t('workspace.settings.coverSaved'), tone: 'success' }),
      onError: (failure) => setError(t(errorMessageKey(failure))),
    });
  }

  return (
    <div className="grid gap-4">
      <div className="relative aspect-[16/9] overflow-hidden rounded-2xl bg-surface-muted">
        <CoverImage trip={trip} large className="size-full object-cover" />
        {!trip.cover_image_available && (
          <span className="absolute bottom-3 left-3 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white">
            {t('workspace.settings.coverDefault')}
          </span>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{t('workspace.settings.coverHint')}</p>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png"
        className="sr-only"
        tabIndex={-1}
        aria-label={t('workspace.settings.coverPick')}
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {trip.cover_image_available && (
          <Button
            variant="outline"
            disabled={cover.isPending}
            onClick={() =>
              cover.mutate(null, {
                onSuccess: () => toast({ title: t('workspace.settings.coverRemoved') }),
                onError: (failure) => setError(t(errorMessageKey(failure))),
              })
            }
          >
            <Trash2 aria-hidden="true" />
            {t('workspace.settings.coverRemove')}
          </Button>
        )}
        <Button loading={cover.isPending} onClick={() => input.current?.click()}>
          <ImagePlus aria-hidden="true" />
          {t('workspace.settings.coverPick')}
        </Button>
      </div>
    </div>
  );
}

/** Trip settings in a dialog: rarely used, so it opens over the page instead of taking a tab. */
export function TripSettingsDialog({
  trip,
  open,
  onOpenChange,
}: {
  trip: Trip;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [section, setSection] = useState<Section>('details');
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setSection('details');
      }}
    >
      <DialogContent
        title={t('workspace.settings.title')}
        description={trip.name}
        className="sm:w-[min(94vw,46rem)]"
      >
        <div className="grid gap-5 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <div
            role="tablist"
            aria-label={t('workspace.settings.title')}
            className="flex gap-1 sm:flex-col"
          >
            {SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={section === item.id}
                onClick={() => setSection(item.id)}
                className={cn(
                  'flex h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:bg-surface-muted hover:text-foreground',
                  section === item.id && 'bg-ink text-surface hover:bg-ink hover:text-surface',
                )}
              >
                <item.icon className="size-4" aria-hidden="true" />
                {t(`workspace.settings.sections.${item.id}`)}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={t(`workspace.settings.sections.${section}`)}>
            {section === 'details' ? (
              <Details trip={trip} onDone={() => onOpenChange(false)} />
            ) : (
              <Cover trip={trip} />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
