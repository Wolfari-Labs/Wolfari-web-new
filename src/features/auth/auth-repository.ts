import type { components } from '@/lib/api/generated/identity';
import { apiRequest, refreshSession, session } from '@/lib/api/client';

export type Profile = components['schemas']['Profile'];
type AuthData = { access_token: string; session_id: string; profile: Profile };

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
  /** Restores the session from the refresh cookie; null when signed out. */
  restore(signal?: AbortSignal): Promise<Profile | null>;
  login(email: string, password: string): Promise<Profile>;
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
  /** Always accepted, whether or not the email has an account. */
  requestPasswordReset(email: string): Promise<void>;
  /** 400 for any wrong, expired or used token or code; revokes every session on success. */
  resetPassword(input: PasswordResetInput): Promise<void>;
  /** Emails a new link and code to the signed-in account; accepted (and a no-op) once verified. */
  resendVerification(): Promise<void>;
  /** Works signed in or out; the same 400 for any wrong, expired or used token or code. */
  confirmEmail(input: EmailConfirmation): Promise<void>;
}

export function createApiAuthRepository(): AuthRepository {
  return {
    async restore(signal) {
      if (!session.get() && !(await refreshSession(signal))) return null;
      return (await apiRequest<Profile>('/me', { signal })).data;
    },
    async login(email, password) {
      const { data } = await apiRequest<AuthData>('/auth/login', {
        method: 'POST',
        body: { email, password },
        auth: false,
      });
      session.set({ accessToken: data.access_token, sessionId: data.session_id });
      return data.profile;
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
    async resendVerification() {
      await apiRequest('/auth/email-verifications', { method: 'POST', body: {} });
    },
    async confirmEmail(input) {
      const body =
        'token' in input ? { token: input.token } : { email: input.email, code: input.code };
      await apiRequest('/auth/email-verifications/confirm', { method: 'POST', body, auth: false });
    },
    async logout() {
      const current = session.get();
      try {
        if (current?.sessionId) {
          // Web logout clears the refresh cookie, which needs a CSRF token bound to it.
          const csrf = await apiRequest<{ csrf_token: string }>('/auth/csrf', { auth: false });
          await apiRequest('/auth/logout', {
            method: 'POST',
            body: { session_id: current.sessionId },
            csrfToken: csrf.data.csrf_token,
          });
        }
      } finally {
        session.clear();
      }
    },
  };
}
