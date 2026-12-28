import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { type LucideIcon } from 'lucide-react';
import { RefreshCw } from '@/components/brand/icons';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import type { BrandIconName } from '@/components/brand/brand-icons';
import { Field, Input } from '@/components/ui/input';
import { EmptyRow, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import type { Fund, FundRepository } from '../fund-repository';
import { fundError, useDialogFailure } from '../fund-helpers';
import { failedToLoad, useFundWrite, type Loadable } from '../queries';

interface ActionProps {
  tripId: string;
  title: string;
  description?: ReactNode;
  tone?: 'primary' | 'danger';
  /** Ask for a reason (required, trimmed). `readOnly` keeps a server-required wording. */
  reason?: { label: string; initial?: string; readOnly?: boolean; maxLength?: number };
  /** Extra fields rendered by the caller are valid. */
  ready?: boolean;
  children?: ReactNode;
  run: (repository: FundRepository, fund: Fund, reason: string) => Promise<unknown>;
  done: string;
  /** Whether the action can still be taken. An open dialog stays open and says when it cannot. */
  available?: boolean;
  /** Why not, when there is more to say than that things changed. */
  unavailable?: string;
  /**
   * The figures this dialog asks about. When they change while it is open, the reader has to look
   * at the new ones before anything is sent.
   */
  basis?: string;
  onOpenChange?: (open: boolean) => void;
  /** Around the write itself, for what moves on the page because of it. */
  onStart?: () => void;
  onDone?: () => void;
  onFail?: () => void;
}

/**
 * The confirmation dialog of one Finance action: says plainly what will happen, asks for a reason
 * when the server needs one, then runs the write and reads the Fund again. Keep it mounted while it
 * is open: background reads may change what it is about, never what was typed into it.
 */
export function ActionDialog({
  tripId,
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  tone = 'primary',
  reason,
  ready = true,
  children,
  run,
  done,
  available = true,
  unavailable,
  basis = '',
  onStart,
  onDone,
  onFail,
  trigger,
}: ActionProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  confirmLabel: string;
  trigger?: ReactNode;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(reason?.initial ?? '');
  const { error, fail, clear, isVisible } = useDialogFailure(open);
  const [sending, setSending] = useState(false);
  const [seen, setSeen] = useState(basis);
  const [shown, setShown] = useState(open);
  if (shown !== open) {
    setShown(open);
    clear();
    if (open) {
      setText(reason?.initial ?? '');
      setSeen(basis);
    }
  }
  const act = useFundWrite(tripId, (repository, fund, value: string) =>
    run(repository, fund, value),
  );
  const changed = !sending && available && seen !== basis;
  const gone = !sending && !available;
  const canSubmit = ready && !changed && !gone && (!reason || text.trim().length > 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || sending) return;
    clear();
    setSending(true);
    onStart?.();
    try {
      // Awaited rather than given callbacks, which are dropped once the component is gone.
      await act.mutateAsync(text.trim());
      toast({ title: done, tone: 'success' });
      onDone?.();
      if (isVisible()) onOpenChange(false);
    } catch (failure) {
      onFail?.();
      fail(t(fundError(failure)));
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent variant="card" title={title} description={description}>
        <form className="grid gap-4" onSubmit={(event) => void submit(event)} noValidate>
          {children}
          {reason && (
            <Field label={reason.label}>
              {(control) => (
                <Input
                  {...control}
                  value={text}
                  readOnly={reason.readOnly}
                  maxLength={reason.maxLength ?? 1024}
                  onChange={(event) => setText(event.target.value)}
                />
              )}
            </Field>
          )}
          {error && <DialogAlert>{error}</DialogAlert>}
          {gone && (
            <p role="status" className="rounded-xl bg-warning-soft px-3 py-2 text-sm">
              {unavailable ?? t('fundAdvanced.common.gone')}
            </p>
          )}
          {changed && (
            <div role="alert" className="grid gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm">
              <p>{t('fundAdvanced.common.changed')}</p>
              <Button
                size="sm"
                variant="outline"
                className="justify-self-start"
                onClick={() => setSeen(basis)}
              >
                {t('fundAdvanced.common.seen')}
              </Button>
            </div>
          )}
          <Button
            type="submit"
            variant={tone === 'danger' ? 'danger' : 'primary'}
            loading={sending}
            disabled={!canSubmit}
          >
            {confirmLabel}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DialogAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
      {children}
    </p>
  );
}

/** An action's button together with its dialog. Not available and not open, it shows nothing. */
export function ActionButton({
  label,
  trigger,
  icon: Icon,
  variant = 'outline',
  confirmLabel,
  disabled,
  describedBy,
  open: asked,
  onOpenChange,
  ...action
}: ActionProps & {
  label: string;
  /** Another button than the usual one, e.g. a small link in a line of text. */
  trigger?: ReactNode;
  icon?: LucideIcon;
  variant?: ButtonProps['variant'];
  confirmLabel?: string;
  disabled?: boolean;
  /** The visible text that says why the button is disabled. */
  describedBy?: string;
  /** Only when something else on the page opens the dialog too. */
  open?: boolean;
}) {
  const [own, setOpen] = useState(false);
  const open = asked ?? own;
  const { available = true, tone } = action;
  if (!available && !open) return null;
  return (
    <ActionDialog
      {...action}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        onOpenChange?.(next);
      }}
      confirmLabel={confirmLabel ?? label}
      trigger={
        available &&
        (trigger ?? (
          <Button
            size="sm"
            variant={variant}
            disabled={disabled}
            aria-describedby={describedBy}
            className={cn(
              variant === 'ghost' && tone === 'danger' && 'text-danger hover:bg-danger-soft',
            )}
          >
            {Icon && <Icon aria-hidden="true" />}
            {label}
          </Button>
        ))
      }
    />
  );
}

/**
 * What only this reader can say is true. The tick belongs to what was on screen: `about` as it was
 * then, so a changed record has to be checked again.
 */
export function Attest({
  about,
  ticked,
  onTick,
  label,
  again,
}: {
  about: string;
  ticked: string | null;
  onTick: (about: string | null) => void;
  label: string;
  /** Said when the record changed under the tick; false when the action is gone anyway. */
  again: string | false;
}) {
  return (
    <>
      <label className="flex items-start gap-3 rounded-2xl bg-surface-muted p-3 text-sm">
        <input
          type="checkbox"
          checked={ticked === about}
          onChange={(event) => onTick(event.target.checked ? about : null)}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        {label}
      </label>
      {again && ticked !== null && ticked !== about && (
        <p role="alert" className="text-sm font-semibold text-warning">
          {again}
        </p>
      )}
    </>
  );
}

/** Why a button beside it cannot be pressed, in plain sight: a disabled button shows no tooltip. */
export function WhyNot({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="text-[13px] leading-5 font-medium text-muted-foreground">
      {children}
    </p>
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
  icon,
}: {
  query: Loadable;
  empty: string;
  icon: BrandIconName;
}) {
  const { t } = useTranslation();
  if (failedToLoad(query))
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isPending)
    return (
      <div role="status" className="grid gap-2">
        <span className="sr-only">{t('fundAdvanced.common.loading')}</span>
        {[0, 1].map((index) => (
          <Skeleton key={index} className="h-16 rounded-2xl" />
        ))}
      </div>
    );
  return <EmptyRow icon={icon} title={empty} />;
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
