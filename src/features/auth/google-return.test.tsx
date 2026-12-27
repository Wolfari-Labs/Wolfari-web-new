import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = 'app.' + 'a'.repeat(43);
const replace = vi.fn();
const replaceState = vi.fn();

function arrive(search: string) {
  vi.stubGlobal('location', { pathname: '/auth/google/callback', search, replace });
  vi.stubGlobal('history', { state: null, replaceState });
}

beforeEach(() => vi.resetModules());
afterEach(() => {
  vi.unstubAllGlobals();
  replace.mockReset();
  replaceState.mockReset();
});

describe('Google response meant for the mobile app', () => {
  it('opens the app with the code and clears it from the address bar', async () => {
    const { captureGoogleReturn, pendingAppLink } = await import('./google-return');
    arrive(`?state=${state}&code=4%2Fone-use&scope=email&authuser=0`);
    captureGoogleReturn();
    const link = `wolfarimobile://auth/google?code=4%2Fone-use&state=${state}`;
    expect(replaceState).toHaveBeenCalledWith(null, '', '/auth/google/callback');
    expect(replace).toHaveBeenCalledExactlyOnceWith(link);
    expect(pendingAppLink()).toBe(link);
  });

  it('leaves the web flow alone', async () => {
    const { captureGoogleReturn, pendingAppLink, takeGoogleReturn } =
      await import('./google-return');
    const search = '?code=web-code&state=' + 'a'.repeat(43);
    arrive(search);
    captureGoogleReturn();
    expect(replace).not.toHaveBeenCalled();
    expect(pendingAppLink()).toBeUndefined();
    expect(takeGoogleReturn()).toBe(search);
  });

  it('passes on a refusal, never a second code, state or link target', async () => {
    const { googleAppLink } = await import('./google-return');
    const base = 'wolfarimobile://auth/google?';
    expect(googleAppLink(`?error=access_denied&state=${state}`)).toBe(
      `${base}error=access_denied&state=${state}`,
    );
    for (const search of [`?state=${state}`, `?code=a&code=b&state=${state}`])
      expect(googleAppLink(search)).toBe(`${base}error=invalid&state=${state}`);
    expect(googleAppLink(`?code=${'c'.repeat(2049)}&state=${state}`)).toContain('error=invalid');
    expect(googleAppLink(`?code=a&state=${state}&state=${state}`)).toBeUndefined();
    expect(googleAppLink(`?code=a&state=${state}x`)).toBeUndefined();
    expect(googleAppLink(`?code=a&state=${state}&redirect=evil://x`)).toBe(
      `${base}code=a&state=${state}`,
    );
  });

  it('offers a button when the browser did not open the app by itself', async () => {
    const link = `wolfarimobile://auth/google?code=a&state=${state}`;
    vi.doMock('./google-return', () => ({ pendingAppLink: () => link, takeGoogleReturn: vi.fn() }));
    await import('@/i18n');
    const { GoogleCallbackPage } = await import('./pages/google-callback');
    render(<GoogleCallbackPage />);
    expect(screen.getByRole('link', { name: 'Mở ứng dụng Wolfari' })).toHaveAttribute('href', link);
    vi.doUnmock('./google-return');
  });
});
