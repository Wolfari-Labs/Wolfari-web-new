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
const MOCK_PASSWORD = 'wolfari123';

/** Offline account: demo@wolfari.local / wolfari123. Signed in by default for quick demos. */
export function createMockAuthRepository(options: { signedIn?: boolean } = {}): AuthRepository {
  let current: Profile | null = options.signedIn === false ? null : MOCK_USER;
  return {
    async restore() {
      return current;
    },
    async login(email, password) {
      if (email.trim().toLowerCase() !== MOCK_USER.email || password !== MOCK_PASSWORD)
        throw new ApiError({ status: 401, code: 'UNAUTHENTICATED' });
      current = MOCK_USER;
      return current;
    },
    async register() {
      // Accepted like the real API, which never reveals whether an email exists.
    },
    async logout() {
      current = null;
    },
  };
}
