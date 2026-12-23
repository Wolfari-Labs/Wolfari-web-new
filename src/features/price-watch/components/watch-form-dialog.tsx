import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight } from 'lucide-react';
import { Info } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toaster';
import { newIdempotencyKey } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { localDate } from '@/features/plan/itinerary-model';
import { formatMomentLong } from '../format';
import {
  draftFromWatch,
  emptyDraft,
  outcomeUnknown,
  passengerLimits,
  patchFrom,
  routeOf,
  stopInstant,
  toWrite,
  validateDraft,
  watchErrorKey,
  type DraftErrors,
  type WatchDraft,
} from '../price-watch-model';
import {
  CABIN_CLASSES,
  JOURNEY_TYPES,
  type Capabilities,
  type PriceWatch,
} from '../price-watch-repository';
import { useCreateWatch, useUpdateWatch } from '../queries';

/** Whole VND typed with separators ("1.250.000") to digits ("1250000"). */
const digits = (value: string) => value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
const today = (zone?: string) => localDate(new Date().toISOString(), zone ?? 'UTC');
const choice =
  'flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-border px-3 py-2 text-center text-sm font-semibold has-checked:border-primary has-checked:bg-primary-soft/60 has-checked:text-primary-soft-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/30 has-disabled:cursor-not-allowed has-disabled:border-dashed has-disabled:text-muted-foreground has-disabled:opacity-70';

/** One line saying what the source compares, e.g. "… so sánh vé một chiều, Phổ thông, 1 người lớn." */
function useCompares(capabilities: Capabilities) {
  const { t } = useTranslation();
  const journeys = capabilities.journey_types;
  const what = [
    journeys.length === 2
      ? t('priceWatch.form.what.both')
      : journeys[0] === 'ROUND_TRIP'
        ? t('priceWatch.form.what.roundTrip')
        : t('priceWatch.form.what.oneWay'),
    capabilities.cabin_classes.length === CABIN_CLASSES.length
      ? t('priceWatch.form.what.allCabins')
      : capabilities.cabin_classes.map((cabin) => t(`priceWatch.cabin.${cabin}`)).join(', '),
    capabilities.max_passengers <= 1
      ? t('priceWatch.form.what.oneAdult')
      : t('priceWatch.form.what.upTo', { count: capabilities.max_passengers }),
  ].join(', ');
  return t('priceWatch.form.compares', {
    source: t(`priceWatch.providers.${capabilities.provider}`),
    what,
  });
}

