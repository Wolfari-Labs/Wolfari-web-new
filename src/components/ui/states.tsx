import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandIcon, type BrandIconName } from '@/components/brand/brand-icon';
import { EmptyScene, type SceneName } from '@/components/brand/empty-scene';
import { AlertTriangle } from '@/components/brand/icons';
import { BrandLoader } from '@/components/brand/motion';
import { Button } from './button';
import { isApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import type { vi } from '@/locales/vi';

type ErrorKey = `errors.${Exclude<keyof typeof vi.errors, 'reference' | 'title' | 'offlineTitle'>}`;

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

/**
 * Nothing here yet. `card` fills one section, `page` a whole screen (no card around it). For small
 * lists next to each other use EmptyRow.
 */
export function EmptyState({
  scene,
  title,
  body,
  action,
  size = 'card',
  titleAs: Title = 'h2',
  role,
  className,
}: {
  scene: SceneName;
  title: string;
  body?: string;
  action?: ReactNode;
  size?: 'card' | 'page';
  titleAs?: 'h2' | 'h3' | 'p';
  role?: 'status';
  className?: string;
}) {
  const page = size === 'page';
  return (
    <div
      role={role}
      className={cn(
        'flex flex-col items-center text-center',
        page
          ? 'px-5 py-12 [--scene-gap:var(--background)]'
          : 'rounded-[26px] border border-border bg-surface px-5 pt-7 pb-6',
        className,
      )}
    >
      <EmptyScene name={scene} size={page ? 300 : 168} className={page ? 'mb-7' : 'mb-4'} />
      <Title
        className={cn(
          'font-extrabold tracking-[-0.01em] text-balance text-ink',
          page ? 'text-2xl leading-tight sm:text-[26px]' : 'text-[17px] leading-snug',
        )}
      >
        {title}
      </Title>
      {body && (
        <p
          className={cn(
            'mt-2 text-pretty text-muted-foreground',
            page ? 'max-w-md text-base' : 'max-w-sm text-sm',
          )}
        >
          {body}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** One-line empty state for a small list: the section's icon, what is missing, maybe an action. */
export function EmptyRow({
  icon,
  title,
  body,
  action,
  className,
}: {
  icon: BrandIconName;
  title: string;
  body?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3.5 rounded-[20px] border border-border bg-surface px-4 py-3.5 text-left',
        className,
      )}
    >
      <span className="grid size-[42px] shrink-0 place-items-center rounded-[14px] bg-primary-soft">
        <BrandIcon name={icon} />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm', body ? 'font-bold text-ink' : 'text-muted-foreground')}>
          {title}
        </p>
        {body && <p className="mt-0.5 text-[13px] text-muted-foreground">{body}</p>}
      </div>
      {action}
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
  const offline = isApiError(error, 'NETWORK_ERROR');
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center gap-3 border px-6 text-center',
        offline
          ? 'rounded-[26px] border-border bg-surface pt-7 pb-6'
          : 'rounded-xl border-danger/30 bg-danger-soft py-10',
        className,
      )}
    >
      {offline ? (
        <EmptyScene name="offline" />
      ) : (
        <AlertTriangle className="size-8 text-danger" aria-hidden="true" />
      )}
      <h2 className="text-lg font-bold">{t(offline ? 'errors.offlineTitle' : 'errors.title')}</h2>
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
