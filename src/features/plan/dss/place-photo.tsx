import { useState } from 'react';
import { cn } from '@/lib/utils';
import { ActivityArt } from '../components/sky-art';
import type { Stop } from '../itinerary-model';
import { useStopPhoto } from '../queries';
import { activityArt, type ActivityArtName } from '../sky-model';

const ART: Record<string, ActivityArtName> = {
  restaurant: 'food',
  cafe: 'food',
  food_street: 'food',
  bar_nightlife: 'food',
  market: 'bag',
  shopping: 'bag',
  beach: 'sea',
  water_park: 'sea',
  accommodation: 'hotel',
  transport_hub: 'car',
  viewpoint: 'camera',
  performance_venue: 'ticket',
  theme_park: 'ticket',
};

/** Decorative: the name always stands beside it. Without a photo, a drawing of what it is. */
export function Photo({
  url,
  name,
  category,
  className,
}: {
  url: string | undefined;
  name: string;
  category?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState<string>();
  return url && url !== failed ? (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(url)}
      className={cn('shrink-0 bg-surface-muted object-cover', className)}
    />
  ) : (
    <span className={cn('grid shrink-0 place-items-center bg-primary-soft', className)}>
      <ActivityArt
        name={ART[category ?? ''] ?? activityArt({ activity_type: 'OTHER', title: name })}
        className="size-1/2 max-h-9 max-w-9"
      />
    </span>
  );
}

export function StopPhoto({
  tripId,
  stop,
  className,
}: {
  tripId: string;
  stop: Stop;
  className?: string;
}) {
  const image = useStopPhoto(tripId, stop);
  const { name, category } = stop.location;
  return <Photo url={image?.small_url} name={name} category={category} className={className} />;
}
