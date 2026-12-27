import { useEffect, useRef, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, Map as MapIcon } from 'lucide-react';
import { BrandIcon, type BrandIconName } from '@/components/brand/brand-icon';
import { AlertTriangle } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import sky from '../components/day-view.module.css';
import { formatDuration, formatPlanDay, longDay } from '../format';
import type { Stop } from '../itinerary-model';
import type { Plan } from '../plan-repository';
import { DayTimeline } from './day-timeline';
import { LeftOutList, type PlaceActions } from './left-out';
import type { Proposal } from './planner-types';
import { ProblemNote } from './problem-note';
import { benefitsOf, leftOut, type PlannedDay } from './proposal-model';
import type { PlannerState } from './use-planner';

function BenefitTiles({
  proposal,
  days,
  timeZone,
}: {
  proposal: Proposal;
  days: PlannedDay[];
  timeZone: string;
}) {
  const { t } = useTranslation();
  const { travel, clashes, closed, lunches } = benefitsOf(proposal, days, timeZone);
  const tiles: { icon: BrandIconName; value: string; label: string; tone: string }[] = [];
  if (travel > 0)
    tiles.push({
      icon: 'car',
      value: formatDuration(travel * 60, t),
      label: t('planner.result.saved'),
      tone: 'bg-primary-soft',
    });
  if (clashes + closed > 0)
    tiles.push({
      icon: 'clock',
      value: String(clashes + closed),
      label: clashes
        ? t('planner.result.clashes', { count: clashes + closed })
        : t('planner.result.closed', { count: closed }),
      tone: 'bg-info-soft',
    });
  if (lunches > 0)
    tiles.push({
      icon: 'food',
      value: String(lunches),
      label: t('planner.result.lunches'),
      tone: 'bg-sun-soft',
    });
  const compared = travel > 0 || clashes + closed > 0;
  const versus =
    proposal.summary.baseline === 'CURRENT_PLAN'
      ? 'planner.result.versusCurrent'
      : 'planner.result.versusSaved';
  // One benefit is a line; two or three stand side by side where there is room.
  const several = tiles.length > 1;
  return (
    <div className="grid gap-2">
      {tiles.length > 0 && (
        <ul
          className="grid gap-2 @min-[26rem]:grid-cols-[repeat(var(--tiles),minmax(0,1fr))]"
          style={{ '--tiles': tiles.length } as CSSProperties}
        >
          {tiles.map((tile) => (
            <li
              key={tile.icon}
              className={cn(
                'flex items-center gap-3 rounded-[18px] px-4 py-2',
                several &&
                  '@min-[26rem]:grid @min-[26rem]:content-start @min-[26rem]:gap-1 @min-[26rem]:p-4',
                tile.tone,
              )}
            >
              <BrandIcon name={tile.icon} className="size-7" />
              <p
                className={cn(
                  'flex flex-wrap items-baseline gap-x-2',
                  several && '@min-[26rem]:block',
                )}
              >
                <span className="block text-[20px] leading-8 font-bold tracking-[-0.4px] text-ink tabular-nums @min-[26rem]:text-[24px]">
                  {tile.value}
                </span>
                <span className="block text-[15px] leading-5 text-ink">{tile.label}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[14px] leading-5 text-muted-foreground">
        {compared && t(versus) + '. '}
        {t('planner.result.estimate')}
      </p>
    </div>
  );
}

/** The itinerary's round dates, for the days of the suggestion. */
function DayTabs({
  days,
  value,
  onChange,
}: {
  days: PlannedDay[];
  value: string;
  onChange: (date: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const at = Math.max(
    0,
    days.findIndex((day) => day.date === value),
  );
  return (
    <div
      role="group"
      aria-label={t('planner.result.days')}
      className={sky.days}
      style={{ '--at': at } as CSSProperties}
    >
      <span className={sky.glide} aria-hidden="true" />
      {days.map(({ date }) => (
        <button
          key={date}
          type="button"
          aria-pressed={date === value}
          aria-label={longDay(date, i18n.language)}
          onClick={() => onChange(date)}
          className={sky.day}
        >
          <span className={sky.weekday}>
            {formatPlanDay(date, i18n.language, {
              weekday: i18n.language === 'vi' ? 'narrow' : 'short',
            })}
          </span>
          <span className={sky.date}>{Number(date.slice(8))}</span>
        </button>
      ))}
    </div>
  );
}

function DayNotes({ day }: { day: PlannedDay }) {
  const { t, i18n } = useTranslation();
  const list = new Intl.ListFormat(i18n.language, { type: 'conjunction' });
  const words = ({ kind, names }: PlannedDay['cautions'][number]) =>
    t(`planner.caution.${kind}`, { places: list.format(names) });
  const urgent = day.cautions.filter(({ kind }) => kind === 'clash' || kind === 'tight');
  const later = day.cautions.filter((item) => !urgent.includes(item));
  return (
    <>
      {urgent.map((item) => (
        <p
          key={item.kind}
          className="mt-3 flex items-start gap-2.5 rounded-xl bg-warning-soft px-4 py-2.5 text-[15px] leading-6 text-ink"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          {words(item)}
        </p>
      ))}
      {later.length > 0 && (
        <details className="mt-3 text-[14px] leading-5 text-muted-foreground">
          <summary className="cursor-pointer py-1.5 font-semibold">
            {t('planner.result.check')}
          </summary>
          <ul className="grid gap-1 pb-1">
            {later.map((item) => (
              <li key={item.kind}>{words(item)}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** What was planned, what it is worth, and one button to use it. */
export function PlannerResult({
  tripId,
  plan,
  stops,
  timeZone,
  proposal,
  planner,
  actions,
  mapShown,
  onMap,
  onNear,
}: {
  tripId: string;
  plan: Plan;
  stops: Stop[];
  timeZone: string;
  proposal: Proposal;
  planner: PlannerState;
  actions: PlaceActions;
  mapShown: boolean;
  /** Small screens: back up to the map. */
  onMap: () => void;
  onNear: (locationId: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const { days, problem, task, pending, canUse } = planner;
  const headline = useRef<HTMLHeadingElement>(null);
  useEffect(() => headline.current?.focus({ preventScroll: true }), [proposal.id]);
  const day = days.find((item) => item.date === planner.day) ?? days[0];
  const planned = days.filter((item) => item.visits.length).length;
  const { scheduled, baseline } = proposal.summary;
  // A plan made again also holds what the group kept, so it is counted as a whole.
  const again = baseline === 'CURRENT_PLAN';
  const total = days.reduce((sum, item) => sum + item.visits.length, 0);
  const usable = proposal.can_apply && proposal.apply_groups.length > 0;
  const old = problem?.text === 'expired' || problem?.text === 'changed';
  return (
    <>
      <div className="grid flex-1 content-start gap-6 pt-1 pb-8">
        <div className="grid gap-4">
          <h3
            ref={headline}
            tabIndex={-1}
            className="text-[26px] leading-9 font-bold tracking-[-0.4px] text-ink outline-none"
          >
            {scheduled > 0
              ? t(again ? 'planner.result.headlineAgain' : 'planner.result.headline', {
                  count: again ? total : scheduled,
                  days: t('planner.setup.dayCount', { count: Math.max(1, planned) }),
                })
              : t('planner.result.nothing')}
          </h3>
          {scheduled > 0 ? (
            <BenefitTiles proposal={proposal} days={days} timeZone={timeZone} />
          ) : (
            <p className="text-[15px] leading-6 text-muted-foreground">
              {t('planner.result.nothingBody')}
            </p>
          )}
        </div>
        {scheduled > 0 && day && (
          <section aria-label={longDay(day.date, i18n.language)}>
            {days.length > 1 && <DayTabs days={days} value={day.date} onChange={planner.setDay} />}
            <DaySummary day={day} />
            {!day.changes && day.visits.length > 0 && (
              <p className="mt-3 text-[15px] leading-6 text-muted-foreground">
                {t('planner.result.dayKept')}
              </p>
            )}
            {day.rows.length > 0 ? (
              <>
                <DayTimeline
                  key={day.date}
                  tripId={tripId}
                  day={day}
                  timeZone={timeZone}
                  mode={proposal.scope.travel_mode}
                  numbered={mapShown && planner.side === 'after'}
                  onNear={onNear}
                />
                <DayNotes day={day} />
              </>
            ) : (
              <p className="mt-4 rounded-2xl bg-surface-muted px-5 py-6 text-center text-[15px] leading-6 text-muted-foreground">
                {t('planner.result.dayEmpty')}
              </p>
            )}
          </section>
        )}
        <LeftOutList
          tripId={tripId}
          items={leftOut(proposal, plan, stops)}
          planner={planner}
          actions={actions}
        />
      </div>
      <div className="sticky bottom-0 z-20 -mx-4 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-8 sm:px-8">
        {problem && <ProblemNote problem={problem} className="mb-3" />}
        {!canUse && !problem && (
          <p role="status" className="mb-3 text-[15px] leading-6 text-muted-foreground">
            {t('planner.problem.viewer')}
          </p>
        )}
        <div className="flex items-center gap-2">
          <Button variant="ghost" disabled={task !== null} onClick={planner.edit} className="px-3">
            <ChevronLeft aria-hidden="true" />
            {t('planner.result.edit')}
          </Button>
          {mapShown && (
            <Button
              variant="outline"
              size="icon"
              aria-label={t('planner.result.toMap')}
              onClick={onMap}
              className="lg:hidden"
            >
              <MapIcon aria-hidden="true" />
            </Button>
          )}
          <span className="flex-1 max-sm:hidden" />
          {old ? (
            <Button
              size="lg"
              disabled={task !== null}
              onClick={() => void planner.suggest()}
              className="max-sm:flex-1"
            >
              {t('planner.problem.again')}
            </Button>
          ) : (
            canUse &&
            usable && (
              <Button
                size="lg"
                loading={task === 'using'}
                onClick={() => void planner.use()}
                className="max-sm:flex-1"
              >
                {t(pending ? 'planner.problem.retry' : 'planner.result.use')}
              </Button>
            )
          )}
        </div>
      </div>
    </>
  );
}

function DaySummary({ day }: { day: PlannedDay }) {
  const { t, i18n } = useTranslation();
  const facts = [
    day.visits.length > 0 && t('planner.result.dayVisits', { count: day.visits.length }),
    day.travelMinutes > 0 &&
      t('planner.result.dayTravel', { time: formatDuration(day.travelMinutes * 60, t) }),
  ].filter(Boolean);
  return (
    <div className="mt-3">
      <h4 className="text-[20px] leading-7 font-bold tracking-[-0.3px] text-ink">
        {longDay(day.date, i18n.language)}
      </h4>
      <p className="text-[15px] leading-6 text-muted-foreground">
        {day.areas.length > 0 && (
          <span className="font-semibold text-primary">{day.areas.join(', ')}</span>
        )}
        {day.areas.length > 0 && facts.length > 0 && ' · '}
        {facts.join(' · ')}
      </p>
    </div>
  );
}
