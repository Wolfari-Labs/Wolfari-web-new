import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { UserFilter, UserStatus } from '../admin-repository';
import { cell, PagedTable, PageHeader, Panel, SearchBox, Select, UserBadges } from '../components';
import { useUrlFilters } from '../use-url-filters';
import { useWhen } from '../use-when';
import { useAdminUsers } from '../queries';

const STATUSES = [
  'ACTIVE',
  'LOCKED',
  'DELETION_PENDING',
  'ANONYMIZED',
] as const satisfies UserStatus[];

export function AdminUsersPage() {
  const { t } = useTranslation();
  const when = useWhen();
  const { params, q, text, setText, setFilter } = useUrlFilters();
  const status = STATUSES.find((value) => value === params.get('status'));
  const filter: UserFilter = { ...(q ? { q } : {}), ...(status ? { status } : {}) };
  const users = useAdminUsers(filter);
  return (
    <>
      <PageHeader title={t('admin.users.title')} body={t('admin.users.body')} />
      <Panel aria-label={t('admin.users.title')}>
        <div className="flex flex-wrap gap-3 border-b border-border p-4">
          <SearchBox label={t('admin.users.search')} value={text} onChange={setText} />
          <Select
            aria-label={t('admin.users.filter')}
            value={status ?? ''}
            onChange={(event) => setFilter('status', event.target.value)}
          >
            <option value="">{t('admin.users.anyStatus')}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`admin.users.status.${value}`)}
              </option>
            ))}
          </Select>
        </div>
        <PagedTable
          label={t('admin.users.title')}
          columns={[
            t('admin.users.columns.name'),
            t('admin.users.columns.status'),
            t('admin.users.columns.email'),
            t('admin.users.columns.joined'),
          ]}
          query={users}
          empty={t('admin.users.none')}
          row={(user) => (
            <tr key={user.id} className="hover:bg-surface-muted/60">
              <td className={cell}>
                <Link
                  to={`/admin/users/${user.id}`}
                  className="font-semibold text-ink underline-offset-4 hover:underline"
                >
                  {user.full_name}
                </Link>
                <span className="block text-muted-foreground">{user.email}</span>
              </td>
              <td className={cell}>
                <UserBadges user={user} />
              </td>
              <td className={cell}>
                {t(user.email_verified_at ? 'admin.users.verified' : 'admin.users.unverified')}
              </td>
              <td className={`${cell} whitespace-nowrap tabular-nums`}>
                {when(user.created_at, false)}
              </td>
            </tr>
          )}
        />
      </Panel>
    </>
  );
}
