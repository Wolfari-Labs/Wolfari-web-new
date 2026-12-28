import type { ComponentProps, ReactNode } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { X, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BrandIcon } from '@/components/brand/brand-icon';
import type { BrandIconName } from '@/components/brand/brand-icons';
import { CompassBadge, type BadgeTone } from '@/components/brand/motion';
import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/** The tint behind the badge: mint for a plain question, red for what is hard to undo. */
const bandColor: Record<BadgeTone, string> = {
  primary: 'var(--primary-soft)',
  success: 'var(--success-soft)',
  danger: 'var(--danger-soft)',
  warning: 'var(--sun-soft)',
  info: 'var(--info-soft)',
};

/** The buttons of a dialog: right-aligned, or sharing the full width under a badge. */
export function DialogActions({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'dialog-actions flex flex-col-reverse gap-2 sm:flex-row sm:justify-end',
        className,
      )}
      {...props}
    />
  );
}

const base =
  'fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] rounded-t-2xl border border-border bg-surface shadow-pop sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[min(92vw,32rem)] sm:-translate-x-1/2 sm:-translate-y-1/2';

export function DialogContent({
  className,
  children,
  title,
  description,
  icon: Icon,
  closeDisabled = false,
  variant = 'default',
  badge,
  ...props
}: Omit<ComponentProps<typeof DialogPrimitive.Content>, 'title'> & {
  title: ReactNode;
  description?: ReactNode;
  /**
   * `panel`: a large settings window. The title is a small eyebrow over the description in large
   * type, on a tinted band with `icon`; children lay out their own scrolling body.
   * `cover`: children provide the visual heading; the accessible title is hidden and the close
   * control floats over the cover.
   * `card`: a plain card in the middle of the screen at every size, which rises in and sinks out.
   */
  variant?: 'default' | 'panel' | 'cover' | 'card';
  icon?: LucideIcon;
  closeDisabled?: boolean;
  /**
   * A confirmation or outcome: the content is centred under a brand icon in the compass ring,
   * on a band tinted by `tone`. Put the buttons in `DialogActions` so they share the width.
   */
  badge?: { icon: BrandIconName; tone?: BadgeTone };
}) {
  const { t } = useTranslation();
  const describe = description ? {} : { 'aria-describedby': undefined };

  if (variant === 'cover')
    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45" />
        <DialogPrimitive.Content
          className={cn(base, 'overflow-y-auto sm:rounded-2xl', className)}
          {...describe}
          {...props}
        >
          <div className="sr-only">
            <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description>{description}</DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close
            disabled={closeDisabled}
            className="absolute top-4 right-4 z-10 inline-flex size-9 items-center justify-center rounded-full border border-white/25 bg-black/20 text-white backdrop-blur-sm hover:bg-black/35 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            aria-label={t('common.close')}
          >
            <X className="size-4" aria-hidden="true" />
          </DialogPrimitive.Close>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    );

  if (variant === 'card')
    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-dim fixed inset-0 z-50 bg-[rgb(15_30_36/0.45)]" />
        <DialogPrimitive.Content
          className={cn(
            'dialog-card fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100vw-2rem))] -translate-1/2 grid-cols-[minmax(0,1fr)] gap-4.5 overflow-y-auto rounded-[28px] bg-surface p-6 text-[15px] leading-5.5 shadow-[0_24px_60px_rgb(15_30_36/0.3)]',
            className,
          )}
          {...describe}
          {...props}
        >
          <DialogPrimitive.Title className="pr-12 text-xl leading-7 font-bold text-ink">
            {title}
          </DialogPrimitive.Title>
          {description && <DialogPrimitive.Description>{description}</DialogPrimitive.Description>}
          <DialogPrimitive.Close
            disabled={closeDisabled}
            className="absolute top-3.5 right-3.5 grid size-11 place-items-center rounded-full hover:bg-surface-muted"
            aria-label={t('common.close')}
          >
            <X className="size-4.5" aria-hidden="true" />
          </DialogPrimitive.Close>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    );

  if (variant === 'panel')
    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 motion-safe:animate-fade-in" />
        <DialogPrimitive.Content
          className={cn(
            base,
            'dialog-panel flex flex-col overflow-hidden sm:rounded-[28px]',
            className,
          )}
          {...describe}
          {...props}
        >
          <div className="flex items-center gap-4 border-b border-border bg-surface-muted px-5 py-4 sm:px-7 sm:py-5">
            {Icon && (
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-border bg-surface text-ink shadow-sm">
                <Icon className="size-5" aria-hidden="true" />
              </span>
            )}
            <div className="grid min-w-0 flex-1 gap-0.5">
              <DialogPrimitive.Title className="text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="truncate text-xl font-extrabold tracking-[-0.02em] text-ink sm:text-2xl">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              disabled={closeDisabled}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground shadow-sm hover:text-foreground"
              aria-label={t('common.close')}
            >
              <X className="size-5" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    );

  if (badge)
    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 motion-safe:animate-fade-in" />
        <DialogPrimitive.Content
          className={cn(
            base,
            'dialog-badged overflow-y-auto px-6 pt-8 pb-6 sm:w-[min(92vw,26rem)] sm:rounded-[28px]',
            className,
          )}
          {...describe}
          {...props}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-28 rounded-t-[inherit]"
            style={{
              background: `linear-gradient(${bandColor[badge.tone ?? 'primary']}, transparent)`,
            }}
          />
          <DialogPrimitive.Close
            disabled={closeDisabled}
            className="absolute top-2.5 right-2.5 inline-flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-muted"
            aria-label={t('common.close')}
          >
            <X className="size-4" aria-hidden="true" />
          </DialogPrimitive.Close>
          <div className="relative mb-5 flex flex-col items-center gap-3 text-center">
            <CompassBadge>
              <BrandIcon name={badge.icon} />
            </CompassBadge>
            <DialogPrimitive.Title className="mt-1.5 text-xl font-extrabold tracking-[-0.02em] text-ink">
              {title}
            </DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description className="text-sm leading-relaxed text-muted-foreground">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <div className="relative">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    );

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45" />
      <DialogPrimitive.Content
        className={cn(base, 'overflow-y-auto p-5 sm:rounded-2xl sm:p-7', className)}
        {...describe}
        {...props}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="grid gap-1">
            <DialogPrimitive.Title className="text-xl font-bold">{title}</DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description className="text-sm text-muted-foreground">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close
            disabled={closeDisabled}
            className="-mt-1 -mr-1 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-muted"
            aria-label={t('common.close')}
          >
            <X className="size-5" aria-hidden="true" />
          </DialogPrimitive.Close>
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
