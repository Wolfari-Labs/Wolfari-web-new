import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockRepositories } from '@/app/repositories.mock';
import { ApiError } from '@/lib/api/client';
import { config } from '@/lib/config';
import { MOCK_USER } from './auth-repository.mock';
import { securityPath } from './google-oauth';

const original = config.googleOAuthClientId;
const state = 'a'.repeat(43);
const callback = '/auth/google/callback?code=single-use&state=' + state;
const proof = { reauthentication_token: 'private-proof', expires_at: '2099-01-01T00:00:00Z' };
const first = { ...MOCK_USER, has_password: false, google_linked: true };
const slow = { timeout: 12_000 };

beforeEach(() => {
  config.googleOAuthClientId = 'web.apps.googleusercontent.com';
});
afterEach(() => {
  config.googleOAuthClientId = original;
  vi.restoreAllMocks();
});

function open(url: string, owner = first.id, verification = proof) {
  if (url === callback) {
    sessionStorage.setItem(
      'wolfari.google.oauth',
      JSON.stringify({
        flow: 'first-password',
        userId: owner,
        returnTo: securityPath,
        verifier: 'b'.repeat(43),
        state,
        expiresAt: Date.now() + 600_000,
      }),
    );
  }
  window.history.pushState({}, '', url);
  const repositories = createMockRepositories();
  vi.spyOn(repositories.auth, 'restore').mockResolvedValue(first);
  const verify = vi.spyOn(repositories.auth, 'reauthenticate').mockResolvedValue(verification);
  const setFirst = vi.spyOn(repositories.auth, 'setFirstPassword').mockResolvedValue();
  const logout = vi.spyOn(repositories.auth, 'logout');
  render(<App repositories={repositories} />);
  return { user: userEvent.setup(), verify, setFirst, logout };
}

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    await screen.findByLabelText('Mật khẩu mới', undefined, slow),
    'first-password-123',
  );
  await user.type(screen.getByLabelText('Nhập lại mật khẩu mới'), 'first-password-123');
  await user.click(screen.getByRole('button', { name: 'Đặt mật khẩu lần đầu' }));
}

describe('account with no password', () => {
  it('offers reauthentication and email verification instead of a current password', async () => {
    const { user } = open(securityPath);
    expect(await screen.findByRole('button', { name: 'Xác minh bằng Google' }, slow)).toBeVisible();
    expect(screen.queryByLabelText('Mật khẩu hiện tại')).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Dùng mã gửi qua email' }));
    expect(await screen.findByLabelText('Email', undefined, slow)).toHaveValue(first.email);
    expect(window.location.search).not.toContain(first.email);
  });

  it('still offers email verification when Google is unavailable', async () => {
    config.googleOAuthClientId = '';
    open(securityPath);
    expect(await screen.findByRole('link', { name: 'Dùng mã gửi qua email' }, slow)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Xác minh bằng Google' })).not.toBeInTheDocument();
  });

  it('exchanges a Google code once, uses the proof only in memory and requests a new login', async () => {
    const { user, verify, setFirst, logout } = open(callback);
    await fill(user);
    expect(verify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'single-use' }));
    expect(setFirst).toHaveBeenCalledExactlyOnceWith(proof, 'first-password-123');
    expect(logout).toHaveBeenCalledOnce();
    await waitFor(
      () => expect(new URLSearchParams(location.search).get('auth')).toBe('login'),
      slow,
    );
    expect(
      JSON.stringify([location.href, history.state, sessionStorage, localStorage]),
    ).not.toMatch(/private-proof|first-password-123|single-use/);
  });

  it('returns to the existing-password form if another device created it first', async () => {
    const { user, setFirst, logout } = open(callback);
    setFirst.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'STATE_CONFLICT',
        details: { reason: 'PASSWORD_ALREADY_SET' },
      }),
    );
    await fill(user);
    expect(await screen.findByLabelText('Mật khẩu hiện tại', undefined, slow)).toBeVisible();
    expect(logout).not.toHaveBeenCalled();
    expect(setFirst).toHaveBeenCalledOnce();
  });

  it('rejects a callback for another signed-in account before exchanging the code', async () => {
    const { verify, setFirst } = open(callback, 'different-user');
    expect(await screen.findByRole('button', { name: 'Xác minh bằng Google' }, slow)).toBeVisible();
    expect(verify).not.toHaveBeenCalled();
    expect(setFirst).not.toHaveBeenCalled();
  });

  it('asks for a fresh verification when the proof expires before submission', async () => {
    const { user, setFirst } = open(callback, first.id, {
      ...proof,
      expires_at: '2000-01-01T00:00:00Z',
    });
    await fill(user);
    expect(await screen.findByRole('button', { name: 'Xác minh bằng Google' }, slow)).toBeVisible();
    expect(setFirst).not.toHaveBeenCalled();
  });
});