function Choices<T extends string>({
  legend,
  name,
  options,
  value,
  allowed,
  label,
  onChange,
  error,
  reasonId,
}: {
  legend: string;
  name: string;
  options: T[];
  value: T;
  allowed: (option: T) => boolean;
  label: (option: T) => string;
  onChange: (option: T) => void;
  error?: string;
  reasonId: string;
}) {
  const { t } = useTranslation();
  const ownReason = useId();
  const errorId = useId();
  const blocked = options.some((option) => !allowed(option));
  return (
    <fieldset className="grid gap-1.5" aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 text-sm font-semibold">{legend}</legend>
      <div
        className={cn(
          'grid gap-2',
          options.length > 2 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2',
        )}
      >
        {options.map((option) => (
          <label key={option} className={choice}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              disabled={!allowed(option)}
              aria-describedby={allowed(option) ? undefined : `${ownReason} ${reasonId}`}
              aria-invalid={error && value === option ? true : undefined}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            {label(option)}
          </label>
        ))}
      </div>
      {blocked && (
        <p id={ownReason} className="text-xs text-muted-foreground">
          {t('priceWatch.form.unsupportedHint')}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function MoneyInput({
  value,
  onChange,
  ...control
}: {
  value: string;
  onChange: (digits: string) => void;
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const { i18n } = useTranslation();
  return (
    <div className="relative">
      <Input
        {...control}
        inputMode="numeric"
        autoComplete="off"
        value={
          value ? BigInt(value).toLocaleString(i18n.language === 'en' ? 'en-GB' : 'vi-VN') : ''
        }
        onChange={(event) => onChange(digits(event.target.value).slice(0, 19))}
        className="pr-10 text-lg font-bold tabular-nums"
      />
      <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 font-bold text-muted-foreground">
        ₫
      </span>
    </div>
  );
}

function WatchForm({
  tripId,
  timeZone,
  capabilities,
  watch,
  pendingRef,
  onDone,
}: {
  tripId: string;
  timeZone: string;
  capabilities: Capabilities;
  watch: PriceWatch | null;
  pendingRef: RefObject<PendingCreate | null>;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<WatchDraft>(() =>
    watch ? draftFromWatch(watch) : emptyDraft(capabilities),
  );
  const [errors, setErrors] = useState<DraftErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const create = useCreateWatch(tripId);
  const update = useUpdateWatch(tripId);
  const busy = create.isPending || update.isPending;
  const compares = useCompares(capabilities);
  const comparesId = useId();
  const iataId = useId();
  const airportList = useId();
  const airportZone = (origin: string) =>
    capabilities.airports?.find((item) => item.code === origin)?.timezone;
  const passengersId = useId();
  const limits = passengerLimits(capabilities);
  const set = <K extends keyof WatchDraft>(key: K, value: WatchDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const message = (key: keyof DraftErrors) => {
    const found = errors[key];
    return found ? t(found) : undefined;
  };
  const code = (value: string) =>
    value
      .replace(/[^a-z]/gi, '')
      .toUpperCase()
      .slice(0, 3);
  const local =
    /^\d{4}-\d{2}-\d{2}$/.test(draft.departureDate) && /^\d{2}:\d{2}$/.test(draft.stopTime)
      ? formatMomentLong(stopInstant(draft), timeZone, i18n.language)
      : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = validateDraft(draft, capabilities);
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    const failed = (error: unknown) => setFailure(t(watchErrorKey(error)));
    if (watch) {
      const patch = patchFrom(watch, draft);
      if (Object.keys(patch).length === 0) {
        toast({ title: t('priceWatch.form.unchanged'), tone: 'info' });
        onDone();
        return;
      }
      update.mutate(
        { watch, patch },
        {
          onSuccess: () => {
            toast({ title: t('priceWatch.form.saved'), tone: 'success' });
            onDone();
          },
          onError: failed,
        },
      );
      return;
    }
    const body = toWrite(draft, capabilities.provider);
    const json = JSON.stringify(body);
    // Retrying the same request after an unknown outcome reuses its key, so it is never doubled.
    if (pendingRef.current?.body !== json)
      pendingRef.current = { key: newIdempotencyKey(), body: json };
    create.mutate(
      { body, key: pendingRef.current.key },
      {
        onSuccess: (saved) => {
          pendingRef.current = null;
          toast({
            title: t('priceWatch.form.created', { route: routeOf(saved) }),
            tone: 'success',
          });
          onDone();
        },
        onError: (error) => {
          if (!outcomeUnknown(error)) pendingRef.current = null;
          failed(error);
        },
      },
    );
  }

  const passenger = (key: 'adults' | 'children' | 'infants', min: number): ReactNode => {
    const max = limits[key];
    return (
      <Field label={t(`priceWatch.form.${key}`)}>
        {(control) => (
          <Input
            {...control}
            type="number"
            inputMode="numeric"
            min={min}
            max={Math.max(min, max)}
            disabled={max <= min}
            aria-describedby={
              [control['aria-describedby'], max <= min ? passengersId : null]
                .filter(Boolean)
                .join(' ') || undefined
            }
            aria-invalid={errors.passengers ? true : undefined}
            value={draft[key]}
            onChange={(event) => set(key, Math.max(0, Math.trunc(Number(event.target.value) || 0)))}
            className="tabular-nums"
          />
        )}
      </Field>
    );
  };

  return (
    <form ref={form} onSubmit={submit} noValidate className="grid gap-5">
      <p
        id={comparesId}
        className="flex gap-2.5 rounded-2xl border border-border bg-surface-muted p-3 text-sm text-muted-foreground"
      >
        <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
        <span>
          {compares} {t('priceWatch.reference')}
        </span>
      </p>

      <fieldset className="grid gap-1.5" disabled={busy}>
        <legend className="mb-1.5 text-sm font-semibold">{t('priceWatch.form.route')}</legend>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
          <Field label={t('priceWatch.form.origin')} error={message('origin')}>
            {(control) => (
              <Input
                {...control}
                aria-describedby={[control['aria-describedby'], iataId].filter(Boolean).join(' ')}
                value={draft.origin}
                list={capabilities.airports?.length ? airportList : undefined}
                maxLength={3}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="SGN"
                onChange={(event) => {
                  const origin = code(event.target.value);
                  setDraft((current) => ({
                    ...current,
                    origin,
                    departureTimezone: airportZone(origin),
                  }));
                }}
                className="font-bold tracking-[0.2em] uppercase"
              />
            )}
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="mt-7"
            aria-label={t('priceWatch.form.swap')}
            onClick={() =>
              setDraft((current) => ({
                ...current,
                origin: current.destination,
                departureTimezone: airportZone(current.destination),
                destination: current.origin,
              }))
            }
          >
            <ArrowLeftRight aria-hidden="true" />
          </Button>
          <Field label={t('priceWatch.form.destination')} error={message('destination')}>
            {(control) => (
              <Input
                {...control}
                aria-describedby={[control['aria-describedby'], iataId].filter(Boolean).join(' ')}
                value={draft.destination}
                list={capabilities.airports?.length ? airportList : undefined}
                maxLength={3}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="DAD"
                onChange={(event) => set('destination', code(event.target.value))}
                className="font-bold tracking-[0.2em] uppercase"
              />
            )}
          </Field>
        </div>
        {capabilities.airports?.length ? (
          <datalist id={airportList}>
            {capabilities.airports.map((airport) => (
              <option key={airport.code} value={airport.code}>
                {airport.city} · {airport.name}
              </option>
            ))}
          </datalist>
        ) : null}
        <p id={iataId} className="text-xs text-muted-foreground">
          {t('priceWatch.form.iataHint')}
        </p>
      </fieldset>

      <Choices
        legend={t('priceWatch.form.journey')}
        name="journey"
        options={JOURNEY_TYPES}
        value={draft.journeyType}
        allowed={(option) => capabilities.journey_types.includes(option)}
        label={(option) => t(`priceWatch.journey.${option}`)}
        onChange={(option) => set('journeyType', option)}
        error={message('journeyType')}
        reasonId={comparesId}
      />

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label={t('priceWatch.form.departureDate')} error={message('departureDate')}>
          {(control) => (
            <DatePicker
              {...control}
              label={t('priceWatch.form.departureDate')}
              value={draft.departureDate}
              min={today(draft.departureTimezone)}
              rangeEnd={draft.journeyType === 'ROUND_TRIP' ? draft.returnDate : undefined}
              onChange={(day) => set('departureDate', day)}
            />
          )}
        </Field>
        {draft.journeyType === 'ROUND_TRIP' && (
          <Field label={t('priceWatch.form.returnDate')} error={message('returnDate')}>
            {(control) => (
              <DatePicker
                {...control}
                label={t('priceWatch.form.returnDate')}
                value={draft.returnDate}
                min={draft.departureDate || today(draft.departureTimezone)}
                rangeStart={draft.departureDate}
                onChange={(day) => set('returnDate', day)}
              />
            )}
          </Field>
        )}
        <Field
          label={
            draft.departureTimezone
              ? t('priceWatch.form.stopTimeLocal', { zone: draft.departureTimezone })
              : t('priceWatch.form.stopTime')
          }
          hint={local ? t('priceWatch.form.stopTimeHint', { local }) : undefined}
          error={message('stopTime')}
        >
          {(control) => (
            <Input
              {...control}
              type="time"
              step={60}
              value={draft.stopTime}
              onChange={(event) => set('stopTime', event.target.value)}
              className="tabular-nums"
            />
          )}
        </Field>
      </div>

      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">{t('priceWatch.form.passengers')}</legend>
        <div className="grid grid-cols-3 gap-2">
          {passenger('adults', 1)}
          {passenger('children', 0)}
          {passenger('infants', 0)}
        </div>
        {limits.total < 9 && (
          <p id={passengersId} className="text-xs text-muted-foreground">
            {limits.total <= 1
              ? t('priceWatch.form.onlyOneAdult')
              : t('priceWatch.form.maxPassengers', { count: limits.total })}
          </p>
        )}
        {errors.passengers && (
          <p className="text-sm font-medium text-danger">{t(errors.passengers)}</p>
        )}
      </fieldset>

      <Choices
        legend={t('priceWatch.form.cabin')}
        name="cabin"
        options={CABIN_CLASSES}
        value={draft.cabin}
        allowed={(option) => capabilities.cabin_classes.includes(option)}
        label={(option) => t(`priceWatch.cabin.${option}`)}
        onChange={(option) => set('cabin', option)}
        error={message('cabin')}
        reasonId={comparesId}
      />

      <Field
        label={t('priceWatch.form.threshold')}
        hint={t('priceWatch.form.thresholdHint')}
        error={message('threshold')}
      >
        {(control) => (
          <MoneyInput
            {...control}
            value={draft.threshold}
            onChange={(value) => set('threshold', value)}
          />
        )}
      </Field>

      {failure && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {failure}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy}>
          {t(watch ? 'priceWatch.form.save' : 'priceWatch.form.submit')}
        </Button>
      </div>
    </form>
  );
}

/** A create request in flight or with an unknown outcome, and the Idempotency-Key it was sent with. */
interface PendingCreate {
  key: string;
  body: string;
}

/**
 * Create (no `watch`) or edit a fare watch. Options come from the source's capabilities. The
 * pending create outlives the open dialog, so sending the same watch again after a lost answer
 * replays it instead of making a second one.
 */
export function WatchFormDialog({
  open,
  onOpenChange,
  tripId,
  timeZone,
  capabilities,
  watch,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  timeZone: string;
  capabilities: Capabilities | undefined;
  watch: PriceWatch | null;
}) {
  const { t } = useTranslation();
  const pendingRef = useRef<PendingCreate | null>(null);
  return (
    <Dialog open={open && Boolean(capabilities)} onOpenChange={onOpenChange}>
      {capabilities && (
        <DialogContent
          title={t(watch ? 'priceWatch.form.editTitle' : 'priceWatch.form.createTitle')}
          description={t(
            watch ? 'priceWatch.form.editDescription' : 'priceWatch.form.createDescription',
          )}
          className="sm:w-[min(94vw,40rem)]"
        >
          <WatchForm
            key={watch?.id ?? 'new'}
            tripId={tripId}
            timeZone={timeZone}
            capabilities={capabilities}
            watch={watch}
            pendingRef={pendingRef}
            onDone={() => onOpenChange(false)}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}
