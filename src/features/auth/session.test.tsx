import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/app/app';
import { createRepositories, RepositoriesProvider } from '@/app/repositories';
import { apiRequest, refreshSession, session } from '@/lib/api/client';
import { createApiAuthRepository } from './auth-repository';
import { SessionProvider, useSession } from './session';

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const csrf = () => json({ csrf_token: 'csrf' });
const rotation = (owner = 'user') =>
  json({
    session_id: 'rotated',
    access_token: 'fresh',
    profile: { id: owner, full_name: 'Authenticated' },
  });
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  session.clear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  session.clear();
});

function Status() {
  const { status, profile } = useSession();
  return <span>{profile?.full_name ?? status}</span>;
}

describe('Gateway session in a browser tab', () => {
  it('invalidates other tabs on login and logout without sending credentials', async () => {
    const post = vi.fn();
    const close = vi.fn();
    let receive: ((event: { data: string }) => void) | undefined;
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        postMessage = post;
        close = close;
        set onmessage(handler: (event: { data: string }) => void) {
          receive = handler;
        }
      },
    );
    const auth = createApiAuthRepository();
    const stop = auth.watchSessionChanges?.();
    try {
      fetchMock
        .mockResolvedValueOnce(rotation())
        .mockResolvedValueOnce(csrf())
        .mockResolvedValueOnce(new Response(null, { status: 204 }));
      await auth.login('user@example.test', 'example');
      expect(post.mock.calls).toEqual([['signed-in']]);
      await auth.logout();
      expect(post.mock.calls).toEqual([['signed-in'], ['signed-out']]);
      session.set({ accessToken: 'different', sessionId: 'different' });
      receive?.({ data: 'signed-out' });
      expect(session.get()).toBeNull();
      expect(post).toHaveBeenCalledTimes(2);
    } finally {
      stop?.();
    }
    expect(close).toHaveBeenCalledOnce();
  });

  it('renews once on an expired bearer during logout without reacquiring its own lock', async () => {
    session.set({ sessionId: 'old', accessToken: 'expired' });
    fetchMock
      .mockResolvedValueOnce(csrf())
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(csrf())
      .mockResolvedValueOnce(rotation())
      .mockResolvedValueOnce(csrf())
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await createApiAuthRepository().logout();
    expect(fetchMock.mock.calls.map(([url]) => String(url).split('/').at(-1))).toEqual([
      'csrf',
      'logout',
      'csrf',
      'refresh',
      'csrf',
      'logout',
    ]);
    expect(fetchMock.mock.lastCall?.[1]?.body).toBe(JSON.stringify({ session_id: 'rotated' }));
    expect(session.get()).toBeNull();
  });

  it('survives StrictMode effect replay with a single CSRF and refresh, without a redundant /me', async () => {
    const repositories = await createRepositories('api');
    fetchMock.mockImplementation(async (url, init) => {
      await Promise.resolve();
      init?.signal?.throwIfAborted();
      return String(url).endsWith('/csrf') ? csrf() : rotation();
    });
    render(
      <StrictMode>
        <QueryClientProvider client={createQueryClient()}>
          <RepositoriesProvider repositories={repositories}>
            <SessionProvider>
              <Status />
            </SessionProvider>
          </RepositoriesProvider>
        </QueryClientProvider>
      </StrictMode>,
    );
    expect(await screen.findByText('Authenticated')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/auth/csrf',
      '/api/v1/auth/refresh',
    ]);
    expect(fetchMock.mock.calls.map(([, options]) => options?.keepalive)).toEqual([false, true]);
    fetchMock.mockResolvedValueOnce(json({ id: 'user', email_verified_at: 'now' }));
    expect(await repositories.auth.restore()).toMatchObject({ email_verified_at: 'now' });
    expect(fetchMock.mock.lastCall?.[0]).toBe('/api/v1/me');
  });

  it('aborts only the cancelled waiter and honours the browser-wide lock', async () => {
    const request = vi.fn(async (_: string, task: () => Promise<unknown>) => task());
    vi.stubGlobal('navigator', { locks: { request } });
    const cancelled = new AbortController();
    const auth = createApiAuthRepository();
    fetchMock.mockResolvedValueOnce(csrf()).mockResolvedValueOnce(rotation());
    const abandoned = auth.restore(cancelled.signal);
    const survivor = auth.restore();
    cancelled.abort();
    await expect(abandoned).rejects.toMatchObject({ name: 'AbortError' });
    await expect(survivor).resolves.toMatchObject({ id: 'user' });
    expect(request).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await expect(auth.restore(cancelled.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not resurrect a session cleared during a refresh', async () => {
    session.set({ sessionId: 'old', accessToken: 'expired' });
    fetchMock.mockResolvedValueOnce(csrf()).mockImplementationOnce(async () => {
      session.clear();
      return rotation();
    });
    await expect(refreshSession()).resolves.toBe(false);
    expect(session.get()).toBeNull();
  });

  it('does not replay an old write after an account change', async () => {
    session.set({ sessionId: 'old', accessToken: 'old' });
    fetchMock.mockImplementationOnce(async () => {
      session.set({ sessionId: 'new', accessToken: 'new' });
      return json({}, 401);
    });
    await expect(apiRequest('/trips', { method: 'POST', body: {} })).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(session.get()?.sessionId).toBe('new');
  });

  it('reuses a token rotated before a late 401 arrives, preserving idempotency', async () => {
    session.set({ sessionId: 'old', accessToken: 'old' });
    fetchMock
      .mockImplementationOnce(async () => {
        await refreshSession();
        return json({}, 401);
      })
      .mockResolvedValueOnce(csrf())
      .mockResolvedValueOnce(rotation())
      .mockResolvedValueOnce(json({ ok: true }));
    const result = await apiRequest('/trips', {
      method: 'POST',
      body: {},
      idempotencyKey: 'write',
    });
    expect(result.data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const headers = new Headers(fetchMock.mock.lastCall?.[1]?.headers);
    expect(headers.get('Authorization')).toBe('Bearer fresh');
    expect(headers.get('Idempotency-Key')).toBe('write');
  });

  it('serializes logout behind refresh and uses the rotated row id and a fresh CSRF binding', async () => {
    session.set({ sessionId: 'old', accessToken: 'old' });
    fetchMock
      .mockResolvedValueOnce(csrf())
      .mockResolvedValueOnce(rotation())
      .mockResolvedValueOnce(json({ csrf_token: 'next' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const auth = createApiAuthRepository();
    await Promise.all([refreshSession(), auth.logout()]);
    expect(fetchMock.mock.lastCall?.[0]).toBe('/api/v1/auth/logout');
    expect(fetchMock.mock.lastCall?.[1]?.body).toBe(JSON.stringify({ session_id: 'rotated' }));
    expect(new Headers(fetchMock.mock.lastCall?.[1]?.headers).get('X-CSRF-Token')).toBe('next');
    expect(session.get()).toBeNull();
  });

  it('does not use the refresh cookie of a different signed-in account to retry a write', async () => {
    session.set({ sessionId: 'old', accessToken: 'old' }, 'user');
    fetchMock
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(csrf())
      .mockResolvedValueOnce(rotation('other'));
    await expect(apiRequest('/trips', { method: 'POST', body: {} })).rejects.toMatchObject({
      status: 401,
    });
    expect(session.get()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('keeps the existing session when the provider is temporarily unavailable', async () => {
    session.set({ sessionId: 'old', accessToken: 'old' });
    fetchMock.mockResolvedValueOnce(json({}, 503));
    await expect(refreshSession()).rejects.toMatchObject({ status: 503 });
    expect(session.get()?.sessionId).toBe('old');
  });
});
