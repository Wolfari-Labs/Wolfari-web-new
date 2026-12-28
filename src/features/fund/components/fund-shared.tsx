import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '@/features/account/components/profile-avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/input';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { TONES, type People } from '../fund-helpers';

export function Money({
  value,
  className,
  signed,
}: {
  value: string | bigint;
  className?: string;
  signed?: 'IN' | 'OUT';
}) {
  const { i18n } = useTranslation();
  return (
    <span className={cn('tabular-nums', className)}>
      {signed === 'IN' ? '+' : signed === 'OUT' ? '−' : ''}
      {formatVnd(value, i18n.language)}
    </span>
  );
}

export function Person({
  userId,
  people,
  size = 'sm',
}: {
  userId: string;
  people: People;
  size?: 'xs' | 'sm';
}) {
  const { t } = useTranslation();
  const name = people.name(userId);
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      {/* The name is written next to it; the avatar would only repeat it to screen readers. */}
      <span aria-hidden="true" className="contents">
        <MemberAvatar
          member={people.member?.(userId)}
          name={name}
          size="sm"
          className={cn(size === 'xs' && 'size-6 text-[11px] ring-1')}
        />
      </span>
      <span className="truncate">
        {name}
        {userId === people.me && <span className="text-muted-foreground"> ({t('fund.you')})</span>}
      </span>
    </span>
  );
}

export function StatusChip({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-bold whitespace-nowrap',
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

/** Asks for the reason a rejection needs, then runs it. */
export function ReasonDialog({
  open,
  title,
  onOpenChange,
  onConfirm,
  pending,
}: {
  open: boolean;
  title: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string) => void;
  pending: boolean;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setReason('');
        onOpenChange(next);
      }}
    >
      <DialogContent title={title} badge={{ icon: 'error', tone: 'danger' }}>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (reason.trim()) onConfirm(reason.trim());
          }}
        >
          <Field label={t('fund.reason')}>
            {(control) => (
              <Textarea
                {...control}
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                rows={3}
              />
            )}
          </Field>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="danger" loading={pending} disabled={!reason.trim()}>
              {t('fund.rejectConfirm')}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
