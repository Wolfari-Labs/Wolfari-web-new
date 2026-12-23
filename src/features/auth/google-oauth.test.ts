import { createHash, webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from '@/lib/config';
import {
  beginGoogleOAuth,
  consumeGoogleCallback,
  GoogleCallbackError,
  googleOAuthEnabled,
  type GoogleFlow,
} from './google-oauth';

vi.mock('@/lib/config', () => ({
  config: { dataMode: 'api', googleOAuthClientId: 'web.apps.googleusercontent.com' },
  requireVerifiedEmail: true,
}));

const origin = 'https://wolfari.example.test';
const callback = '/auth/google/callback';
const assign = vi.fn<(url: string) => void>();
const replaceState = vi.fn();
const location = { origin, pathname: callback, search: '', hash: '', assign };
const history = { state: { idx: 0 }, replaceState };

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('window', { location, history, sessionStorage });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  assign.mockReset();
  replaceState.mockReset();
  location.search = '';
  config.dataMode = 'api';
  config.googleOAuthClientId = 'web.apps.googleusercontent.com';
});

async function authorize(flow: GoogleFlow = 'login', next = '/app/trips?from=home') {
  await beginGoogleOAuth(flow, next, flow === 'login' ? undefined : 'initiating-user');
  const url = new URL(assign.mock.lastCall![0]);
  const state = url.searchParams.get('state')!;
  return { url, state, search: '?code=one-use-code&state=' + state };
}

describe('Google authorization redirect and callback', () => {
  it('redirects to Google with S256 and consumes the verifier once in the original tab', async () => {
    const { url, state, search } = await authorize();
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(state).toMatch(/^[\w-]{43}$/);
    expect(sessionStorage.length).toBe(1);
    expect(localStorage.length).toBe(0);
    location.search = search;
    const result = consumeGoogleCallback();
    const verifier = result.input.code_verifier;
    expect(verifier).toMatch(/^[\w-]{43}$/);
    expect(verifier).not.toBe(state);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: config.googleOAuthClientId,
      redirect_uri: origin + callback,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });
    expect(result).toEqual({
      flow: 'login',
      returnTo: '/app/trips?from=home',
      input: { code: 'one-use-code', code_verifier: verifier, redirect_uri: origin + callback },
    });
    expect(replaceState).toHaveBeenCalledWith(history.state, '', callback);
    expect(sessionStorage.length).toBe(0);
    expect(() => consumeGoogleCallback(search)).toThrow(GoogleCallbackError);
  });

  it.each(['link', 'reauth', 'first-password'] as const)(
    'keeps the original %s purpose and never trusts callback overrides',
    async (flow) => {
      const { search, url } = await authorize(flow, '/app/account');
      expect(url.searchParams.get('prompt')).toBe('select_account');
      expect(url.href).not.toContain('initiating-user');
      const result = consumeGoogleCallback(
        search + '&flow=login&returnTo=//evil.test&redirect_uri=https://evil.test&userId=other',
      );
      expect(result).toMatchObject({
        flow,
        userId: 'initiating-user',
        returnTo: '/app/account',
        input: { redirect_uri: origin + callback },
      });
    },
  );

  it('requires an initiating account for a link or reauthentication', async () => {
    await expect(beginGoogleOAuth('link', '/app')).rejects.toThrow('invalid');
    await expect(beginGoogleOAuth('reauth', '/app')).rejects.toThrow('invalid');
    await expect(beginGoogleOAuth('first-password', '/app')).rejects.toThrow('invalid');
    expect(assign).not.toHaveBeenCalled();
  });

  it.each(['//other.test', 'https://other.test', '/\\other.test', '/..//other.test', callback])(
    'rejects unsafe or looping destinations %s',
    async (next) => {
      const { search } = await authorize('login', next);
      expect(consumeGoogleCallback(search).returnTo).toBe('/app');
    },
  );

  it.each([
    'code=x',
    'code=x&state=other',
    'code=x&state=@&state=@',
    'code=x&code=y&state=@',
    'state=@',
    'code=x&error=access_denied&state=@',
  ])('rejects invalid query %s and burns state', async (query) => {
    const { state, search } = await authorize();
    expect(() => consumeGoogleCallback(query.replaceAll('@', state))).toThrow('invalid');
    expect(() => consumeGoogleCallback(search)).toThrow('invalid');
  });

  it('replaces old challenges and expires unfinished redirects', async () => {
    const first = await authorize();
    const second = await authorize();
    expect(first.state).not.toBe(second.state);
    expect(first.url.searchParams.get('code_challenge')).not.toBe(
      second.url.searchParams.get('code_challenge'),
    );
    expect(() => consumeGoogleCallback(first.search)).toThrow('invalid');
    const third = await authorize();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 600_001);
    expect(() => consumeGoogleCallback(third.search)).toThrow('expired');
    expect(sessionStorage.length).toBe(0);
  });

  it('reports a cancellation only for a valid state and removes the callback query', async () => {
    const { state } = await authorize('link');
    location.search = '?error=access_denied&state=' + state;
    expect(() => consumeGoogleCallback()).toThrow(
      expect.objectContaining({ reason: 'cancelled', flow: 'link' }),
    );
    expect(replaceState).toHaveBeenCalledWith(history.state, '', callback);
    expect(sessionStorage.length).toBe(0);
  });

  it('does not redirect in mock mode or without a configured client', async () => {
    config.dataMode = 'mock';
    expect(googleOAuthEnabled()).toBe(false);
    await expect(beginGoogleOAuth('login', '/app')).rejects.toThrow('unavailable');
    config.dataMode = 'api';
    config.googleOAuthClientId = '';
    await expect(beginGoogleOAuth('login', '/app')).rejects.toThrow('unavailable');
    expect(assign).not.toHaveBeenCalled();
  });

  it('stays on the current page when tab storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    await expect(beginGoogleOAuth('login', '/app')).rejects.toThrow('unavailable');
    expect(assign).not.toHaveBeenCalled();
  });
});
