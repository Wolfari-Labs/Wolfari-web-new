import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageOff, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DressCode } from '../plan-repository';
import { useDressCodeImage } from '../queries';

/** An object URL for a blob, revoked when the blob changes or the view goes away. */
function useObjectUrl(blob: Blob | null | undefined) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return url;
}

/** A local file chosen in a form, previewed before it is uploaded. */
export function FilePreview({
  file,
  alt,
  className,
}: {
  file: File;
  alt: string;
  className?: string;
}) {
  const url = useObjectUrl(file);
  return url ? <img src={url} alt={alt} className={className} /> : null;
}

/**
 * A dress code's private reference image, read with the member's session (the server checks the
 * membership on every read). Opens full size in a new tab.
 */
export function DressImage({
  tripId,
  dressCode,
  className,
}: {
  tripId: string;
  dressCode: DressCode;
  className?: string;
}) {
  const { t } = useTranslation();
  const image = useDressCodeImage(tripId, dressCode);
  const url = useObjectUrl(image.data);
  if (!dressCode.reference_image_available) return null;
  const alt = t('planTools.dress.imageAlt', { label: dressCode.label });
  if (url)
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className={cn('block overflow-hidden rounded-xl border border-border', className)}
      >
        <img src={url} alt={alt} className="h-40 w-full object-cover" />
      </a>
    );
  return (
    <p
      role={image.isError ? 'alert' : 'status'}
      className={cn(
        'flex h-20 items-center justify-center gap-2 rounded-xl border border-dashed border-border text-xs text-muted-foreground',
        className,
      )}
    >
      {image.isError ? (
        <>
          <ImageOff className="size-4" aria-hidden="true" />
          {t('planTools.dress.imageFailed')}
          <button
            type="button"
            onClick={() => void image.refetch()}
            className="font-semibold text-primary underline-offset-2 hover:underline"
          >
            {t('common.retry')}
          </button>
        </>
      ) : (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {t('planTools.dress.imageLoading')}
        </>
      )}
    </p>
  );
}
