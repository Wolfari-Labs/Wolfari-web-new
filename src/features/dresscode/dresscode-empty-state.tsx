import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDresscodeCopy } from './dresscode-copy';
import { DresscodeExploreStyles } from './dresscode-explore-styles';
import { comparePreviewOutfits } from './dresscode-suggestion-model';
import { outfitDisplayName } from './dresscode-model';
import { OutfitDetailDialog } from './outfit-detail-dialog';
import { visibleOutfitLibrary } from './outfit-library-model';
import { outfitPrimaryColor } from './outfit-primary-color';
import { OutfitThumbnail } from './outfit-thumbnail';
import type {
  DresscodeRepository,
  OutfitColor,
  OutfitSuggestion,
  Workflow,
} from './dresscode-types';
import styles from './dresscode-empty-state.module.css';

export interface DresscodeEmptyStateProps {
  state: Workflow;
  repository: DresscodeRepository;
  busy?: boolean;
  onCreate: (
    origin: HTMLButtonElement,
    outfit?: OutfitSuggestion,
    color?: OutfitColor,
    title?: string,
  ) => void;
  onRecommend: (origin: HTMLButtonElement) => void;
}

interface StylePreview {
  outfit: OutfitSuggestion;
  color: OutfitColor;
}

const tripScope = { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] } as const;
// Editorial order for popular library picks, independent of itinerary match scores.
const popularLibraryOrder = new Map(
  [
    'casual_nang_dong',
    'streetwear_phom_rong',
    'thanh_lich_thanh_thi',
    'phoi_lop_troi_mat',
    'sporty_nang_dong',
    'nghi_duong_bien',
  ].map((id, index) => [id, index]),
);

