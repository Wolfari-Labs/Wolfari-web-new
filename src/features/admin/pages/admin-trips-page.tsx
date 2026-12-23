import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { TripFilter, TripStatus } from '../admin-repository';
import { cell, PagedTable, PageHeader, Panel, SearchBox, Select, TripBadge } from '../components';
import { useAdminTrips } from '../queries';
import { useUrlFilters } from '../use-url-filters';
import { useWhen } from '../use-when';

const STATUSES = ['ACTIVE', 'ARCHIVED', 'DELETED'] as const satisfies TripStatus[];

export function AdminTripsPage() {
  const { t } = useTranslation();
  const when = useWhen();
  const { params, q, text, setText, setFilter } = useUrlFilters();
  const status = STATUSES.find((value) => value === params.get('status'));
  const member = params.get('member');
  const filter: TripFilter = {
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
    ...(member ? { member_user_id: member } : {}),
  };
  const trips = useAdminTrips(filter);
  return (
    <>
      <PageHeader title={t('admin.trips.title')} body={t('admin.trips.body')} />
      <Panel aria-label={t('admin.trips.title')}>
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <SearchBox label={t('admin.trips.search')} value={text} onChange={setText} />
          <Select
            aria-label={t('admin.trips.filter')}
            value={status ?? ''}
            onChange={(event) => setFilter('status', event.target.value)}
          >
            <option value="">{t('admin.users.anyStatus')}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`admin.trips.status.${value}`)}
              </option>
            ))}
          </Select>
          {member && (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <Link to={`/admin/users/${member}`} className="underline underline-offset-4">
                {t('admin.trips.ofMember')}
              </Link>
              <Button size="sm" variant="ghost" onClick={() => setFilter('member', '')}>
                {t('admin.clearFilters')}
              </Button>
            </span>
          )}
        </div>
        <PagedTable
          label={t('admin.trips.title')}
          columns={[
            t('admin.trips.columns.name'),
            t('admin.users.columns.status'),
            t('admin.trips.owner'),
            t('admin.trips.members'),
            t('admin.trips.created'),
          ]}
          query={trips}
          empty={t('admin.trips.none')}
          row={(trip) => (
            <tr key={trip.id} className="hover:bg-surface-muted/60">
              <td className={cell}>
                <Link
                  to={`/admin/trips/${trip.id}`}
                  className="font-semibold text-ink underline-offset-4 hover:underline"
                >
                  {trip.name}
                </Link>
                <span className="block text-muted-foreground tabular-nums">
                  {when(trip.start_at, false)} – {when(trip.end_at, false)}
                </span>
              </td>
              <td className={cell}>
                <TripBadge status={trip.status} />
              </td>
              <td className={cell}>
                {trip.owner_user_id ? (
                  <Link
                    to={`/admin/users/${trip.owner_user_id}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {trip.owner_name ?? trip.owner_user_id}
                  </Link>
                ) : (
                  t('admin.trips.noOwner')
                )}
              </td>
              <td className={`${cell} tabular-nums`}>{trip.member_count}</td>
              <td className={`${cell} whitespace-nowrap tabular-nums`}>
                {when(trip.created_at, false)}
              </td>
            </tr>
          )}
        />
      </Panel>
    </>
  );
}
