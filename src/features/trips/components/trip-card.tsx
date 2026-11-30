import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Crown, Wallet } from 'lucide-react';
import { Badge, Card } from '@/components/ui/card';
import { formatTripRange, formatVnd, tripDayCount } from '@/lib/format';
import type { Trip } from '../trips-repository';

const LIFECYCLE_TONE = {
  UPCOMING: 'primary',
  ONGOING: 'accent',
  COMPLETED: 'neutral',
  ARCHIVED: 'neutral',
} as const;

/** Deterministic warm gradient per trip until real cover images are wired in. */
function coverGradient(id: string) {
  const hues = [158, 18, 38, 205, 280];
  const hue = hues[parseInt(id.slice(-2), 16) % hues.length] ?? 158;
  return `linear-gradient(135deg, hsl(${hue} 65% 42%), hsl(${(hue + 40) % 360} 75% 62%))`;
}

export function TripCard({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const days = tripDayCount(trip.start_at, trip.end_at, trip.timezone);
  return (
    <Card className="group relative overflow-hidden transition-shadow focus-within:ring-3 focus-within:ring-ring hover:shadow-pop">
      <div className="relative h-32" style={{ backgroundImage: coverGradient(trip.id) }}>
        <Badge tone={LIFECYCLE_TONE[trip.lifecycle]} className="absolute top-3 left-3 shadow-sm">
          {t(`trips.lifecycle.${trip.lifecycle}`)}
        </Badge>
      </div>
      <div className="grid gap-3 p-5">
        <h2 className="text-lg leading-snug font-bold">
          <Link
            to={`/app/trips/${trip.id}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {trip.name}
          </Link>
        </h2>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
          {formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language)} ·{' '}
          {t('trips.days', { count: days })}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {trip.current_membership.role === 'OWNER' && (
            <Badge tone="sun">
              <Crown className="size-3" aria-hidden="true" />
              {t('trips.owner')}
            </Badge>
          )}
          {trip.budget_amount && (
            <Badge>
              <Wallet className="size-3" aria-hidden="true" />
              {formatVnd(trip.budget_amount, i18n.language)}
            </Badge>
          )}
        </div>
      </div>
    </Card>
  );
}
