import { ApiError } from '@/lib/api/client';
import { foldText } from '@/features/trips/dashboard-model';
import type {
  AdminRepository,
  AdminUserDetail,
  AuditAction,
  AuditEntry,
  Page,
  UserStatus,
} from './admin-repository';

/** Made-up accounts; none is a real person. */
const USERS: [string, string, UserStatus, 'USER' | 'ADMIN', number, string][] = [
  ['Điều hành Wolfari', 'ops@wolfari.test', 'ACTIVE', 'ADMIN', 1, '2026-08-01'],
  ['Đỗ Gia Bảo', 'giabao@example.com', 'ACTIVE', 'USER', 2, '2026-09-05'],
  ['Vũ Ngọc Lan', 'ngoclan@example.com', 'ACTIVE', 'USER', 1, '2026-09-08'],
  ['Trịnh Quốc Việt', 'quocviet@example.com', 'LOCKED', 'USER', 0, '2026-09-10'],
  ['Hoàng Mai Chi', 'maichi@example.com', 'ACTIVE', 'USER', 3, '2026-10-02'],
  ['Lý Thanh Sơn', 'thanhson@example.com', 'ACTIVE', 'USER', 0, '2026-10-14'],
];
const PAGE = 20;
const mockId = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const fail = (status: number, code: string, details?: unknown): never => {
  throw new ApiError({ status, code, details });
};
function page<T>(items: T[], cursor?: string): Page<T> {
  const start = Number(cursor ?? 0);
  const end = start + PAGE;
  return structuredClone({
    items: items.slice(start, end),
    next_cursor: end < items.length ? String(end) : null,
  });
}

/** In-memory accounts with the server's rules; every change is written to the audit log. */
export function createMockAdminRepository(extraUsers = 24): AdminRepository {
  const seeded: typeof USERS = [
    ...USERS,
    ...Array.from({ length: extraUsers }, (_, i): (typeof USERS)[number] => [
      `Tài khoản mẫu ${i + 1}`,
      `mau${i + 1}@example.com`,
      'ACTIVE',
      'USER',
      0,
      `2026-07-${String(28 - (i % 28)).padStart(2, '0')}`,
    ]),
  ];
  let users: AdminUserDetail[] = seeded
    .map(([full_name, email, status, system_role, active_sessions, joined], i) => ({
      id: mockId(i + 1),
      full_name,
      email,
      status,
      system_role,
      active_sessions,
      email_verified_at: i % 5 === 4 ? null : `${joined}T04:00:00.000Z`,
      created_at: `${joined}T03:00:00.000Z`,
      last_active_at: active_sessions ? '2026-12-20T02:00:00.000Z' : null,
      google_linked: i % 2 === 0,
      version: 1,
    }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const operator = { type: 'USER' as const, id: mockId(1), name: 'Điều hành Wolfari' };
  let log: AuditEntry[] = [];
  const write = (action: AuditAction, user: AdminUserDetail, reason: string, at = new Date()) => {
    log = [
      {
        id: crypto.randomUUID(),
        action,
        target: { type: 'USER', id: user.id, name: user.full_name },
        actor: operator,
        reason,
        correlation_id: crypto.randomUUID(),
        occurred_at: at.toISOString(),
      },
      ...log,
    ];
  };
  const locked = users.find((user) => user.status === 'LOCKED');
  if (locked)
    write(
      'USER_LOCKED',
      locked,
      'Nhiều người báo cáo tài khoản mạo danh.',
      new Date('2026-12-18T02:30:00.000Z'),
    );
  const find = (id: string) =>
    users.find((user) => user.id === id) ?? fail(404, 'RESOURCE_NOT_FOUND');

  return {
    async overview() {
      const count = (test: (user: AdminUserDetail) => boolean) => users.filter(test).length;
      return {
        users: {
          total: users.length,
          active: count((user) => user.status === 'ACTIVE'),
          locked: count((user) => user.status === 'LOCKED'),
          unverified: count((user) => user.status === 'ACTIVE' && !user.email_verified_at),
          new_last_7_days: 0,
        },
        services: {
          identity: 'up',
          trip: 'up',
          travel: 'unknown',
          finance: 'up',
          automation: 'down',
        },
      };
    },
    async users({ q = '', status }, cursor) {
      const wanted = foldText(q.trim());
      const found = users.filter(
        (user) =>
          (!status || user.status === status) &&
          (foldText(user.full_name).includes(wanted) || foldText(user.email).includes(wanted)),
      );
      return page(found, cursor);
    },
    async user(id) {
      return structuredClone(find(id));
    },
    async act({ user, action, reason }) {
      const current = find(user.id);
      if ([...reason.trim()].length < 10) return fail(400, 'VALIDATION_FAILED');
      if (current.system_role === 'ADMIN')
        return fail(403, 'PERMISSION_DENIED', { reason: 'TARGET_IS_ADMIN' });
      let next: AdminUserDetail = { ...current, active_sessions: 0 };
      if (action !== 'revoke-sessions') {
        if (current.version !== user.version) return fail(409, 'VERSION_CONFLICT');
        if (current.status !== (action === 'lock' ? 'ACTIVE' : 'LOCKED'))
          return fail(409, 'STATE_CONFLICT');
        next = {
          ...next,
          status: action === 'lock' ? 'LOCKED' : 'ACTIVE',
          version: current.version + 1,
        };
      }
      users = users.map((item) => (item.id === next.id ? next : item));
      write(
        action === 'lock'
          ? 'USER_LOCKED'
          : action === 'unlock'
            ? 'USER_UNLOCKED'
            : 'USER_SESSIONS_REVOKED',
        next,
        reason.trim(),
      );
      return structuredClone(next);
    },
    async audit(filter, cursor) {
      const found = log.filter(
        (entry) =>
          (!filter.action || entry.action === filter.action) &&
          (!filter.target_id || entry.target.id === filter.target_id) &&
          (!filter.actor_user_id || entry.actor.id === filter.actor_user_id) &&
          (!filter.from || Date.parse(entry.occurred_at) >= Date.parse(filter.from)) &&
          (!filter.to || Date.parse(entry.occurred_at) < Date.parse(filter.to)),
      );
      return page(found, cursor);
    },
  };
}
