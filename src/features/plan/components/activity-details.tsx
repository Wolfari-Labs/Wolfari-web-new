import { useTranslation } from 'react-i18next';
import type { Location } from '../plan-repository';
import { cn } from '@/lib/utils';

const kinds = [
  'OTHER',
  'SIGHTSEEING',
  'SWIMMING',
  'WALKING',
  'PHOTO',
  'FOOD',
  'HIKING',
  'TEMPLE',
  'CHURCH',
  'OUTDOOR',
  'ENTERTAINMENT',
  'CULTURE',
  'PICNIC',
  'RESORT',
  'BEACH',
] as const;
const control =
  'h-10 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-ink focus:border-primary focus:outline-none disabled:opacity-50';

/** A beach is a reason to offer choices, never evidence that the group plans to swim. */
export function ActivityDetails({
  place,
  type,
  duration,
  onType,
  onDuration,
}: {
  place?: Location;
  type: string;
  duration: string | null;
  onType: (type: string) => void;
  onDuration: (duration: string) => void;
}) {
  const { t } = useTranslation();
  const beach = place?.category === 'beach';
  const water = beach || place?.category === 'water_park';
  const label = (kind: (typeof kinds)[number]) =>
    beach && kind === 'SWIMMING'
      ? t('planTools.activity.swimBeach')
      : beach && kind === 'WALKING'
        ? t('planTools.activity.walkBeach')
        : t(`planTools.activity.kinds.${kind}`);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="grid min-w-0 grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
        <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">
          {t('planTools.activity.type')}
          <select value={type} onChange={(event) => onType(event.target.value)} className={control}>
            {!kinds.some((kind) => kind === type) && <option value={type}>{type}</option>}
            {kinds
              .filter((kind) => kind !== 'BEACH' || type === 'BEACH')
              .map((kind) => (
                <option key={kind} value={kind}>
                  {label(kind)}
                </option>
              ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">
          {t('planTools.activity.duration')}
          <input
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            required={duration !== null}
            disabled={duration === null}
            value={duration ?? ''}
            placeholder="—"
            onChange={(event) => onDuration(event.target.value)}
            className={control}
          />
        </label>
      </div>
      {duration === null && (
        <p className="text-xs text-muted-foreground">{t('planTools.activity.timeFirst')}</p>
      )}
      {water && (
        <div
          role="group"
          aria-label={t('planTools.activity.quick')}
          className="flex flex-wrap gap-1.5"
        >
          {(['SWIMMING', 'WALKING', 'PHOTO', 'OTHER'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={type === kind}
              onClick={() => onType(kind)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                type === kind
                  ? 'border-primary/40 bg-primary-soft text-primary-soft-foreground'
                  : 'border-border bg-surface text-muted-foreground hover:border-primary hover:text-ink',
              )}
            >
              {label(kind)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
