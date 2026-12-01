import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest, refreshSession, session } from './client';

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  session.clear();
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('unwraps the Gateway envelope and sends web, bearer and idempotency headers', async () => {
    session.set({ accessToken: 'token-1', sessionId: 's1' });
    fetchMock.mockResolvedValueOnce(
      json(201, { data: { id: 'trip' }, meta: { correlation_id: 'c-1' } }),
    );
    const result = await apiRequest<{ id: string }>('/trips', {
      method: 'POST',
      body: { name: 'x' },
      idempotencyKey: 'key-1',
      query: { limit: 20, cursor: undefined },
    });
    expect(result).toEqual({
      data: { id: 'trip' },
      status: 201,
      correlationId: 'c-1',
      meta: { correlation_id: 'c-1' },
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/trips?limit=20');
    const headers = new Headers(init?.headers);
    expect(headers.get('X-Client-Type')).toBe('web');
    expect(headers.get('Authorization')).toBe('Bearer token-1');
    expect(headers.get('Idempotency-Key')).toBe('key-1');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe('{"name":"x"}');
    expect(init?.credentials).toBe('same-origin');
  });

  it('turns the error envelope into an ApiError with code, retryable and reference', async () => {
    fetchMock.mockResolvedValueOnce(
      json(409, {
        error: {
          code: 'VERSION_CONFLICT',
          message: 'x',
          details: { plan_version: 3 },
          retryable: false,
        },
        meta: { correlation_id: 'c-2' },
      }),
    );
    const error = await apiRequest('/trips/1', { auth: false }).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      code: 'VERSION_CONFLICT',
      details: { plan_version: 3 },
      retryable: false,
      correlationId: 'c-2',
    });
  });

  it('reports a network failure as a retryable NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(apiRequest('/trips')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      retryable: true,
    });
  });

  it('refreshes once for concurrent 401s, then retries each request with the new token', async () => {
    session.set({ accessToken: 'expired', sessionId: 's1' });
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const auth = new Headers(init?.headers).get('Authorization');
      if (url === '/api/v1/auth/csrf') return json(200, { data: { csrf_token: 'csrf-123456' } });
      if (url === '/api/v1/auth/refresh') {
        expect(new Headers(init?.headers).get('X-CSRF-Token')).toBe('csrf-123456');
        expect(auth).toBeNull();
        return json(200, { data: { access_token: 'fresh', session_id: 's2' } });
      }
      return auth === 'Bearer fresh'
        ? json(200, { data: { ok: url } })
        : json(401, { error: { code: 'UNAUTHENTICATED' } });
    });
    const [a, b] = await Promise.all([apiRequest('/me'), apiRequest('/trips')]);
    expect(a.data).toEqual({ ok: '/api/v1/me' });
    expect(b.data).toEqual({ ok: '/api/v1/trips' });
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.filter((url) => url === '/api/v1/auth/refresh')).toHaveLength(1);
    expect(session.get()).toEqual({ accessToken: 'fresh', sessionId: 's2' });
  });

  it('signs out when the refresh cookie is gone and surfaces the original 401', async () => {
    session.set({ accessToken: 'expired', sessionId: 's1' });
    fetchMock.mockImplementation(async (input) =>
      String(input) === '/api/v1/auth/csrf'
        ? json(401, { error: { code: 'UNAUTHENTICATED' } })
        : json(401, { error: { code: 'UNAUTHENTICATED' } }),
    );
    await expect(apiRequest('/me')).rejects.toMatchObject({ status: 401 });
    expect(session.get()).toBeNull();
  });

  it('restores nothing without a cookie and never retries anonymous calls', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHENTICATED' } }));
    await expect(refreshSession()).resolves.toBe(false);
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHENTICATED' } }));
    await expect(
      apiRequest('/auth/login', { method: 'POST', body: {}, auth: false }),
    ).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
