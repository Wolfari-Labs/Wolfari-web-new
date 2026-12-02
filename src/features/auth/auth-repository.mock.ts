import { ApiError } from '@/lib/api/client';
import type { AuthRepository, Profile } from './auth-repository';

export const MOCK_USER: Profile = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'demo@wolfari.local',
  full_name: 'Bạn Đồng Hành',
  avatar: null,
  email_verified_at: '2026-11-01T00:00:00.000Z',
  status: 'ACTIVE',
  system_role: 'USER',
  version: 1,
};
/** The offline demo account, shown as a hint in the log-in dialog in mock mode. */
export const MOCK_LOGIN = { email: MOCK_USER.email, password: 'wolfari123' } as const;

/** What the offline "email" would carry: a 6-digit code, and the token in its reset link. */
export const MOCK_RESET = { code: '123456', token: 'mock-reset-token' } as const;

const REMEMBER_KEY = 'wolfari.mock.signedIn';

/**
 * Offline account (MOCK_LOGIN). Signed in unless `signedIn: false`; with `remember`, the last
 * log in / log out survives reloads, like a real session cookie would.
 */
export function createMockAuthRepository(
  options: { signedIn?: boolean; remember?: Pick<Storage, 'getItem' | 'setItem'> } = {},
): AuthRepository {
  const read = () => {
    try {
      return options.remember?.getItem(REMEMBER_KEY) ?? null;
    } catch {
      return null;
    }
  };
  const save = (signedIn: boolean) => {
    try {
      options.remember?.setItem(REMEMBER_KEY, String(signedIn));
    } catch {
      // Storage can be unavailable (private mode); the session then lasts until reload.
    }
  };
  const stored = read();
  let current: Profile | null =
    stored !== null
      ? stored === 'true'
        ? MOCK_USER
        : null
      : options.signedIn === false
        ? null
        : MOCK_USER;
  let accountPassword: string = MOCK_LOGIN.password;
  return {
    async restore() {
      return current;
    },
    async login(email, password) {
      if (email.trim().toLowerCase() !== MOCK_USER.email || password !== accountPassword)
        throw new ApiError({ status: 401, code: 'UNAUTHENTICATED' });
      current = MOCK_USER;
      save(true);
      return current;
    },
    async register() {
      // Accepted like the real API, which never reveals whether an email exists.
    },
    async logout() {
      current = null;
      save(false);
    },
    async requestPasswordReset() {
      // Accepted like the real API, which never reveals whether an email exists.
    },
    async resetPassword(input) {
      const valid =
        'token' in input
          ? input.token === MOCK_RESET.token
          : input.email.trim().toLowerCase() === MOCK_USER.email && input.code === MOCK_RESET.code;
      if (!valid) throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
      accountPassword = input.newPassword;
      // A reset signs the account out everywhere.
      current = null;
      save(false);
    },
  };
}
