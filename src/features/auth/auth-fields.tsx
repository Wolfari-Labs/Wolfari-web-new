import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { EyeOff, X, type LucideIcon } from 'lucide-react';
import { Eye, LockKeyhole } from '@/components/brand/icons';
import { cn } from '@/lib/utils';

/**
 * Close button and title shared by every step of the auth dialog: a short title with one plain line
 * under it (`body`, log in and sign up) or a two-tone title (`accent`, the other steps).
 */
export function AuthHeading({
  title,
  accent,
  body,
  className,
}: {
  title: string;
  accent?: string;
  body?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <>
      <DialogPrimitive.Close
        aria-label={t('common.close')}
        className="absolute top-4 right-4 inline-flex size-11 items-center justify-center rounded-full bg-surface-muted text-foreground transition-colors hover:bg-surface-sunken"
      >
        <X className="size-5" aria-hidden="true" />
      </DialogPrimitive.Close>
      <DialogPrimitive.Title
        // Remounting on a new title lets it fade in when log in and sign up swap.
        key={title}
        className={cn(
          'pr-12 font-extrabold text-ink',
          body
            ? 'text-[1.75rem] leading-snug tracking-[-0.025em] motion-safe:animate-fade-in sm:text-[2rem]'
            : 'text-[clamp(1.9rem,3.6vw,2.6rem)] leading-[1.04] tracking-[-0.035em]',
          className,
        )}
      >
        {title}
        {accent && (
          <span className="block font-serif font-normal tracking-[-0.01em] text-primary italic">
            {accent}
          </span>
        )}
      </DialogPrimitive.Title>
      {body && (
        <p key={body} className="mt-1 text-muted-foreground motion-safe:animate-fade-in">
          {body}
        </p>
      )}
    </>
  );
}

/** Form-level error banner. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
    >
      {children}
    </p>
  );
}

/** Large rounded input with a leading icon; the label is for screen readers, the placeholder shows it. */
export function AuthField({
  icon: Icon,
  label,
  error,
  hint,
  suffix,
  trailing,
  ...input
}: ComponentProps<'input'> & {
  icon: LucideIcon;
  label: string;
  error?: string;
  hint?: string;
  /** A few words kept visible at the end of the field, such as a length rule. */
  suffix?: string;
  trailing?: ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const suffixId = suffix ? `${id}-suffix` : undefined;
  const describedBy = [suffixId, hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <Icon
          className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          id={id}
          placeholder={label}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          className={cn(
            'min-h-14 w-full rounded-2xl border border-input bg-surface pr-5 pl-13 text-base text-foreground transition-colors placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none aria-invalid:border-danger',
            trailing && (suffix ? 'pr-36' : 'pr-14'),
          )}
          {...input}
        />
        {trailing && (
          <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
            {suffix && (
              <span id={suffixId} className="pointer-events-none text-sm text-muted-foreground">
                {suffix}
              </span>
            )}
            {trailing}
          </div>
        )}
      </div>
      {hint && (
        <p id={hintId} className="px-2 text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="px-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Password input with its own show / hide toggle. */
export function PasswordField({
  label,
  ...props
}: Omit<ComponentProps<typeof AuthField>, 'icon' | 'label' | 'type'> & { label?: string }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <AuthField
      {...props}
      icon={LockKeyhole}
      label={label ?? t('auth.password')}
      type={visible ? 'text' : 'password'}
      maxLength={128}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-label={t('auth.showPassword')}
          aria-pressed={visible}
          className="inline-flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
        >
          <Icon className="size-5" aria-hidden="true" />
        </button>
      }
    />
  );
}

export const TEXT_ACTION =
  'inline-flex min-h-11 items-center font-bold text-ink underline decoration-primary decoration-2 underline-offset-[6px] transition-colors hover:text-primary disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline';

/** Inline text action styled like the dialog's "Log in / Sign up" switch. */
export function TextAction({ className, ...props }: ComponentProps<'button'>) {
  return <button type="button" className={cn(TEXT_ACTION, className)} {...props} />;
}
