import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useDresscodeCopy } from './dresscode-copy';
import { outfitDisplayName } from './dresscode-model';
import { OutfitDetailDialog } from './outfit-detail-dialog';
import { visibleOutfitLibrary } from './outfit-library-model';
import { outfitPrimaryColor } from './outfit-primary-color';
import { OutfitThumbnail } from './outfit-thumbnail';
import { useLoopingOutfitCarousel } from './use-looping-outfit-carousel';
import type {
  DresscodeRepository,
  OutfitColor,
  OutfitSuggestion,
  Workflow,
} from './dresscode-types';
import styles from './dresscode-empty-state.module.css';

interface StylePreview {
  outfit: OutfitSuggestion;
  color: OutfitColor;
}

export function DresscodeExploreStyles({
  state,
  repository,
  busy = false,
  onCreate,
}: {
  state: Workflow;
  repository: DresscodeRepository;
  busy?: boolean;
  onCreate: (
    origin: HTMLButtonElement,
    outfit?: OutfitSuggestion,
    color?: OutfitColor,
    title?: string,
  ) => void;
}) {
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
        { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
        signal,
        state.plan_version,
      );
    },
    enabled: Boolean(repository.library) && !busy,
    retry: false,
    staleTime: 60_000,
  });
  const explore: StylePreview[] = visibleOutfitLibrary(library.data?.catalog ?? [])
    .filter(
      (outfit, index, all) =>
        outfit.id.trim() &&
        outfit.name.trim() &&
        all.findIndex((candidate) => candidate.id === outfit.id) === index,
    )
    .map((outfit) => ({ outfit, color: outfitPrimaryColor(outfit) }));
  const carouselStyles = explore.length
    ? Array.from({ length: Math.ceil(4 / explore.length) }, () => explore).flat()
    : [];
  const carousel = useLoopingOutfitCarousel(carouselStyles.length);
  const { viewportRef } = carousel;
  const previewName = preview
    ? english
      ? preview.outfit.name
      : outfitDisplayName(preview.outfit.name)
    : '';
  const openStyle = (style: StylePreview, origin: HTMLButtonElement) => {
    previewOrigin.current = origin;
    setPreview(style);
  };
  const renderStyle = (style: StylePreview, keyboardAccessible: boolean) => {
    const { outfit, color } = style;
    const name = english ? outfit.name : outfitDisplayName(outfit.name);
    return (
      <article className={`${styles.card} ${styles.compactCard}`}>
        <div className={styles.photo}>
          <button
            type="button"
            className={styles.photoButton}
            tabIndex={keyboardAccessible ? undefined : -1}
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
          <h3>
            <button
              type="button"
              className={styles.compactNameButton}
              tabIndex={keyboardAccessible ? undefined : -1}
              onClick={(event) => openStyle(style, event.currentTarget)}
            >
              {name}
            </button>
          </h3>
          <i
            className={styles.compactSwatch}
            style={{ backgroundColor: color.hex }}
            aria-hidden="true"
          />
        </div>
      </article>
    );
  };

  return (
    <>
      <div className={styles.sectionHeading}>
        <h2 className={styles.exploreHeading}>{english ? 'Explore more' : 'Khám phá thêm'}</h2>
      </div>
      {explore.length ? (
        <div className={styles.carouselWrap}>
          <div className={styles.carouselControls}>
            <button
              type="button"
              aria-label={english ? 'Previous styles' : 'Mẫu trước'}
              onClick={carousel.scrollPrevious}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={english ? 'Next styles' : 'Mẫu tiếp theo'}
              onClick={carousel.scrollNext}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
          {/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- The native scroll region supports focus, arrow keys and dragging. */}
          <section
            ref={viewportRef}
            className={styles.carousel}
            aria-label={english ? 'Clothing style library' : 'Các mẫu trong thư viện'}
            aria-roledescription={english ? 'carousel' : 'băng chuyền'}
            tabIndex={0}
            onScroll={carousel.onScroll}
            onWheel={carousel.onWheel}
            onPointerDown={carousel.onPointerDown}
            onPointerMove={carousel.onPointerMove}
            onPointerUp={carousel.onPointerUp}
            onPointerCancel={carousel.onPointerCancel}
            onPointerLeave={carousel.onPointerLeave}
            onClickCapture={carousel.onClickCapture}
            onKeyDown={carousel.onKeyDown}
            onDragStart={carousel.onDragStart}
          >
            {[0, 1, 2].flatMap((cycle) =>
              carouselStyles.map((style, index) => (
                <div
                  key={`${cycle}:${index}:${style.outfit.id}`}
                  className={styles.carouselSlide}
                  role="group"
                  aria-roledescription={english ? 'slide' : 'thẻ'}
                  aria-label={`${(index % explore.length) + 1}/${explore.length}`}
                  aria-hidden={cycle !== 1 ? true : undefined}
                >
                  {renderStyle(style, cycle === 1)}
                </div>
              )),
            )}
          </section>
          {/* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
        </div>
      ) : (
        <p className={styles.libraryNotice} role="status">
          {library.isLoading
            ? english
              ? 'Loading styles…'
              : 'Đang tải mẫu…'
            : english
              ? 'No library styles are available right now.'
              : 'Chưa có mẫu trong thư viện.'}
        </p>
      )}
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
    </>
  );
}
