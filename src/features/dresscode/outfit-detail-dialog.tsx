import { ArrowRight, Maximize2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { useDresscodeCopy } from './dresscode-copy';
import { outfitDisplayName } from './dresscode-model';
import { outfitPrimaryColor } from './outfit-primary-color';
import { OutfitThumbnail } from './outfit-thumbnail';
import type { DresscodeRepository, OutfitColor, OutfitSuggestion } from './dresscode-types';
import styles from './outfit-detail-dialog.module.css';

export function OutfitDetailDialog({
  outfit,
  color = outfitPrimaryColor(outfit),
  repository,
  tripId,
  version,
  busy = false,
  canUse = true,
  onUse,
  onClose,
  onCloseAutoFocus,
}: {
  outfit: OutfitSuggestion;
  color?: OutfitColor;
  repository: DresscodeRepository;
  tripId: string;
  version: number;
  busy?: boolean;
  canUse?: boolean;
  onUse: () => void;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { language } = useDresscodeCopy();
  const english = language === 'en';
  const title = english ? 'Clothing style details' : 'Chi tiết mẫu trang phục';
  const name = english ? outfit.name : outfitDisplayName(outfit.name);
  const description = outfit.recognition || outfit.outfit_examples?.[0] || outfit.reason;
  const mediaId = outfit.media_ids?.[0];
  const canViewImage = mediaId
    ? Boolean(repository.media)
    : outfit.reference_image?.usage_status === 'REFERENCE_ONLY' &&
      Boolean(outfit.reference_image.url);

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        title={title}
        variant="cover"
        className={styles.dialog}
        closeDisabled={busy}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <div className={styles.header}>
          <span className={styles.headerIcon} aria-hidden="true">
            <Sparkles />
          </span>
          <h2 aria-hidden="true">{title}</h2>
        </div>
        <div className={styles.layout}>
          <div className={styles.hero}>
            <OutfitThumbnail
              name={outfit.name}
              repository={repository}
              tripId={tripId}
              version={version}
              mediaId={mediaId}
              referenceImage={outfit.reference_image}
              decorative={false}
              className={styles.image}
            />
            {canViewImage && (
              <Dialog>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    className={styles.zoomButton}
                    aria-label={
                      english ? 'View original outfit image' : 'Xem toàn bộ ảnh trang phục'
                    }
                    title={english ? 'View original image' : 'Xem ảnh gốc'}
                  >
                    <Maximize2 aria-hidden="true" />
                  </button>
                </DialogTrigger>
                <DialogContent
                  title={english ? 'Original outfit image' : 'Ảnh gốc trang phục'}
                  variant="cover"
                  className={styles.imageDialog}
                >
                  <OutfitThumbnail
                    name={outfit.name}
                    repository={repository}
                    tripId={tripId}
                    version={version}
                    mediaId={mediaId}
                    referenceImage={outfit.reference_image}
                    decorative={false}
                    fit="contain"
                    original
                    className={styles.fullImage}
                  />
                </DialogContent>
              </Dialog>
            )}
          </div>
          <div className={styles.body}>
            <div className={styles.heading}>
              <p className={styles.eyebrow}>{english ? 'Group style' : 'Phong cách nhóm'}</p>
              <h3>{name}</h3>
            </div>
            <div className={styles.colorSection}>
              <p className={styles.colorLabel}>{english ? 'Main colour' : 'Màu chủ đạo'}</p>
              <div className={styles.color}>
                <i style={{ backgroundColor: color.hex }} aria-hidden="true" />
                <p>
                  <strong>{color.name_vi}</strong>
                  <span>{color.hex}</span>
                </p>
              </div>
            </div>
            {description && <p className={styles.description}>{description}</p>}
            {canUse && (
              <div className={styles.actions}>
                <Button className={styles.useButton} disabled={busy} onClick={onUse}>
                  {english ? 'Use this style' : 'Dùng mẫu này'}
                  <ArrowRight aria-hidden="true" />
                </Button>
                <p className={styles.helper}>
                  {english
                    ? 'You can edit this style before applying it to your trip'
                    : 'Có thể chỉnh sửa trước khi áp dụng cho chuyến đi'}
                </p>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
