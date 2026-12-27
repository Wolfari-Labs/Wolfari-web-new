import { useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Glide } from '@/components/ui/glide';
import type { Trip } from '@/features/trips/trips-repository';
import { cn } from '@/lib/utils';
import { formatPlanDay, longDay } from '../format';
import type { Stop } from '../itinerary-model';
import type { Plan } from '../plan-repository';
import { roomLeft, type Scope } from './choices';
import { StopPhoto } from './place-photo';
import { PlannerHighlights } from './planner-highlights';
import { PlannerOptions } from './planner-options';
import { PACES, type Pace } from './planner-types';
import { ProblemNote } from './problem-note';
import { regionOf, type Region } from './regions';
import type { PlannerState } from './use-planner';

const heading = 'text-[17px] leading-6 font-semibold text-ink';
const chip = (on: boolean) =>
  cn(
    'inline-flex min-h-11 items-center rounded-full border px-3.5 text-[15px] font-semibold transition-colors',
    on
      ? 'border-primary bg-primary-soft text-primary-soft-foreground'
      : 'border-border bg-surface text-ink hover:bg-surface-muted',
  );
/** Enough to recognise the trip without a long scroll. */
const SHOWN = 8;

function DayChoice({ planner, scope }: { planner: PlannerState; scope: Scope }) {
  const { t, i18n } = useTranslation();
  const { choices, change } = planner;
  const some = choices.dates !== null && scope.dates.length < scope.open.length;
  if (scope.open.length < 2) return null;
  return (
    <section aria-labelledby="planner-days">
      <h3 id="planner-days" className={heading}>
        {t('planner.setup.days')}
      </h3>
      <div role="group" aria-labelledby="planner-days" className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={!some}
          onClick={() => change({ dates: null })}
          className={chip(!some)}
        >
          {t('planner.setup.whole')}
        </button>
        {scope.open.map((date) => {
          const on = some && scope.dates.includes(date);
          return (
            <button
              key={date}
              type="button"
              aria-pressed={on}
              aria-label={longDay(date, i18n.language)}
              onClick={() => {
                const picked = some ? scope.dates : [];
                const next = on ? picked.filter((item) => item !== date) : [...picked, date];
                change({ dates: next.length ? next.sort() : null });
              }}
              className={cn(chip(on), 'tabular-nums')}
            >
              {formatPlanDay(date, i18n.language, {
                weekday: i18n.language === 'vi' ? 'narrow' : 'short',
                day: 'numeric',
                month: 'numeric',
              })}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function PlaceCard({
  tripId,
  stop,
  on,
  onToggle,
}: {
  tripId: string;
  stop: Stop;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        'flex w-full min-w-0 items-center gap-3 rounded-[20px] border p-2 pr-3 text-left transition-colors',
        on ? 'border-border bg-surface' : 'border-transparent bg-surface-muted/60',
      )}
    >
      <StopPhoto
        tripId={tripId}
        stop={stop}
        className={cn(
          'size-12 rounded-[14px] transition-[filter,opacity] @min-[30rem]:size-14',
          !on && 'opacity-45 grayscale',
        )}
      />
      <span
        className={cn(
          'line-clamp-2 min-w-0 flex-1 text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]',
          on ? 'text-ink' : 'text-muted-foreground',
        )}
      >
        {stop.location.name}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors',
          on ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
        )}
      >
        {on && <Check className="size-3.5" strokeWidth={3.5} />}
      </span>
    </button>
  );
}

function PlaceChoice({
  tripId,
  planner,
  scope,
}: {
  tripId: string;
  planner: PlannerState;
  scope: Scope;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const { places, chosen } = scope;
  const { change, choices } = planner;
  const picked = new Set(chosen.map((stop) => stop.location.id));
  const every = chosen.length === places.length;
  const long = places.length > SHOWN + 2;
  if (!places.length) return null;
  return (
    <section aria-labelledby="planner-places">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 id="planner-places" className={heading}>
          {t('planner.setup.places')}
          <span className="ml-2 hidden text-[14px] font-normal text-muted-foreground @min-[30rem]:inline">
            {t('planner.setup.placesHint')}
          </span>
        </h3>
        <Button
          variant="link"
          size="sm"
          className="min-h-9 px-0"
          onClick={() => change({ skipped: every ? places.map((stop) => stop.location.id) : [] })}
        >
          {t(every ? 'planner.setup.none' : 'planner.setup.all')}
        </Button>
      </div>
      <ul className="mt-2 grid gap-2 @min-[30rem]:grid-cols-2">
        {(long && !all ? places.slice(0, SHOWN) : places).map((stop) => {
          const { id } = stop.location;
          const on = picked.has(id);
          return (
            <li key={id} className="min-w-0">
              <PlaceCard
                tripId={tripId}
                stop={stop}
                on={on}
                onToggle={() =>
                  change({
                    skipped: on
                      ? [...choices.skipped, id]
                      : choices.skipped.filter((item) => item !== id),
                  })
                }
              />
            </li>
          );
        })}
      </ul>
      {long && (
        <Button variant="link" size="sm" className="mt-1 px-0" onClick={() => setAll(!all)}>
          {all
            ? t('planner.setup.less')
            : t('planner.setup.more', { count: places.length - SHOWN })}
        </Button>
      )}
    </section>
  );
}

function PaceChoice({ value, onChange }: { value: Pace; onChange: (pace: Pace) => void }) {
  const { t } = useTranslation();
  const buttons = useRef(new Map<Pace, HTMLButtonElement>());
  function keys(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = PACES[(PACES.indexOf(value) + step + PACES.length) % PACES.length] ?? value;
    onChange(next);
    buttons.current.get(next)?.focus();
  }
  return (
    <section aria-labelledby="planner-pace">
      <h3 id="planner-pace" className={heading}>
        {t('planner.setup.pace')}
      </h3>
      <div
        role="radiogroup"
        aria-labelledby="planner-pace"
        className="relative isolate mt-3 grid grid-cols-3 rounded-full bg-surface-muted p-1"
      >
        <Glide className="rounded-full bg-surface shadow-sm" />
        {PACES.map((pace) => (
          <button
            key={pace}
            ref={(element) => {
              if (element) buttons.current.set(pace, element);
              else buttons.current.delete(pace);
            }}
            type="button"
            role="radio"
            aria-checked={pace === value}
            tabIndex={pace === value ? 0 : -1}
            onClick={() => onChange(pace)}
            onKeyDown={keys}
            className={cn(
              'min-h-11 rounded-full px-2 text-[15px] font-semibold transition-colors',
              pace === value ? 'text-primary' : 'text-muted-foreground hover:text-ink',
            )}
          >
            {t(`planner.setup.paces.${pace}`)}
          </button>
        ))}
      </div>
      <p
        aria-live="polite"
        className="mt-2 text-center text-[14px] leading-5 text-muted-foreground"
      >
        {t(`planner.setup.paceNote.${value}`)}
      </p>
    </section>
  );
}

/** One screen, ready to go as it opens: every choice already has an answer. */
export function PlannerSetup({
  tripId,
  trip,
  plan,
  stops,
  scope,
  planner,
}: {
  tripId: string;
  trip: Trip;
  plan: Plan;
  stops: Stop[];
  scope: Scope;
  planner: PlannerState;
}) {
  const { t } = useTranslation();
  const { choices, change, problem } = planner;
  const [more, setMore] = useState(false);
  const [region, setRegion] = useState<Region | null>(() =>
    regionOf(
      stops.flatMap((stop) => stop.coordinate ?? []),
      trip.name,
      trip.description,
    ),
  );
  // Decided once, so nothing moves under the finger while places are being added.
  const [ideasFirst] = useState(scope.places.length < 3);
  const room = roomLeft(choices, scope);
  const [offered] = useState(room > 1);
  const canAdd = plan.permissions.can_edit && plan.capabilities.locations_write;
  const ideas = offered && canAdd && (
    <PlannerHighlights
      tripId={tripId}
      region={region}
      onRegion={setRegion}
      saved={plan.selected_locations}
      room={room}
      from={scope.open[0] ?? ''}
      to={scope.open.at(-1) ?? ''}
    />
  );
  const places = <PlaceChoice tripId={tripId} planner={planner} scope={scope} />;
  const kept = scope.timed.filter(({ locked }) => locked).length;
  const moving = scope.activities.length - kept;
  const total = scope.chosen.length + scope.activities.length;
  const ready = total > 0 && moving + scope.chosen.length > 0 && choices.end > choices.start;
  return (
    <>
      <div className="grid flex-1 content-start gap-8 pt-1 pb-8">
        <p className="text-[15px] leading-6 text-pretty text-muted-foreground">
          {t('planner.setup.intro')}
        </p>
        <DayChoice planner={planner} scope={scope} />
        {ideasFirst && ideas}
        {places}
        {scope.activities.length > 0 && (
          <p className="-mt-3 text-[15px] leading-6 text-muted-foreground">
            {moving > 0
              ? t('planner.setup.existing', { count: moving })
              : t('planner.setup.keptOnly', { count: kept })}
            {moving > 0 && kept > 0 && ' ' + t('planner.setup.kept', { count: kept })}
            {scope.timed.length > 0 && !more && (
              <>
                {' '}
                <button
                  type="button"
                  onClick={() => setMore(true)}
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {t('planner.setup.change')}
                </button>
              </>
            )}
          </p>
        )}
        {!ideasFirst && ideas}
        <PaceChoice value={choices.pace} onChange={(pace) => change({ pace })} />
        <PlannerOptions
          choices={choices}
          change={change}
          scope={scope}
          stops={stops}
          timeZone={trip.timezone}
          open={more || choices.end <= choices.start}
          onOpen={setMore}
        />
      </div>
      <div className="sticky bottom-0 z-20 -mx-4 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-8 sm:px-8">
        {problem && <ProblemNote problem={problem} className="mb-3" />}
        <div className="flex items-center gap-4">
          <p className="min-w-0 flex-1 text-[15px] leading-5 font-medium text-muted-foreground tabular-nums">
            {total > 0
              ? t('planner.setup.count', {
                  places: t('planner.setup.placeCount', { count: total }),
                  days: t('planner.setup.dayCount', { count: scope.dates.length }),
                })
              : t('planner.setup.nothing')}
          </p>
          <Button
            size="lg"
            disabled={!ready}
            onClick={() => void planner.suggest()}
            className="max-sm:flex-1"
          >
            <Sparkles aria-hidden="true" />
            {t('planner.setup.submit')}
          </Button>
        </div>
      </div>
    </>
  );
}
