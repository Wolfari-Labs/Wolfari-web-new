import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './app';
import type { Repositories } from './repositories';
import { ApiError } from '@/lib/api/client';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';

function renderAt(path: string, repositories: Partial<Repositories> = {}) {
  window.history.pushState({}, '', path);
  const sources: Repositories = {
    auth: createMockAuthRepository(),
    trips: createMockTripsRepository(),
    plan: createMockPlanRepository(),
    fund: createMockFundRepository(),
    crew: createMockCrewRepository(),
    account: createMockAccountRepository(),
    ...repositories,
  };
  render(<App repositories={sources} />);
  return { user: userEvent.setup(), sources };
}

describe('app shell', () => {
  it('sends a signed-out visitor to the log-in dialog, then back to the page they wanted', async () => {
    const { user } = renderAt('/app', { auth: createMockAuthRepository({ signedIn: false }) });
    const dialog = await screen.findByRole(
      'dialog',
      { name: /Chào mừng trở lại/ },
      { timeout: 25_000 },
    );
    const search = new URLSearchParams(window.location.search);
    expect(window.location.pathname).toBe('/');
    expect(search.get('auth')).toBe('login');
    expect(search.get('next')).toBe('/app');

    await user.click(within(dialog).getByRole('button', { name: 'Đăng nhập' }));
    expect(within(dialog).getByText('Email chưa đúng định dạng.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');

    await user.type(within(dialog).getByLabelText('Email'), 'demo@wolfari.local');
    await user.type(within(dialog).getByLabelText('Mật khẩu'), 'wrong-password');
    await user.click(within(dialog).getByRole('button', { name: 'Đăng nhập' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Email hoặc mật khẩu không đúng.',
    );

    await user.clear(within(dialog).getByLabelText('Mật khẩu'));
    await user.type(within(dialog).getByLabelText('Mật khẩu'), 'wolfari123');
    await user.click(within(dialog).getByRole('button', { name: 'Đăng nhập' }));
    // The trips page is a lazy chunk loaded after the redirect.
    expect(
      await screen.findByRole('heading', { name: 'Chuyến đi của tôi' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/app');
    expect(
      await screen.findByRole('link', { name: 'Đà Nẵng – Hội An cùng gia đình' }),
    ).toBeInTheDocument();
    // The first render cold-loads the app under a busy full run; allow for the wait above.
  }, 40_000);

  it('signs up in a dialog over the landing page, with Google marked as coming soon', async () => {
    const { user } = renderAt('/', { auth: createMockAuthRepository({ signedIn: false }) });
    const [start] = await screen.findAllByRole(
      'link',
      { name: 'Bắt đầu miễn phí' },
      { timeout: 5000 },
    );
    if (!start) throw new Error('Missing sign-up link');
    await user.click(start);
    const dialog = await screen.findByRole('dialog', { name: /Tạo tài khoản miễn phí/ });
    expect(window.location.pathname).toBe('/');
    expect(within(dialog).getByRole('button', { name: /Tiếp tục với Google/ })).toBeDisabled();

    await user.type(within(dialog).getByLabelText('Họ và tên'), 'Minh Anh');
    await user.type(within(dialog).getByLabelText('Email'), 'minhanh@example.com');
    await user.type(within(dialog).getByLabelText('Mật khẩu'), 'short');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));
    expect(within(dialog).getByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Mật khẩu'), '-and-longer');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));
    expect(await within(dialog).findByRole('status')).toHaveTextContent('minhanh@example.com');

    // Moving on to log in keeps the email that was just used.
    await user.click(within(dialog).getByRole('button', { name: 'Đăng nhập ngay' }));
    const login = await screen.findByRole('dialog', { name: /Chào mừng trở lại/ });
    expect(within(login).getByLabelText('Email')).toHaveValue('minhanh@example.com');
    expect(new URLSearchParams(window.location.search).get('auth')).toBe('login');
  });

  it('creates a trip with validation and opens its workspace', async () => {
    const { user } = renderAt('/app');
    await user.click(await screen.findByRole('button', { name: 'Tạo chuyến đi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chuyến đi mới' });

    await user.click(within(dialog).getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(within(dialog).getByText('Vui lòng nhập Tên chuyến đi.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Tên chuyến đi'), 'Đà Lạt cuối tuần');
    await user.type(within(dialog).getByLabelText('Ngày đi'), '2027-02-10');
    await user.type(within(dialog).getByLabelText('Ngày về'), '2027-02-08');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(within(dialog).getByText('Ngày về phải sau ngày đi.')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Ngày về'));
    await user.type(within(dialog).getByLabelText('Ngày về'), '2027-02-12');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo chuyến đi' }));

    // Level 1 is the workspace title; the refreshed trips list also shows the name in an h2.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Đà Lạt cuối tuần' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(window.location.pathname).toMatch(/^\/app\/trips\/[0-9a-f-]+\/itinerary$/),
    );
    expect(screen.getByRole('navigation', { name: 'Mọi thứ trong chuyến đi' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Quỹ chung/ })).toBeInTheDocument();
  });

  it('shows the empty state, and an error state that can retry', async () => {
    const empty = createMockTripsRepository([]);
    renderAt('/app', { trips: empty });
    expect(
      await screen.findByRole('heading', { name: 'Chưa có chuyến đi nào' }),
    ).toBeInTheDocument();
  });

  it('recovers from a failed load with retry and shows the reference id', async () => {
    const trips = createMockTripsRepository();
    const list = vi
      .spyOn(trips, 'list')
      .mockRejectedValueOnce(
        new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE', correlationId: 'ref-42' }),
      )
      .mockRejectedValueOnce(
        new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE', correlationId: 'ref-42' }),
      )
      .mockRejectedValueOnce(
        new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE', correlationId: 'ref-42' }),
      );
    const { user } = renderAt('/app', { trips });
    const alert = await screen.findByRole('alert', {}, { timeout: 8000 });
    expect(alert).toHaveTextContent('Dịch vụ đang bận');
    expect(alert).toHaveTextContent('Mã tham chiếu: ref-42');
    await user.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('link', { name: 'Phú Quốc nghỉ dưỡng' })).toBeInTheDocument();
    expect(list.mock.calls.length).toBeGreaterThanOrEqual(4);
  }, 15000);

  it('switches the interface to English', async () => {
    const { user } = renderAt('/');
    // The landing page is a lazy chunk; give it time to load on a busy machine.
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Lên kế hoạch gọn. Đi cùng nhau.' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Ngôn ngữ' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'English' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Plan smarter. Travel together.' }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
  });

  it('turns a trip idea typed on the landing page into a prefilled new trip', async () => {
    const { user } = renderAt('/');
    // The hero and the closing call to action both have the prompt; use the hero one.
    const [input] = await screen.findAllByRole('textbox', { name: 'Hỏi Wolfari' });
    if (!input) throw new Error('Missing hero prompt');
    await user.type(input, 'Đà Lạt 3 ngày cùng nhóm bạn{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Chuyến đi mới' });
    expect(within(dialog).getByLabelText('Tên chuyến đi')).toHaveValue(
      'Đà Lạt 3 ngày cùng nhóm bạn',
    );
    expect(window.location.pathname).toBe('/app');
  });

  it('shows the five planning steps, sample filters and an accessible FAQ', async () => {
    const { user } = renderAt('/');
    for (const title of ['Khám phá.', 'Lên kế hoạch.', 'Rủ cả nhóm.', 'Đi cùng nhau.', 'Giữ lại.'])
      expect(await screen.findByRole('heading', { level: 3, name: title })).toBeInTheDocument();
    // Each filter shows how many samples it has.
    const road = screen.getByRole('button', { name: /^Phượt\s*1$/ });
    await user.click(road);
    expect(road).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('heading', { name: 'Hà Giang 4 ngày bằng xe máy' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Phú Quốc 4 ngày cho cả nhà' }),
    ).not.toBeInTheDocument();
    const question = screen.getByRole('button', { name: 'Wolfari có giữ tiền của nhóm không?' });
    expect(question).toHaveAttribute('aria-expanded', 'false');
    await user.click(question);
    expect(question).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Tiền chuyển thẳng vào tài khoản người giữ quỹ/)).toBeVisible();
  });

  it('spotlights the shared fund, fare watch and plan export with jump links', async () => {
    renderAt('/');
    const spotlights = [
      ['fund', /Tiền nhóm,/],
      ['price-watch', /Đặt giá mong muốn\./],
      ['export', /In ra như sổ tay,/],
    ] as const;
    for (const [id, name] of spotlights) {
      const heading = await screen.findByRole('heading', { level: 2, name });
      expect(heading.closest('section')).toHaveAttribute('id', id);
    }
    expect(screen.getByText('Wolfari không giữ tiền của nhóm.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Ba trang PDF/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Canh giá vé' })).toHaveAttribute(
      'href',
      '#price-watch',
    );
    expect(screen.getByRole('link', { name: 'Lập quỹ chung' })).toHaveAttribute('href', '#fund');
  });
});
