/**
 * Thin client for the Wolfari API Gateway (`/api/v1`, same origin; see vite.config.ts).
 *
 * Web sessions: the access token lives only in memory; the refresh token is an HttpOnly cookie.
 * A 401 triggers one single-flight refresh (GET /auth/csrf, then POST /auth/refresh with the CSRF
 * header) and the request is retried once.
 */
import type { components } from './generated/identity';

export const API_BASE = '/api/v1';
type AuthData = components['schemas']['AuthResponse']['data'];

export interface ErrorEnvelope {
  error?: {
    code?: unknown;
    message?: unknown;
    details?: unknown;
    retryable?: unknown;
  };
  meta?: { correlation_id?: unknown };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly retryable: boolean;
  readonly correlationId: string | null;
  readonly retryAfterSeconds: number | null;

  constructor(options: {
    status: number;
    code: string;
    message?: string;
    details?: unknown;
    retryable?: boolean;
    correlationId?: string | null;
    retryAfterSeconds?: number | null;
  }) {
    super(options.message ?? options.code);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details ?? null;
    this.retryable = options.retryable ?? false;
    this.correlationId = options.correlationId ?? null;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }

  static network(cause: unknown) {
    const error = new ApiError({ status: 0, code: 'NETWORK_ERROR', retryable: true });
    error.cause = cause;
    return error;
  }
}

export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

// ---------- in-memory session ----------
export interface SessionTokens {
  accessToken: string;
  sessionId: string | null;
}
type Listener = () => void;

