import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { cn } from '@/lib/utils';
import type { AdminUser, Page, UserStatus } from './admin-repository';

export function PageHeader({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="grid gap-1">
        <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-ink">{title}</h1>
        {body && <p className="text-sm text-muted-foreground">{body}</p>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ className, ...props }: ComponentProps<'section'>) {
  return (
    <section className={cn('rounded-md border border-border bg-surface', className)} {...props} />
  );
}

const STATUS_TONE = {
  ACTIVE: 'success',
  LOCKED: 'danger',
  DELETION_PENDING: 'warning',
  ANONYMIZED: 'neutral',
} as const satisfies Record<UserStatus, string>;

export function UserBadges({ user }: { user: Pick<AdminUser, 'status' | 'system_role'> }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      <Badge tone={STATUS_TONE[user.status]}>{t(`admin.users.status.${user.status}`)}</Badge>
      {user.system_role === 'ADMIN' && (
        <Badge tone="info">
          <ShieldCheck className="size-3" aria-hidden="true" />
          {t('admin.users.operator')}
        </Badge>
      )}
    </span>
  );
}

export const cell = 'px-4 py-2.5 align-middle';

/** Table shell with loading, error, empty and "load more" states. Scrolls sideways on phones. */
export function PagedTable<T extends { id: string }>({
  label,
  columns,
  query,
  empty,
  row,
}: {
  label: string;
  columns: string[];
  query: {
    data?: { pages: Page<T>[] };
    isPending: boolean;
    isError: boolean;
    error: unknown;
    refetch(): unknown;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isPlaceholderData: boolean;
    fetchNextPage(): unknown;
  };
  empty: string;
  row: (item: T) => ReactNode;
}) {
  const { t } = useTranslation();
  if (query.isPending)
    return (
      <div className="grid gap-2 p-4" role="status" aria-label={t('common.loading')}>
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-11" />
        ))}
      </div>
    );
  if (query.isError && !query.data)
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} className="m-4" />;
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (!items.length)
    return (
      <p role="status" className="px-4 py-10 text-center text-sm text-muted-foreground">
        {empty}
      </p>
    );
  return (
    <>
      <div
        className={cn('relative overflow-x-auto', query.isPlaceholderData && 'opacity-60')}
        aria-busy={query.isPlaceholderData || undefined}
      >
        <table aria-label={label} className="w-full min-w-[44rem] text-left text-sm">
          <thead className="bg-surface-muted text-xs text-muted-foreground">
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col" className="px-4 py-2.5 font-semibold">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">{items.map(row)}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
        <span role="status" className="text-sm text-muted-foreground tabular-nums">
          {t('admin.table.shown', { count: items.length })}
        </span>
        {query.isError && (
          <span role="alert" className="text-sm text-danger">
            {t('admin.table.moreFailed')}
          </span>
        )}
        {query.hasNextPage && (
          <Button
            size="sm"
            variant="outline"
            loading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t('admin.table.more')}
          </Button>
        )}
      </div>
    </>
  );
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'min-h-11 rounded-md border border-input bg-surface px-3 text-sm text-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none',
        className,
      )}
      {...props}
    />
  );
}
