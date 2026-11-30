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
  return {
    async restore() {
      return current;
    },
    async login(email, password) {
      if (email.trim().toLowerCase() !== MOCK_USER.email || password !== MOCK_LOGIN.password)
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
  };
}
