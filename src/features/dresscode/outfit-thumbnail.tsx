import { useEffect, useState } from 'react';
import { ImageOff, Shirt } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDresscodeCopy } from './dresscode-copy';
import { outfitDisplayName } from './dresscode-model';
import { outfitCoverStyle, outfitReferenceImage } from './outfit-library-model';
import type { DresscodeRepository, OutfitReferenceImage } from './dresscode-types';

export interface OutfitThumbnailProps {
  name: string;
  repository: Pick<DresscodeRepository, 'media'>;
  tripId: string;
  mediaId?: string;
  referenceImage?: OutfitReferenceImage | null;
  version: number;
  free?: boolean;
  decorative?: boolean;
  fit?: 'cover' | 'contain';
  original?: boolean;
  showPlaceholderCaption?: boolean;
  className?: string;
}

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

function originalReferenceUrl(value: string) {
  const url = new URL(value);
  if (/^\/cdn\/shop\/(?:files|collections)\//.test(url.pathname)) {
    for (const parameter of ['crop', 'width', 'height']) url.searchParams.delete(parameter);
  } else if (
    url.hostname === 'hips.hearstapps.com' &&
    url.pathname.startsWith('/hmg-prod/images/')
  ) {
    url.searchParams.delete('crop');
    url.searchParams.delete('resize');
  } else if (
    url.hostname === 'static.wixstatic.com' &&
    /^\/media\/[^/]+\/v1\/(?:fill|fit|crop)\//.test(url.pathname)
  ) {
    url.pathname = url.pathname.slice(0, url.pathname.indexOf('/v1/'));
  } else {
    return value;
  }
  return url.href;
}

/** Noninteractive outfit image; decorative by default for complete clickable rows. */
export function OutfitThumbnail({
  name,
  repository,
  tripId,
  mediaId,
  referenceImage: suppliedReferenceImage,
  version,
  free = false,
  decorative = true,
  fit = 'cover',
  original = false,
  showPlaceholderCaption = false,
  className,
}: OutfitThumbnailProps) {
  const { copy, language } = useDresscodeCopy();
  const displayName = outfitDisplayName(name);
  const referenceImage = outfitReferenceImage(name, suppliedReferenceImage);
  const key = JSON.stringify([tripId, mediaId, referenceImage?.url, version, free, original]);
  const [image, setImage] = useState<{
    key: string;
    repository: OutfitThumbnailProps['repository'];
    url: string | null;
    failed: boolean;
    release?: () => void;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let blobUrl: string | null = null;
    const release = () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
        blobUrl = null;
      }
    };
    const media = repository.media;
    if (!free && mediaId && media) {
      void (async () => {
        try {
          const blob = await media(tripId, mediaId, controller.signal);
          if (controller.signal.aborted) return;
          blobUrl = URL.createObjectURL(blob);
          setImage({ key, repository, url: blobUrl, failed: false, release });
        } catch {
          if (!controller.signal.aborted) setImage({ key, repository, url: null, failed: true });
        }
      })();
    }
    return () => {
      controller.abort();
      release();
    };
  }, [free, key, mediaId, repository, tripId]);

  const current = image?.key === key && image.repository === repository ? image : null;
  const failed = current?.failed ?? false;
  const referenceUsable = usableReference(referenceImage);
  const referenceUrl =
    referenceUsable && referenceImage?.url
      ? original
        ? originalReferenceUrl(referenceImage.url)
        : referenceImage.url
      : null;
  const url =
    free || failed
      ? null
      : mediaId
        ? (current?.url ?? null)
        : referenceUsable
          ? (current?.url ?? referenceUrl)
          : null;
  const pendingReview = Boolean(
    referenceImage?.review_status?.match(/pending|needs|review_required|unverified/i),
  );
  const hint = free
    ? copy.modes.FREE
    : failed
      ? copy.imageUnavailable
      : mediaId
        ? !repository.media
          ? copy.imageUnavailable
          : url
            ? language === 'en'
              ? 'Uploaded outfit image'
              : 'Ảnh trang phục đã tải lên'
            : language === 'en'
              ? 'Loading outfit image'
              : 'Đang tải ảnh trang phục'
        : referenceImage?.usage_status === 'LINK_ONLY'
          ? language === 'en'
            ? 'Reference available at source only'
            : 'Ảnh tham khảo chỉ có thể xem tại nguồn'
          : referenceUsable
            ? pendingReview
              ? language === 'en'
                ? 'Reference image awaiting review'
                : 'Ảnh tham khảo đang chờ duyệt'
              : copy.images
            : language === 'en'
              ? 'No reference image'
              : 'Chưa có ảnh tham khảo';

  return (
    <span
      aria-hidden={decorative ? true : undefined}
      title={`${displayName} · ${hint}`}
      className={cn(
        'relative h-14 w-12 shrink-0 overflow-hidden rounded-xl bg-surface-muted text-muted-foreground',
        fit === 'contain' ? 'flex items-center justify-center' : 'grid place-items-center',
        className,
      )}
    >
      {url ? (
        <img
          src={url}
          alt={
            decorative
              ? ''
              : language === 'en'
                ? `Style illustration for ${displayName}`
                : `Ảnh minh họa cho phong cách ${displayName}`
          }
          className={
            fit === 'contain'
              ? 'block h-auto max-h-full w-auto max-w-full object-contain'
              : 'size-full object-cover'
          }
          style={mediaId || fit !== 'cover' || original ? undefined : outfitCoverStyle(name)}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            if (!mediaId && original && referenceImage?.url && url !== referenceImage.url) {
              setImage({ key, repository, url: referenceImage.url, failed: false });
              return;
            }
            current?.release?.();
            setImage({ key, repository, url: null, failed: true });
          }}
        />
      ) : showPlaceholderCaption ? (
        <span
          className={cn(
            'flex size-full flex-col items-center justify-center gap-1.5 px-2 py-1 text-center',
            free && 'bg-primary-soft/60 text-primary',
          )}
        >
          {free ? (
            <Shirt className="size-7 shrink-0" aria-hidden="true" />
          ) : (
            <ImageOff className="size-6 shrink-0" aria-hidden="true" />
          )}
          <span className="grid gap-0.5 text-[10px] leading-snug">
            {free ? (
              <>
                <strong>
                  {language === 'en' ? 'Your choice of clothing' : 'Tùy chọn trang phục'}
                </strong>
                <span>{language === 'en' ? 'Wear anything you like' : 'Mặc gì cũng được'}</span>
              </>
            ) : (
              <span>
                {mediaId && repository.media && !failed
                  ? language === 'en'
                    ? 'Loading image…'
                    : 'Đang tải ảnh…'
                  : language === 'en'
                    ? 'No outfit image yet'
                    : 'Chưa có ảnh mô tả'}
              </span>
            )}
          </span>
        </span>
      ) : (
        <Shirt className="size-5" aria-hidden="true" />
      )}
    </span>
  );
}
