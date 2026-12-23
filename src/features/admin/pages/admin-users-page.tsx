import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Search } from '@/components/brand/icons';
import { Input } from '@/components/ui/input';
import type { UserFilter, UserStatus } from '../admin-repository';
import { cell, PagedTable, PageHeader, Panel, Select, UserBadges } from '../components';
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
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').slice(0, 100);
  const status = STATUSES.find((value) => value === params.get('status'));
  const [text, setText] = useState(q);
  // Back and forward change the URL from outside the box.
  const [seen, setSeen] = useState(q);
  if (seen !== q) {
    setSeen(q);
    if (text.trim() !== q) setText(q);
  }

  const setFilter = (key: 'q' | 'status', value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  useEffect(() => {
    if (text.trim() === q) return;
    const timer = setTimeout(() => setFilter('q', text.trim()), 300);
    return () => clearTimeout(timer);
    // Only typing starts the delay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const filter: UserFilter = { ...(q ? { q } : {}), ...(status ? { status } : {}) };
  const users = useAdminUsers(filter);
  return (
    <>
      <PageHeader title={t('admin.users.title')} body={t('admin.users.body')} />
      <Panel aria-label={t('admin.users.title')}>
        <div className="flex flex-wrap gap-3 border-b border-border p-4">
          <div className="relative w-full sm:w-80">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              maxLength={100}
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-label={t('admin.users.search')}
              placeholder={t('admin.users.search')}
              className="pl-9 text-sm"
            />
          </div>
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
