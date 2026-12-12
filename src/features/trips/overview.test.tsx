import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from './trips-repository.mock';

function renderAt(url: string) {
  window.history.pushState({}, '', url);
  const trips = createMockTripsRepository();
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan: createMockPlanRepository(),
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(trips),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

const [first, , completed, ongoing] = MOCK_TRIPS;

describe('trip overview', () => {
  it('opens first, lists what waits on you and links each to its section', async () => {
    const user = renderAt(`/app/trips/${first?.id}`);
    await waitFor(() => expect(window.location.pathname).toBe(`/app/trips/${first?.id}/overview`));
    const nav = await screen.findByRole('navigation', { name: 'Mọi thứ trong chuyến đi' });
    // The tab is marked once the lazy page has loaded.
    await waitFor(() =>
      expect(within(nav).getByRole('link', { name: 'Tổng quan' })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );

    // Holder and Owner of trip 1: the same to-dos the sidebar counts.
    const todos = within(await screen.findByRole('region', { name: 'Cần bạn xử lý' }));
    expect(
      await todos.findByRole('link', { name: '1 khoản chuyển khoản chờ bạn xác nhận' }),
    ).toHaveAttribute('href', `/app/trips/${first?.id}/budget?tab=contributions`);
    expect(await todos.findByRole('link', { name: '2 lời mời chưa được trả lời' })).toHaveAttribute(
      'href',
      `/app/trips/${first?.id}/crew`,
    );

    // Each section card reads its own data and opens that section.
    const fund = await screen.findByRole('link', { name: /Quỹ chung.*Số dư/ });
    expect(fund).toHaveAttribute('href', `/app/trips/${first?.id}/budget`);
    expect(screen.getByRole('link', { name: /Lịch trình.*Đã lên kế hoạch.*ngày/ })).toBeVisible();

    await user.click(await todos.findByRole('link', { name: '1 khoản chi chờ bạn duyệt' }));
    await waitFor(() => expect(window.location.pathname).toBe(`/app/trips/${first?.id}/budget`));
  });

  it('shows today for a trip under way and the money you still owe', async () => {
    renderAt(`/app/trips/${ongoing?.id}/overview`);
    expect(await screen.findByRole('heading', { level: 2, name: /^Ngày \d+\/\d+$/ })).toBeVisible();
    expect(await screen.findByRole('region', { name: /^Hôm nay · / })).toBeInTheDocument();
    const todos = within(await screen.findByRole('region', { name: 'Cần bạn xử lý' }));
    expect(
      await todos.findByRole('link', { name: /Bạn còn 1 khoản góp quỹ: 2\.000\.000\s₫/ }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: /Quỹ chung.*Bạn còn phải góp 2\.000\.000\s₫/ }),
    ).toBeInTheDocument();
  });

  it('looks back on a finished trip instead of preparing for it', async () => {
    renderAt(`/app/trips/${completed?.id}/overview`);
    expect(await screen.findByRole('heading', { level: 2, name: 'Đã hoàn thành' })).toBeVisible();
    const stats = within(screen.getByLabelText('Chuyến đi trong vài con số'));
    expect(stats.getByText('Ngày')).toBeInTheDocument();
    expect(stats.getByText('Đã chi')).toBeInTheDocument();

    expect(await screen.findByRole('region', { name: 'Hành trình đã đi' })).toBeInTheDocument();
    // Each day's measured weather where the group was, one tile per trip day.
    const weather = within(await screen.findByRole('list', { name: 'Thời tiết trong chuyến' }));
    await waitFor(() =>
      expect(weather.getAllByRole('listitem', { name: /°C · (có|không) mưa$/ })).toHaveLength(4),
    );
    expect(screen.getByRole('link', { name: 'Open-Meteo (dữ liệu mô phỏng)' })).toBeVisible();
    expect(await screen.findByRole('link', { name: /Tổng kết chi tiêu/ })).toHaveAttribute(
      'href',
      `/app/trips/${completed?.id}/budget`,
    );
    expect(await screen.findByRole('link', { name: /Đi cùng nhau/ })).toHaveAttribute(
      'href',
      `/app/trips/${completed?.id}/crew`,
    );
    // Preparation no longer matters once the trip is over.
    expect(screen.queryByRole('progressbar', { name: 'Hành lý' })).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar', { name: 'Lịch trình' })).not.toBeInTheDocument();
  });
});
