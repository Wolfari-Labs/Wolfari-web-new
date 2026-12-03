import { useCallback, useEffect, useState } from 'react';
import { useRepositories } from '@/app/repositories';
import { useSession } from '@/features/auth/session';
import { readSavedPush, writeSavedPush } from './browser-push';

export type PushState =
  'checking' | 'missing-config' | 'unsupported' | 'denied' | 'idle' | 'registered' | 'error';

/** Where this browser stands for push, and the two things a person can do about it. */
export function useBrowserPush() {
  const { account } = useRepositories();
  const { profile } = useSession();
  const push = account.browserPush;
  const userId = profile?.id;
  const [state, setState] = useState<PushState>('checking');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'enable' | 'disable' | 'dismissed' | null>(null);
  const [revision, setRevision] = useState(0);

  // Work out the state; a browser already registered by this person refreshes its registration
  // quietly, so a rotated subscription or a new session stays bound to the account.
  useEffect(() => {
    let current = true;
    void (async () => {
      if (!push.configured) return setState('missing-config');
      if (!(await push.supported())) return current && setState('unsupported');
      if (push.permission() === 'denied') return current && setState('denied');
      const saved = readSavedPush();
      if (!saved || saved.userId !== userId || push.permission() !== 'granted')
        return current && setState('idle');
      if (current) setState('registered');
      try {
        const device = await account.registerDevice(await push.token());
        writeSavedPush({ userId: saved.userId, deviceId: device.id });
      } catch {
        if (current) setState('error');
      }
    })();
    return () => {
      current = false;
    };
  }, [account, push, userId, revision]);

  const enable = useCallback(() => {
    if (!userId) return;
    // The prompt must come straight from the click, before anything else is awaited.
    const answer =
      push.permission() === 'granted'
        ? Promise.resolve('granted' as const)
        : push.requestPermission();
    setBusy(true);
    setProblem(null);
    void (async () => {
      try {
        const permission = await answer;
        if (permission === 'denied') return setState('denied');
        if (permission !== 'granted') {
          setProblem('dismissed');
          return setState('idle');
        }
        const device = await account.registerDevice(await push.token());
        writeSavedPush({ userId, deviceId: device.id });
        setState('registered');
      } catch {
        setProblem('enable');
        setState('error');
      } finally {
        setBusy(false);
      }
    })();
  }, [account, push, userId]);

  const disable = useCallback(async () => {
    setBusy(true);
    setProblem(null);
    const saved = readSavedPush();
    try {
      await push.revoke();
      if (saved && saved.userId === userId) await account.removeDevice(saved.deviceId);
      writeSavedPush(null);
      setState('idle');
    } catch {
      setProblem('disable');
      setState('error');
    } finally {
      setBusy(false);
    }
  }, [account, push, userId]);

  return {
    state,
    busy,
    problem,
    enable,
    disable,
    /** Read the state again (after the mock demo switch, for instance). */
    refresh: () => setRevision((value) => value + 1),
  };
}
