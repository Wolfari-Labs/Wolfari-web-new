import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Cog,
  History,
  LayoutDashboard,
  LockOpen,
  RotateCw,
  Server,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { AlertTriangle, CalendarClock, Lock, Search, Users } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { errorMessageKey, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AdminJob, AdminProvider, JobStatus } from '../admin-repository';
import {
  useAdminAudit,
  useAdminJobs,
  useAdminOverview,
  useAdminProviders,
  useAdminUsers,
  useAdminWrites,
} from '../queries';

type Tab = 'overview' | 'users' | 'providers' | 'jobs';
const TABS: { id: Tab; icon: LucideIcon }[] = [
  { id: 'overview', icon: LayoutDashboard },
  { id: 'users', icon: Users },
  { id: 'providers', icon: Server },
  { id: 'jobs', icon: Cog },
];
const ZONE = 'Asia/Ho_Chi_Minh';
const PANEL = 'rounded-[22px] border border-border bg-surface p-5';

function useWhen() {
  const { i18n } = useTranslation();
  return (iso: string) =>
    new Intl.DateTimeFormat(intlLocale(i18n.language), {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: ZONE,
    }).format(new Date(iso));
}

function Loading() {
  const { t } = useTranslation();
  return (
    <div className="grid gap-3" role="status" aria-label={t('common.loading')}>
      <Skeleton className="h-24 rounded-[22px]" />
      <Skeleton className="h-48 rounded-[22px]" />
    </div>
  );
}

