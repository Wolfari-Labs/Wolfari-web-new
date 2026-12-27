import { useEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { CompassSearching } from '@/components/brand/motion';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import { StopPhoto } from './place-photo';
import styles from './planner.module.css';

/** After this long, say that it is taking a while. */
const LONG = 6000;

/** No steps and no percentage: the server does not tell, so neither does this. */
export function PlannerWaiting({
  tripId,
  stops,
  count,
  onStop,
}: {
  tripId: string;
  /** The places being planned. */
  stops: Stop[];
  count: number;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), LONG);
    return () => window.clearTimeout(timer);
  }, []);
  const photos = stops.slice(0, 10);
  // Twice in a row, so the strip can loop without a seam.
  const strip = photos.length > 3 ? [...photos, ...photos] : photos;
  return (
    <div className="grid justify-items-center gap-6 py-14 text-center">
      <CompassSearching className="size-20" />
      <div role="status" className="grid max-w-lg gap-2">
        <h3 className="text-[22px] leading-8 font-bold tracking-[-0.3px] text-ink">
          {count > 0 ? t('planner.waiting.title', { count }) : t('planner.waiting.titleRedo')}
        </h3>
        <p className="text-[15px] leading-6 text-pretty text-muted-foreground">
          {t(slow ? 'planner.waiting.slow' : 'planner.waiting.body')}
        </p>
      </div>
      {strip.length > 0 && (
        <div className={cn('w-full', styles.edges)} aria-hidden="true">
          <div
            className={strip.length > photos.length ? styles.drift : 'flex justify-center gap-3'}
            style={{ '--photos': photos.length } as CSSProperties}
          >
            {strip.map((stop, index) => (
              <StopPhoto
                key={index}
                tripId={tripId}
                stop={stop}
                className="size-20 rounded-[18px]"
              />
            ))}
          </div>
        </div>
      )}
      <Button variant="ghost" onClick={onStop}>
        {t('planner.waiting.stop')}
      </Button>
    </div>
  );
}
