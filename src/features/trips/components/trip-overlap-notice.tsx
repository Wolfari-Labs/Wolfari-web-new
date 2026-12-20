import { useTranslation } from 'react-i18next';
import { CalendarClock } from '@/components/brand/icons';
import { formatTripRange } from '@/lib/format';
import { useTripOverlaps } from '../queries';

/** Warns, without blocking, when the chosen dates share days with another trip of yours. */
export function TripOverlapNotice({
  startDate,
  endDate,
  excludeId,
  timeZone,
}: {
  startDate: string;
  endDate: string;
  excludeId?: string;
  timeZone?: string;
}) {
  const { t, i18n } = useTranslation();
  const overlaps = useTripOverlaps(startDate, endDate, excludeId, timeZone);
  if (overlaps.unavailable) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('trips.form.overlapUnavailable')}
      </p>
    );
  }
  const [first, ...rest] = overlaps.items;
  if (!first) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-xl bg-warning-soft px-3.5 py-2.5 text-sm text-warning"
    >
      <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold">
          {t('trips.form.overlap', {
            name: first.name,
            dates: formatTripRange(first.start_at, first.end_at, first.timezone, i18n.language),
          })}
        </p>
        {overlaps.more ? (
          <p className="text-xs">{t('trips.form.overlapMorePages')}</p>
        ) : (
          rest.length > 0 && (
            <p className="text-xs">{t('trips.form.overlapMore', { count: rest.length })}</p>
          )
        )}
      </div>
    </div>
  );
}
