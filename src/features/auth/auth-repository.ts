import type { components } from '@/lib/api/generated/identity';
import type { GoogleInput, ReauthProof } from './google-oauth';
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
  loginGoogle(input: GoogleInput): Promise<Profile>;
  reauthenticate(input: { password: string } | GoogleInput): Promise<ReauthProof>;
  /** A Google proof for the current login. Success revokes all sessions. */
  setFirstPassword(proof: ReauthProof, password: string): Promise<void>;
  linkGoogle(input: GoogleInput, proof: ReauthProof): Promise<Profile>;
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
  const signIn = (path: '/auth/login' | '/auth/google', body: unknown) =>
    withSessionLock(async () => {
      const { data } = await apiRequest<AuthData>(path, {
        method: 'POST',
        body,
        auth: false,
        signal: AbortSignal.timeout(15_000),
      });
      acceptLogin(data);
      return data.profile;
    });
  return {
    watchSessionChanges,
    async restore(signal) {
      signal?.throwIfAborted();
      if (!session.get()) return restoreProfile(signal);
      return (await apiRequest<Profile>('/me', { signal })).data;
    },
    login(email, password) {
      return signIn('/auth/login', { email, password });
    },
    loginGoogle(input) {
      return signIn('/auth/google', input);
    },
    async reauthenticate(input) {
      const body =
        'password' in input
          ? { password: input.password }
          : {
              google_code: input.code,
              code_verifier: input.code_verifier,
              redirect_uri: input.redirect_uri,
            };
      const { data } = await apiRequest<ReauthProof>('/auth/reauthenticate', {
        method: 'POST',
        body,
        // A 401 can mean a wrong password or a consumed code. Never replay either.
        skipRefresh: true,
        signal: AbortSignal.timeout(15_000),
      });
      return data;
    },
    async setFirstPassword(proof, password) {
      await apiRequest('/me/password', {
        method: 'POST',
        body: { reauthentication_token: proof.reauthentication_token, new_password: password },
        skipRefresh: true,
        signal: AbortSignal.timeout(15_000),
      });
    },
    async linkGoogle(input, proof) {
      const { data } = await apiRequest<Profile>('/me/oauth/google', {
        method: 'POST',
        body: { ...input, reauthentication_token: proof.reauthentication_token },
        skipRefresh: true,
        signal: AbortSignal.timeout(15_000),
      });
      return data;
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
