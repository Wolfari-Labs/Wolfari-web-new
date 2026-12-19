import type { components } from '@/lib/api/generated/identity';
import {
  acceptLogin,
  apiRequest,
  logoutSession,
  restoreProfile,
  session,
  watchSessionChanges,
  withSessionLock,
} from '@/lib/api/client';

export type Profile = components['schemas']['Profile'];
type AuthData = components['schemas']['AuthResponse']['data'];

export interface RegisterInput {
  email: string;
  fullName: string;
  password: string;
}

/** The emailed link carries a token; the same email also carries a 6-digit code. */
export type PasswordResetInput =
  { token: string; newPassword: string } | { email: string; code: string; newPassword: string };

/** Confirms an email with the token from the emailed link, or the 6-digit code in the same email. */
export type EmailConfirmation = { token: string } | { email: string; code: string };

/** Account and session operations; the UI never talks to fetch directly. */
export interface AuthRepository {
  /** Present only on the explicit offline demo repository. */
  readonly demo?: {
    login: { email: string; password: string };
    reset: { code: string };
    verify: { code: string; token: string };
    setEmailVerified(verified: boolean): Profile | null;
  };
  /** Clear stale in-memory credentials when another tab replaces the browser cookie. */
  watchSessionChanges?(): (() => void) | undefined;
  /** Restores the session from the refresh cookie; null when signed out. */
  restore(signal?: AbortSignal): Promise<Profile | null>;
  login(email: string, password: string): Promise<Profile>;
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
  /** Always accepted, whether or not the email has an account. */
  requestPasswordReset(email: string): Promise<void>;
  /** 400 for any wrong, expired or used token or code; revokes every session on success. */
  resetPassword(input: PasswordResetInput): Promise<void>;
  /**
   * Emails a new link and code. Without `email` it goes to the signed-in account; with `email`
   * it is the signed-out form used right after registration (always accepted, reveals nothing).
   */
  resendVerification(email?: string): Promise<void>;
  /** Works signed in or out; the same 400 for any wrong, expired or used token or code. */
  confirmEmail(input: EmailConfirmation): Promise<void>;
}

export function createApiAuthRepository(): AuthRepository {
  return {
    watchSessionChanges,
    async restore(signal) {
      signal?.throwIfAborted();
      if (!session.get()) return restoreProfile(signal);
      return (await apiRequest<Profile>('/me', { signal })).data;
    },
    login(email, password) {
      return withSessionLock(async () => {
        const { data } = await apiRequest<AuthData>('/auth/login', {
          method: 'POST',
          body: { email, password },
          auth: false,
          signal: AbortSignal.timeout(15_000),
        });
        acceptLogin(data);
        return data.profile;
      });
    },
    async register({ email, fullName, password }) {
      await apiRequest('/auth/register', {
        method: 'POST',
        body: { email, full_name: fullName, password },
        auth: false,
      });
    },
    async requestPasswordReset(email) {
      await apiRequest('/auth/password-reset-requests', {
        method: 'POST',
        body: { email },
        auth: false,
      });
    },
    async resetPassword(input) {
      const body =
        'token' in input
          ? { token: input.token, new_password: input.newPassword }
          : { email: input.email, code: input.code, new_password: input.newPassword };
      await apiRequest('/auth/password-resets', { method: 'POST', body, auth: false });
    },
    async resendVerification(email) {
      if (email === undefined)
        await apiRequest('/auth/email-verifications', { method: 'POST', body: {} });
      else
        await apiRequest('/auth/email-verifications', {
          method: 'POST',
          body: { email },
          auth: false,
        });
    },
    async confirmEmail(input) {
      const body =
        'token' in input ? { token: input.token } : { email: input.email, code: input.code };
      await apiRequest('/auth/email-verifications/confirm', { method: 'POST', body, auth: false });
    },
    logout: logoutSession,
  };
}
