import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type * as ConfigModule from '@/lib/config';
import { App } from '@/app/app';
import { createMockRepositories } from '@/app/repositories.mock';
import {
  createMockAuthRepository,
  MOCK_LOGIN,
  MOCK_VERIFY,
} from '@/features/auth/auth-repository.mock';
import { safeNext } from '@/features/auth/session';
import { MOCK_INVITE } from './crew-repository.mock';
import { readInvitation } from './invitation-link';

vi.mock('@/lib/config', async (load) => ({
  ...(await load<typeof ConfigModule>()),
  requireVerifiedEmail: true,
}));

describe('production invitations', () => {
  it.each(['token', 'code'] as const)(
    'keeps the %s from the fragment through email verification and login',
    async (field) => {
      window.history.pushState({}, '', '/invitations#' + field + '=' + MOCK_INVITE[field]);
      const repositories = createMockRepositories();
      repositories.auth = createMockAuthRepository({ signedIn: false, emailVerified: false });
      const preview = vi.spyOn(repositories.crew, 'preview');
      const decline = vi.spyOn(repositories.crew, 'decline');
      render(<App repositories={repositories} />);
      const user = userEvent.setup();
      expect(await screen.findByRole('heading', { name: /^Đăng nhập/ })).toBeVisible();
      const link = within(screen.getByRole('main')).getByRole('link', { name: 'Đăng nhập' });
      expect(window.location.hash).toBe('');
      expect(link.getAttribute('href')).not.toContain(MOCK_INVITE[field]);
      await user.click(link);
      const dialog = within(await screen.findByRole('dialog', { name: /Chào mừng trở lại/ }));
      await user.type(dialog.getByLabelText('Email'), MOCK_LOGIN.email);
      await user.type(dialog.getByLabelText('Mật khẩu'), MOCK_LOGIN.password);
      await user.click(dialog.getByRole('button', { name: 'Đăng nhập' }));
      const step = within(await screen.findByRole('dialog', { name: /Nhập mã xác minh/ }));
      expect(preview).not.toHaveBeenCalled();
      expect(window.location.pathname).toBe('/invitations');
      await user.type(step.getByLabelText('Mã 6 số'), MOCK_VERIFY.code);
      await user.click(step.getByRole('button', { name: 'Xác minh và đăng nhập' }));
      // The preview can render behind the dialog before the login redirect finishes.
      const declineButton = await screen.findByRole('button', { name: 'Từ chối' });
      expect(screen.getByText('Ngọc Anh mời bạn tham gia')).toBeVisible();
      expect(preview).toHaveBeenCalledWith({ [field]: MOCK_INVITE[field] });
      expect(window.location.href).not.toContain(MOCK_INVITE[field]);
      await user.click(declineButton);
      await waitFor(() => expect(window.location.pathname).toBe('/app'));
      expect(decline).toHaveBeenCalledExactlyOnceWith({ [field]: MOCK_INVITE[field] });
      expect(sessionStorage.getItem('wolfari.invitation')).toBeNull();
    },
    40_000,
  );

  it('lets a visitor type the code first and keeps it through login', async () => {
    window.history.pushState({}, '', '/?auth=login');
    const repositories = createMockRepositories();
    repositories.auth = createMockAuthRepository({ signedIn: false });
    const preview = vi.spyOn(repositories.crew, 'preview');
    render(<App repositories={repositories} />);
    const user = userEvent.setup();
    const login = { name: /Chào mừng trở lại/ };
    const first = within(await screen.findByRole('dialog', login, { timeout: 25_000 }));
    await user.click(first.getByRole('link', { name: /Bạn bè gửi mã mời/ }));
    await user.type(
      await screen.findByLabelText('Mã mời', {}, { timeout: 12_000 }),
      MOCK_INVITE.code,
    );
    await user.click(screen.getByRole('button', { name: 'Xem lời mời' }));

    expect(await screen.findByText(MOCK_INVITE.code)).toBeVisible();
    expect(preview).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Đăng nhập' }));
    const dialog = within(await screen.findByRole('dialog', login));
    // Already on that page: no need for the way there.
    expect(dialog.queryByRole('link', { name: /Bạn bè gửi mã mời/ })).not.toBeInTheDocument();
    await user.type(dialog.getByLabelText('Email'), MOCK_LOGIN.email);
    await user.type(dialog.getByLabelText('Mật khẩu'), MOCK_LOGIN.password);
    await user.click(dialog.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('button', { name: 'Tham gia chuyến đi' })).toBeVisible();
    expect(preview).toHaveBeenCalledExactlyOnceWith({ code: MOCK_INVITE.code });
  }, 40_000);

  it('blocks business data until the verified profile is available and resumes the same route', async () => {
    window.history.pushState({}, '', '/app');
    const repositories = createMockRepositories();
    repositories.auth = createMockAuthRepository({ emailVerified: false });
    const list = vi.spyOn(repositories.trips, 'list');
    render(<App repositories={repositories} />);
    const gate = within(await screen.findByRole('region', { name: 'Xác minh email' }));
    expect(list).not.toHaveBeenCalled();
    const user = userEvent.setup();
    await user.type(gate.getByLabelText('Mã 6 số'), MOCK_VERIFY.code);
    await user.click(gate.getByRole('button', { name: 'Xác minh' }));
    expect(
      await screen.findByRole('button', { name: 'Tạo chuyến đi' }, { timeout: 12000 }),
    ).toBeVisible();
    expect(list).toHaveBeenCalled();
    expect(window.location.pathname).toBe('/app');
  });

  it.each(['?token=ignored', '#code=', '#token=one&code=two'])(
    'never reuses an older invitation when a malformed link arrives (%s)',
    (link) => {
      sessionStorage.setItem('wolfari.invitation', 'token=old');
      window.history.pushState({}, '', '/invitations' + link);
      expect(readInvitation()).toBeNull();
      expect(readInvitation()).toBeNull();
      expect(window.location.search + window.location.hash).toBe('');
    },
  );

  it('rejects ambiguous fragments and removes credential parameters from the URL', () => {
    window.history.pushState({}, '', '/invitations?token=not-used#code=one&token=two');
    expect(readInvitation()).toBeNull();
    expect(window.location.search + window.location.hash).toBe('');
    expect(safeNext('/\\example.org')).toBe('/app');
    expect(safeNext('//example.org')).toBe('/app');
    expect(safeNext('/invitations')).toBe('/invitations');
  });
});