function createSessionStore() {
  let tokens: SessionTokens | null = null;
  // A token rotation stays in the same generation. Login and logout never do.
  let generation = 0;
  let owner: string | undefined;
  const listeners = new Set<Listener>();
  const emit = () => listeners.forEach((listener) => listener());
  return {
    get: () => tokens,
    generation: () => generation,
    set(next: SessionTokens, userId?: string) {
      generation++;
      owner = userId;
      tokens = next;
      emit();
    },
    rotate(data: AuthData) {
      // Another tab may have signed in with a different account since our last request.
      if (owner && owner !== data.profile?.id) return false;
      owner = data.profile?.id;
      tokens = { accessToken: data.access_token, sessionId: data.session_id };
      emit();
      return true;
    },
    clear() {
      generation++;
      owner = undefined;
      if (!tokens) return;
      tokens = null;
      emit();
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export const session = createSessionStore();

let changes: BroadcastChannel | undefined;

/** Cookies are shared between tabs; credentials and profile data are never broadcast. */
export function watchSessionChanges() {
  if (!window.BroadcastChannel) return;
  try {
    const channel = new window.BroadcastChannel('wolfari-session');
    changes = channel;
    channel.onmessage = (event) => {
      if (event.data === 'signed-out' || event.data === 'signed-in') session.clear();
    };
    return () => {
      channel.close();
      if (changes === channel) changes = undefined;
    };
  } catch {
    // Storage isolation may block BroadcastChannel. The normal 401 handling still applies.
    return;
  }
}

export function acceptLogin(data: AuthData) {
  session.set({ accessToken: data.access_token, sessionId: data.session_id }, data.profile.id);
  changes?.postMessage('signed-in');
}

// Serialize cookie mutations even in browsers without Web Locks. On supported browsers
// the lock also covers other tabs, from reading CSRF through receiving the rotated cookie.
let pending = Promise.resolve();
export function withSessionLock<T>(run: () => Promise<T>): Promise<T> {
  const next = pending.then(async () => {
    if (navigator.locks?.request) return await navigator.locks.request('wolfari-web-session', run);
    return run();
  });
  pending = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

// ---------- requests ----------
export type QueryValue = string | number | boolean | null | undefined;
export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
  /** Sent as Idempotency-Key; reuse the same key when retrying the same command. */
  idempotencyKey?: string;
  csrfToken?: string;
  /** Attach the bearer token and refresh once on 401. Default true. */
  auth?: boolean;
  /** Logout owns the session lock and handles expiry itself. */
  skipRefresh?: boolean;
}
export interface ApiResult<T> {
  data: T;
  status: number;
  correlationId: string | null;
  /** The envelope's meta, e.g. `next_cursor` on list endpoints that page outside `data`. */
  meta: Record<string, unknown>;
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

function buildUrl(path: string, query?: Record<string, QueryValue>) {
  const url = new URL(API_BASE + path, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {}))
    if (value !== undefined && value !== null && value !== '')
      url.searchParams.set(key, String(value));
  return url.pathname + url.search;
}

async function send(path: string, options: RequestOptions, accept: string): Promise<Response> {
  const headers = new Headers({ Accept: accept, 'X-Client-Type': 'web' });
  // FormData (file uploads) sets its own multipart boundary.
  const multipart = options.body instanceof FormData;
  if (options.body !== undefined && !multipart) headers.set('Content-Type', 'application/json');
  if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);
  if (options.csrfToken) headers.set('X-CSRF-Token', options.csrfToken);
  const token = options.auth === false ? null : session.get()?.accessToken;
  if (token) headers.set('Authorization', `Bearer ${token}`);
  try {
    return await fetch(buildUrl(path, options.query), {
      method: options.method ?? 'GET',
      headers,
      body:
        options.body === undefined
          ? undefined
          : multipart
            ? (options.body as FormData)
            : JSON.stringify(options.body),
      credentials: 'same-origin',
      signal: options.signal,
      // Reloading a tab while Identity rotates its one-use cookie must not cancel
      // delivery of Set-Cookie. Only this small POST needs to survive page teardown.
      keepalive: path === '/auth/refresh' && options.method === 'POST',
    });
  } catch (cause) {
    if (options.signal?.aborted) throw cause;
    throw ApiError.network(cause);
  }
}

function retryAfterSeconds(header: string | null): number | null {
  if (!header) return null;
  if (/^\d+$/.test(header)) {
    const seconds = Number(header);
    return Number.isSafeInteger(seconds) ? seconds : null;
  }
  // Retry-After can also be an HTTP date. Date.parse treats some invalid numbers as dates.
  if (!/^[A-Za-z]{3}, /.test(header)) return null;
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : null;
}

async function toError(response: Response): Promise<ApiError> {
  let envelope: ErrorEnvelope = {};
  try {
    envelope = (await response.json()) as ErrorEnvelope;
  } catch {
    // Non-JSON error body (for example a proxy page): keep the HTTP status only.
  }
  const error = envelope?.error ?? {};
  return new ApiError({
    status: response.status,
    code: typeof error.code === 'string' ? error.code : `HTTP_${response.status}`,
    message: typeof error.message === 'string' ? error.message : undefined,
    details: error.details,
    retryable: error.retryable === true,
    retryAfterSeconds: retryAfterSeconds(response.headers.get('Retry-After')),
    correlationId:
      typeof envelope?.meta?.correlation_id === 'string' ? envelope.meta.correlation_id : null,
  });
}

async function withRefresh(path: string, options: RequestOptions, accept: string) {
  const initial = session.get();
  const generation = session.generation();
  let response = await send(path, options, accept);
  const sameLogin = () => session.generation() === generation;
  if (
    response.status === 401 &&
    options.auth !== false &&
    !options.skipRefresh &&
    initial &&
    sameLogin()
  ) {
    options.signal?.throwIfAborted();
    // Late 401s from the previous access token should use an already rotated token.
    if ((session.get() !== initial || (await refreshSession(options.signal))) && sameLogin()) {
      options.signal?.throwIfAborted();
      response = await send(path, options, accept);
    }
  }
  if (options.auth !== false && initial && !sameLogin() && response.ok)
    throw new DOMException('Session changed', 'AbortError');
  if (!response.ok) throw await toError(response);
  return response;
}

/** JSON request; unwraps the Gateway's `{ data, meta }` envelope. */
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResult<T>> {
  const response = await withRefresh(path, options, 'application/json');
  const correlationId = response.headers.get('X-Correlation-Id');
  if (response.status === 204)
    return { data: undefined as T, status: 204, correlationId, meta: {} };
  const body = (await response.json()) as {
    data?: T;
    meta?: { correlation_id?: string } & Record<string, unknown>;
  };
  return {
    data: body.data as T,
    status: response.status,
    correlationId: body.meta?.correlation_id ?? correlationId,
    meta: body.meta ?? {},
  };
}

/** Binary download (PDF, Excel, images) for the signed-in member. */
export async function apiBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
  const response = await withRefresh(path, options, '*/*');
  return response.blob();
}

// ---------- session refresh ----------
type Rotation = Promise<AuthData | null>;
let refreshFlight: { generation: number; promise: Rotation } | undefined;

async function csrfToken(signal: AbortSignal) {
  return (await apiRequest<{ csrf_token: string }>('/auth/csrf', { auth: false, signal })).data
    .csrf_token;
}

/** Called only while holding the cookie lock. Never attach a component's AbortSignal here. */
async function rotate(generation: number): Rotation {
  if (generation !== session.generation()) return null;
  const signal = AbortSignal.timeout(15_000);
  try {
    const csrf = await csrfToken(signal);
    if (generation !== session.generation()) return null;
    const { data } = await apiRequest<AuthData>('/auth/refresh', {
      method: 'POST',
      body: {},
      csrfToken: csrf,
      auth: false,
      signal,
    });
    if (generation !== session.generation()) return null;
    if (session.rotate(data)) return data;
  } catch (error) {
    if (!isApiError(error) || (error.status !== 401 && error.status !== 403)) throw error;
  }
  if (generation === session.generation()) session.clear();
  return null;
}

/** Aborting a waiter (including React's StrictMode cleanup) leaves the shared rotation intact. */
async function sharedRotation(signal?: AbortSignal): Rotation {
  signal?.throwIfAborted();
  const generation = session.generation();
  if (refreshFlight?.generation !== generation) {
    const promise = withSessionLock(() => rotate(generation)).finally(() => {
      if (refreshFlight?.promise === promise) refreshFlight = undefined;
    });
    refreshFlight = { generation, promise };
  }
  const { promise } = refreshFlight;
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

export async function refreshSession(signal?: AbortSignal) {
  return Boolean(await sharedRotation(signal));
}

export async function restoreProfile(signal?: AbortSignal) {
  const generation = session.generation();
  const data = await sharedRotation(signal);
  signal?.throwIfAborted();
  return generation === session.generation() ? (data?.profile ?? null) : null;
}

/** A refresh in another request can rotate both the CSRF binding and the session row id. */
export function logoutSession() {
  return withSessionLock(async () => {
    const generation = session.generation();
    const revoke = async () => {
      const signal = AbortSignal.timeout(15_000);
      const current = session.get();
      if (!current?.sessionId) return;
      const csrf = await csrfToken(signal);
      if (generation !== session.generation()) return;
      await apiRequest('/auth/logout', {
        method: 'POST',
        body: { session_id: current.sessionId },
        csrfToken: csrf,
        skipRefresh: true,
        signal,
      });
      changes?.postMessage('signed-out');
    };
    try {
      await revoke();
    } catch (error) {
      if (!isApiError(error) || error.status !== 401) throw error;
      if (await rotate(generation)) await revoke();
    } finally {
      if (generation === session.generation()) session.clear();
    }
  });
}
