import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { Plan } from '../plan-repository';
import type { Page } from './api';
import type { Draft, Review } from './draft';

const Summary = lazy(async () => ({
  default: (await import('./validation-panel')).ValidationSummary,
}));
export interface Prompt {
  kind: Draft['kind'];
  loading?: boolean;
  unsupported?: Extract<Review, { unsupported: string }>['unsupported'];
  page?: Page;
  cooldown?: number;
  overLimit?: boolean;
}

export function Confirmation({
  prompt,
  plan,
  timeZone,
  finish,
}: {
  prompt: Prompt;
  plan: Plan;
  timeZone: string;
  finish: (ok: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const apply = prompt.kind === 'apply';
  const reasons = {
    day: en
      ? 'This move changes a day without a time.'
      : 'Thao tác đổi ngày hoặc sắp xếp này thiếu giờ.',
    time: en ? 'This edit removes a saved time.' : 'Thao tác này bỏ giờ đã đặt.',
    place: en ? 'The selected place has changed.' : 'Địa điểm của hoạt động đã thay đổi.',
    new: en
      ? 'This visit needs a saved place and both times for a complete check.'
      : 'Cần địa điểm đã lưu và đủ giờ bắt đầu, kết thúc để kiểm tra lượt ghé này.',
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) finish(false);
      }}
    >
      <DialogContent
        title={
          apply
            ? en
              ? 'Review changes before applying'
              : 'Kiểm tra trước khi áp dụng'
            : en
              ? 'Review before saving'
              : 'Kiểm tra trước khi lưu'
        }
        className="sm:w-[min(94vw,38rem)]"
      >
        <Suspense fallback={<p role="status">{t('common.loading')}</p>}>
          <div className="mb-4 grid min-w-0 gap-3 text-sm break-words" aria-live="polite">
            {prompt.loading ? (
              <p role="status">{en ? 'Checking this draft…' : 'Đang kiểm tra bản nháp…'}</p>
            ) : prompt.page ? (
              <Summary page={prompt.page} plan={plan} timeZone={timeZone} />
            ) : prompt.unsupported ? (
              <p>
                {reasons[prompt.unsupported]}{' '}
                {en
                  ? 'DSS could not check this draft. Only local checks apply.'
                  : 'DSS chưa kiểm tra được bản nháp này. Chỉ có kiểm tra tại chỗ.'}
              </p>
            ) : (
              <p role="alert">
                {prompt.overLimit
                  ? en
                    ? 'This scope exceeds the DSS limit. Select fewer days or visits.'
                    : 'Phạm vi vượt giới hạn DSS. Hãy chọn ít ngày hoặc lượt ghé hơn.'
                  : en
                    ? 'The check is unavailable. Travel and timing conflicts may remain.'
                    : 'Chưa kiểm tra được lịch. Có thể còn trùng giờ hoặc thiếu thời gian di chuyển.'}{' '}
                {prompt.cooldown
                  ? en
                    ? 'Try again in ' + prompt.cooldown + 's.'
                    : 'Thử lại sau ' + prompt.cooldown + ' giây.'
                  : null}
              </p>
            )}
          </div>
          <DialogActions>
            <Button variant="ghost" onClick={() => finish(false)}>
              {en ? 'Back to editing' : 'Quay lại chỉnh sửa'}
            </Button>
            {!prompt.loading && (
              <Button onClick={() => finish(true)}>
                {apply
                  ? en
                    ? 'Confirm apply'
                    : 'Xác nhận áp dụng'
                  : en
                    ? 'Save anyway'
                    : 'Vẫn lưu'}
              </Button>
            )}
          </DialogActions>
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}
