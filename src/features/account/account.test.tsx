import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository, MOCK_LOGIN } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockAccountRepository } from './account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { relativeTime } from './notification-model';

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

describe('notifications', () => {
  it('says how long ago something happened', () => {
    const now = Date.parse('2026-12-01T10:00:00Z');
    expect(relativeTime('2026-12-01T09:55:00Z', 'en', now)).toBe('5 minutes ago');
    expect(relativeTime('2026-12-01T07:00:00Z', 'en', now)).toBe('3 hours ago');
  });

  it('shows unread notifications in the bell and opens the trip section they are about', async () => {
    const user = renderAt('/app');
    const bell = await screen.findByRole('button', { name: 'Thông báo, 3 chưa đọc' });
    await user.click(bell);
    const panel = await screen.findByRole('dialog', { name: 'Thông báo' });
    const item = within(panel)
      .getByText('Có khoản góp quỹ chờ xác nhận')
      .closest('li') as HTMLElement;
    await user.click(within(item).getByRole('link', { name: 'Xem' }));
    await waitFor(() =>
      expect(window.location.pathname).toBe(`/app/trips/${MOCK_TRIPS[0]?.id}/budget`),
    );
    // The trip page mounts after the click and can re-render the header, replacing the bell found
    // a moment earlier: assert inside waitFor so a detached element is looked up again.
    await waitFor(
      () =>
        expect(screen.getByRole('button', { name: 'Thông báo, 2 chưa đọc' })).toBeInTheDocument(),
      { timeout: 5_000 },
    );
  });

  it('lists everything on the notifications page and marks all as read', async () => {
    const user = renderAt('/app/notifications');
    expect(await screen.findByText('Đợt thu mới')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Chưa đọc' }));
    expect(await screen.findByText('Thành viên mới')).toBeInTheDocument();
    expect(screen.queryByText('Giá vé giảm')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }));
    expect(await screen.findByText('Bạn đã đọc hết rồi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thông báo' })).toBeInTheDocument();
  });
});

describe('account menu', () => {
  it('leads to the profile from the name at the top', async () => {
    const user = renderAt('/app');
    await user.click(await screen.findByRole('button', { name: 'Tài khoản' }));
    const menu = await screen.findByRole('menu');
    // The bell beside the menu already has these.
    expect(within(menu).queryByRole('menuitem', { name: 'Thông báo' })).not.toBeInTheDocument();
    await user.click(
      within(menu).getByRole('menuitem', { name: /^Hồ sơ của tôi\s*Bạn Đồng Hành/ }),
    );
    await waitFor(() => expect(window.location.pathname).toBe('/app/profile'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('switches language and light or dark without closing', async () => {
    const user = renderAt('/app');
    await user.click(await screen.findByRole('button', { name: 'Tài khoản' }));
    const look = await screen.findByRole('group', { name: 'Giao diện' });
    await user.click(within(look).getByRole('menuitemradio', { name: 'Giao diện tối' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(within(look).getByRole('menuitemradio', { name: 'Giao diện tối' })).toBeChecked();
    await user.click(within(look).getByRole('menuitemradio', { name: 'Giao diện sáng' }));
    expect(document.documentElement.dataset.theme).toBe('light');

    await user.click(screen.getByRole('menuitemradio', { name: 'English' }));
    expect(await screen.findByRole('menuitem', { name: 'Log out' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Language' })).toBeInTheDocument();
    // Left and right go along the switch.
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('menuitemradio', { name: 'Tiếng Việt' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('menuitem', { name: 'Đăng xuất' })).toBeInTheDocument();
  });
});

describe('profile and settings', () => {
  it('shows the profile with trip counts and filters trips', async () => {
    const user = renderAt('/app/profile');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bạn Đồng Hành' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Email đã xác minh')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Đã đi' }));
    const past = await screen.findByRole('list', { name: 'Đã đi' });
    expect(within(past).getByText(MOCK_TRIPS[2]?.name ?? '')).toBeInTheDocument();
    expect(within(past).queryByText(MOCK_TRIPS[0]?.name ?? '')).not.toBeInTheDocument();
  });

  it('renames the account and saves notification choices', async () => {
    const user = renderAt('/app/settings');
    const name = await screen.findByLabelText('Họ và tên');
    await user.clear(name);
    await user.type(name, 'Minh Thư');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect((await screen.findAllByText('Minh Thư', { selector: 'p' }))[0]).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Cài đặt' });
    await user.click(within(nav).getByRole('link', { name: 'Thông báo' }));
    await user.click(await screen.findByRole('switch', { name: 'Email' }));
    // Turning email off disables every per-topic email switch.
    expect(screen.getByRole('switch', { name: 'Giá vé · Email' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Đã lưu cài đặt thông báo.')).toBeInTheDocument();

    await user.click(within(nav).getByRole('link', { name: 'Giao diện' }));
    await user.click(await screen.findByRole('radio', { name: 'Tối' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByRole('radio', { name: 'Tối' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: 'Sáng' }));
  });

  it('changes the password, then asks to log in again', async () => {
    const user = renderAt('/app/settings?tab=security');
    await user.type(await screen.findByLabelText('Mật khẩu hiện tại'), 'sai-mat-khau');
    await user.type(screen.getByLabelText('Mật khẩu mới'), 'mat-khau-moi-123');
    await user.type(screen.getByLabelText('Nhập lại mật khẩu mới'), 'mat-khau-moi-123');
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    expect(await screen.findByText('Mật khẩu hiện tại chưa đúng.')).toBeInTheDocument();

    const current = screen.getByLabelText('Mật khẩu hiện tại');
    await user.clear(current);
    await user.type(current, MOCK_LOGIN.password);
    await user.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get('auth')).toBe('login'),
    );
  });
});
