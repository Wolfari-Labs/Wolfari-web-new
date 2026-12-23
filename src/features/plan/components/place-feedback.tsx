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
  onSuggestion,
}: {
  error?: unknown;
  meta?: PlacePage['meta'];
  expired?: boolean;
  retry?: () => void;
  onSuggestion?: (suggestion: NonNullable<PlacePage['meta']['suggestions']>[number]) => void;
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
    if (isApiError(error, 'BBOX_TOO_LARGE')) return 'tripMap.explore.zoomIn';
    if (
      isApiError(error) &&
      error.details &&
      typeof error.details === 'object' &&
      'reason' in error.details &&
      error.details.reason === 'SEARCH_AREA_REQUIRED'
    )
      return 'tripMap.explore.noArea';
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
      {!failed && meta?.widened && (
        <p role="status" className="px-2 py-2 text-sm text-muted-foreground">
          {t('tripMap.explore.widened')}
        </p>
      )}
      {!failed &&
        meta?.suggestions?.slice(0, 3).map((suggestion, index) => {
          const group = suggestion.category_group;
          const detail =
            suggestion.reason === 'SIMILAR_NAME' && suggestion.name
              ? t('tripMap.explore.similar', { name: suggestion.name })
              : suggestion.reason === 'OTHER_AREA' && suggestion.province_name
                ? t('tripMap.explore.otherArea', { name: suggestion.province_name })
                : suggestion.reason === 'OTHER_GROUP' &&
                    (group === 'tourism' ||
                      group === 'restaurant' ||
                      group === 'cafe' ||
                      group === 'accommodation')
                  ? t('tripMap.explore.otherGroup', {
                      name: t(`tripMap.explore.categories.${group}`),
                    })
                  : null;
          return detail && onSuggestion ? (
            <button
              type="button"
              key={index}
              onClick={() => onSuggestion(suggestion)}
              className="mx-1 my-1 rounded-xl border border-primary/20 bg-primary-soft px-3 py-2 text-left text-sm font-semibold text-primary-soft-foreground hover:border-primary"
            >
              {detail}
            </button>
          ) : detail ? (
            <p key={index} className="px-2 py-1 text-sm text-muted-foreground">
              {detail}
            </p>
          ) : null;
        })}
      {!failed && meta?.bbox_truncated && !meta.nextCursor && (
        <p role="status" className="px-2 py-2 text-sm text-muted-foreground">
          {t('tripMap.explore.truncated')}
        </p>
      )}
    </>
  );
}
