import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
import { authPath } from './auth-links';

type Status = 'loading' | 'anonymous' | 'authenticated';
interface SessionValue {
  status: Status;
  profile: Profile | null;
  login(email: string, password: string): Promise<void>;
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
  /** Shows a profile the server just returned (after editing it) everywhere at once. */
  setProfile(profile: Profile): void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { auth, account } = useRepositories();
  const queryClient = useQueryClient();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    const controller = new AbortController();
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
          setProfile(null);
          setStatus('anonymous');
          queryClient.clear();
        }
      }),
    [queryClient, status],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const next = await auth.login(email, password);
      setProfile(next);
      setStatus('authenticated');
    },
    [auth],
  );
  const register = useCallback((input: RegisterInput) => auth.register(input), [auth]);
  const logout = useCallback(async () => {
    try {
      // This browser stops receiving the account's pushes before the session ends (bounded).
      await forgetBrowserPush(account, profile?.id).catch(() => undefined);
      await auth.logout();
    } finally {
      setProfile(null);
      setStatus('anonymous');
      queryClient.clear();
    }
  }, [account, auth, profile, queryClient]);

  const value = useMemo(
    () => ({ status, profile, login, register, logout, setProfile }),
    [status, profile, login, register, logout],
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
  const { status } = useSession();
  const location = useLocation();
  if (status === 'loading') return <LoadingState className="min-h-[50dvh]" />;
  if (status === 'anonymous') {
    const next = location.pathname + location.search;
    return <Navigate to={authPath('login', next)} replace />;
  }
  return children;
}

/** Only allow same-app relative paths as post-login destinations. */
export function safeNext(value: string | null): string {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : '/app';
}
