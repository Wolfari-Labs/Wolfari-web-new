import { useTranslation } from 'react-i18next';
import { MapPinPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Stop } from '../itinerary-model';
import type { PlaceResult } from '../plan-repository';
import { PlaceSearch } from './place-search';

/**
 * "Add a place" on the map: find it by name, or tap the map under the panel to drop a pin.
 */
export function AddPlacePanel({
  tripId,
  stops,
  onPick,
  onCoordinates,
  onClose,
}: {
  tripId: string;
  stops: Stop[];
  /** Hands over the place that was picked; without it the panel stays open to add more. */
  onPick?: (place: PlaceResult) => void;
  onCoordinates: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape from any control inside closes the panel
    <section
      aria-label={t('planTools.pin.place')}
      // Beside the zoom buttons where the map is wide enough, over them where it is not.
      // Escape first empties the search box, then closes the panel.
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        if (!(event.target instanceof HTMLInputElement && event.target.value)) onClose();
      }}
      className="absolute inset-x-6 top-6 z-10 flex max-h-[calc(100%-3rem)] animate-fade-in flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-pop lg:inset-x-3 lg:top-3 lg:max-h-[calc(100%-1.5rem)] lg:max-w-[25rem] @min-[21rem]:right-[4.5rem] lg:@min-[21rem]:right-16"
    >
      <PlaceSearch
        tripId={tripId}
        stops={stops}
        focusOnOpen
        onPick={onPick}
        className="min-h-0 overflow-y-auto [&>[role=search]]:sticky [&>[role=search]]:top-0 [&>[role=search]]:z-10 [&>[role=search]]:bg-surface"
      />
      <div className="flex shrink-0 flex-wrap items-center gap-x-1 border-t border-border py-1.5 pr-2 pl-5 text-sm text-muted-foreground">
        <span className="mr-auto min-w-0 py-1">{t('planTools.pin.clickHint')}</span>
        <Button variant="ghost" size="sm" className="-ml-3" onClick={onCoordinates}>
          {t('planTools.pin.byCoordinates')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
    </section>
  );
}

/** The way to the panel from a form's list of places; its `relative` parent holds that list. */
export function NewPlaceButton({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'absolute -top-2 -right-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-primary hover:bg-primary-soft/60 disabled:opacity-50',
        className,
      )}
    >
      <MapPinPlus className="size-4" aria-hidden="true" />
      {t('dayView.add.newPlace')}
    </button>
  );
}
