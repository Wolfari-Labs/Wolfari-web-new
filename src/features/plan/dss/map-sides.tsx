import { useTranslation } from 'react-i18next';
import { Glide } from '@/components/ui/glide';
import { cn } from '@/lib/utils';
import type { PlannerState } from './use-planner';

/** On the map: the way the group would have gone, and the suggested one. */
export function MapSides({ planner }: { planner: PlannerState }) {
  const { t } = useTranslation();
  const { proposal, side, setSide } = planner;
  if (!proposal) return null;
  const before = proposal.summary.baseline === 'CURRENT_PLAN' ? 'mapBefore' : 'mapSaved';
  return (
    <div
      role="group"
      aria-label={t('planner.result.mapSides')}
      className="relative isolate flex rounded-full border border-border bg-surface/95 p-1 shadow-sm backdrop-blur"
    >
      <Glide className="rounded-full bg-primary" />
      {(['before', 'after'] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={side === value}
          onClick={() => setSide(value)}
          className={cn(
            'h-8 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors',
            side === value ? 'text-primary-foreground' : 'text-ink hover:text-primary',
          )}
        >
          {t(value === 'after' ? 'planner.result.mapAfter' : `planner.result.${before}`)}
        </button>
      ))}
    </div>
  );
}
