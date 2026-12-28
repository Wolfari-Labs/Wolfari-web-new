import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import type { Repositories } from '@/app/repositories';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from './trips-repository.mock';

function renderAt(url: string, own: Partial<Repositories> = {}) {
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
        ...own,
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
    const todos = within(await screen.findByRole('region', { name: 'Cần xử lý' }));
    expect(await todos.findByRole('link', { name: 'Xác nhận chuyển khoản 1' })).toHaveAttribute(
      'href',
      `/app/trips/${first?.id}/budget?tab=contributions`,
    );
    expect(await todos.findByRole('link', { name: 'Lời mời đang chờ 2' })).toHaveAttribute(
      'href',
      `/app/trips/${first?.id}/crew`,
    );

    // Each line of the second box reads its own section and opens it.
    const prepare = within(screen.getByRole('region', { name: 'Chuẩn bị' }));
    expect(await prepare.findByRole('link', { name: /Quỹ còn 2\.200\.000/ })).toHaveAttribute(
      'href',
      `/app/trips/${first?.id}/budget`,
    );
    expect(prepare.getByRole('link', { name: /^Lịch trình 4\/4/ })).toBeVisible();
    expect(prepare.getByRole('progressbar', { name: 'Hành lý' })).toHaveAttribute(
      'aria-valuemax',
      '11',
    );

    await user.click(await todos.findByRole('link', { name: 'Duyệt khoản chi 1' }));
    await waitFor(() => expect(window.location.pathname).toBe(`/app/trips/${first?.id}/budget`));
  });

  it('shows the money you still owe on a trip under way', async () => {
    renderAt(`/app/trips/${ongoing?.id}/overview`);
    const todos = within(await screen.findByRole('region', { name: 'Cần xử lý' }));
    expect(
      await todos.findByRole('link', { name: /^Góp quỹ 2\.000\.000\s₫$/ }),
    ).toBeInTheDocument();
  });

  it('opens on today, says how long until what comes next and shows any other day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 07:30 in Hà Giang on the first day; the first activity starts at 08:00.
    vi.setSystemTime(new Date('2027-01-08T00:30:00Z'));
    const user = renderAt(`/app/trips/${upcoming?.id}/overview`);
    const scene = within(await screen.findByRole('region', { name: 'Lịch trình' }));
    const days = within(scene.getByRole('group', { name: 'Các ngày' }));
    const today = days.getByRole('button', { name: 'Thứ Sáu, 8 tháng 1, hôm nay' });
    expect(today).toHaveAttribute('aria-pressed', 'true');
    expect(days.getAllByRole('button')).toHaveLength(4);
    const row = (await scene.findByText('Lên cột cờ Lũng Cú')).closest('li') as HTMLElement;
    expect(row).toHaveTextContent('08:00');
    expect(within(row).getByText('Còn 30 phút')).toBeVisible();
    // The forecast keeps its provider's link beside it, as short as its licence allows.
    const credit = await scene.findByRole('link', { name: 'open-meteo.com' });
    expect(credit).toHaveAttribute('href', 'https://open-meteo.com/');

    // The last day has nothing planned; the itinerary opens on the day being looked at.
    await user.click(days.getByRole('button', { name: 'Thứ Hai, 11 tháng 1' }));
    expect(scene.getByText('Chưa có hoạt động nào cho ngày này.')).toBeVisible();
    expect(scene.queryByText('Lên cột cờ Lũng Cú')).toBeNull();
    expect(scene.getByRole('link', { name: 'Mở lịch trình' })).toHaveAttribute(
      'href',
      `/app/trips/${upcoming?.id}/itinerary?day=2027-01-11`,
    );
    // Nothing waits on you here, and the box says so.
    const todos = within(screen.getByRole('region', { name: 'Cần xử lý' }));
    expect(todos.getByText('Xong hết rồi')).toBeVisible();
  });

  it('counts the days left and offers places to begin on a trip with nothing in it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T03:00:00Z'));
    const plan = createMockPlanRepository();
    const read = plan.get;
    plan.get = async (...input) => ({
      ...(await read(...input)),
      activities: [],
      packing_items: [],
    });
    const fund = createMockFundRepository();
    fund.get = async () => null;
    renderAt(`/app/trips/${upcoming?.id}/overview`, { plan, fund });
    const scene = within(await screen.findByRole('region', { name: 'Lịch trình' }));
    expect(scene.getByText('31')).toHaveProperty('parentElement.textContent', '31ngày nữa');
    expect(await scene.findByRole('link', { name: 'Thêm hoạt động' })).toHaveAttribute(
      'href',
      `/app/trips/${upcoming?.id}/itinerary?day=2027-01-08`,
    );
    expect(await screen.findByRole('link', { name: 'Hành lý', description: '' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Chuẩn bị' })).toBeNull();
  });

  it('opens with the trip photo, which the Owner changes in place', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cover');
    const user = renderAt(`/app/trips/${first?.id}/overview`);
    // No photo chosen yet: the one the app keeps for Đà Nẵng, and a button to choose one.
    const hero = (await screen.findByRole('button', { name: 'Chọn ảnh bìa' })).closest('section')!;
    expect(hero.querySelector('img')).toHaveAttribute('src', '/media/img/danang-1280.webp');

    const input = hero.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, new File(['photo'], 'cover.png', { type: 'image/png' }));
    expect(await within(hero).findByRole('button', { name: 'Đổi ảnh bìa' })).toBeVisible();
    await waitFor(() => expect(hero.querySelector('img')).toHaveAttribute('src', 'blob:cover'));
    createObjectURL.mockRestore();
  });

  it('sums up a finished trip instead of preparing for it', async () => {
    renderAt(`/app/trips/${completed?.id}/overview`);
    const scene = within(await screen.findByRole('region', { name: 'Lịch trình' }));
    expect(scene.getByText('4', { selector: 'strong' })).toHaveProperty(
      'parentElement.textContent',
      '4ngày',
    );
    // The warmest and coldest the group had over the whole trip.
    expect(await scene.findByText(/^\d+–\d+°$/)).toBeVisible();

    const summary = within(await screen.findByRole('region', { name: 'Tổng kết' }));
    expect(await summary.findByRole('link', { name: /^Đã chi 4\.600\.000/ })).toHaveAttribute(
      'href',
      `/app/trips/${completed?.id}/budget`,
    );
    expect(await summary.findByRole('link', { name: 'Điểm đến 3' })).toBeVisible();
    const crew = within(screen.getByRole('region', { name: 'Đi cùng nhau' }));
    expect(await crew.findByText('Bạn Đồng Hành', { selector: '.truncate' })).toBeVisible();
    // Preparation no longer matters once the trip is over.
    expect(screen.queryByRole('region', { name: 'Chuẩn bị' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Cần xử lý' })).not.toBeInTheDocument();
  });
});
