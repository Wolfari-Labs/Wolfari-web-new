/**
 * Thin client for the Wolfari API Gateway (`/api/v1`, same origin; see vite.config.ts).
 *
 * Web sessions: the access token lives only in memory; the refresh token is an HttpOnly cookie.
 * A 401 triggers one single-flight refresh (GET /auth/csrf, then POST /auth/refresh with the CSRF
 * header) and the request is retried once.
 */
export const API_BASE = '/api/v1';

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

  constructor(options: {
    status: number;
    code: string;
    message?: string;
    details?: unknown;
    retryable?: boolean;
    correlationId?: string | null;
  }) {
    super(options.message ?? options.code);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details ?? null;
    this.retryable = options.retryable ?? false;
    this.correlationId = options.correlationId ?? null;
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
  const listeners = new Set<Listener>();
  const emit = () => listeners.forEach((listener) => listener());
  return {
    get: () => tokens,
    set(next: SessionTokens) {
      tokens = next;
      emit();
    },
    clear() {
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
    });
  } catch (cause) {
    if (options.signal?.aborted) throw cause;
    throw ApiError.network(cause);
  }
}

async function toError(response: Response): Promise<ApiError> {
  let envelope: ErrorEnvelope = {};
  try {
    envelope = (await response.json()) as ErrorEnvelope;
  } catch {
    // Non-JSON error body (for example a proxy page): keep the HTTP status only.
  }
  const error = envelope.error ?? {};
  return new ApiError({
    status: response.status,
    code: typeof error.code === 'string' ? error.code : `HTTP_${response.status}`,
    message: typeof error.message === 'string' ? error.message : undefined,
    details: error.details,
    retryable: error.retryable === true,
    correlationId:
      typeof envelope.meta?.correlation_id === 'string' ? envelope.meta.correlation_id : null,
  });
}

async function withRefresh(path: string, options: RequestOptions, accept: string) {
  let response = await send(path, options, accept);
  if (response.status === 401 && options.auth !== false && session.get()) {
    if (await refreshSession()) response = await send(path, options, accept);
  }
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
let refreshFlight: Promise<boolean> | null = null;

/**
 * Restores or rotates the web session from the refresh cookie. Resolves false (and clears the
 * in-memory session) when there is no valid cookie. Concurrent callers share one request.
 */
export function refreshSession(signal?: AbortSignal): Promise<boolean> {
  refreshFlight ??= (async () => {
    try {
      const csrf = await apiRequest<{ csrf_token: string }>('/auth/csrf', { auth: false, signal });
      const refreshed = await apiRequest<{ access_token: string; session_id: string }>(
        '/auth/refresh',
        { method: 'POST', body: {}, csrfToken: csrf.data.csrf_token, auth: false, signal },
      );
      session.set({
        accessToken: refreshed.data.access_token,
        sessionId: refreshed.data.session_id,
      });
      return true;
    } catch (error) {
      session.clear();
      if (isApiError(error) && (error.status === 401 || error.status === 403)) return false;
      throw error;
    } finally {
      refreshFlight = null;
    }
  })();
  return refreshFlight;
}
