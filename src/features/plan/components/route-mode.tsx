import { useRef, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Bike, Footprints, type LucideIcon } from 'lucide-react';
import { Car } from '@/components/brand/icons';
import { cn } from '@/lib/utils';
import { routeCredits } from '../map-model';
import {
  ROUTE_MODES,
  type RouteCredit,
  type RouteMode,
  type RouteResult,
} from '../plan-repository';

const MODE_ICONS: Record<RouteMode, LucideIcon> = {
  DRIVING: Car,
  WALKING: Footprints,
  CYCLING: Bike,
};

export function ModeIcon({ mode, className }: { mode: RouteMode; className?: string }) {
  const Icon = MODE_ICONS[mode];
  return <Icon className={className} aria-hidden="true" />;
}

/** Car, on foot or by bicycle, as a radio group (arrow keys move between the choices). */
export function RouteModePicker({
  value,
  onChange,
  className,
}: {
  value: RouteMode;
  onChange: (mode: RouteMode) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const buttons = useRef(new Map<RouteMode, HTMLButtonElement>());

  function onKeyDown(event: KeyboardEvent) {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const index = ROUTE_MODES.indexOf(value);
    const next = ROUTE_MODES[(index + step + ROUTE_MODES.length) % ROUTE_MODES.length] ?? value;
    onChange(next);
    buttons.current.get(next)?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={t('planTools.route.mode')}
      className={cn('flex gap-1 rounded-full border border-border bg-surface p-1', className)}
    >
      {ROUTE_MODES.map((mode) => {
        const Icon = MODE_ICONS[mode];
        const checked = mode === value;
        return (
          <button
            key={mode}
            ref={(element) => {
              if (element) buttons.current.set(mode, element);
              else buttons.current.delete(mode);
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(mode)}
            onKeyDown={onKeyDown}
            title={t(
              mode === 'DRIVING' ? 'planTools.route.carEstimate' : `planTools.route.modes.${mode}`,
            )}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground',
              checked &&
                'bg-primary-soft text-primary-soft-foreground hover:text-primary-soft-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            <span className={cn(!checked && 'sr-only sm:not-sr-only')}>
              {t(`planTools.route.modes.${mode}`)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function CreditLinks({ credits }: { credits: RouteCredit[] }) {
  return credits.map((credit, index) => (
    <span key={credit.text}>
      {index > 0 && ' · '}
      {credit.url ? (
        <a
          href={credit.url}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2 hover:text-foreground"
        >
          {credit.text}
        </a>
      ) : (
        credit.text
      )}
    </span>
  ));
}

/** Credits and caveats the route service sends with its answers, shown once under the routes. */
export function RouteCredits({
  results,
  onMap = false,
  estimate = false,
  className,
}: {
  results: (RouteResult | null | undefined)[];
  /** The map beside the routes is open and names the sources in its corner. */
  onMap?: boolean;
  /** Also say that driving times leave out traffic, where no menu of travel modes does. */
  estimate?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const credits = onMap ? [] : routeCredits(results);
  const stale = results.some((result) => result?.stale);
  const byCar = estimate && results.some((result) => result?.carEstimate);
  if (!credits.length && !stale && !byCar) return null;
  return (
    <p className={cn('text-[11px] leading-relaxed text-muted-foreground', className)}>
      {credits.length > 0 && (
        <>
          {t('planTools.route.credit')} <CreditLinks credits={credits} />
        </>
      )}
      {byCar && <> {t('planTools.route.carEstimate')}</>}
      {stale && <> {t('planTools.route.stale')}</>}
    </p>
  );
}