function Tile({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className={cn(PANEL, 'grid content-start gap-1')}>
      <span className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground">
        <Icon className="size-4" aria-hidden="true" />
        {label}
      </span>
      <span className="text-[28px] leading-tight font-extrabold tracking-[-0.02em] text-ink tabular-nums">
        {value}
      </span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

function AuditList() {
  const { t } = useTranslation();
  const when = useWhen();
  const audit = useAdminAudit();
  return (
    <section aria-labelledby="admin-audit" className={PANEL}>
      <h2
        id="admin-audit"
        className="inline-flex items-center gap-2 text-[15px] font-bold text-ink"
      >
        <History className="size-4" aria-hidden="true" />
        {t('admin.audit.title')}
      </h2>
      {audit.isPending ? (
        <Skeleton className="mt-3 h-24 rounded-2xl" />
      ) : audit.isError ? (
        <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />
      ) : (
        <ul aria-label={t('admin.audit.title')} className="mt-3 grid gap-2.5">
          {audit.data.map((entry) => (
            <li key={entry.id} className="grid gap-0.5 text-sm">
              <span className="font-semibold text-ink">
                {t(`admin.audit.actions.${entry.action}`, {
                  target: entry.action.startsWith('PROVIDER')
                    ? t(`admin.providers.items.${entry.target as AdminProvider['id']}.name`)
                    : entry.target,
                })}
              </span>
              <span className="text-xs text-muted-foreground">{when(entry.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function OverviewPanel() {
  const { t, i18n } = useTranslation();
  const overview = useAdminOverview();
  if (overview.isPending) return <Loading />;
  if (overview.isError)
    return <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />;
  const data = overview.data;
  const number = (value: number) => new Intl.NumberFormat(intlLocale(i18n.language)).format(value);
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid content-start gap-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Tile
            icon={Users}
            label={t('admin.overview.users')}
            value={number(data.users)}
            hint={t('admin.overview.locked', { count: data.locked_users })}
          />
          <Tile
            icon={Activity}
            label={t('admin.overview.ongoing')}
            value={number(data.trips.ongoing)}
          />
          <Tile
            icon={Server}
            label={t('admin.overview.providers')}
            value={`${data.providers_up}/${data.providers_total}`}
          />
          <Tile
            icon={AlertTriangle}
            label={t('admin.overview.jobs')}
            value={number(data.jobs_attention)}
          />
        </div>
        <section aria-labelledby="admin-trips" className={PANEL}>
          <h2 id="admin-trips" className="text-[15px] font-bold text-ink">
            {t('admin.overview.tripsTitle')}
          </h2>
          <dl className="mt-3 grid grid-cols-3 gap-3">
            {(['upcoming', 'ongoing', 'completed'] as const).map((state) => (
              <div key={state} className="rounded-2xl bg-surface-muted px-4 py-3">
                <dt className="text-xs font-semibold text-muted-foreground">
                  {t(`admin.overview.trips.${state}`)}
                </dt>
                <dd className="text-xl font-extrabold text-ink tabular-nums">
                  {number(data.trips[state])}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <AuditList />
    </div>
  );
}

function UsersPanel() {
  const { t, i18n } = useTranslation();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const users = useAdminUsers(query.trim());
  const { userStatus } = useAdminWrites();
  const date = (iso: string) =>
    new Intl.DateTimeFormat(intlLocale(i18n.language), {
      dateStyle: 'medium',
      timeZone: ZONE,
    }).format(new Date(iso));

  return (
    <section aria-labelledby="admin-users" className={cn(PANEL, 'grid gap-4')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="admin-users" className="text-[15px] font-bold text-ink">
          {t('admin.users.title')}
        </h2>
        <label htmlFor={searchId} className="relative w-full sm:w-72">
          <span className="sr-only">{t('admin.users.search')}</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('admin.users.search')}
            className="pl-9"
          />
        </label>
      </div>
      {users.isPending ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : users.isError ? (
        <ErrorState error={users.error} onRetry={() => void users.refetch()} />
      ) : users.data.length === 0 ? (
        <p className="rounded-2xl bg-surface-muted px-4 py-6 text-center text-sm text-muted-foreground">
          {t('admin.users.none')}
        </p>
      ) : (
        // `relative` keeps the visually hidden header inside the scroller on phones.
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="pb-2 font-semibold">
                  {t('admin.users.columns.name')}
                </th>
                <th scope="col" className="pb-2 font-semibold">
                  {t('admin.users.columns.status')}
                </th>
                <th scope="col" className="pb-2 font-semibold">
                  {t('admin.users.columns.trips')}
                </th>
                <th scope="col" className="pb-2 font-semibold">
                  {t('admin.users.columns.joined')}
                </th>
                <th scope="col" className="pb-2">
                  <span className="sr-only">{t('admin.users.columns.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.data.map((user) => {
                const locked = user.status === 'LOCKED';
                return (
                  <tr key={user.id} className="border-t border-border">
                    <td className="py-3 pr-3">
                      <span className="block font-semibold text-ink">{user.full_name}</span>
                      <span className="block text-xs text-muted-foreground">{user.email}</span>
                    </td>
                    <td className="py-3 pr-3">
                      {user.is_admin ? (
                        <Badge tone="info">
                          <ShieldCheck className="size-3" aria-hidden="true" />
                          {t('admin.users.operator')}
                        </Badge>
                      ) : (
                        <Badge tone={locked ? 'danger' : 'success'}>
                          {t(`admin.users.status.${user.status}`)}
                        </Badge>
                      )}
                    </td>
                    <td className="py-3 pr-3 tabular-nums">{user.trip_count}</td>
                    <td className="py-3 pr-3 text-muted-foreground">{date(user.joined_at)}</td>
                    <td className="py-3 text-right">
                      {!user.is_admin && (
                        <Button
                          size="sm"
                          variant={locked ? 'outline' : 'ghost'}
                          aria-label={t(
                            locked ? 'admin.users.unlockLabel' : 'admin.users.lockLabel',
                            {
                              name: user.full_name,
                            },
                          )}
                          disabled={userStatus.isPending}
                          onClick={() =>
                            userStatus.mutate(
                              { id: user.id, status: locked ? 'ACTIVE' : 'LOCKED' },
                              {
                                onSuccess: (next) =>
                                  toast({
                                    title: t(
                                      next.status === 'LOCKED'
                                        ? 'admin.users.lockedToast'
                                        : 'admin.users.unlockedToast',
                                      { name: next.full_name },
                                    ),
                                    tone: 'success',
                                  }),
                                onError: (error) =>
                                  toast({ title: t(errorMessageKey(error)), tone: 'error' }),
                              },
                            )
                          }
                        >
                          {locked ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
                          {t(locked ? 'admin.users.unlock' : 'admin.users.lock')}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const HEALTH_TONE = { HEALTHY: 'success', DEGRADED: 'warning', DOWN: 'danger' } as const;

function ProvidersPanel() {
  const { t } = useTranslation();
  const when = useWhen();
  const providers = useAdminProviders();
  const { provider: toggle } = useAdminWrites();
  if (providers.isPending) return <Loading />;
  if (providers.isError)
    return <ErrorState error={providers.error} onRetry={() => void providers.refetch()} />;
  return (
    <ul
      aria-label={t('admin.providers.title')}
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
    >
      {providers.data.map((provider) => {
        const name = t(`admin.providers.items.${provider.id}.name`);
        return (
          <li key={provider.id} className={cn(PANEL, 'grid gap-3')}>
            <div className="flex items-start gap-3">
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-bold text-ink">{name}</span>
                <span className="text-xs text-muted-foreground">
                  {t(`admin.providers.items.${provider.id}.purpose`)}
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={provider.enabled}
                aria-label={t('admin.providers.toggle', { name })}
                disabled={toggle.isPending}
                onClick={() => toggle.mutate({ id: provider.id, enabled: !provider.enabled })}
                className={cn(
                  'relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40',
                  provider.enabled ? 'bg-primary' : 'bg-surface-sunken',
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition-transform',
                    provider.enabled && 'translate-x-5',
                  )}
                />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {provider.enabled ? (
                <Badge tone={HEALTH_TONE[provider.health]}>
                  {t(`admin.providers.health.${provider.health}`)}
                </Badge>
              ) : (
                <Badge>{t('admin.providers.off')}</Badge>
              )}
              <span className="text-xs text-muted-foreground">
                {t('admin.providers.checked', { time: when(provider.checked_at) })}
              </span>
            </div>
            {provider.quota_used !== null ? (
              <div className="grid gap-1">
                <span className="text-xs font-semibold text-muted-foreground">
                  {t('admin.providers.quota', { used: provider.quota_used })}
                </span>
                <meter
                  min={0}
                  max={100}
                  low={70}
                  high={90}
                  optimum={0}
                  value={provider.quota_used}
                  aria-label={t('admin.providers.quotaLabel', { name })}
                  className="h-2 w-full"
                />
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">{t('admin.providers.noQuota')}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

type JobFilter = 'all' | 'attention' | 'running' | 'done';
const JOB_FILTERS: Record<JobFilter, (job: AdminJob) => boolean> = {
  all: () => true,
  attention: (job) => job.status === 'FAILED' || job.status === 'RETRYING',
  running: (job) => job.status === 'RUNNING',
  done: (job) => job.status === 'SUCCEEDED',
};
const JOB_TONE: Record<JobStatus, 'danger' | 'warning' | 'info' | 'success'> = {
  FAILED: 'danger',
  RETRYING: 'warning',
  RUNNING: 'info',
  SUCCEEDED: 'success',
};

function JobsPanel() {
  const { t } = useTranslation();
  const when = useWhen();
  const jobs = useAdminJobs();
  const { retry } = useAdminWrites();
  const [filter, setFilter] = useState<JobFilter>('all');
  if (jobs.isPending) return <Loading />;
  if (jobs.isError) return <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} />;
  const shown = jobs.data.filter(JOB_FILTERS[filter]);
  return (
    <section aria-labelledby="admin-jobs" className={cn(PANEL, 'grid gap-4')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="admin-jobs" className="text-[15px] font-bold text-ink">
          {t('admin.jobs.title')}
        </h2>
        <div
          role="radiogroup"
          aria-label={t('admin.jobs.filter')}
          className="flex flex-wrap gap-1.5"
        >
          {(Object.keys(JOB_FILTERS) as JobFilter[]).map((item) => (
            <button
              key={item}
              type="button"
              role="radio"
              aria-checked={filter === item}
              onClick={() => setFilter(item)}
              className={cn(
                'h-8 rounded-full border border-border px-3 text-xs font-semibold text-muted-foreground hover:text-foreground',
                filter === item && 'border-primary/50 bg-primary-soft text-primary-soft-foreground',
              )}
            >
              {t(`admin.jobs.filters.${item}`)}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-2xl bg-surface-muted px-4 py-6 text-center text-sm text-muted-foreground">
          {t('admin.jobs.none')}
        </p>
      ) : (
        <ul aria-label={t('admin.jobs.title')} className="grid gap-2">
          {shown.map((job) => (
            <li
              key={job.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border px-4 py-3"
            >
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-ink">{job.id}</span>
                  <Badge tone={JOB_TONE[job.status]}>{t(`admin.jobs.status.${job.status}`)}</Badge>
                </span>
                <span className="inline-flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  <span>{t(`admin.jobs.kinds.${job.kind}`)}</span>
                  <span>
                    {t('admin.jobs.attempt', { attempt: job.attempt, max: job.max_attempts })}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="size-3" aria-hidden="true" />
                    {when(job.updated_at)}
                  </span>
                </span>
                {job.error && (
                  <code className="mt-1 block rounded-lg bg-danger-soft/60 px-2 py-1 text-xs text-danger">
                    {job.error}
                  </code>
                )}
              </span>
              {job.status === 'FAILED' && (
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={t('admin.jobs.retryLabel', { id: job.id })}
                  disabled={retry.isPending}
                  onClick={() =>
                    retry.mutate(job.id, {
                      onSuccess: () =>
                        toast({ title: t('admin.jobs.retried', { id: job.id }), tone: 'success' }),
                      onError: (error) =>
                        toast({ title: t(errorMessageKey(error)), tone: 'error' }),
                    })
                  }
                >
                  <RotateCw aria-hidden="true" />
                  {t('admin.jobs.retry')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The operator console, behind the `admin` flag. There is no admin API or admin role on the
 * backend yet: the page runs on mock data, does not check who opens it, and says so.
 */
export function AdminPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('overview');
  const tabsId = useId();

  return (
    <div className="mx-auto w-full max-w-[1680px] px-4 pt-6 pb-16 sm:px-6 sm:pt-8 lg:px-10">
      <header className="mb-5 flex flex-wrap items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
          <ShieldCheck className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
            {t('admin.title')}
          </h1>
          <p className="text-sm text-muted-foreground">{t('admin.subtitle')}</p>
        </div>
      </header>
      <p
        role="note"
        className="mb-5 flex gap-2 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning"
      >
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('admin.preview')}
      </p>

      <div
        role="tablist"
        aria-label={t('admin.sections')}
        className="mb-5 flex gap-1.5 overflow-x-auto"
      >
        {TABS.map(({ id, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`${tabsId}-${id}`}
            aria-selected={tab === id}
            aria-controls={`${tabsId}-${id}-panel`}
            onClick={() => setTab(id)}
            className={cn(
              'inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-foreground',
              tab === id && 'bg-ink text-surface hover:text-surface',
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {t(`admin.tabs.${id}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${tabsId}-${tab}-panel`} aria-labelledby={`${tabsId}-${tab}`}>
        {tab === 'overview' ? (
          <OverviewPanel />
        ) : tab === 'users' ? (
          <UsersPanel />
        ) : tab === 'providers' ? (
          <ProvidersPanel />
        ) : (
          <JobsPanel />
        )}
      </div>
    </div>
  );
}
