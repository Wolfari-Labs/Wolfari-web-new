import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { Check, Shirt } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDresscodeCopy } from './dresscode-copy';
import type { DresscodeRepository } from './dresscode-types';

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
  version: number;
  free?: boolean;
}

/** A selectable outfit with its private reference image; the image never defines the rule. */
export function OutfitCard({
  name,
  selected,
  onSelect,
  repository,
  tripId,
  mediaId,
  version,
  free = false,
  role,
  className,
  ...props
}: OutfitCardProps) {
  const { copy, language } = useDresscodeCopy();
  const key = JSON.stringify([tripId, mediaId, version, free]);
  const [image, setImage] = useState<{ key: string; blob: Blob | null; failed: boolean }>({
    key,
    blob: null,
    failed: false,
  });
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
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const placeholder = free
    ? copy.modes.FREE
    : image.key === key && image.failed
      ? copy.imageUnavailable
      : language === 'en'
        ? 'No reference image'
        : 'Chưa có ảnh tham khảo';
  return (
    <button
      type="button"
      role={role}
      aria-label={name}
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
      <span className="px-1 pt-0.5 text-sm font-semibold break-words text-ink">{name}</span>
      <span className="relative block aspect-[4/3] overflow-hidden rounded-xl bg-surface-muted">
        {url ? (
          <img
            src={url}
            alt={copy.images}
            className="size-full object-cover"
            loading="lazy"
            onError={() => setImage({ key, blob: null, failed: true })}
          />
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
  );
}
