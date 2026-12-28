import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Navigate, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { session as tokens } from '@/lib/api/client';
import { forgetBrowserPush } from '@/features/account/browser-push';
import { LoadingState } from '@/components/ui/states';
import type { Profile, RegisterInput } from './auth-repository';
import type { GoogleInput, ReauthProof } from './google-oauth';
import { authPath, withoutTrip } from './auth-links';

type Status = 'loading' | 'anonymous' | 'authenticated';
interface SessionValue {
  status: Status;
  profile: Profile | null;
  login(email: string, password: string): Promise<void>;
  loginGoogle(input: GoogleInput): Promise<void>;
  reauthenticate(input: { password: string } | GoogleInput): Promise<ReauthProof>;
  linkGoogle(input: GoogleInput, proof: ReauthProof): Promise<void>;
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
  /** Shows a profile the server just returned (after editing it) everywhere at once. */
  setProfile(profile: Profile): void;
  /** The session ended on its own (the refresh failed), not by signing out: say so once. */
  expired: boolean;
  dismissExpired(): void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { auth, account } = useRepositories();
  const queryClient = useQueryClient();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [expired, setExpired] = useState(false);
  const leaving = useRef(false);
  const restoring = useRef<AbortController | null>(null);

  useEffect(() => auth.watchSessionChanges?.(), [auth]);

  useEffect(() => {
    const controller = new AbortController();
    restoring.current = controller;
    auth
      .restore(controller.signal)
      .then((restored) => {
        if (controller.signal.aborted) return;
        setProfile(restored);
        setStatus(restored ? 'authenticated' : 'anonymous');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('anonymous');
      });
    return () => controller.abort();
  }, [auth]);

  // A failed refresh elsewhere clears the in-memory token: reflect it as signed out.
  useEffect(
    () =>
      tokens.subscribe(() => {
        if (!tokens.get() && status === 'authenticated') {
          if (!leaving.current) setExpired(true);
          setProfile(null);
          setStatus('anonymous');
          queryClient.clear();
        }
      }),
    [queryClient, status],
  );

  const signIn = useCallback(
    async (authenticate: () => Promise<Profile>) => {
      restoring.current?.abort();
      const next = await authenticate();
      queryClient.clear();
      setProfile(next);
      setStatus('authenticated');
      setExpired(false);
    },
    [queryClient],
  );
  const login = useCallback(
    (email: string, password: string) => signIn(() => auth.login(email, password)),
    [auth, signIn],
  );
  const loginGoogle = useCallback(
    (input: GoogleInput) => signIn(() => auth.loginGoogle(input)),
    [auth, signIn],
  );
  const reauthenticate = useCallback(
    (input: { password: string } | GoogleInput) => auth.reauthenticate(input),
    [auth],
  );
  const linkGoogle = useCallback(
    async (input: GoogleInput, proof: ReauthProof) => {
      setProfile(await auth.linkGoogle(input, proof));
    },
    [auth],
  );
  const register = useCallback((input: RegisterInput) => auth.register(input), [auth]);
  const logout = useCallback(async () => {
    // Signing out on purpose clears the token too; that is not an expired session.
    leaving.current = true;
    restoring.current?.abort();
    try {
      // This browser stops receiving the account's pushes before the session ends (bounded).
      await forgetBrowserPush(account, profile?.id).catch(() => undefined);
      await auth.logout();
    } finally {
      setProfile(null);
      setStatus('anonymous');
      queryClient.clear();
      leaving.current = false;
    }
  }, [account, auth, profile, queryClient]);

  const dismissExpired = useCallback(() => setExpired(false), []);
  const value = useMemo(
    () => ({
      status,
      profile,
      login,
      loginGoogle,
      reauthenticate,
      linkGoogle,
      register,
      logout,
      setProfile,
      expired,
      dismissExpired,
    }),
    [
      status,
      profile,
      login,
      loginGoogle,
      reauthenticate,
      linkGoogle,
      register,
      logout,
      expired,
      dismissExpired,
    ],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

/** Sends signed-out visitors to the login page and brings them back afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, expired } = useSession();
  const location = useLocation();
  const [entered, setEntered] = useState(false);
  if (status === 'authenticated' && !entered) setEntered(true);
  if (status === 'loading') return <LoadingState className="min-h-[50dvh]" />;
  if (status === 'anonymous') {
    const next = location.pathname + location.search;
    // Whoever logs in after someone signed out here may be another person.
    const signedOut = entered && !expired;
    return <Navigate to={authPath('login', signedOut ? withoutTrip(next) : next)} replace />;
  }
  return children;
}

/** Only allow same-app relative paths as post-login destinations. */
export function safeNext(value: string | null): string {
  if (
    !value?.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    /[\r\n\t]/.test(value)
  )
    return '/app';
  return value;
}
