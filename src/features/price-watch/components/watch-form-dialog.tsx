import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { TimePicker } from '@/components/ui/time-picker';
import { toast } from '@/components/ui/toaster';
import { newIdempotencyKey } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { localDate } from '@/features/plan/itinerary-model';
import type { Airports } from '../airports';
import type { TripDays } from '../flight-days-model';
import { formatMomentLong } from '../format';
import { AirportPicker } from './airport-picker';
import { CityPair } from './city-pair';
import { FlightDays } from './flight-days';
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
  // The summary already describes a fixed journey or cabin.
  if (allowed(value) && options.filter(allowed).length === 1) return null;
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
  title,
  airports,
  tripId,
  tripDays,
  timeZone,
  capabilities,
  watch,
  pendingRef,
  onDone,
}: {
  title: string;
  airports: Airports;
  tripId: string;
  tripDays: TripDays;
  timeZone: string;
  capabilities: Capabilities;
  watch: PriceWatch | null;
  pendingRef: RefObject<PendingCreate | null>;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<WatchDraft>(() =>
    watch
      ? draftFromWatch(watch)
      : {
          ...emptyDraft(capabilities),
          // Most flights leave on the trip's first day, unless it is too late to watch it.
          departureDate: tripDays.first > today() ? tripDays.first : '',
        },
  );
  const [timeOpen, setTimeOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const errors = submitted ? validateDraft(draft, capabilities) : {};
  const [failure, setFailure] = useState<string | null>(null);
  const create = useCreateWatch(tripId);
  const update = useUpdateWatch(tripId);
  const busy = create.isPending || update.isPending;
  const compares = useCompares(capabilities);
  const comparesId = useId();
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
  const local =
    /^\d{4}-\d{2}-\d{2}$/.test(draft.departureDate) && /^\d{2}:\d{2}$/.test(draft.stopTime)
      ? formatMomentLong(stopInstant(draft), timeZone, i18n.language)
      : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = validateDraft(draft, capabilities);
    setSubmitted(true);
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
            title: t('priceWatch.form.created', { route: routeOf(saved, airports) }),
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
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-5 sm:px-6"
    >
      <div className="relative isolate -mx-4 h-26 overflow-hidden rounded-t-[inherit] sm:-mx-6 sm:h-31">
        <CityPair
          origin={draft.origin}
          destination={draft.destination}
          className="-z-10 after:absolute after:inset-0 after:bg-linear-to-t after:from-[rgb(6_24_30/0.8)] after:via-[rgb(6_24_30/0.34)] after:to-[rgb(6_24_30/0.12)]"
        />
        {/* The dialog already carries this title for screen readers. */}
        <p
          aria-hidden="true"
          className="absolute bottom-3 left-4 text-xl font-extrabold tracking-[-0.01em] text-white sm:bottom-4 sm:left-6 sm:text-[22px]"
        >
          {title}
        </p>
      </div>

      <fieldset className="grid gap-1.5" disabled={busy}>
        <legend className="sr-only">{t('priceWatch.form.route')}</legend>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <AirportPicker
            field="origin"
            airports={airports}
            value={draft.origin}
            error={message('origin')}
            onChange={(origin) =>
              setDraft((current) => ({
                ...current,
                origin,
                departureTimezone: airportZone(origin),
              }))
            }
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="col-start-2 row-span-2 row-start-1 self-center sm:row-span-1 sm:mt-7 sm:self-start"
            disabled={!draft.origin || !draft.destination}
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
            <ArrowLeftRight className="rotate-90 sm:rotate-0" aria-hidden="true" />
          </Button>
          <AirportPicker
            field="destination"
            airports={airports}
            value={draft.destination}
            error={message('destination')}
            onChange={(code) => set('destination', code)}
          />
        </div>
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

      <FlightDays
        label={t('priceWatch.form.departureDate')}
        value={draft.departureDate}
        min={today(draft.departureTimezone)}
        trip={tripDays}
        oneWay={draft.journeyType === 'ONE_WAY'}
        error={message('departureDate')}
        onChange={(day) => set('departureDate', day)}
      />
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
      {timeOpen || errors.stopTime ? (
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
            <TimePicker
              {...control}
              clearable={false}
              value={draft.stopTime}
              onChange={(clock) => set('stopTime', clock)}
            />
          )}
        </Field>
      ) : (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          {local ? t('priceWatch.form.stopsAt', { local }) : t('priceWatch.form.stopsOnFlightDay')}
          <Button variant="link" className="px-0 text-sm" onClick={() => setTimeOpen(true)}>
            {t('priceWatch.form.changeStopTime')}
          </Button>
        </p>
      )}

      {(limits.total > 1 || draft.adults !== 1 || draft.children > 0 || draft.infants > 0) && (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm font-semibold">
            {t('priceWatch.form.passengers')}
          </legend>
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
      )}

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
        hint={limits.total > 1 ? t('priceWatch.form.thresholdHint') : undefined}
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

      <p id={comparesId} className="text-[13px] leading-5 text-muted-foreground">
        {compares} {t('priceWatch.reference')}
      </p>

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
  airports,
  open,
  onOpenChange,
  tripId,
  tripDays,
  timeZone,
  capabilities,
  watch,
}: {
  airports: Airports;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  tripDays: TripDays;
  timeZone: string;
  capabilities: Capabilities | undefined;
  watch: PriceWatch | null;
}) {
  const { t } = useTranslation();
  const pendingRef = useRef<PendingCreate | null>(null);
  const title = t(watch ? 'priceWatch.form.editTitle' : 'priceWatch.form.createTitle');
  return (
    <Dialog open={open && Boolean(capabilities)} onOpenChange={onOpenChange}>
      {capabilities && (
        <DialogContent
          variant="cover"
          title={title}
          description={t(
            watch ? 'priceWatch.form.editDescription' : 'priceWatch.form.createDescription',
          )}
          className="rounded-t-[26px] sm:w-[min(94vw,38rem)] sm:rounded-[26px]"
        >
          <WatchForm
            key={watch?.id ?? 'new'}
            title={title}
            airports={airports}
            tripId={tripId}
            tripDays={tripDays}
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
