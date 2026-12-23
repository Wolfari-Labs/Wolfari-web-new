import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, LockOpen, LogOut } from 'lucide-react';
import { Lock } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import type { UserAction } from '../admin-repository';
import { AuditTable } from '../audit-table';
import { PageHeader, Panel, UserBadges } from '../components';
import { useWhen } from '../use-when';
import { useAdminUser } from '../queries';
import { UserActionDialog } from '../user-action-dialog';

export function AdminUserPage() {
  const { userId = '' } = useParams();
  const { t } = useTranslation();
  const when = useWhen();
  const query = useAdminUser(userId);
  const [action, setAction] = useState<UserAction | null>(null);
  const user = query.data;
  const actionable = user?.system_role === 'USER';
  return (
    <>
      <Link
        to="/admin/users"
        className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('admin.user.back')}
      </Link>
      {query.isPending ? (
        <div className="grid gap-4" role="status" aria-label={t('common.loading')}>
          <Skeleton className="h-14" />
          <Skeleton className="h-52" />
        </div>
      ) : !user ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <PageHeader title={user.full_name} body={user.email}>
            {actionable && (
              <div className="flex flex-wrap gap-2">
                {user.active_sessions > 0 && (
                  <Button size="sm" variant="outline" onClick={() => setAction('revoke-sessions')}>
                    <LogOut aria-hidden="true" />
                    {t('admin.actions.revoke-sessions.button')}
                  </Button>
                )}
                {user.status === 'ACTIVE' && (
                  <Button size="sm" variant="danger" onClick={() => setAction('lock')}>
                    <Lock aria-hidden="true" />
                    {t('admin.actions.lock.button')}
                  </Button>
                )}
                {user.status === 'LOCKED' && (
                  <Button size="sm" onClick={() => setAction('unlock')}>
                    <LockOpen aria-hidden="true" />
                    {t('admin.actions.unlock.button')}
                  </Button>
                )}
              </div>
            )}
          </PageHeader>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
            <Panel aria-labelledby="admin-user-account">
              <h2 id="admin-user-account" className="px-4 pt-4 text-base font-bold text-ink">
                {t('admin.user.account')}
              </h2>
              {!actionable && (
                <p className="px-4 pt-1 text-sm text-muted-foreground">
                  {t('admin.user.adminNote')}
                </p>
              )}
              <dl className="grid grid-cols-1 gap-x-8 gap-y-4 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {[
                  [t('admin.user.status'), <UserBadges key="status" user={user} />],
                  [
                    t('admin.user.email'),
                    user.email_verified_at
                      ? t('admin.user.verifiedAt', { time: when(user.email_verified_at) })
                      : t('admin.users.unverified'),
                  ],
                  [t('admin.user.google'), t(user.google_linked ? 'admin.yes' : 'admin.no')],
                  [t('admin.user.joined'), when(user.created_at)],
                  [t('admin.user.sessions'), user.active_sessions],
                  [
                    t('admin.user.lastActive'),
                    user.last_active_at ? when(user.last_active_at) : t('admin.user.never'),
                  ],
                ].map(([label, value]) => (
                  <div key={String(label)} className="grid content-start gap-1">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
            <Panel aria-labelledby="admin-user-history">
              <h2 id="admin-user-history" className="px-4 pt-4 pb-3 text-base font-bold text-ink">
                {t('admin.user.history')}
              </h2>
              <AuditTable filter={{ target_id: user.id }} empty={t('admin.user.noHistory')} />
            </Panel>
          </div>
          {action && (
            <UserActionDialog user={user} action={action} onClose={() => setAction(null)} />
          )}
        </>
      )}
    </>
  );
}
