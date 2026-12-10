import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Plus, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useDresscodeCopy } from './dresscode-copy';
import { normalizeHex, outfitDisplayName } from './dresscode-model';
import { outfitScopeReady } from './outfit-context-model';
import {
  loadDresscodeSuggestions,
  type SuggestedDresscodeLook,
} from './dresscode-suggestion-model';
import { OutfitThumbnail } from './outfit-thumbnail';
import type { DresscodeRepository, Scope, Workflow } from './dresscode-types';
import styles from './dresscode-look-choices.module.css';

export function SuggestedDresscodeLooks({
  state,
  repository,
  scope,
  disabled,
  selectedOutfitId,
  selectedColorHex,
  selectedLooks,
  onChoose,
  onCustom,
}: {
  state: Workflow;
  repository: DresscodeRepository;
  scope: Scope;
  disabled: boolean;
  selectedOutfitId?: string | null;
  selectedColorHex?: string;
  selectedLooks?: { outfitId: string; colorHex: string }[];
  onChoose: (look: SuggestedDresscodeLook) => void;
  onCustom?: () => void;
}) {
  const { language } = useDresscodeCopy();
  const english = language === 'en';
  const context = JSON.stringify([state.trip_id, state.plan_version, scope]);
  const [selectionContext, setSelectionContext] = useState(context);
  const ready = outfitScopeReady(scope);
  const suggestions = useQuery({
    queryKey: ['dresscode-look-choices', state.trip_id, state.plan_version, scope],
    queryFn: ({ signal }) =>
      loadDresscodeSuggestions(repository, state.trip_id, scope, state.plan_version, signal),
    enabled: ready && !disabled,
    staleTime: 60_000,
    retry: false,
  });
  const looks = (suggestions.data?.looks ?? []).slice(0, 3);
  const customAction = onCustom ? (
    <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onCustom}>
      <Plus aria-hidden="true" />
      {english ? 'Create your own dress code' : 'Tự tạo trang phục'}
    </Button>
  ) : null;

  if (!ready) {
    return (
      <div className={styles.feedback} role="status">
        <p>
          {english
            ? 'Choose the scope to see ready-made outfits.'
            : 'Chọn phạm vi để xem các mẫu trang phục có sẵn.'}
        </p>
      </div>
    );
  }

  if (suggestions.isFetching || suggestions.isPending) {
    return (
      <div className={styles.feedback} role="status">
        <Sparkles aria-hidden="true" />
        <p>{english ? 'Finding matching outfits…' : 'Đang tìm mẫu trang phục phù hợp…'}</p>
      </div>
    );
  }

  if (suggestions.isError) {
    return (
      <div className={styles.feedback} role="alert">
        <p>
          {english
            ? 'Outfit suggestions could not be loaded.'
            : 'Chưa tải được các mẫu trang phục gợi ý.'}
        </p>
        <div className={styles.feedbackActions}>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => void suggestions.refetch()}
          >
            <RefreshCw aria-hidden="true" />
            {english ? 'Try again' : 'Thử lại'}
          </Button>
          {customAction}
        </div>
      </div>
    );
  }

  if (!looks.length) {
    return (
      <div className={styles.feedback} role="status">
        <p>
          {english
            ? 'There are no complete outfit suggestions for this scope yet.'
            : 'Chưa có mẫu trang phục phù hợp cho phạm vi này.'}
        </p>
        {customAction}
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <div
        className={styles.grid}
        role="group"
        aria-label={english ? 'Ready-made dress codes' : 'Các mẫu trang phục có sẵn'}
      >
        {looks.map((look) => {
          const { outfit, color } = look;
          const name = outfitDisplayName(outfit.name);
          const selected =
            selectionContext === context &&
            (selectedLooks
              ? selectedLooks.some(
                  (selectedLook) =>
                    selectedLook.outfitId === outfit.id &&
                    normalizeHex(selectedLook.colorHex) === normalizeHex(color.hex),
                )
              : selectedOutfitId === outfit.id &&
                normalizeHex(selectedColorHex ?? '') === normalizeHex(color.hex));
          return (
            <button
              key={`${outfit.id}:${color.hex}`}
              type="button"
              className={cn(styles.card, selected && styles.selected)}
              aria-label={`${english ? 'Choose outfit' : 'Chọn mẫu'} ${name} · ${color.name_vi}`}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => {
                if (disabled || suggestions.isFetching || suggestions.isError) return;
                setSelectionContext(context);
                onChoose(look);
              }}
            >
              <span className={styles.photo}>
                <OutfitThumbnail
                  name={outfit.name}
                  repository={repository}
                  tripId={state.trip_id}
                  version={state.plan_version}
                  mediaId={outfit.media_ids?.[0]}
                  referenceImage={outfit.reference_image}
                  fit="cover"
                  className={styles.thumbnail}
                />
                {selected && (
                  <span className={styles.check} aria-hidden="true">
                    <Check />
                  </span>
                )}
              </span>
              <span className={styles.summary}>
                <strong>{name}</strong>
                <span className={styles.color}>
                  <i style={{ backgroundColor: color.hex }} aria-hidden="true" />
                  {color.name_vi}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
