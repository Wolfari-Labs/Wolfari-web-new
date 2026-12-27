import { useTranslation } from 'react-i18next';
import { SearchX } from 'lucide-react';
import { AlertTriangle } from '@/components/brand/icons';
import type { CheckState, PriceWatch } from '../price-watch-repository';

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
        className="relative z-20 inline-flex items-center gap-1.5 justify-self-start font-semibold text-warning"
        title={check.lastError ? t('priceWatch.check.code', { code: check.lastError }) : undefined}
      >
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {t('priceWatch.check.failed')}
      </p>
    );
  if (check.lastCheckStatus === 'NO_RESULT' && watch.status === 'ACTIVE')
    return (
      <p className="inline-flex items-center gap-1.5">
        <SearchX className="size-4 shrink-0" aria-hidden="true" />
        {t('priceWatch.check.status.NO_RESULT')}
      </p>
    );
  return null;
}
