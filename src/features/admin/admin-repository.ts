/**
 * The operator console (`/admin`), behind the `admin` flag. The backend has no admin API and no
 * admin role yet, so only a mock implementation exists; the shapes below are what the console
 * needs, to be matched against the real API once it is designed.
 */
export type UserStatus = 'ACTIVE' | 'LOCKED';

export interface AdminUser {
  id: string;
  full_name: string;
  email: string;
  status: UserStatus;
  /** Operators cannot be locked from the console. */
  is_admin: boolean;
  trip_count: number;
  joined_at: string;
}

export type ProviderId = 'route' | 'weather' | 'places' | 'prices' | 'payments' | 'email' | 'push';
export type ProviderHealth = 'HEALTHY' | 'DEGRADED' | 'DOWN';

export interface AdminProvider {
  id: ProviderId;
  health: ProviderHealth;
  enabled: boolean;
  /** Share of today's quota used, 0–100; null when the provider has no quota. */
  quota_used: number | null;
  checked_at: string;
}

export type JobKind = 'EXPORT' | 'PRICE_WATCH' | 'REMINDER' | 'EMAIL';
export type JobStatus = 'FAILED' | 'RETRYING' | 'RUNNING' | 'SUCCEEDED';

export interface AdminJob {
  id: string;
  kind: JobKind;
  status: JobStatus;
  attempt: number;
  max_attempts: number;
  updated_at: string;
  error: string | null;
}

export type AuditAction =
  'USER_LOCKED' | 'USER_UNLOCKED' | 'PROVIDER_ENABLED' | 'PROVIDER_DISABLED' | 'JOB_RETRIED';

export interface AuditEntry {
  id: string;
  action: AuditAction;
  /** A user's name, a provider id or a job id. */
  target: string;
  at: string;
}

export interface AdminOverview {
  users: number;
  locked_users: number;
  trips: { upcoming: number; ongoing: number; completed: number };
  providers_up: number;
  providers_total: number;
  /** Failed or retrying background jobs. */
  jobs_attention: number;
}

export interface AdminRepository {
  overview(): Promise<AdminOverview>;
  /** Matches the name or email, accents and case ignored. */
  users(query?: string): Promise<AdminUser[]>;
  /** 403 FORBIDDEN for an operator account. */
  setUserStatus(userId: string, status: UserStatus): Promise<AdminUser>;
  providers(): Promise<AdminProvider[]>;
  setProviderEnabled(id: ProviderId, enabled: boolean): Promise<AdminProvider>;
  jobs(): Promise<AdminJob[]>;
  /** Only a failed job; 409 STATE_CONFLICT otherwise. */
  retryJob(jobId: string): Promise<AdminJob>;
  /** Newest first. */
  audit(): Promise<AuditEntry[]>;
}
