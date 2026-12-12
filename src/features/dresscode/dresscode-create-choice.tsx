import { useId } from 'react';
import { ArrowLeft, ArrowRight, Check, Vote } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useDresscodeCopy } from './dresscode-copy';
import styles from './dresscode-create-choice.module.css';

export function DresscodeCreateChoice({
  canConfirm,
  disabled,
  canDismiss,
  onChoose,
  onBack,
  backLabel,
  onClose,
  onCloseAutoFocus,
}: {
  canConfirm: boolean;
  disabled: boolean;
  canDismiss: boolean;
  onChoose: (finish: 'direct' | 'poll') => void;
  onBack?: () => void;
  backLabel?: string;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const directDescription = useId();
  const pollDescription = useId();

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && canDismiss) onClose();
      }}
    >
      <DialogContent
        title={
          <>
            <span className={styles.overline} aria-hidden="true">
              {english ? 'WOLFARI / DRESSCODE' : 'WOLFARI / TRANG PHỤC'}
            </span>
            <span className={styles.title}>{copy.add}</span>
          </>
        }
        description={
          english ? 'How would you like to create your dress code?' : 'Bạn muốn tạo bằng cách nào?'
        }
        closeDisabled={!canDismiss}
        onCloseAutoFocus={onCloseAutoFocus}
        className={styles.dialog}
      >
        <div className={cn(styles.choices, !canConfirm && styles.singleChoice)}>
          {canConfirm && (
            <button
              type="button"
              className={styles.choice}
              aria-label={copy.addDirect}
              aria-describedby={directDescription}
              disabled={disabled}
              onClick={() => onChoose('direct')}
            >
              <span className={cn(styles.icon, styles.directIcon)} aria-hidden="true">
                <Check />
              </span>
              <strong>{copy.addDirect}</strong>
              <span id={directDescription} className={styles.description}>
                {english
                  ? 'Set the group’s dress code now and show it in your outfit schedule.'
                  : 'Chốt trang phục ngay cho nhóm, hiển thị trong lịch mặc đồ.'}
              </span>
              <span className={styles.continue} aria-hidden="true">
                {english ? 'Continue' : 'Tiếp tục'}
                <ArrowRight />
              </span>
            </button>
          )}
          <button
            type="button"
            className={styles.choice}
            aria-label={copy.createPoll}
            aria-describedby={pollDescription}
            disabled={disabled}
            onClick={() => onChoose('poll')}
          >
            <span className={cn(styles.icon, styles.pollIcon)} aria-hidden="true">
              <Vote />
            </span>
            <strong>{copy.createPoll}</strong>
            <span id={pollDescription} className={styles.description}>
              {english
                ? 'Prepare complete outfit options, then let the group choose one together.'
                : 'Lưu nhiều bộ phối hoàn chỉnh rồi cùng chọn một bộ.'}
            </span>
            <span className={styles.continue} aria-hidden="true">
              {english ? 'Continue' : 'Tiếp tục'}
              <ArrowRight />
            </span>
          </button>
        </div>
        {onBack && (
          <footer className={styles.footer}>
            <button
              type="button"
              className={styles.backButton}
              disabled={disabled || !canDismiss}
              onClick={onBack}
            >
              <ArrowLeft aria-hidden="true" />
              {backLabel ?? (english ? 'Back' : 'Quay lại')}
            </button>
          </footer>
        )}
      </DialogContent>
    </Dialog>
  );
}
