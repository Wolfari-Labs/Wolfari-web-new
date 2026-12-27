import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Lock, LockOpen } from 'lucide-react';
import { inputClass } from '@/components/ui/input-class';
import { TimePicker } from '@/components/ui/time-picker';
import { cn } from '@/lib/utils';
import { ModeIcon } from '../components/route-mode';
import { longDay } from '../format';
import { activityDate, localTime, type Stop } from '../itinerary-model';
import { ROUTE_MODES, type RouteMode } from '../plan-repository';
import { useRouteLegs } from '../queries';
import type { Choices, Scope } from './choices';

/** Ways of travelling the server has roads for, found by asking for one short way. */
function useModes(stops: Stop[], chosen: RouteMode) {
  const pair = stops.filter((stop) => stop.coordinate).slice(0, 2);
  const [walking] = useRouteLegs(pair, 'WALKING');
  const [cycling] = useRouteLegs(pair, 'CYCLING');
  const works: Record<RouteMode, boolean> = {
    DRIVING: true,
    WALKING: Boolean(walking?.data?.leg),
    CYCLING: Boolean(cycling?.data?.leg),
  };
  return ROUTE_MODES.filter((mode) => works[mode] || mode === chosen);
}

function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-[15px] leading-6 font-semibold text-ink">{label}</legend>
      {note && <p className="text-[14px] leading-5 text-muted-foreground">{note}</p>}
      <div className="mt-2">{children}</div>
    </fieldset>
  );
}

/** Everything with a good default. Nobody has to open it. */
export function PlannerOptions({
  choices,
  change,
  scope,
  stops,
  timeZone,
  open,
  onOpen,
}: {
  choices: Choices;
  change: (patch: Partial<Choices>) => void;
  scope: Scope;
  stops: Stop[];
  timeZone: string;
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const body = useId();
  return (
    <section className="border-t border-border pt-1">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={body}
          onClick={() => onOpen(!open)}
          className="flex min-h-12 w-full items-center justify-between gap-3 text-left text-[17px] leading-6 font-semibold text-ink"
        >
          {t('planner.options.title')}
          <ChevronDown
            className={cn(
              'size-5 text-muted-foreground transition-transform',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>
      </h3>
      <div id={body} hidden={!open}>
        {open && (
          <OptionFields
            choices={choices}
            change={change}
            scope={scope}
            stops={stops}
            timeZone={timeZone}
          />
        )}
      </div>
    </section>
  );
}

function OptionFields({
  choices,
  change,
  scope,
  stops,
  timeZone,
}: {
  choices: Choices;
  change: (patch: Partial<Choices>) => void;
  scope: Scope;
  stops: Stop[];
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const modes = useModes(stops, choices.mode);
  const mealNote = useId();
  const wrongHours = choices.end <= choices.start;
  return (
    <div className="grid gap-6 pt-2 pb-4">
      <Field label={t('planner.options.hours')}>
        <div className="grid max-w-sm grid-cols-2 gap-3">
          {(['start', 'end'] as const).map((edge) => (
            <label key={edge} className="grid min-w-0 gap-1 text-[14px] text-muted-foreground">
              {t(`planner.options.${edge}`)}
              <TimePicker
                value={choices[edge]}
                clearable={false}
                aria-invalid={edge === 'end' && wrongHours}
                onChange={(clock) => clock && change({ [edge]: clock })}
              />
            </label>
          ))}
        </div>
        {wrongHours && (
          <p role="alert" className="mt-1.5 text-[14px] font-medium text-danger">
            {t('planner.options.order')}
          </p>
        )}
      </Field>

      <button
        type="button"
        role="switch"
        aria-checked={choices.meals}
        aria-describedby={mealNote}
        onClick={() => change({ meals: !choices.meals })}
        className="flex min-h-11 items-center justify-between gap-4 text-left"
      >
        <span className="grid min-w-0">
          <span className="text-[15px] leading-6 font-semibold text-ink">
            {t('planner.options.meals')}
          </span>
          <span id={mealNote} className="text-[14px] leading-5 text-muted-foreground">
            {t('planner.options.mealsNote')}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={cn(
            'relative h-7 w-12 shrink-0 rounded-full transition-colors',
            choices.meals ? 'bg-primary' : 'bg-input',
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition-transform',
              choices.meals && 'translate-x-5',
            )}
          />
        </span>
      </button>

      {scope.stays.length > 0 && (
        <Field label={t('planner.options.base')} note={t('planner.options.baseNote')}>
          <select
            aria-label={t('planner.options.base')}
            value={scope.base ?? ''}
            onChange={(event) => change({ base: event.target.value || null })}
            className={cn(inputClass, 'cursor-pointer')}
          >
            <option value="">{t('planner.options.noBase')}</option>
            {scope.stays.map(({ location }) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      {scope.timed.length > 0 && (
        <Field label={t('planner.options.kept')} note={t('planner.options.keptNote')}>
          <ul className="grid gap-1">
            {scope.timed.map(({ activity, locked, always }) => {
              const date = activityDate(activity, timeZone);
              const Icon = locked ? Lock : LockOpen;
              return (
                <li key={activity.id}>
                  <button
                    type="button"
                    aria-pressed={locked}
                    disabled={always}
                    aria-label={t('planner.options.lock', { title: activity.title })}
                    onClick={() => change({ locks: { ...choices.locks, [activity.id]: !locked } })}
                    className={cn(
                      'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors',
                      locked ? 'bg-primary-soft' : 'hover:bg-surface-muted',
                    )}
                  >
                    <Icon
                      className={cn(
                        'size-5 shrink-0',
                        locked ? 'text-primary' : 'text-muted-foreground',
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] leading-6 font-semibold text-ink">
                        {activity.title}
                      </span>
                      <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">
                        {date && longDay(date, i18n.language)}
                        {activity.starts_at && ' · ' + localTime(activity.starts_at, timeZone)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Field>
      )}

      {modes.length > 1 && (
        <Field label={t('planner.options.travel')}>
          <div role="radiogroup" aria-label={t('planner.options.travel')} className="flex gap-2">
            {modes.map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={choices.mode === mode}
                onClick={() => change({ mode })}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[15px] font-semibold transition-colors',
                  choices.mode === mode
                    ? 'border-primary bg-primary-soft text-primary-soft-foreground'
                    : 'border-border bg-surface text-ink hover:bg-surface-muted',
                )}
              >
                <ModeIcon mode={mode} className="size-5" />
                {t(`planTools.route.modes.${mode}`)}
              </button>
            ))}
          </div>
        </Field>
      )}
    </div>
  );
}
