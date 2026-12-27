import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';

/** A file made earlier, kept in this browser so it can be downloaded again without the server. */
export interface SavedExport {
  id: string;
  userId: string;
  tripId: string;
  name: string;
  createdAt: number;
  blob: Blob;
}
/** The newest files stay; an older one leaves when a new one comes in. */
export const MAX_SAVED = 20;
const DATABASE = 'wolfari-exports';
const STORE = 'files';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('userId', 'userId');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB failed'));
    request.onblocked = () => reject(new Error('IndexedDB is blocked'));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () =>
        reject(transaction.error ?? new Error('IndexedDB failed'));
    });
  } finally {
    database.close();
  }
}

const newestFirst = (a: SavedExport, b: SavedExport) => b.createdAt - a.createdAt;
async function listSaved(userId: string) {
  const files = await run<SavedExport[]>('readonly', (store) =>
    store.index('userId').getAll(userId),
  );
  return files.sort(newestFirst);
}
const removeSaved = (id: string) => run('readwrite', (store) => store.delete(id));

const key = (userId: string | undefined) => ['saved-exports', userId] as const;

/** This person's saved files of one trip, newest first. */
export function useSavedExports(tripId: string) {
  const userId = useSession().profile?.id;
  return useQuery({
    queryKey: key(userId),
    queryFn: () => listSaved(userId ?? ''),
    enabled: Boolean(userId) && typeof indexedDB !== 'undefined',
    select: (files) => files.filter((file) => file.tripId === tripId),
    retry: false,
  });
}

/**
 * Keeps a copy of a file that was just downloaded. The download itself already worked, so a browser
 * that refuses storage (private window, full disk) only means no copy is kept.
 */
export function useKeepExport(tripId: string) {
  const userId = useSession().profile?.id;
  const queryClient = useQueryClient();
  return useCallback(
    async (blob: Blob, name: string) => {
      if (!userId || typeof indexedDB === 'undefined') return;
      try {
        await run('readwrite', (store) =>
          store.put({
            id: crypto.randomUUID(),
            userId,
            tripId,
            name,
            createdAt: Date.now(),
            blob,
          } satisfies SavedExport),
        );
        for (const old of (await listSaved(userId)).slice(MAX_SAVED)) await removeSaved(old.id);
      } catch {
        return;
      }
      await queryClient.invalidateQueries({ queryKey: key(userId) });
    },
    [queryClient, tripId, userId],
  );
}

export function useRemoveExport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => removeSaved(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['saved-exports'] }),
  });
}
