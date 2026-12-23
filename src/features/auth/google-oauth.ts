import type { components } from '@/lib/api/generated/identity';
import { config } from '@/lib/config';
import { safeNext } from './session';

export type GoogleInput = components['schemas']['GoogleAuthorization'];
export type ReauthProof = components['schemas']['Reauthentication'];
export type GoogleFlow = 'login' | 'link' | 'reauth' | 'first-password';
export const securityPath = '/app/settings?tab=security';

const callbackPath = '/auth/google/callback';
const storageKey = 'wolfari.google.oauth';
const lifetime = 10 * 60_000;
const randomValue = /^[A-Za-z0-9_-]{43}$/;

interface PendingFlow {
  flow: GoogleFlow;
  returnTo: string;
  userId?: string;
  state: string;
  verifier: string;
  expiresAt: number;
}

export class GoogleCallbackError extends Error {
  constructor(
    readonly reason: 'cancelled' | 'invalid' | 'expired' | 'unavailable',
    readonly flow?: GoogleFlow,
    readonly returnTo?: string,
  ) {
    super(reason);
    this.name = 'GoogleCallbackError';
  }
}

export function googleOAuthEnabled(): boolean {
  return config.dataMode === 'api' && Boolean(config.googleOAuthClientId?.trim());
}

function destination(path: string): string {
  const next = safeNext(path);
  const url = new URL(next, window.location.origin);
  return url.pathname.startsWith('//') || url.pathname === callbackPath ? '/app' : next;
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** Only the PKCE verifier and flow metadata need to survive the same-tab redirect. */
export async function beginGoogleOAuth(
  flow: GoogleFlow,
  returnTo: string,
  userId?: string,
): Promise<void> {
  const clientId = config.googleOAuthClientId?.trim();
  if (!googleOAuthEnabled() || !clientId) throw new GoogleCallbackError('unavailable');
  if (flow !== 'login' && !userId) throw new GoogleCallbackError('invalid');
  try {
    const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const pending: PendingFlow = {
      flow,
      returnTo: destination(returnTo),
      ...(flow === 'login' ? {} : { userId }),
      state,
      verifier,
      expiresAt: Date.now() + lifetime,
    };
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: window.location.origin + callbackPath,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: base64url(new Uint8Array(digest)),
      code_challenge_method: 'S256',
      ...(flow === 'login' ? {} : { prompt: 'select_account' }),
    }).toString();
    window.sessionStorage.setItem(storageKey, JSON.stringify(pending));
    window.location.assign(url.href);
  } catch {
    throw new GoogleCallbackError('unavailable');
  }
}

function takePending(): PendingFlow {
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(storageKey);
    window.sessionStorage.removeItem(storageKey);
  } catch {
    throw new GoogleCallbackError('unavailable');
  }
  if (!raw) throw new GoogleCallbackError('invalid');
  let saved: PendingFlow;
  try {
    saved = JSON.parse(raw) as PendingFlow;
  } catch {
    throw new GoogleCallbackError('invalid');
  }
  if (
    !saved ||
    !['login', 'link', 'reauth', 'first-password'].includes(saved.flow) ||
    (saved.flow !== 'login' && (typeof saved.userId !== 'string' || !saved.userId)) ||
    typeof saved.returnTo !== 'string' ||
    typeof saved.state !== 'string' ||
    !randomValue.test(saved.state) ||
    typeof saved.verifier !== 'string' ||
    !randomValue.test(saved.verifier) ||
    !Number.isFinite(saved.expiresAt)
  )
    throw new GoogleCallbackError('invalid');
  return saved;
}

/** Consume before any API call, even for cancellations, invalid state and expired flows. */
export function consumeGoogleCallback(search = window.location.search): {
  flow: GoogleFlow;
  returnTo: string;
  userId?: string;
  input: GoogleInput;
} {
  if (
    window.location.pathname === callbackPath &&
    (window.location.search || window.location.hash)
  ) {
    window.history.replaceState(window.history.state, '', callbackPath);
  }
  const { flow, returnTo, userId, state, verifier, expiresAt } = takePending();
  if (!googleOAuthEnabled()) throw new GoogleCallbackError('unavailable');
  const params = new URLSearchParams(search);
  if (params.getAll('state').length !== 1 || params.get('state') !== state)
    throw new GoogleCallbackError('invalid');
  const next = destination(returnTo);
  if (expiresAt <= Date.now()) throw new GoogleCallbackError('expired', flow, next);
  if (params.has('error')) {
    const cancelled = params.get('error') === 'access_denied' && !params.has('code');
    throw new GoogleCallbackError(cancelled ? 'cancelled' : 'invalid', flow, next);
  }
  const code = params.get('code');
  if (!code || code.length > 2048 || params.getAll('code').length !== 1)
    throw new GoogleCallbackError('invalid', flow, next);
  return {
    flow,
    returnTo: next,
    ...(flow === 'login' ? {} : { userId }),
    input: { code, code_verifier: verifier, redirect_uri: window.location.origin + callbackPath },
  };
}
