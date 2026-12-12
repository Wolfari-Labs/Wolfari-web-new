import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Compass } from '@/components/brand/icons';
import { BrandLoader } from '@/components/brand/motion';
import { Button } from './button';
import { isApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import type { vi } from '@/locales/vi';

type ErrorKey = `errors.${Exclude<keyof typeof vi.errors, 'reference' | 'title'>}`;

/** Maps any failure to a readable, translated message (never a raw server string). */
export function errorMessageKey(error: unknown): ErrorKey {
  if (!isApiError(error)) return 'errors.generic';
  if (error.code === 'NETWORK_ERROR') return 'errors.network';
  if (error.status === 404) return 'errors.notFound';
  if (error.status === 403) return 'errors.forbidden';
  if (error.status === 503 || error.status === 429) return 'errors.unavailable';
  return 'errors.generic';
}

export function LoadingState({ label, className }: { label?: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className={cn('flex flex-col items-center justify-center gap-3 py-16', className)}
    >
      <BrandLoader size={56} />
      <span className="text-sm font-medium text-muted-foreground">
        {label ?? t('common.loading')}
      </span>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
  icon,
  className,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-xl border border-dashed border-input px-6 py-14 text-center',
        className,
      )}
    >
      <div className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
        {icon ?? <Compass className="size-7" aria-hidden="true" />}
      </div>
      <h2 className="text-lg font-bold">{title}</h2>
      {body && <p className="max-w-sm text-muted-foreground">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const reference = isApiError(error) ? error.correlationId : null;
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center gap-3 rounded-xl border border-danger/30 bg-danger-soft px-6 py-10 text-center',
        className,
      )}
    >
      <AlertTriangle className="size-8 text-danger" aria-hidden="true" />
      <h2 className="text-lg font-bold">{t('errors.title')}</h2>
      <p className="max-w-md">{t(errorMessageKey(error))}</p>
      {reference && (
        <p className="text-xs text-muted-foreground">{t('errors.reference', { id: reference })}</p>
      )}
      {onRetry && (
        <Button variant="outline" onClick={onRetry} className="mt-1">
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
}
