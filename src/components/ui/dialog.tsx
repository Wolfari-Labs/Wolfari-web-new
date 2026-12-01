import type { ComponentProps, ReactNode } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { X, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

const base =
  'fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] rounded-t-2xl border border-border bg-surface shadow-pop sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[min(92vw,32rem)] sm:-translate-x-1/2 sm:-translate-y-1/2';

export function DialogContent({
  className,
  children,
  title,
  description,
  icon: Icon,
  variant = 'default',
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
  title: ReactNode;
  description?: ReactNode;
  /**
   * `panel`: a large settings window. The title is a small eyebrow over the description in large
   * type, on a tinted band with `icon`; children lay out their own scrolling body.
   */
  variant?: 'default' | 'panel';
  icon?: LucideIcon;
}) {
  const { t } = useTranslation();
  const describe = description ? {} : { 'aria-describedby': undefined };

  if (variant === 'panel')
    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(base, 'flex flex-col overflow-hidden sm:rounded-[28px]', className)}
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

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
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
