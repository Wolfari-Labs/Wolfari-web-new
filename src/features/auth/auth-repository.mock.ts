import { ApiError } from '@/lib/api/client';
import type { AuthRepository, Profile } from './auth-repository';

export const MOCK_USER: Profile = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'demo@wolfari.local',
  full_name: 'Bạn Đồng Hành',
  avatar: null,
  email_verified_at: '2026-11-01T00:00:00.000Z',
  status: 'ACTIVE',
  // The offline demo account can open the sample admin console.
  system_role: 'ADMIN',
  version: 1,
};
/** The offline demo account, shown as a hint in the log-in dialog in mock mode. */
export const MOCK_LOGIN = { email: MOCK_USER.email, password: 'wolfari123' } as const;

/** What the offline "email" would carry: a 6-digit code, and the token in its reset link. */
export const MOCK_RESET = { code: '123456', token: 'mock-reset-token' } as const;

/** The offline verification email: its 6-digit code and the token in its `/verify-email` link. */
export const MOCK_VERIFY = { code: '654321', token: 'mock-verify-token' } as const;

const REMEMBER_KEY = 'wolfari.mock.signedIn';
const VERIFIED_KEY = 'wolfari.mock.emailVerified';
/** Like the Gateway: five verification emails per hour, and five wrong codes burn the code. */
const RESEND_LIMIT = 5;
const CODE_ATTEMPTS = 5;

async function googleUnavailable(): Promise<never> {
  throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
}

/** Mock-only extra: switch the demo account between verified and unverified email. */
export interface MockAuthRepository extends AuthRepository {
  setEmailVerified(verified: boolean): Profile | null;
}

/**
 * Offline account (MOCK_LOGIN). Signed in unless `signedIn: false`; with `remember`, the last
 * log in / log out (and the demo's email verification state) survives reloads, like a real
 * session cookie would.
 */
export function createMockAuthRepository(
  options: {
    signedIn?: boolean;
    emailVerified?: boolean;
    remember?: Pick<Storage, 'getItem' | 'setItem'>;
  } = {},
): MockAuthRepository {
  const read = (key: string) => {
    try {
      return options.remember?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const save = (key: string, value: boolean) => {
    try {
      options.remember?.setItem(key, String(value));
    } catch {
      // Storage can be unavailable (private mode); the state then lasts until reload.
    }
  };
  const stored = read(REMEMBER_KEY);
  let signedIn = stored !== null ? stored === 'true' : options.signedIn === false ? false : true;
  const storedVerified = read(VERIFIED_KEY);
  let verifiedAt: string | null = (
    storedVerified !== null ? storedVerified === 'true' : options.emailVerified !== false
  )
    ? MOCK_USER.email_verified_at
    : null;
  let accountPassword: string = MOCK_LOGIN.password;
  let sent: number[] = [];
  let wrongCodes = 0;

  const profile = (): Profile => ({ ...MOCK_USER, email_verified_at: verifiedAt });
  const verify = () => {
    verifiedAt = new Date().toISOString();
    wrongCodes = 0;
    save(VERIFIED_KEY, true);
  };

  const repository: MockAuthRepository = {
    demo: {
      login: MOCK_LOGIN,
      reset: MOCK_RESET,
      verify: MOCK_VERIFY,
      setEmailVerified: (verified) => repository.setEmailVerified(verified),
    },
    async restore() {
      return signedIn ? profile() : null;
    },
    loginGoogle: googleUnavailable,
    reauthenticate: googleUnavailable,
    linkGoogle: googleUnavailable,
    async login(email, password) {
      if (email.trim().toLowerCase() !== MOCK_USER.email || password !== accountPassword)
        throw new ApiError({ status: 401, code: 'UNAUTHENTICATED' });
      // Like the API: no session until the emailed code or link has been confirmed.
      if (verifiedAt === null)
        throw new ApiError({ status: 403, code: 'EMAIL_VERIFICATION_REQUIRED' });
      signedIn = true;
      save(REMEMBER_KEY, true);
      return profile();
    },
    async register() {
      // Accepted like the real API, which never reveals whether an email exists.
    },
    async logout() {
      signedIn = false;
      save(REMEMBER_KEY, false);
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
      signedIn = false;
      save(REMEMBER_KEY, false);
    },
    async resendVerification(email) {
      if (email === undefined && !signedIn)
        throw new ApiError({ status: 401, code: 'UNAUTHENTICATED' });
      // Signed out, an unknown or verified email is accepted silently, like the real API.
      if (email !== undefined && (email.trim().toLowerCase() !== MOCK_USER.email || verifiedAt))
        return;
      const hourAgo = Date.now() - 3_600_000;
      sent = sent.filter((at) => at > hourAgo);
      if (sent.length >= RESEND_LIMIT)
        throw new ApiError({ status: 429, code: 'RESOURCE_EXHAUSTED', retryable: true });
      sent.push(Date.now());
      // A new email replaces the old code, so earlier wrong guesses no longer count.
      wrongCodes = 0;
    },
    async confirmEmail(input) {
      // A used link or code fails like an unknown one, so an already verified account gets 400.
      const valid =
        verifiedAt === null &&
        ('token' in input
          ? input.token === MOCK_VERIFY.token
          : input.email.trim().toLowerCase() === MOCK_USER.email &&
            wrongCodes < CODE_ATTEMPTS &&
            input.code === MOCK_VERIFY.code);
      if (!valid) {
        if (!('token' in input)) wrongCodes += 1;
        throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
      }
      verify();
    },
    setEmailVerified(verified) {
      if (verified) verify();
      else {
        verifiedAt = null;
        save(VERIFIED_KEY, false);
      }
      return signedIn ? profile() : null;
    },
  };
  return repository;
}