export function DresscodeEmptyState({
  state,
  repository,
  busy = false,
  onCreate,
  onRecommend,
}: DresscodeEmptyStateProps) {
  const { language } = useDresscodeCopy();
  const english = language === 'en';
  const previewOrigin = useRef<HTMLButtonElement | null>(null);
  const [preview, setPreview] = useState<StylePreview | null>(null);
  const library = useQuery({
    queryKey: ['dresscode-empty-catalog', state.trip_id, state.plan_version],
    queryFn: ({ signal }) => {
      if (!repository.library) throw new Error('Dresscode library unavailable');
      return repository.library(
        state.trip_id,
        { ...tripScope, activity_ids: [] },
        signal,
        state.plan_version,
      );
    },
    enabled: Boolean(repository.library) && !busy,
    retry: false,
    staleTime: 60_000,
  });
  const catalog = visibleOutfitLibrary(library.data?.catalog ?? []).filter(
    (outfit, index, all) =>
      outfit.id.trim() &&
      outfit.name.trim() &&
      all.findIndex((candidate) => candidate.id === outfit.id) === index,
  );
  const ranked = [...(library.data?.top_scored_outfits ?? [])]
    .filter(
      (outfit): outfit is OutfitSuggestion & { score: number } =>
        Boolean(outfit.id.trim() && outfit.name.trim()) &&
        !outfit.catalog_only &&
        typeof outfit.score === 'number' &&
        Number.isFinite(outfit.score) &&
        outfit.score >= 0 &&
        outfit.score <= 1,
    )
    .sort(comparePreviewOutfits)
    .filter(
      (outfit, index, all) => all.findIndex((candidate) => candidate.id === outfit.id) === index,
    )
    .slice(0, 3);
  const featured: StylePreview[] = ranked.map((outfit) => ({
    outfit: { ...catalog.find((item) => item.id === outfit.id), ...outfit },
    color: outfitPrimaryColor(outfit),
  }));
  const featuredIds = new Set(ranked.map((outfit) => outfit.id));
  const popular = [...catalog].sort(
    (left, right) =>
      (popularLibraryOrder.get(left.id) ?? popularLibraryOrder.size) -
      (popularLibraryOrder.get(right.id) ?? popularLibraryOrder.size),
  );
  for (const outfit of popular) {
    if (featured.length >= 3) break;
    if (featuredIds.has(outfit.id)) continue;
    featured.push({
      outfit: { ...outfit, score: null },
      color: outfitPrimaryColor(outfit),
    });
    featuredIds.add(outfit.id);
  }
  const previewName = preview
    ? english
      ? preview.outfit.name
      : outfitDisplayName(preview.outfit.name)
    : '';
  const openStyle = (style: StylePreview, origin: HTMLButtonElement) => {
    previewOrigin.current = origin;
    setPreview(style);
  };
  const renderStyle = (style: StylePreview) => {
    const { outfit, color } = style;
    const name = english ? outfit.name : outfitDisplayName(outfit.name);
    return (
      <article className={styles.card} key={outfit.id}>
        <div className={styles.photo}>
          <button
            type="button"
            className={styles.photoButton}
            aria-label={english ? `View ${name}` : `Xem mẫu ${name}`}
            onClick={(event) => openStyle(style, event.currentTarget)}
          >
            <OutfitThumbnail
              name={outfit.name}
              repository={repository}
              tripId={state.trip_id}
              version={state.plan_version}
              mediaId={outfit.media_ids?.[0]}
              referenceImage={outfit.reference_image}
              className={styles.thumbnail}
            />
          </button>
        </div>
        <div className={styles.details}>
          <h3>{name}</h3>
          <div className={styles.cardFooter}>
            <span className={styles.color}>
              <i style={{ backgroundColor: color.hex }} />
              {color.name_vi}
            </span>
            <button
              type="button"
              className={styles.viewButton}
              aria-label={english ? `Details of ${name}` : `Xem chi tiết mẫu ${name}`}
              onClick={(event) => openStyle(style, event.currentTarget)}
            >
              {english ? 'View style' : 'Xem mẫu'} <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <section
      className={styles.emptyState}
      aria-label={english ? 'Start a dress code' : 'Bắt đầu tạo trang phục'}
    >
      <div className={styles.welcome}>
        <span className={styles.welcomeIcon} aria-hidden="true">
          <Sparkles />
        </span>
        <div className={styles.welcomeCopy}>
          <strong>{english ? 'No dress codes yet' : 'Chưa có trang phục nào'}</strong>
          <p>
            {english
              ? 'Choose a scope so Wolfari can suggest a matching style.'
              : 'Chọn phạm vi để Wolfari gợi ý phong cách phù hợp.'}
          </p>
        </div>
        {state.permissions.can_edit && (
          <Button
            className={styles.recommendButton}
            disabled={busy}
            onClick={(event) => onRecommend(event.currentTarget)}
          >
            <span>
              <Sparkles aria-hidden="true" />
              {english ? 'Get suggestions' : 'Nhận gợi ý'}
            </span>
            <ArrowRight aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className={styles.sectionHeading}>
        <h2>{english ? 'Featured styles' : 'Mẫu nổi bật'}</h2>
      </div>
      <div className={styles.featuredGrid}>
        {featured.map((style) => renderStyle(style))}
        {!featured.length && (
          <p className={styles.libraryNotice} role="status">
            {library.isLoading
              ? english
                ? 'Finding the best styles for your trip…'
                : 'Đang tìm mẫu phù hợp nhất cho cả chuyến đi…'
              : english
                ? 'No styles match the whole trip yet. Explore the library below.'
                : 'Chưa có mẫu phù hợp cho cả chuyến đi. Bạn có thể khám phá thư viện bên dưới.'}
          </p>
        )}
      </div>
      <DresscodeExploreStyles
        state={state}
        repository={repository}
        busy={busy}
        onCreate={onCreate}
      />

      {preview && (
        <OutfitDetailDialog
          outfit={preview.outfit}
          color={preview.color}
          repository={repository}
          tripId={state.trip_id}
          version={state.plan_version}
          busy={busy}
          canUse={state.permissions.can_edit}
          onUse={() => {
            if (!previewOrigin.current) return;
            onCreate(previewOrigin.current, preview.outfit, preview.color, previewName);
            setPreview(null);
          }}
          onClose={() => setPreview(null)}
          onCloseAutoFocus={(event) => {
            if (document.querySelector('[role="dialog"][data-state="open"]')) {
              event.preventDefault();
              return;
            }
            if (previewOrigin.current?.isConnected) {
              event.preventDefault();
              previewOrigin.current.focus();
            }
          }}
        />
      )}
    </section>
  );
}
