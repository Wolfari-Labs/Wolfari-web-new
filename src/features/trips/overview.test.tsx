import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

const [first, upcoming, completed, ongoing] = MOCK_TRIPS;

describe('trip overview', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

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

    // Each section row reads its own data and opens that section.
    const fund = await screen.findByRole('link', { name: /Quỹ chung.*Số dư/ });
    expect(fund).toHaveAttribute('href', `/app/trips/${first?.id}/budget`);
    expect(screen.getByRole('link', { name: /Lịch trình.*Đã lên kế hoạch.*ngày/ })).toBeVisible();

    await user.click(await todos.findByRole('link', { name: '1 khoản chi chờ bạn duyệt' }));
    await waitFor(() => expect(window.location.pathname).toBe(`/app/trips/${first?.id}/budget`));
  });

  it('shows today for a trip under way and the money you still owe', async () => {
    renderAt(`/app/trips/${ongoing?.id}/overview`);
    expect(await screen.findByRole('heading', { level: 2, name: /^Ngày \d+\/\d+$/ })).toBeVisible();
    expect(await screen.findByRole('region', { name: /^Hôm nay, / })).toBeInTheDocument();
    const todos = within(await screen.findByRole('region', { name: 'Cần bạn xử lý' }));
    expect(
      await todos.findByRole('link', { name: /Bạn còn 1 khoản góp quỹ: 2\.000\.000\s₫/ }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: /Quỹ chung.*Bạn còn phải góp 2\.000\.000\s₫/ }),
    ).toBeInTheDocument();
  });

  it('says how long until what comes next today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 07:30 in Hà Giang on the first day; the first activity starts at 08:00.
    vi.setSystemTime(new Date('2027-01-08T00:30:00Z'));
    renderAt(`/app/trips/${upcoming?.id}/overview`);
    const today = within(await screen.findByRole('region', { name: 'Hôm nay, Thứ Sáu 8 tháng 1' }));
    const row = (await today.findByText('Lên cột cờ Lũng Cú')).closest('li') as HTMLElement;
    expect(row).toHaveTextContent('08:00');
    expect(within(row).getByText('Còn 30 phút')).toBeVisible();
    // The forecast keeps its provider's link beside it, as short as its licence allows.
    const credit = await screen.findByRole('link', { name: 'open-meteo.com' });
    expect(credit).toHaveAttribute('href', 'https://open-meteo.com/');
    expect(screen.queryByText(/Nguồn:/)).not.toBeInTheDocument();
  });

  it('offers to add an activity on a day still open', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-11T03:00:00Z')); // The last day has nothing planned.
    renderAt(`/app/trips/${upcoming?.id}/overview`);
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Hôm nay chưa có hoạt động' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Thêm hoạt động' })).toHaveAttribute(
      'href',
      `/app/trips/${upcoming?.id}/itinerary?day=2027-01-11`,
    );
    // Nothing waits on you here, so that card is not there at all.
    expect(screen.queryByRole('region', { name: 'Cần bạn xử lý' })).not.toBeInTheDocument();
  });

  it('opens with the trip photo, which the Owner changes in place', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cover');
    const user = renderAt(`/app/trips/${first?.id}/overview`);
    // No photo chosen yet: the one the app keeps for Đà Nẵng, and a button that says so.
    const hero = (await screen.findByRole('button', { name: 'Chọn ảnh bìa' })).closest('section')!;
    expect(hero.querySelector('img')).toHaveAttribute('src', '/media/img/danang-1280.webp');

    const input = hero.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, new File(['photo'], 'cover.png', { type: 'image/png' }));
    expect(await within(hero).findByRole('button', { name: 'Đổi ảnh bìa' })).toBeVisible();
    await waitFor(() => expect(hero.querySelector('img')).toHaveAttribute('src', 'blob:cover'));
    createObjectURL.mockRestore();
  });

  it('looks back on a finished trip instead of preparing for it', async () => {
    renderAt(`/app/trips/${completed?.id}/overview`);
    expect(await screen.findByRole('heading', { level: 2, name: 'Đã hoàn thành' })).toBeVisible();
    const stats = within(screen.getByLabelText('Chuyến đi trong vài con số'));
    expect(stats.getByText('Ngày')).toBeInTheDocument();
    expect(stats.getByText('Đã chi')).toBeInTheDocument();

    expect(await screen.findByRole('region', { name: 'Hành trình đã đi' })).toBeInTheDocument();
    // Each day's measured weather where the group was, beside what the group did that day.
    const journey = within(screen.getByRole('region', { name: 'Hành trình đã đi' }));
    await waitFor(() => expect(journey.getAllByText(/^\d+–\d+°, (có|không) mưa$/)).toHaveLength(4));
    expect(screen.getByRole('link', { name: 'Open-Meteo (dữ liệu mô phỏng)' })).toBeVisible();
    expect(await screen.findByRole('link', { name: /Tổng đã chi/ })).toHaveAttribute(
      'href',
      `/app/trips/${completed?.id}/budget`,
    );
    expect(await screen.findByRole('link', { name: /Đi cùng nhau/ })).toHaveAttribute(
      'href',
      `/app/trips/${completed?.id}/crew`,
    );
    // Preparation no longer matters once the trip is over.
    expect(screen.queryByRole('progressbar', { name: 'Hành lý cả nhóm' })).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar', { name: 'Lịch trình' })).not.toBeInTheDocument();
  });
});
