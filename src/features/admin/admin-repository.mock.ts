import { ApiError } from '@/lib/api/client';
import { foldText } from '@/features/trips/dashboard-model';
import type {
  AdminJob,
  AdminProvider,
  AdminRepository,
  AdminUser,
  AuditAction,
  AuditEntry,
} from './admin-repository';

/** Made-up accounts; none is a real person. */
const USERS: [string, string, 'ACTIVE' | 'LOCKED', boolean, number, string][] = [
  ['Quản trị Wolfari', 'ops@wolfari.test', 'ACTIVE', true, 0, '2026-08-01'],
  ['Đỗ Gia Bảo', 'giabao@example.com', 'ACTIVE', false, 6, '2026-09-05'],
  ['Vũ Ngọc Lan', 'ngoclan@example.com', 'ACTIVE', false, 4, '2026-09-08'],
  ['Trịnh Quốc Việt', 'quocviet@example.com', 'LOCKED', false, 3, '2026-09-10'],
  ['Hoàng Mai Chi', 'maichi@example.com', 'ACTIVE', false, 2, '2026-10-02'],
  ['Lý Thanh Sơn', 'thanhson@example.com', 'ACTIVE', false, 5, '2026-10-14'],
  ['khuyen.mai.247', 'khuyenmai247@example.com', 'ACTIVE', false, 1, '2026-11-29'],
];

const PROVIDERS: [AdminProvider['id'], AdminProvider['health'], boolean, number | null][] = [
  ['route', 'HEALTHY', true, 41],
  ['weather', 'HEALTHY', true, 26],
  ['places', 'HEALTHY', true, 35],
  ['prices', 'DEGRADED', true, 82],
  ['payments', 'HEALTHY', true, null],
  ['email', 'HEALTHY', true, 18],
  ['push', 'DOWN', false, null],
];

const JOBS: [string, AdminJob['kind'], AdminJob['status'], number, string | null][] = [
  ['job_exp_882', 'EXPORT', 'FAILED', 2, 'template timeout while rendering page 4/10'],
  ['job_price_440', 'PRICE_WATCH', 'RETRYING', 1, 'price provider answered 503'],
  ['job_rem_991', 'REMINDER', 'SUCCEEDED', 1, null],
  ['job_mail_201', 'EMAIL', 'SUCCEEDED', 1, null],
  ['job_exp_883', 'EXPORT', 'RUNNING', 1, null],
  ['job_mail_202', 'EMAIL', 'FAILED', 3, 'SMTP 550: recipient address rejected'],
];

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** In-memory console data; every change is written to the audit log like the real one would. */
export function createMockAdminRepository(): AdminRepository {
  let users: AdminUser[] = USERS.map(
    ([full_name, email, status, is_admin, trip_count, joined], i) => ({
      id: `a0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
      full_name,
      email,
      status,
      is_admin,
      trip_count,
      joined_at: `${joined}T03:00:00.000Z`,
    }),
  );
  let providers: AdminProvider[] = PROVIDERS.map(([id, health, enabled, quota_used], i) => ({
    id,
    health,
    enabled,
    quota_used,
    checked_at: ago(4 + i),
  }));
  let jobs: AdminJob[] = JOBS.map(([id, kind, status, attempt, error], i) => ({
    id,
    kind,
    status,
    attempt,
    max_attempts: 3,
    updated_at: ago(6 + i * 7),
    error,
  }));
  let audit: AuditEntry[] = [
    { id: 'au-3', action: 'USER_LOCKED', target: 'Trịnh Quốc Việt', at: ago(180) },
    { id: 'au-2', action: 'PROVIDER_DISABLED', target: 'push', at: ago(320) },
    { id: 'au-1', action: 'JOB_RETRIED', target: 'job_exp_870', at: ago(1440) },
  ];
  let counter = 0;
  const log = (action: AuditAction, target: string) => {
    audit = [{ id: `au-n${++counter}`, action, target, at: new Date().toISOString() }, ...audit];
  };

  return {
    async overview() {
      return {
        users: users.length,
        locked_users: users.filter((user) => user.status === 'LOCKED').length,
        trips: { upcoming: 286, ongoing: 34, completed: 512 },
        providers_up: providers.filter((item) => item.enabled && item.health !== 'DOWN').length,
        providers_total: providers.length,
        jobs_attention: jobs.filter((job) => job.status === 'FAILED' || job.status === 'RETRYING')
          .length,
      };
    },
    async users(query = '') {
      const wanted = foldText(query.trim());
      return structuredClone(
        users.filter(
          (user) =>
            !wanted ||
            foldText(user.full_name).includes(wanted) ||
            foldText(user.email).includes(wanted),
        ),
      );
    },
    async setUserStatus(userId, status) {
      const user = users.find((item) => item.id === userId);
      if (!user) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (user.is_admin) throw new ApiError({ status: 403, code: 'FORBIDDEN' });
      const next = { ...user, status };
      users = users.map((item) => (item.id === userId ? next : item));
      if (status !== user.status)
        log(status === 'LOCKED' ? 'USER_LOCKED' : 'USER_UNLOCKED', user.full_name);
      return structuredClone(next);
    },
    async providers() {
      return structuredClone(providers);
    },
    async setProviderEnabled(id, enabled) {
      const provider = providers.find((item) => item.id === id);
      if (!provider) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      const next = { ...provider, enabled, checked_at: new Date().toISOString() };
      providers = providers.map((item) => (item.id === id ? next : item));
      if (enabled !== provider.enabled) log(enabled ? 'PROVIDER_ENABLED' : 'PROVIDER_DISABLED', id);
      return structuredClone(next);
    },
    async jobs() {
      return structuredClone(
        [...jobs].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)),
      );
    },
    async retryJob(jobId) {
      const job = jobs.find((item) => item.id === jobId);
      if (!job) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (job.status !== 'FAILED') throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      const next: AdminJob = {
        ...job,
        status: 'RUNNING',
        attempt: 1,
        error: null,
        updated_at: new Date().toISOString(),
      };
      jobs = jobs.map((item) => (item.id === jobId ? next : item));
      log('JOB_RETRIED', jobId);
      return structuredClone(next);
    },
    async audit() {
      return structuredClone(audit);
    },
  };
}
