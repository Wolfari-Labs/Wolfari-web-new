import { useCallback, useSyncExternalStore } from 'react';

/**
 * The server has no "attempts of this contribution" list, so the browser remembers the last online
 * payment it started per contribution. That lets a reload, or the tab payOS returns to, read the
 * attempt again. Only IDs are kept; the status always comes from the server.
 */
type Saved = Record<string, string>;
const listeners = new Set<() => void>();
const memory = new Map<string, string>();
const keyOf = (userId: string, tripId: string) => `wolfari.fund.payments.${userId}.${tripId}`;

function read(key: string) {
  try {
    return window.localStorage.getItem(key) ?? '{}';
  } catch {
    return memory.get(key) ?? '{}';
  }
}
function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked (private mode): this tab still remembers it.
    memory.set(key, value);
  }
  listeners.forEach((listener) => listener());
}
function parse(raw: string): Saved {
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' ? (value as Saved) : {};
  } catch {
    return {};
  }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key?.startsWith('wolfari.fund.payments.')) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Payment attempt IDs this browser started for the signed-in member on one trip. */
export function usePaymentTracker(userId: string | null, tripId: string) {
  const key = keyOf(userId ?? 'anonymous', tripId);
  const raw = useSyncExternalStore(subscribe, () => read(key));
  const save = useCallback(
    (contributionId: string, attemptId: string) =>
      write(key, JSON.stringify({ ...parse(read(key)), [contributionId]: attemptId })),
    [key],
  );
  const forget = useCallback(
    (contributionId: string) => {
      const next = Object.entries(parse(read(key))).filter(([id]) => id !== contributionId);
      write(key, JSON.stringify(Object.fromEntries(next)));
    },
    [key],
  );
  const saved = parse(raw);
  return { attemptFor: (contributionId: string) => saved[contributionId] ?? null, save, forget };
}
