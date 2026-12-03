import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Loader2,
  Pause,
  SearchX,
  Square,
  TimerOff,
  TrendingDown,
  Eye,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatMoment } from '../format';
import { providerError } from '../price-watch-model';
import type { CheckState, CheckStatus, PriceWatch, WatchStatus } from '../price-watch-repository';

const STATUS: Record<WatchStatus, { icon: LucideIcon; tone: 'primary' | 'warning' | 'neutral' }> = {
  ACTIVE: { icon: Eye, tone: 'primary' },
  PAUSED: { icon: Pause, tone: 'warning' },
  STOPPED: { icon: Square, tone: 'neutral' },
  EXPIRED: { icon: TimerOff, tone: 'neutral' },
};

export function StatusBadge({ status }: { status: WatchStatus }) {
  const { t } = useTranslation();
  const { icon: Icon, tone } = STATUS[status];
  return (
    <Badge tone={tone}>
      <Icon className="size-3.5" aria-hidden="true" />
      {t(`priceWatch.status.${status}`)}
    </Badge>
  );
}

/** "Below threshold" is a state, so it wears the success tone and always an icon and a label. */
export function CompareBadge({ below }: { below: boolean }) {
  const { t } = useTranslation();
  return below ? (
    <Badge tone="success">
      <TrendingDown className="size-3.5" aria-hidden="true" />
      {t('priceWatch.card.below')}
    </Badge>
  ) : (
    <Badge tone="neutral" className="border border-border">
      {t('priceWatch.card.above')}
    </Badge>
  );
}

const CHECK_ICON: Record<CheckStatus | 'NONE', LucideIcon> = {
  PENDING: Clock3,
  RUNNING: Loader2,
  SUCCEEDED: CheckCircle2,
  NO_RESULT: SearchX,
  FAILED: AlertTriangle,
  NONE: Clock3,
};

/**
 * The latest check of the watch's query: its status, when it ran and when the next one is due,
 * and the safe provider error when it failed. `compact` is the one-line version for cards.
 */
export function CheckLine({
  check,
  watch,
  timeZone,
  compact,
}: {
  check: CheckState;
  watch: PriceWatch;
  timeZone: string;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const status = check.lastCheckStatus ?? 'NONE';
  const Icon = CHECK_ICON[status];
  const failed = Boolean(check.lastError) || status === 'FAILED';
  const when = (value: string) => formatMoment(value, timeZone, i18n.language);
  const schedule =
    watch.status === 'PAUSED'
      ? t('priceWatch.check.paused')
      : watch.status !== 'ACTIVE' || !check.nextCheckAt
        ? t('priceWatch.check.ended')
        : t('priceWatch.check.next', { time: when(check.nextCheckAt) });
  const code = check.lastError ? providerError(check.lastError) : null;

  return (
    <div className={cn('grid gap-1.5 text-sm', compact && 'text-[13px]')}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-muted-foreground">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 font-semibold text-foreground',
            failed && 'text-warning',
          )}
        >
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          {t(`priceWatch.check.status.${status}`)}
        </span>
        {check.lastCheckedAt && (
          <span>{t('priceWatch.check.last', { time: when(check.lastCheckedAt) })}</span>
        )}
        {!compact && <span>· {schedule}</span>}
      </p>
      {code && (
        <p className="rounded-xl bg-warning-soft px-3 py-2 text-[13px] text-warning">
          {check.stale && <span className="font-semibold">{t('priceWatch.card.stale')}. </span>}
          {t(`priceWatch.check.errors.${code}`)}{' '}
          <span className="whitespace-nowrap">
            {t('priceWatch.check.code', { code: check.lastError })}
          </span>
        </p>
      )}
      {!compact && status === 'NO_RESULT' && !code && (
        <p className="rounded-xl bg-info-soft px-3 py-2 text-[13px] text-info">
          {t('priceWatch.check.noResult')}
        </p>
      )}
    </div>
  );
}
