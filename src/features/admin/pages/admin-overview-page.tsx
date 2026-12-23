import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Badge, Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { intlLocale } from '@/lib/format';
import { PageHeader, Panel } from '../components';
import { useAdminOverview } from '../queries';

const SERVICES = ['identity', 'trip', 'travel', 'finance', 'automation'] as const;
const STATE_TONE = { up: 'success', down: 'danger', unknown: 'neutral' } as const;

export function AdminOverviewPage() {
  const { t, i18n } = useTranslation();
  const overview = useAdminOverview();
  const format = new Intl.NumberFormat(intlLocale(i18n.language));
  const users = overview.data?.users;
  const tiles = users
    ? [
        { id: 'total', value: users.total, to: '/admin/users' },
        { id: 'active', value: users.active, to: '/admin/users?status=ACTIVE' },
        { id: 'locked', value: users.locked, to: '/admin/users?status=LOCKED' },
        { id: 'unverified', value: users.unverified },
        { id: 'new_last_7_days', value: users.new_last_7_days },
      ]
    : [];
  return (
    <>
      <PageHeader title={t('admin.overview.title')} body={t('admin.overview.body')} />
      {overview.isPending ? (
        <div className="grid gap-4" role="status" aria-label={t('common.loading')}>
          <Skeleton className="h-28" />
          <Skeleton className="h-60" />
        </div>
      ) : overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <div className="grid gap-6">
          <ul
            aria-label={t('admin.overview.users')}
            className="grid grid-cols-2 gap-3 xl:grid-cols-5"
          >
            {tiles.map(({ id, value, to }) => {
              const content = (
                <>
                  <span className="text-sm font-medium text-muted-foreground">
                    {t(`admin.overview.tiles.${id as 'total'}`)}
                  </span>
                  <span className="text-3xl font-extrabold tracking-[-0.02em] text-ink tabular-nums">
                    {format.format(value)}
                  </span>
                </>
              );
              const box = 'grid gap-1 rounded-md border border-border bg-surface px-4 py-3.5';
              return (
                <li key={id} className="grid">
                  {to ? (
                    <Link to={to} className={`${box} hover:border-primary`}>
                      {content}
                    </Link>
                  ) : (
                    <div className={box}>{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <Panel aria-labelledby="admin-services">
            <h2 id="admin-services" className="px-4 pt-4 pb-2 text-base font-bold text-ink">
              {t('admin.overview.services')}
            </h2>
            <ul className="divide-y divide-border">
              {SERVICES.map((name) => {
                const state = overview.data.services[name];
                return (
                  <li key={name} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="grid">
                      <span className="text-sm font-semibold">
                        {t(`admin.overview.service.${name}.name`)}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {t(`admin.overview.service.${name}.purpose`)}
                      </span>
                    </span>
                    <Badge tone={STATE_TONE[state]}>{t(`admin.overview.state.${state}`)}</Badge>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      )}
    </>
  );
}
