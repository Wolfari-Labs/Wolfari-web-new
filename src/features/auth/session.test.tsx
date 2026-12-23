import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/app/app';
import { createRepositories, RepositoriesProvider } from '@/app/repositories';
import { createApiAccountRepository } from '@/features/account/account-repository';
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
const google = {
  code: 'single-use',
  code_verifier: 'v'.repeat(43),
  redirect_uri: 'https://app.example.test/auth/google/callback',
};
const proof = { reauthentication_token: 'short-term-proof', expires_at: '2030-01-01T00:00:00Z' };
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
  it('publishes the Google session, clears stale cached data and displays the linked profile', async () => {
    const repositories = await createRepositories('api');
    const client = createQueryClient();
    client.setQueryData(['previous-user'], 'stale');
    fetchMock.mockResolvedValueOnce(json({}, 401));
    const { result } = renderHook(useSession, {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <RepositoriesProvider repositories={repositories}>
            <SessionProvider>{children}</SessionProvider>
          </RepositoriesProvider>
        </QueryClientProvider>
      ),
    });
    await waitFor(() => expect(result.current.status).toBe('anonymous'));
    fetchMock.mockResolvedValueOnce(rotation('google-user'));
    await act(() => result.current.loginGoogle(google));
    expect(result.current.status).toBe('authenticated');
    expect(result.current.profile?.id).toBe('google-user');
    expect(client.getQueryData(['previous-user'])).toBeUndefined();
    fetchMock.mockResolvedValueOnce(rotation('password-user'));
    await act(() => result.current.login('other@example.test', 'correct'));
    fetchMock
      .mockResolvedValueOnce(json(proof))
      .mockResolvedValueOnce(json({ id: 'password-user', full_name: 'Updated' }));
    await act(async () => {
      const passwordProof = await result.current.reauthenticate({ password: 'correct' });
      await result.current.linkGoogle({ ...google, code: 'fresh-code' }, passwordProof);
    });
    expect(result.current.profile?.full_name).toBe('Updated');
    expect(result.current.expired).toBe(false);
  });

  it('uses the regular web session for Google login and keeps tokens out of browser storage', async () => {
    session.set({ accessToken: 'old', sessionId: 'old' });
    fetchMock.mockResolvedValueOnce(rotation('google-user'));
    const profile = await createApiAuthRepository().loginGoogle(google);
    const [path, request] = fetchMock.mock.calls[0]!;
    expect(path).toBe('/api/v1/auth/google');
    expect(request).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      body: JSON.stringify(google),
    });
    expect(new Headers(request?.headers).has('Authorization')).toBe(false);
    expect(new Headers(request?.headers).get('X-Client-Type')).toBe('web');
    expect(profile.id).toBe('google-user');
    expect(session.get()).toEqual({ accessToken: 'fresh', sessionId: 'rotated' });
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('preserves the explicit link conflict and does not auto-link or create a session', async () => {
    const error = { code: 'STATE_CONFLICT', details: { reason: 'GOOGLE_LINK_REQUIRED' } };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error }), { status: 409 }));
    await expect(createApiAuthRepository().loginGoogle(google)).rejects.toMatchObject({
      status: 409,
      ...error,
    });
    expect(session.get()).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('keeps the session bearer separate from password or Google reauthentication and account linking', async () => {
    session.set({ accessToken: 'bearer', sessionId: 'current' });
    fetchMock
      .mockResolvedValueOnce(json(proof))
      .mockResolvedValueOnce(json({ id: 'me' }))
      .mockResolvedValueOnce(json(proof));
    const auth = createApiAuthRepository();
    const passwordProof = await auth.reauthenticate({ password: 'correct' });
    await expect(auth.linkGoogle(google, passwordProof)).resolves.toEqual({ id: 'me' });
    await expect(auth.reauthenticate({ ...google, code: 'another-code' })).resolves.toEqual(proof);
    expect(
      fetchMock.mock.calls.map(([path, request]) => {
        expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer bearer');
        return [path, JSON.parse(String(request?.body))];
      }),
    ).toEqual([
      ['/api/v1/auth/reauthenticate', { password: 'correct' }],
      [
        '/api/v1/me/oauth/google',
        { ...google, reauthentication_token: proof.reauthentication_token },
      ],
      [
        '/api/v1/auth/reauthenticate',
        {
          google_code: 'another-code',
          code_verifier: google.code_verifier,
          redirect_uri: google.redirect_uri,
        },
      ],
    ]);
    expect(session.get()).toEqual({ accessToken: 'bearer', sessionId: 'current' });
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('never refreshes and retries failed password proofs or one-use Google codes on 401', async () => {
    session.set({ accessToken: 'bearer', sessionId: 'current' });
    const auth = createApiAuthRepository();
    fetchMock.mockImplementation(async () => json({}, 401));
    await expect(auth.reauthenticate({ password: 'wrong' })).rejects.toMatchObject({ status: 401 });
    await expect(auth.reauthenticate(google)).rejects.toMatchObject({ status: 401 });
    await expect(auth.linkGoogle(google, proof)).rejects.toMatchObject({ status: 401 });
    await expect(auth.setFirstPassword(proof, 'new-password')).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      createApiAccountRepository().changePassword('wrong', 'new-password'),
    ).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(session.get()?.accessToken).toBe('bearer');
  });

  it('creates the first password with the short-lived proof and existing bearer only', async () => {
    session.set({ accessToken: 'bearer', sessionId: 'current' });
    fetchMock.mockResolvedValueOnce(json({ accepted: true }));
    await createApiAuthRepository().setFirstPassword(proof, 'new-password');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/me/password');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer bearer');
    expect(JSON.parse(String(init?.body))).toEqual({
      reauthentication_token: proof.reauthentication_token,
      new_password: 'new-password',
    });
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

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
