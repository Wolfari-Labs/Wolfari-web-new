import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDresscodeCopy } from './dresscode-copy';
import type { Command, DresscodeRepository } from './dresscode-types';

function validImage(file: File) {
  return (
    ['image/jpeg', 'image/png'].includes(file.type) && file.size <= 2 * 1024 * 1024 && file.size > 0
  );
}

function ReferenceImage({
  repository,
  tripId,
  mediaId,
  version,
  onCommand,
  owner,
  disabled,
}: {
  repository: DresscodeRepository;
  tripId: string;
  mediaId: string;
  version: number;
  onCommand?: (command: Command) => Promise<void>;
  owner?: boolean;
  disabled?: boolean;
}) {
  const { copy } = useDresscodeCopy();
  const [image, setImage] = useState<{ blob: Blob | null; error: boolean }>({
    blob: null,
    error: false,
  });
  useEffect(() => {
    if (!repository.media) return;
    const controller = new AbortController();
    void repository.media(tripId, mediaId, controller.signal).then(
      (blob) => {
        if (!controller.signal.aborted) setImage({ blob, error: false });
      },
      () => {
        if (!controller.signal.aborted) setImage({ blob: null, error: true });
      },
    );
    return () => controller.abort();
  }, [repository, tripId, mediaId, version]);
  const url = useMemo(() => (image.blob ? URL.createObjectURL(image.blob) : null), [image.blob]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function moderate(kind: 'media-hide' | 'media-report') {
    const reason = window.prompt(copy.reportReason, copy.reportDefault);
    if (reason?.trim()) await onCommand?.({ kind, media_id: mediaId, reason: reason.trim() });
  }
  return (
    <div className="grid min-w-0 gap-1">
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
          className="block overflow-hidden rounded-xl border border-border"
        >
          <img
            src={url}
            alt={copy.images}
            className="aspect-square w-full object-cover"
            loading="lazy"
          />
        </a>
      ) : (
        <span
          role={image.error ? 'status' : undefined}
          className="grid aspect-square place-items-center rounded-xl bg-surface-muted p-2 text-center text-xs text-muted-foreground"
        >
          {image.error ? copy.imageUnavailable : copy.images}
        </span>
      )}
      {onCommand && (
        <div className="flex flex-wrap gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="min-h-8 rounded-xl px-2.5 text-xs"
            disabled={disabled}
            onClick={() => void moderate('media-report').catch(() => undefined)}
          >
            {copy.report}
          </Button>
          {owner && (
            <Button
              size="sm"
              variant="ghost"
              className="min-h-8 rounded-xl px-2.5 text-xs"
              disabled={disabled || image.error}
              onClick={() => void moderate('media-hide').catch(() => undefined)}
            >
              {copy.hide}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function ReferenceGallery({
  repository,
  tripId,
  mediaIds,
  version,
  owner,
  disabled,
  onCommand,
  onRemove,
}: {
  repository: DresscodeRepository;
  tripId: string;
  mediaIds: string[];
  version: number;
  owner?: boolean;
  disabled?: boolean;
  onCommand?: (command: Command) => Promise<void>;
  onRemove?: (mediaId: string) => void;
}) {
  const { copy } = useDresscodeCopy();
  if (!mediaIds.length) return null;
  return (
    <section className="grid gap-2" aria-label={copy.images}>
      <p className="text-xs text-muted-foreground">
        {copy.images} · {copy.imageHint}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {mediaIds.map((mediaId) => (
          <div key={mediaId} className="relative">
            <ReferenceImage
              repository={repository}
              tripId={tripId}
              mediaId={mediaId}
              version={version}
              owner={owner}
              disabled={disabled}
              onCommand={onCommand}
            />
            {onRemove && (
              <Button
                variant="outline"
                size="icon"
                className="absolute top-2 right-2 size-8 rounded-full border-border bg-surface/95 p-0 text-ink shadow-sm"
                aria-label={copy.removeImage}
                title={copy.removeImage}
                disabled={disabled}
                onClick={() => onRemove(mediaId)}
              >
                <X aria-hidden="true" />
              </Button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function MediaPicker({
  repository,
  tripId,
  mediaIds,
  version,
  disabled,
  onChange,
  onBusy,
}: {
  repository: DresscodeRepository;
  tripId: string;
  mediaIds: string[];
  version: number;
  disabled?: boolean;
  onChange: (ids: string[]) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const { copy } = useDresscodeCopy();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  async function upload(files: File[]) {
    if (!repository.uploadMedia || !files.length || busyRef.current || disabled) return;
    if (mediaIds.length + files.length > 1 || files.some((file) => !validImage(file))) {
      setError(copy.imageInvalid);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    onBusy?.(true);
    setError('');
    const uploaded: string[] = [];
    try {
      for (const file of files) {
        const result = await repository.uploadMedia(tripId, file);
        uploaded.push(result.media_id ?? result.image_id);
      }
    } catch {
      setError(copy.uploadError);
    } finally {
      if (uploaded.length) onChange([...mediaIds, ...uploaded]);
      busyRef.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }
  return (
    <div className="grid gap-2">
      <ReferenceGallery
        repository={repository}
        tripId={tripId}
        mediaIds={mediaIds}
        version={version}
        disabled={disabled || busy}
        onRemove={(mediaId) => onChange(mediaIds.filter((id) => id !== mediaId))}
      />
      {!mediaIds.length &&
        (repository.uploadMedia ? (
          <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 justify-self-start rounded-xl border border-border bg-surface px-3 text-sm font-semibold text-ink transition-colors focus-within:ring-3 focus-within:ring-ring/25 hover:bg-surface-muted has-[:disabled]:cursor-default has-[:disabled]:opacity-50">
            <ImagePlus className="size-4" aria-hidden="true" />
            {copy.addImages}
            <input
              type="file"
              accept="image/jpeg,image/png"
              className="sr-only"
              disabled={disabled || busy}
              onChange={(event) => {
                void upload(Array.from(event.target.files ?? []));
                event.target.value = '';
              }}
            />
          </label>
        ) : (
          <p className="text-xs text-muted-foreground">{copy.noImageService}</p>
        ))}
      <p className="text-xs text-muted-foreground">{copy.imageHint}</p>
      {busy && (
        <p role="status" className="text-sm">
          {copy.addImages}…
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
