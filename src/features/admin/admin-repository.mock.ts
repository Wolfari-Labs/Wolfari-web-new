import { ApiError } from '@/lib/api/client';
import { foldText } from '@/features/trips/dashboard-model';
import type {
  AdminRepository,
  AdminTripDetail,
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
const TRIPS: [string, number, AdminTripDetail['status'], AdminTripDetail['fund_status']][] = [
  ['Đà Lạt cuối năm', 2, 'ACTIVE', 'OPEN'],
  ['Phú Quốc 4 ngày', 2, 'ACTIVE', 'UNAVAILABLE'],
  ['Hà Giang mùa hoa', 3, 'ARCHIVED', 'CLOSED'],
  ['Huế – Hội An', 5, 'DELETED', 'NONE'],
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
  const trips = TRIPS.map(([name, owner, status, fund_status], i): AdminTripDetail => ({
    id: `b0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    name,
    start_at: `2027-0${i + 1}-10T00:00:00.000Z`,
    end_at: `2027-0${i + 1}-14T00:00:00.000Z`,
    timezone: 'Asia/Ho_Chi_Minh',
    status,
    owner_user_id: mockId(owner),
    owner_name: USERS[owner - 1]?.[0] ?? null,
    member_count: 4,
    created_at: `2026-12-0${9 - i}T03:00:00.000Z`,
    plan_edit_policy: 'OWNER_ONLY',
    plan_version: 5,
    closing: false,
    activity_count: 2,
    pending_invitations: 1,
    updated_at: '2026-12-20T03:00:00.000Z',
    archived_at: status === 'ARCHIVED' ? '2026-12-20T03:00:00.000Z' : null,
    deleted_at: status === 'DELETED' ? '2026-12-20T03:00:00.000Z' : null,
    operation: null,
    fund_status,
  }));
  const views: { trip: AuditEntry[]; finance: AuditEntry[] } = { trip: [], finance: [] };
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
        trips: {
          active: trips.filter((trip) => trip.status === 'ACTIVE').length,
          archived: trips.filter((trip) => trip.status === 'ARCHIVED').length,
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
    async impact(userId) {
      const owned = trips.filter(
        (trip) => trip.owner_user_id === userId && trip.status === 'ACTIVE',
      );
      return {
        owned_trips: owned.length,
        held_funds: owned.filter((trip) => trip.fund_status === 'OPEN').length,
      };
    },
    async trips({ q = '', status, member_user_id }, cursor) {
      const wanted = foldText(q.trim());
      return page(
        trips.filter(
          (trip) =>
            (!status || trip.status === status) &&
            (!member_user_id || trip.owner_user_id === member_user_id) &&
            (foldText(trip.name).includes(wanted) || trip.id === wanted),
        ),
        cursor,
      );
    },
    async trip(id) {
      return structuredClone(
        trips.find((trip) => trip.id === id) ?? fail(404, 'RESOURCE_NOT_FOUND'),
      );
    },
    async supportView(tripId, scope, reason) {
      const trip = await this.trip(tripId);
      if ([...reason.trim()].length < 10) return fail(400, 'VALIDATION_FAILED');
      if (scope === 'FINANCE' && trip.fund_status === 'NONE')
        return fail(404, 'RESOURCE_NOT_FOUND');
      if (scope === 'FINANCE' && trip.fund_status === 'UNAVAILABLE')
        return fail(503, 'SERVICE_UNAVAILABLE');
      const service = scope === 'PLAN' ? 'trip' : 'finance';
      views[service].unshift({
        id: crypto.randomUUID(),
        action: 'ADMIN_SUPPORT_VIEWED',
        target: { type: 'TRIP', id: trip.id, name: service === 'trip' ? trip.name : null },
        actor: operator,
        reason: reason.trim(),
        correlation_id: crypto.randomUUID(),
        occurred_at: new Date().toISOString(),
      });
      const owner = { user_id: trip.owner_user_id ?? '', name: trip.owner_name };
      if (scope === 'PLAN')
        return {
          scope,
          members: [{ ...owner, role: 'OWNER', joined_at: trip.created_at }],
          activities: ['Chợ đêm', 'Hồ Xuân Hương'].map((title, i) => ({
            id: mockId(900 + i),
            title,
            status: 'TODO',
            starts_at: `2027-01-1${i}T12:00:00.000Z`,
            ends_at: `2027-01-1${i}T14:00:00.000Z`,
            scheduled_date: null,
            location_name: null,
          })),
          truncated: false,
        };
      return {
        scope,
        fund: {
          status: 'OPEN',
          holder_user_id: owner.user_id,
          holder_name: owner.name,
          budget_amount: '8000000',
          current_balance: '1500000',
          created_at: trip.created_at,
          closed_at: null,
        },
        destinations: [
          {
            destination_type: 'VIETQR',
            bank_code: 'VCB',
            account_masked: '••••4556',
            is_default: true,
            active: true,
            confirmed: true,
          },
        ],
        contributions: [
          { status: 'CONFIRMED', count: 3, amount: '1500000' },
          { status: 'PENDING', count: 1, amount: '500000' },
        ],
        transactions: [
          {
            id: mockId(950),
            direction: 'IN',
            transaction_type: 'CONTRIBUTION',
            amount: '1500000',
            balance_after: '1500000',
            actor_user_id: owner.user_id,
            actor_name: owner.name,
            created_at: '2026-12-15T03:00:00.000Z',
          },
        ],
        truncated: false,
      };
    },
    async audit(filter, cursor) {
      const service = filter.service ?? 'identity';
      const found = (service === 'identity' ? log : views[service]).filter(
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
