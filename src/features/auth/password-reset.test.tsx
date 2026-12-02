import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import type { Repositories } from '@/app/repositories';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { MOCK_LOGIN, MOCK_RESET, createMockAuthRepository } from './auth-repository.mock';

function renderAt(path: string, signedIn = false) {
  window.history.pushState({}, '', path);
  const repositories: Repositories = {
    auth: createMockAuthRepository({ signedIn }),
    trips: createMockTripsRepository(),
    plan: createMockPlanRepository(),
    fund: createMockFundRepository(),
    crew: createMockCrewRepository(),
    account: createMockAccountRepository(),
    weather: createMockWeatherRepository(),
  };
  render(<App repositories={repositories} />);
  return { user: userEvent.setup(), repositories };
}

describe('password reset', () => {
  it('keeps the requested email fixed until the code request finishes', async () => {
    const { user, repositories } = renderAt('/?auth=forgot');
    let completeRequest: () => void = () => undefined;
    const pendingRequest = new Promise<void>((resolve) => {
      completeRequest = resolve;
    });
    const request = vi
      .spyOn(repositories.auth, 'requestPasswordReset')
      .mockReturnValueOnce(pendingRequest);
    const forgot = await screen.findByRole(
      'dialog',
      { name: /Quên mật khẩu\?/ },
      { timeout: 25_000 },
    );
    const email = within(forgot).getByLabelText('Email');
    await user.type(email, MOCK_LOGIN.email);
    await user.click(within(forgot).getByRole('button', { name: 'Gửi mã' }));

    expect(request).toHaveBeenCalledWith(MOCK_LOGIN.email);
    expect(email).toBeDisabled();
    await user.type(email, 'another@example.com');
    expect(email).toHaveValue(MOCK_LOGIN.email);

    await act(async () => completeRequest());
    const code = await screen.findByRole('dialog', { name: /Nhập mã xác nhận/ });
    expect(within(code).getByRole('status')).toHaveTextContent(MOCK_LOGIN.email);
  }, 40_000);

  it('resets with the emailed code from the log-in dialog, then logs in with the new password', async () => {
    const { user } = renderAt('/?auth=login');
    const login = await screen.findByRole(
      'dialog',
      { name: /Chào mừng trở lại/ },
      { timeout: 25_000 },
    );
    await user.type(within(login).getByLabelText('Email'), MOCK_LOGIN.email);
    await user.click(within(login).getByRole('button', { name: 'Quên mật khẩu?' }));

    const forgot = await screen.findByRole('dialog', { name: /Quên mật khẩu\?/ });
    expect(new URLSearchParams(window.location.search).get('auth')).toBe('forgot');
    // The email typed for logging in carries over.
    expect(within(forgot).getByLabelText('Email')).toHaveValue(MOCK_LOGIN.email);
    await user.click(within(forgot).getByRole('button', { name: 'Gửi mã' }));

    const code = await screen.findByRole('dialog', { name: /Nhập mã xác nhận/ });
    expect(within(code).getByRole('status')).toHaveTextContent(MOCK_LOGIN.email);
    expect(within(code).getByRole('button', { name: /Gửi lại mã sau \d+ giây/ })).toBeDisabled();

    // Letters are dropped from the code; short passwords and mismatches are caught first.
    await user.type(within(code).getByLabelText('Mã 6 số'), '12a3');
    expect(within(code).getByLabelText('Mã 6 số')).toHaveValue('123');
    await user.type(within(code).getByLabelText('Mật khẩu mới'), 'short');
    await user.click(within(code).getByRole('button', { name: 'Đặt lại mật khẩu' }));
    expect(within(code).getByText('Mã gồm 6 chữ số.')).toBeInTheDocument();
    expect(within(code).getByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeInTheDocument();

    await user.type(within(code).getByLabelText('Mã 6 số'), '999');
    await user.type(within(code).getByLabelText('Mật khẩu mới'), '-but-longer');
    await user.type(within(code).getByLabelText('Nhập lại mật khẩu mới'), 'something-else');
    await user.click(within(code).getByRole('button', { name: 'Đặt lại mật khẩu' }));
    expect(within(code).getByText('Mật khẩu nhập lại chưa khớp.')).toBeInTheDocument();

    await user.clear(within(code).getByLabelText('Nhập lại mật khẩu mới'));
    await user.type(within(code).getByLabelText('Nhập lại mật khẩu mới'), 'short-but-longer');
    await user.click(within(code).getByRole('button', { name: 'Đặt lại mật khẩu' }));
    expect(await within(code).findByText(/Mã không đúng hoặc đã hết hạn/)).toBeInTheDocument();

    await user.clear(within(code).getByLabelText('Mã 6 số'));
    await user.type(within(code).getByLabelText('Mã 6 số'), MOCK_RESET.code);
    await user.click(within(code).getByRole('button', { name: 'Đặt lại mật khẩu' }));
    const done = await screen.findByRole('dialog', { name: /Đã đổi mật khẩu/ });

    await user.click(within(done).getByRole('button', { name: 'Đăng nhập ngay' }));
    const again = await screen.findByRole('dialog', { name: /Chào mừng trở lại/ });
    await user.type(within(again).getByLabelText('Mật khẩu'), MOCK_LOGIN.password);
    await user.click(within(again).getByRole('button', { name: 'Đăng nhập' }));
    expect(await within(again).findByRole('alert')).toHaveTextContent(
      'Email hoặc mật khẩu không đúng.',
    );
    await user.clear(within(again).getByLabelText('Mật khẩu'));
    await user.type(within(again).getByLabelText('Mật khẩu'), 'short-but-longer');
    await user.click(within(again).getByRole('button', { name: 'Đăng nhập' }));
    // This first visit loads the trips page lazily, including during a busy full-suite run.
    expect(
      await screen.findByRole('heading', { name: 'Chuyến đi của tôi' }, { timeout: 15_000 }),
    ).toBeInTheDocument();
  }, 40_000);

  it('takes the token out of the address bar and sets a new password from the link', async () => {
    const { user } = renderAt(`/reset-password?token=${MOCK_RESET.token}`);
    const dialog = await screen.findByRole(
      'dialog',
      { name: /Đặt mật khẩu mới/ },
      { timeout: 25_000 },
    );
    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?auth=reset');
    expect(within(dialog).queryByLabelText('Mã 6 số')).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Mật khẩu mới'), 'brand-new-pass');
    await user.type(within(dialog).getByLabelText('Nhập lại mật khẩu mới'), 'brand-new-pass');
    await user.click(within(dialog).getByRole('button', { name: 'Đặt lại mật khẩu' }));
    expect(await screen.findByRole('dialog', { name: /Đã đổi mật khẩu/ })).toBeInTheDocument();
  }, 40_000);

  it('offers a new code when the link is used or expired', async () => {
    const { user } = renderAt('/reset-password?token=already-used');
    const dialog = await screen.findByRole(
      'dialog',
      { name: /Đặt mật khẩu mới/ },
      { timeout: 25_000 },
    );
    await user.type(within(dialog).getByLabelText('Mật khẩu mới'), 'brand-new-pass');
    await user.type(within(dialog).getByLabelText('Nhập lại mật khẩu mới'), 'brand-new-pass');
    await user.click(within(dialog).getByRole('button', { name: 'Đặt lại mật khẩu' }));
    const invalid = await screen.findByRole('dialog', { name: /Liên kết không còn dùng được/ });

    await user.click(within(invalid).getByRole('button', { name: 'Gửi mã mới' }));
    expect(await screen.findByRole('dialog', { name: /Quên mật khẩu\?/ })).toBeInTheDocument();
    expect(new URLSearchParams(window.location.search).get('auth')).toBe('forgot');
  }, 40_000);

  it('explains a reset link without a token', async () => {
    renderAt('/reset-password');
    expect(
      await screen.findByRole(
        'dialog',
        { name: /Liên kết không còn dùng được/ },
        { timeout: 25_000 },
      ),
    ).toBeInTheDocument();
  }, 40_000);
});
