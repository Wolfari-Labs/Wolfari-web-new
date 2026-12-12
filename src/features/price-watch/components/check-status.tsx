import { useTranslation } from 'react-i18next';
import { Pause, SearchX, Square, TimerOff, TrendingDown, type LucideIcon } from 'lucide-react';
import { AlertTriangle, Eye } from '@/components/brand/icons';
import { Badge } from '@/components/ui/card';
import type { CheckState, PriceWatch, WatchStatus } from '../price-watch-repository';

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

/** Shown only when the price is under the alert price: a state, so an icon and a label. */
export function BelowBadge() {
  const { t } = useTranslation();
  return (
    <Badge tone="success">
      <TrendingDown className="size-3.5" aria-hidden="true" />
      {t('priceWatch.card.below')}
    </Badge>
  );
}

/**
 * One short line when the latest check needs attention (it failed, or found no fare); nothing
 * when all is well. The safe provider error code stays in the tooltip for support.
 */
export function CheckNotice({ check, watch }: { check: CheckState; watch: PriceWatch }) {
  const { t } = useTranslation();
  const failed = Boolean(check.lastError) || check.lastCheckStatus === 'FAILED';
  if (failed)
    return (
      <p
        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-warning"
        title={check.lastError ? t('priceWatch.check.code', { code: check.lastError }) : undefined}
      >
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {t('priceWatch.check.failed')}
      </p>
    );
  if (check.lastCheckStatus === 'NO_RESULT' && watch.status === 'ACTIVE')
    return (
      <p className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <SearchX className="size-4 shrink-0" aria-hidden="true" />
        {t('priceWatch.check.status.NO_RESULT')}
      </p>
    );
  return null;
}
