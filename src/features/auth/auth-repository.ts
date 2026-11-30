import type { components } from '@/lib/api/generated/identity';
import { apiRequest, refreshSession, session } from '@/lib/api/client';

export type Profile = components['schemas']['Profile'];
type AuthData = { access_token: string; session_id: string; profile: Profile };

export interface RegisterInput {
  email: string;
  fullName: string;
  password: string;
}

/** Account and session operations; the UI never talks to fetch directly. */
export interface AuthRepository {
  /** Restores the session from the refresh cookie; null when signed out. */
  restore(signal?: AbortSignal): Promise<Profile | null>;
  login(email: string, password: string): Promise<Profile>;
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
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
