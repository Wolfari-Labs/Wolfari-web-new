import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import type { Repositories } from '@/app/repositories';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { ApiError } from '@/lib/api/client';
import { MOCK_LOGIN, MOCK_VERIFY, createMockAuthRepository } from './auth-repository.mock';

function renderAt(path: string, auth = createMockAuthRepository({ emailVerified: false })) {
  window.history.pushState({}, '', path);
  const trips = createMockTripsRepository();
  const repositories: Repositories = {
    auth,
    trips,
    plan: createMockPlanRepository(),
    fund: createMockFundRepository(),
    crew: createMockCrewRepository(trips),
    account: createMockAccountRepository(),
    weather: createMockWeatherRepository(),
  };
  render(<App repositories={repositories} />);
  return { user: userEvent.setup(), repositories };
}

describe('email verification', () => {
  // Hiding the reminder lasts for the browser session.
  beforeEach(() => sessionStorage.clear());

  it('asks for the emailed code before the first login, then signs in', async () => {
    const auth = createMockAuthRepository({ signedIn: false, emailVerified: false });
    const { user } = renderAt('/?auth=login', auth);
    const dialog = await screen.findByRole(
      'dialog',
      { name: /Chào mừng trở lại/ },
      { timeout: 25_000 },
    );
    await user.type(within(dialog).getByLabelText('Email'), MOCK_LOGIN.email);
    await user.type(within(dialog).getByLabelText('Mật khẩu'), MOCK_LOGIN.password);
    await user.click(within(dialog).getByRole('button', { name: 'Đăng nhập' }));

    const step = await screen.findByRole('dialog', { name: /Nhập mã xác minh/ });
    const resend = vi.spyOn(auth, 'resendVerification');
    await user.click(within(step).getByRole('button', { name: 'Gửi lại email' }));
    expect(resend).toHaveBeenCalledWith(MOCK_LOGIN.email);

    await user.type(within(step).getByLabelText('Mã 6 số'), '000000');
    await user.click(within(step).getByRole('button', { name: 'Xác minh và đăng nhập' }));
    expect(await within(step).findByRole('alert')).toBeInTheDocument();

    await user.clear(within(step).getByLabelText('Mã 6 số'));
    await user.type(within(step).getByLabelText('Mã 6 số'), MOCK_VERIFY.code);
    await user.click(within(step).getByRole('button', { name: 'Xác minh và đăng nhập' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
  }, 40_000);

  it('reminds an unverified account on the trips page and resends the email', async () => {
    const { user, repositories } = renderAt('/app');
    const banner = await screen.findByRole('region', { name: 'Xác minh email của bạn' });
    expect(banner).toHaveTextContent(MOCK_LOGIN.email);

    const resend = vi.spyOn(repositories.auth, 'resendVerification');
    await user.click(within(banner).getByRole('button', { name: 'Gửi lại email' }));
    expect(resend).toHaveBeenCalledOnce();
    expect(await within(banner).findByRole('status')).toHaveTextContent(
      `Đã gửi email xác minh tới ${MOCK_LOGIN.email}.`,
    );
    // A pause before the next email keeps clear of the Gateway's hourly limit.
    expect(within(banner).getByRole('button', { name: /Gửi lại sau \d+ giây/ })).toBeDisabled();

    await user.click(within(banner).getByRole('button', { name: 'Ẩn nhắc nhở này' }));
    expect(
      screen.queryByRole('region', { name: 'Xác minh email của bạn' }),
    ).not.toBeInTheDocument();
  });

  it('says when the hourly resend limit is reached', async () => {
    const { user, repositories } = renderAt('/app');
    vi.spyOn(repositories.auth, 'resendVerification').mockRejectedValueOnce(
      new ApiError({ status: 429, code: 'RESOURCE_EXHAUSTED' }),
    );
    const banner = await screen.findByRole('region', { name: 'Xác minh email của bạn' });
    await user.click(within(banner).getByRole('button', { name: 'Gửi lại email' }));
    expect(await within(banner).findByRole('alert')).toHaveTextContent('Bạn đã gửi lại nhiều lần.');
  });

  it('verifies with the emailed code from account settings', async () => {
    const { user } = renderAt('/app/settings');
    const panel = await screen.findByRole('region', { name: 'Xác minh email' });
    const code = within(panel).getByLabelText('Mã 6 số');

    await user.type(code, '12ab');
    expect(code).toHaveValue('12');
    await user.click(within(panel).getByRole('button', { name: 'Xác minh' }));
    expect(within(panel).getByText('Mã gồm 6 chữ số.')).toBeInTheDocument();

    await user.clear(code);
    await user.type(code, '000000');
    await user.click(within(panel).getByRole('button', { name: 'Xác minh' }));
    expect(await within(panel).findByText(/Mã không đúng hoặc đã hết hạn/)).toBeInTheDocument();

    await user.clear(code);
    await user.type(code, MOCK_VERIFY.code);
    await user.click(within(panel).getByRole('button', { name: 'Xác minh' }));
    expect((await screen.findAllByText('Email đã được xác minh.'))[0]).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Xác minh email' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Email đã xác minh')).toBeInTheDocument();
  });

  it('confirms from the emailed link after taking the token out of the address bar', async () => {
    const auth = createMockAuthRepository({ signedIn: false, emailVerified: false });
    const confirm = vi.spyOn(auth, 'confirmEmail');
    const { user } = renderAt(`/verify-email?token=${MOCK_VERIFY.token}`, auth);
    const dialog = await screen.findByRole(
      'dialog',
      { name: /Xác minh email/ },
      { timeout: 25_000 },
    );
    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?auth=verify');
    expect(window.location.href).not.toContain(MOCK_VERIFY.token);
    // Nothing is confirmed until the person presses the button.
    expect(confirm).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Xác minh email' }));
    expect(confirm).toHaveBeenCalledWith({ token: MOCK_VERIFY.token });
    const done = await screen.findByRole('dialog', { name: 'Đã xác minh email' });
    await user.click(within(done).getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('dialog', { name: /Chào mừng trở lại/ })).toBeInTheDocument();
  }, 40_000);

  it('explains a used or wrong link and lets a signed-in person ask for a new email', async () => {
    const { user, repositories } = renderAt('/verify-email?token=used-token');
    const dialog = await screen.findByRole(
      'dialog',
      { name: /Xác minh email/ },
      { timeout: 25_000 },
    );
    await user.click(within(dialog).getByRole('button', { name: 'Xác minh email' }));
    const invalid = await screen.findByRole('dialog', { name: 'Liên kết không còn dùng được' });
    expect(within(invalid).getByRole('alert')).toHaveTextContent(
      'Liên kết xác minh không hợp lệ, đã hết hạn hoặc đã được dùng.',
    );
    const resend = vi.spyOn(repositories.auth, 'resendVerification');
    await user.click(within(invalid).getByRole('button', { name: 'Gửi lại email' }));
    expect(resend).toHaveBeenCalledOnce();
    expect(await within(invalid).findByRole('status')).toHaveTextContent(MOCK_LOGIN.email);
  }, 40_000);
});
