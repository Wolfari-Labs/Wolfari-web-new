import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { type LucideIcon } from 'lucide-react';
import { RefreshCw } from '@/components/brand/icons';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogActions, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import type { BrandIconName } from '@/components/brand/brand-icons';
import { Field, Textarea } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import type { Fund, FundRepository } from '../fund-repository';
import { fundError } from '../fund-helpers';
import { useFundWrite } from '../queries';
import { celebrate } from '@/components/brand/confetti';

/**
 * One Finance action behind a confirmation dialog: says plainly what will happen, asks for a reason
 * when the server needs one, then runs the write and reads the Fund again.
 */
export function ActionButton({
  tripId,
  label,
  icon: Icon,
  variant = 'outline',
  title,
  description,
  confirmLabel,
  tone = 'primary',
  badge,
  reason,
  ready = true,
  children,
  run,
  done,
  disabled,
  onOpenChange,
  celebrateOnDone = false,
}: {
  tripId: string;
  label: string;
  icon?: LucideIcon;
  variant?: ButtonProps['variant'];
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  tone?: 'primary' | 'danger';
  /** The icon in the compass ring; the fund by default, a warning for what is hard to undo. */
  badge?: BrandIconName;
  /** Ask for a reason (required, trimmed). `readOnly` keeps a server-required wording. */
  reason?: { label: string; initial?: string; readOnly?: boolean; maxLength?: number };
  /** Extra fields rendered by the caller are valid. */
  ready?: boolean;
  children?: ReactNode;
  run: (repository: FundRepository, fund: Fund, reason: string) => Promise<unknown>;
  done: string;
  disabled?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Fire confetti on success: only for group milestones. */
  celebrateOnDone?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(reason?.initial ?? '');
  const [error, setError] = useState<string | null>(null);
  const act = useFundWrite(tripId, (repository, fund, value: string) =>
    run(repository, fund, value),
  );
  const change = (next: boolean) => {
    setOpen(next);
    setError(null);
    if (next) setText(reason?.initial ?? '');
    onOpenChange?.(next);
  };
  const canSubmit = ready && (!reason || text.trim().length > 0);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    act.mutate(text.trim(), {
      onSuccess: () => {
        toast({ title: done, tone: 'success' });
        if (celebrateOnDone) celebrate();
        change(false);
      },
      onError: (failure) => setError(t(fundError(failure))),
    });
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button size="sm" variant={variant} disabled={disabled}>
          {Icon && <Icon aria-hidden="true" />}
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={title}
        description={description}
        badge={{
          icon: badge ?? (tone === 'danger' ? 'warning' : 'fund'),
          tone: tone === 'danger' ? 'danger' : 'primary',
        }}
      >
        <form className="grid gap-4" onSubmit={submit} noValidate>
          {children}
          {reason && (
            <Field label={reason.label}>
              {(control) => (
                <Textarea
                  {...control}
                  rows={3}
                  value={text}
                  readOnly={reason.readOnly}
                  maxLength={reason.maxLength ?? 1024}
                  onChange={(event) => setText(event.target.value)}
                />
              )}
            </Field>
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <DialogActions>
            <Button type="button" variant="ghost" onClick={() => change(false)}>
              {t('fundAdvanced.common.cancel')}
            </Button>
            <Button
              type="submit"
              variant={tone === 'danger' ? 'danger' : 'primary'}
              loading={act.isPending}
              disabled={!canSubmit}
            >
              {confirmLabel ?? label}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A titled card on the advanced tabs. */
export function Panel({
  title,
  description,
  icon: Icon,
  actions,
  children,
  className,
  headingId,
}: {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  headingId: string;
}) {
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        'rounded-[20px] border border-border bg-surface p-5 shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-start gap-3">
        {Icon && (
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
            <Icon className="size-5" aria-hidden="true" />
          </span>
        )}
        {/* Wide enough to read on a phone; the actions wrap below instead of squeezing it. */}
        <div className="min-w-[13rem] flex-1">
          <h3 id={headingId} className="text-[15px] font-bold text-ink">
            {title}
          </h3>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** What a list shows before it has rows: loading, an error with retry, or an empty note. */
export function ListState({
  query,
  empty,
}: {
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  empty: string;
}) {
  const { t } = useTranslation();
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isPending)
    return (
      <div role="status" className="grid gap-2">
        <span className="sr-only">{t('fundAdvanced.common.loading')}</span>
        {[0, 1].map((index) => (
          <Skeleton key={index} className="h-16 rounded-2xl" />
        ))}
      </div>
    );
  return (
    <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
      {empty}
    </p>
  );
}

export function ReloadButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  const { t } = useTranslation();
  return (
    <Button size="sm" variant="ghost" onClick={onClick} disabled={busy}>
      <RefreshCw className={cn(busy && 'animate-spin')} aria-hidden="true" />
      {t('fundAdvanced.common.reload')}
    </Button>
  );
}
