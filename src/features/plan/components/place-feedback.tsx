import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import type { PlacePage } from '../plan-repository';

/** The gateway may answer with HTTP 200 and an explicit provider failure. */
export function PlaceFeedback({
  error,
  meta,
  expired,
  retry,
}: {
  error?: unknown;
  meta?: PlacePage['meta'];
  expired?: boolean;
  retry?: () => void;
}) {
  const { t } = useTranslation();
  const unsupported = isApiError(error, 'PLACES_SCOPE_UNSUPPORTED');
  const forbidden = isApiError(error) && [401, 403, 404].includes(error.status);
  const failed = Boolean(error) || meta?.status === 'ERROR';
  const warnings = meta?.warnings ?? [];
  const photosOnly =
    warnings.length > 0 && warnings.every((warning) => warning === 'POI_IMAGES_UNAVAILABLE');
  const message = (() => {
    if (unsupported) return 'tripMap.explore.unsupported';
    if (isApiError(error) && error.status === 429) return 'tripMap.explore.limited';
    if (error) return errorMessageKey(error);
    if (failed) {
      if (warnings.includes('PROVIDER_RATE_LIMITED')) return 'tripMap.explore.limited';
      if (warnings.includes('POI_CATALOG_UNAVAILABLE')) return 'tripMap.explore.catalogError';
      return 'tripMap.explore.sourceError';
    }
    if (meta?.stale || (meta && expired)) return 'tripMap.explore.stale';
    if (photosOnly) return 'tripMap.explore.photoError';
    return warnings.length ? 'tripMap.explore.partialSource' : null;
  })();
  return (
    <>
      {message && (
        <div role="status" className="flex flex-wrap items-center gap-2 px-2 py-2 text-sm">
          <span className={failed ? 'text-danger' : 'text-muted-foreground'}>{t(message)}</span>
          {retry &&
            !forbidden &&
            !unsupported &&
            (!photosOnly || failed || meta?.stale || expired) && (
              <Button variant="outline" size="sm" onClick={retry}>
                {t('common.retry')}
              </Button>
            )}
        </div>
      )}
      {!failed && meta?.bbox_truncated && (
        <p role="status" className="px-2 py-2 text-sm text-muted-foreground">
          {t('tripMap.explore.truncated')}
        </p>
      )}
    </>
  );
}
