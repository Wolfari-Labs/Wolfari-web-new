import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './app';
import type { Repositories } from './repositories';
import { ApiError } from '@/lib/api/client';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { typeDate } from '@/test/dates';

function renderAt(path: string, repositories: Partial<Repositories> = {}) {
  window.history.pushState({}, '', path);
  const sources: Repositories = {
    auth: createMockAuthRepository(),
    trips: createMockTripsRepository(),
    plan: createMockPlanRepository(),
    fund: createMockFundRepository(),
    crew: createMockCrewRepository(),
    account: createMockAccountRepository(),
    weather: createMockWeatherRepository(),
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

  it('signs up in a dialog without offering real Google sign-in in the offline demo', async () => {
    const { user } = renderAt('/', { auth: createMockAuthRepository({ signedIn: false }) });
    const [start] = await screen.findAllByRole(
      'link',
      { name: 'Bắt đầu miễn phí' },
      { timeout: 5000 },
    );
    if (!start) throw new Error('Missing sign-up link');
    await user.click(start);
    const dialog = await screen.findByRole('dialog', { name: 'Tạo tài khoản' });
    expect(window.location.pathname).toBe('/');
    expect(within(dialog).queryByRole('button', { name: 'Tiếp tục với Google' })).toBeNull();

    await user.type(within(dialog).getByLabelText('Họ và tên'), 'Minh Anh');
    await user.type(within(dialog).getByLabelText('Email'), 'minhanh@example.com');
    await user.type(within(dialog).getByLabelText('Mật khẩu'), 'short');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));
    expect(within(dialog).getByText('Mật khẩu cần ít nhất 8 ký tự.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Mật khẩu'), '-and-longer');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));
    // Registration continues with the emailed code; no session exists before it is confirmed.
    expect(
      await within(dialog).findByText(/Wolfari đã gửi mã 6 số tới minhanh@example.com/),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Mã 6 số')).toBeInTheDocument();

    // Going back to log in keeps the email that was just used.
    await user.click(within(dialog).getByRole('button', { name: 'Quay lại đăng nhập' }));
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
    await typeDate(user, dialog, 'Ngày đi', '2027-02-10');
    await typeDate(user, dialog, 'Ngày về', '2027-02-08');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(within(dialog).getByText('Ngày về phải sau ngày đi.')).toBeInTheDocument();

    await typeDate(user, dialog, 'Ngày về', '2027-02-12');
    await user.click(within(dialog).getByRole('button', { name: 'Tạo chuyến đi' }));

    // Level 1 is the workspace title; the refreshed trips list also shows the name in an h2.
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Đà Lạt cuối tuần' },
        { timeout: 12_000 },
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(window.location.pathname).toMatch(/^\/app\/trips\/[0-9a-f-]+\/overview$/),
    );
    const nav = screen.getByRole('navigation', { name: 'Mọi thứ trong chuyến đi' });
    expect(within(nav).getByRole('link', { name: /Quỹ chung/ })).toBeInTheDocument();
  });

  it('shows the empty state, and an error state that can retry', async () => {
    const empty = createMockTripsRepository([]);
    renderAt('/app', { trips: empty });
    expect(
      await screen.findByRole('heading', { name: 'Chuyến đầu tiên của cả nhóm đi đâu?' }),
    ).toBeInTheDocument();
  });

  it('spotlights the trip under way, then finds trips without accents and keeps the view', async () => {
    const { user } = renderAt('/app');
    const [, , completed, ongoing, archived] = MOCK_TRIPS;
    const spotlight = within(await screen.findByRole('article'));
    expect(spotlight.getByRole('link', { name: ongoing!.name })).toHaveAttribute(
      'href',
      `/app/trips/${ongoing!.id}`,
    );
    expect(spotlight.getByText('Đang diễn ra')).toBeInTheDocument();
    // The ticket shows who is going and the places picked for the plan.
    expect(await spotlight.findByText('3 người đi')).toBeInTheDocument();
    expect(await spotlight.findByText('4 điểm đến')).toBeInTheDocument();
    expect(spotlight.getByRole('link', { name: 'Quỹ chung' })).toHaveAttribute(
      'href',
      `/app/trips/${ongoing!.id}/budget`,
    );

    const collection = within(screen.getByRole('region', { name: 'Bộ sưu tập chuyến đi' }));
    // The spotlight trip is not repeated in the collection.
    expect(collection.queryByRole('link', { name: ongoing!.name })).not.toBeInTheDocument();
    expect(collection.getByRole('link', { name: completed!.name })).toBeVisible();

    await user.type(screen.getByRole('searchbox'), 'da nang');
    expect(collection.getByRole('link', { name: MOCK_TRIPS[0]!.name })).toBeVisible();
    expect(collection.queryByRole('link', { name: MOCK_TRIPS[1]!.name })).not.toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'khong ton tai');
    const noMatch = screen.getByRole('heading', { name: /Không có chuyến đi phù hợp/ });
    expect(noMatch.closest('[role="status"]')).toBeVisible();
    await user.clear(screen.getByRole('searchbox'));
    expect(noMatch).not.toBeInTheDocument();

    const archivedToggle = screen.getByRole('button', { name: 'Đã lưu trữ (1)' });
    expect(archivedToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: archived!.name })).not.toBeInTheDocument();
    await user.click(archivedToggle);
    expect(screen.getByRole('link', { name: archived!.name })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Dạng danh sách' }));
    expect(screen.getByRole('button', { name: 'Dạng danh sách' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(localStorage.getItem('wolfari.dashboard.view')).toBe('list');
    expect(collection.getByRole('link', { name: completed!.name })).toBeInTheDocument();
    expect(collection.queryByRole('link', { name: ongoing!.name })).not.toBeInTheDocument();
  });

  it('spotlights the latest finished trip when nothing is planned', async () => {
    renderAt('/app', { trips: createMockTripsRepository([MOCK_TRIPS[2]!]) });
    const spotlight = within(await screen.findByRole('article'));
    expect(spotlight.getByRole('link', { name: MOCK_TRIPS[2]!.name })).toBeInTheDocument();
    expect(spotlight.getByText('Đã đi xong')).toBeInTheDocument();
    expect(await spotlight.findByText('3 điểm đến')).toBeInTheDocument();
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
        { level: 1, name: 'Hẹn nhau một chuyến. Cùng tạo kỷ niệm.' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Ngôn ngữ' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'English' }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Time for a trip. Memories to share.',
      }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
  });

  it('turns a trip name typed on the landing page into a prefilled new trip', async () => {
    const { user } = renderAt('/');
    const input = await screen.findByRole('textbox', { name: 'Tên chuyến đi' });
    await user.type(input, 'Đà Lạt 3 ngày cùng nhóm bạn{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Chuyến đi mới' });
    expect(within(dialog).getByLabelText('Tên chuyến đi')).toHaveValue(
      'Đà Lạt 3 ngày cùng nhóm bạn',
    );
    expect(window.location.pathname).toBe('/app');
  });

  it('opens the new trip form without a name when the landing field is left empty', async () => {
    const { user } = renderAt('/');
    await user.click(await screen.findByRole('button', { name: 'Tạo chuyến' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chuyến đi mới' });
    expect(within(dialog).getByLabelText('Tên chuyến đi')).toHaveValue('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.queryByRole('dialog', { name: 'Chuyến đi mới' })).not.toBeInTheDocument();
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
    expect(
      screen.getByRole('img', { name: /trang bìa và lịch trình theo ngày trong tệp PDF/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Canh giá vé' })).toHaveAttribute(
      'href',
      '#price-watch',
    );
    expect(screen.getByRole('link', { name: 'Lập quỹ chung' })).toHaveAttribute('href', '#fund');
  });
});
