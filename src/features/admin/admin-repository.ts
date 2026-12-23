import { apiRequest } from '@/lib/api/client';
import type { components, paths } from '@/lib/api/generated/admin';

type Schemas = components['schemas'];
export type AdminUser = Schemas['AdminUser'];
export type AdminUserDetail = Schemas['AdminUserDetail'];
export type AdminOverview = Schemas['Overview'];
export type AuditEntry = Schemas['AuditEntry'];
export type AdminTrip = Schemas['AdminTrip'];
export type AdminTripDetail = Schemas['AdminTripDetail'];
export type TripStatus = AdminTrip['status'];
export type AccountImpact = Schemas['AccountImpact'];
export type PlanSupportView = Schemas['PlanSupportView'];
export type FinanceSupportView = Schemas['FinanceSupportView'];
export type SupportView = PlanSupportView | FinanceSupportView;
export type SupportScope = SupportView['scope'];
export type AuditAction = AuditEntry['action'];
export type UserStatus = AdminUser['status'];
type Query<P extends keyof paths> = paths[P] extends { get: { parameters: { query?: infer Q } } }
  ? NonNullable<Q>
  : never;
export type UserFilter = Pick<Query<'/admin/users'>, 'q' | 'status'>;
export type TripFilter = Pick<Query<'/admin/trips'>, 'q' | 'status' | 'member_user_id'>;
export type AuditFilter = Omit<Query<'/admin/audit-logs'>, 'limit' | 'cursor'>;

export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}
/** Every account change needs a reason; lock and unlock also need the version that was shown. */
export type UserAction = 'lock' | 'unlock' | 'revoke-sessions';
export interface UserActionInput {
  user: Pick<AdminUser, 'id' | 'version'>;
  action: UserAction;
  reason: string;
}

/** The operator console (`/admin`). */
export interface AdminRepository {
  overview(signal?: AbortSignal): Promise<AdminOverview>;
  users(filter: UserFilter, cursor?: string, signal?: AbortSignal): Promise<Page<AdminUser>>;
  user(id: string, signal?: AbortSignal): Promise<AdminUserDetail>;
  /** 403 for an administrator, 409 when the account changed since it was shown. */
  act(input: UserActionInput): Promise<AdminUserDetail>;
  /** What depends on the account; null where the owning service did not answer. */
  impact(userId: string, signal?: AbortSignal): Promise<AccountImpact>;
  trips(filter: TripFilter, cursor?: string, signal?: AbortSignal): Promise<Page<AdminTrip>>;
  trip(id: string, signal?: AbortSignal): Promise<AdminTripDetail>;
  /** Every answer leaves an audit row, so this is an action and never a cached read. */
  supportView(tripId: string, scope: SupportScope, reason: string): Promise<SupportView>;
  audit(filter: AuditFilter, cursor?: string, signal?: AbortSignal): Promise<Page<AuditEntry>>;
}

export function createApiAdminRepository(): AdminRepository {
  return {
    overview: async (signal) =>
      (await apiRequest<AdminOverview>('/admin/overview', { signal })).data,
    users: async (filter, cursor, signal) =>
      (await apiRequest<Page<AdminUser>>('/admin/users', { query: { ...filter, cursor }, signal }))
        .data,
    user: async (id, signal) =>
      (await apiRequest<AdminUserDetail>(`/admin/users/${encodeURIComponent(id)}`, { signal }))
        .data,
    act: async ({ user, action, reason }) =>
      (
        await apiRequest<AdminUserDetail>(`/admin/users/${encodeURIComponent(user.id)}/${action}`, {
          method: 'POST',
          body: {
            reason,
            ...(action === 'revoke-sessions' ? {} : { expected_version: user.version }),
          },
        })
      ).data,
    impact: async (userId, signal) =>
      (
        await apiRequest<AccountImpact>(`/admin/users/${encodeURIComponent(userId)}/impact`, {
          signal,
        })
      ).data,
    trips: async (filter, cursor, signal) =>
      (await apiRequest<Page<AdminTrip>>('/admin/trips', { query: { ...filter, cursor }, signal }))
        .data,
    trip: async (id, signal) =>
      (await apiRequest<AdminTripDetail>(`/admin/trips/${encodeURIComponent(id)}`, { signal }))
        .data,
    supportView: async (tripId, scope, reason) =>
      (
        await apiRequest<SupportView>(`/admin/trips/${encodeURIComponent(tripId)}/support-view`, {
          method: 'POST',
          body: { scope, reason },
        })
      ).data,
    audit: async (filter, cursor, signal) =>
      (
        await apiRequest<Page<AuditEntry>>('/admin/audit-logs', {
          query: { ...filter, cursor },
          signal,
        })
      ).data,
  };
}
