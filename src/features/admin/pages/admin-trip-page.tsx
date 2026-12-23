import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import type { SupportScope } from '../admin-repository';
import { Facts, PageHeader, Panel, TripBadge } from '../components';
import { useAdminTrip, useSupportView } from '../queries';
import { ReasonDialog } from '../reason-dialog';
import { SupportViewResult } from '../support-view';
import { useWhen } from '../use-when';

function SupportPanel({ tripId, hasFund }: { tripId: string; hasFund: boolean }) {
  const { t } = useTranslation();
  const view = useSupportView(tripId);
  const [scope, setScope] = useState<SupportScope | null>(null);
  const open = (next: SupportScope) => {
    // The error of an earlier try does not belong to this one; data stays until it is replaced.
    if (view.isError) view.reset();
    setScope(next);
  };
  return (
    <Panel aria-labelledby="admin-support">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="grid gap-1">
          <h2 id="admin-support" className="text-base font-bold text-ink">
            {view.data ? t(`admin.support.shown.${view.data.scope}`) : t('admin.support.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('admin.support.body')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => open('PLAN')}>
            {t('admin.support.open.PLAN')}
          </Button>
          {hasFund && (
            <Button size="sm" variant="outline" onClick={() => open('FINANCE')}>
              {t('admin.support.open.FINANCE')}
            </Button>
          )}
          {view.data && (
            <Button size="sm" variant="ghost" onClick={() => view.reset()}>
              {t('admin.support.hide')}
            </Button>
          )}
        </div>
      </div>
      {view.data && <SupportViewResult view={view.data} />}
      {scope && (
        <ReasonDialog
          title={t(`admin.support.open.${scope}`)}
          confirm={t('admin.support.confirm')}
          pending={view.isPending}
          done={false}
          error={view.error}
          onClose={() => setScope(null)}
          onSubmit={(reason) => view.mutate({ scope, reason }, { onSuccess: () => setScope(null) })}
        >
          <p className="text-sm">{t(`admin.support.effect.${scope}`)}</p>
        </ReasonDialog>
      )}
    </Panel>
  );
}

export function AdminTripPage() {
  const { tripId = '' } = useParams();
  const { t } = useTranslation();
  const when = useWhen();
  const query = useAdminTrip(tripId);
  const trip = query.data;
  return (
    <>
      <Link
        to="/admin/trips"
        className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('admin.trip.back')}
      </Link>
      {query.isPending ? (
        <div className="grid gap-4" role="status" aria-label={t('common.loading')}>
          <Skeleton className="h-14" />
          <Skeleton className="h-52" />
        </div>
      ) : !trip ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <PageHeader title={trip.name} body={trip.id} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
            <Panel aria-label={t('admin.trip.info')}>
              <Facts
                items={[
                  [t('admin.user.status'), <TripBadge key="status" status={trip.status} />],
                  [
                    t('admin.trips.owner'),
                    trip.owner_user_id ? (
                      <Link
                        key="owner"
                        to={`/admin/users/${trip.owner_user_id}`}
                        className="underline underline-offset-4"
                      >
                        {trip.owner_name ?? trip.owner_user_id}
                      </Link>
                    ) : (
                      t('admin.trips.noOwner')
                    ),
                  ],
                  [t('admin.trip.fund'), t(`admin.trip.funds.${trip.fund_status}`)],
                  [t('admin.trip.dates'), `${when(trip.start_at)} – ${when(trip.end_at)}`],
                  [t('admin.trips.members'), trip.member_count],
                  [t('admin.trip.invitations'), trip.pending_invitations],
                  [t('admin.trip.activities'), trip.activity_count],
                  [t('admin.trip.policy'), t(`admin.trip.policies.${trip.plan_edit_policy}`)],
                  [t('admin.trips.created'), when(trip.created_at)],
                  [t('admin.trip.updated'), when(trip.updated_at)],
                  ...(trip.operation
                    ? ([
                        [
                          t('admin.trip.operation'),
                          `${trip.operation.type}: ${t(`admin.trip.states.${trip.operation.state}`)}`,
                        ],
                      ] as [string, string][])
                    : []),
                ]}
              />
            </Panel>
            {/* Another trip starts with nothing opened. */}
            <SupportPanel key={trip.id} tripId={trip.id} hasFund={trip.fund_status !== 'NONE'} />
          </div>
        </>
      )}
    </>
  );
}
