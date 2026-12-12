import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { Check, Shirt } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDresscodeCopy } from './dresscode-copy';
import { outfitDisplayName } from './dresscode-model';
import { outfitCoverStyle, outfitReferenceImage } from './outfit-library-model';
import type { DresscodeRepository, OutfitReferenceImage } from './dresscode-types';

function usableReference(image: OutfitReferenceImage | null | undefined) {
  if (image?.usage_status !== 'REFERENCE_ONLY') return false;
  try {
    return [image.url, image.source_url].every(
      (value) => typeof value === 'string' && new URL(value).protocol === 'https:',
    );
  } catch {
    return false;
  }
}
function sourceLink(value: string | null | undefined) {
  try {
    return value && new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

export interface OutfitCardProps extends Omit<
  ComponentProps<'button'>,
  'name' | 'children' | 'onClick' | 'onSelect'
> {
  name: string;
  selected: boolean;
  onSelect: () => void;
  repository: Pick<DresscodeRepository, 'media'>;
  tripId: string;
  mediaId?: string;
  referenceImage?: OutfitReferenceImage | null;
  version: number;
  free?: boolean;
  showCaption?: boolean;
}

/** A selectable outfit with an uploaded image or exact reference supplied by the backend. */
export function OutfitCard({
  name,
  selected,
  onSelect,
  repository,
  tripId,
  mediaId,
  referenceImage: suppliedReferenceImage,
  version,
  free = false,
  showCaption = true,
  role,
  className,
  ...props
}: OutfitCardProps) {
  const { copy, language } = useDresscodeCopy();
  const displayName = outfitDisplayName(name);
  const referenceImage = outfitReferenceImage(name, suppliedReferenceImage);
  const key = JSON.stringify([tripId, mediaId, referenceImage?.url, version, free]);
  const [image, setImage] = useState<{ key: string; blob: Blob | null; failed: boolean }>({
    key,
    blob: null,
    failed: false,
  });
  const [loadedImageUrl, setLoadedImageUrl] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    if (!free && mediaId && repository.media)
      void repository.media(tripId, mediaId, controller.signal).then(
        (blob) => {
          if (!controller.signal.aborted) setImage({ key, blob, failed: false });
        },
        () => {
          if (!controller.signal.aborted) setImage({ key, blob: null, failed: true });
        },
      );
    return () => controller.abort();
  }, [free, key, mediaId, repository, tripId]);
  const blob = image.key === key ? image.blob : null;
  const blobUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(
    () => () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    },
    [blobUrl],
  );
  const failed = image.key === key && image.failed;
  const url = free
    ? null
    : mediaId
      ? blobUrl
      : !failed && referenceImage && usableReference(referenceImage)
        ? referenceImage.url
        : null;
  const placeholder = free
    ? copy.modes.FREE
    : failed
      ? copy.imageUnavailable
      : language === 'en'
        ? 'No reference image'
        : 'Chưa có ảnh tham khảo';
  const source = sourceLink(referenceImage?.source_url);
  const license = sourceLink(referenceImage?.license_url);
  const pendingReview = Boolean(referenceImage?.review_status?.match(/pending|needs/i));
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <button
        type="button"
        role={role}
        aria-label={displayName}
        aria-pressed={role === 'radio' ? undefined : selected}
        onClick={onSelect}
        className={cn(
          'grid min-w-0 content-start gap-2 rounded-2xl border p-2 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
          selected
            ? 'border-primary/40 bg-primary-soft/60'
            : 'border-border bg-surface hover:bg-surface-muted',
          className,
        )}
        {...props}
      >
        <span className="px-1 pt-0.5 text-sm font-semibold break-words text-ink">
          {displayName}
        </span>
        <span className="relative block aspect-[4/3] overflow-hidden rounded-xl bg-surface-muted">
          {url ? (
            <>
              {loadedImageUrl !== url && (
                <span
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-[11px] text-muted-foreground"
                  aria-hidden="true"
                >
                  <Shirt className="size-7" />
                  <span>{language === 'en' ? 'Loading image…' : 'Đang tải ảnh…'}</span>
                </span>
              )}
              <img
                src={url}
                alt={copy.images}
                className="relative size-full object-cover"
                style={mediaId ? undefined : outfitCoverStyle(name)}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onLoad={() => setLoadedImageUrl(url)}
                onError={() => setImage({ key, blob: null, failed: true })}
              />
            </>
          ) : (
            <span className="flex size-full flex-col items-center justify-center gap-2 p-3 text-center text-xs text-muted-foreground">
              <Shirt className="size-7" aria-hidden="true" />
              <span>{placeholder}</span>
            </span>
          )}
          {selected && (
            <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm">
              <Check className="size-4" strokeWidth={3} aria-hidden="true" />
              <span className="sr-only">{language === 'en' ? 'Selected' : 'Đã chọn'}</span>
            </span>
          )}
        </span>
      </button>
      {showCaption &&
        !free &&
        !mediaId &&
        referenceImage &&
        source &&
        (referenceImage.usage_status === 'LINK_ONLY' ||
          referenceImage.review_status ||
          referenceImage.license_url) && (
          <div className="grid gap-1 px-1 text-[11px] text-muted-foreground">
            <a
              href={source}
              target="_blank"
              rel="noreferrer"
              className="break-words underline underline-offset-2"
            >
              {referenceImage.usage_status === 'LINK_ONLY'
                ? language === 'en'
                  ? 'View reference at source'
                  : 'Xem ảnh tham khảo tại nguồn'
                : referenceImage.attribution ||
                  (language === 'en' ? 'Reference image source' : 'Nguồn ảnh tham khảo')}
            </a>
            {pendingReview && (
              <span>
                {language === 'en'
                  ? 'Reference image awaiting review'
                  : 'Ảnh tham khảo đang chờ duyệt'}
              </span>
            )}
            {referenceImage.review_notes && <span>{referenceImage.review_notes}</span>}
            {license && (
              <a
                href={license}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                {language === 'en' ? 'Image terms' : 'Điều kiện sử dụng ảnh'}
              </a>
            )}
          </div>
        )}
    </div>
  );
}
