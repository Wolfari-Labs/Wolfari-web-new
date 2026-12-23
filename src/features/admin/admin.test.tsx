import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as ConfigModule from '@/lib/config';
import { App } from '@/app/app';
import { ApiError } from '@/lib/api/client';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository, MOCK_USER } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockAdminRepository } from './admin-repository.mock';
import { createApiAdminRepository, type AdminRepository } from './admin-repository';

// The real-API build with the console switched on.
vi.mock('@/lib/config', async (importOriginal) => {
  const actual = await importOriginal<typeof ConfigModule>();
  return {
    ...actual,
    config: { ...actual.config, features: { ...actual.config.features, admin: true } },
  };
});

const LONG = { timeout: 15_000 };
const REASON = 'Nhiều người báo cáo lừa đảo';

function open(
  path: string,
  admin: AdminRepository = createMockAdminRepository(),
  role: 'USER' | 'ADMIN' = 'ADMIN',
) {
  window.history.pushState({}, '', path);
  const trips = createMockTripsRepository();
  const auth = createMockAuthRepository();
  render(
    <App
      repositories={{
        auth: { ...auth, restore: async () => ({ ...MOCK_USER, system_role: role }) },
        trips,
        plan: createMockPlanRepository(),
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(trips),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
        admin,
      }}
    />,
  );
  return userEvent.setup();
}
afterEach(() => vi.unstubAllGlobals());

describe('admin API repository', () => {
  it('sends the reason in the body, and the shown version only where the server needs it', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ data: { items: [], next_cursor: null } })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const admin = createApiAdminRepository();
    const user = { id: 'id-1', version: 4 };
    await admin.users({ q: 'gia bảo', status: 'LOCKED' }, 'next');
    await admin.act({ user, action: 'lock', reason: REASON });
    await admin.act({ user, action: 'revoke-sessions', reason: REASON });
    const calls = fetchMock.mock.calls.map(([url, init]) => [String(url), init?.body]);
    expect(calls).toEqual([
      ['/api/v1/admin/users?q=gia+b%E1%BA%A3o&status=LOCKED&cursor=next', undefined],
      ['/api/v1/admin/users/id-1/lock', JSON.stringify({ reason: REASON, expected_version: 4 })],
      ['/api/v1/admin/users/id-1/revoke-sessions', JSON.stringify({ reason: REASON })],
    ]);
  });
});

describe('admin console', () => {
  it('AD-02 shows an ordinary account nothing and asks the server for nothing', async () => {
    const admin = createMockAdminRepository();
    const users = vi.spyOn(admin, 'users');
    open('/admin/users', admin, 'USER');
    expect(
      await screen.findByRole('heading', { name: 'Không tìm thấy trang này' }, LONG),
    ).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Mục quản trị' })).not.toBeInTheDocument();
    expect(users).not.toHaveBeenCalled();
  });

  it('AD-16 shows a service that is down or unchecked without hiding the rest', async () => {
    const user = open('/admin');
    expect(await screen.findByText('Không phản hồi', undefined, LONG)).toBeVisible();
    expect(screen.getByText('Chưa kiểm tra được')).toBeVisible();
    await user.click(screen.getByRole('link', { name: /Đang khoá\s*1/ }));
    expect(await screen.findByRole('link', { name: 'Trịnh Quốc Việt' }, LONG)).toBeVisible();
    expect(window.location.search).toBe('?status=LOCKED');
    expect(screen.queryByRole('link', { name: 'Đỗ Gia Bảo' })).not.toBeInTheDocument();
  });

  it('finds an account, locks it with a reason by keyboard and records it', async () => {
    const user = open('/admin/users');
    const table = await screen.findByRole('table', { name: 'Người dùng' }, LONG);
    expect(within(table).getAllByRole('row')).toHaveLength(21);
    await user.click(screen.getByRole('button', { name: 'Tải thêm' }));
    expect(await screen.findByText('Đang hiện 30 dòng')).toBeVisible();
    await user.type(screen.getByRole('searchbox'), 'gia bao');
    await waitFor(() => expect(window.location.search).toBe('?q=gia+bao'));
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    await user.click(screen.getByRole('link', { name: 'Đỗ Gia Bảo' }));

    const lock = await screen.findByRole('button', { name: 'Khoá tài khoản' }, LONG);
    lock.focus();
    await user.keyboard('{Enter}');
    let dialog = await screen.findByRole('dialog', { name: 'Khoá tài khoản Đỗ Gia Bảo?' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(lock).toHaveFocus();

    await user.keyboard('{Enter}');
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Vai trò trưởng nhóm, người giữ quỹ/)).toBeVisible();
    expect(await within(dialog).findByText('Đang làm trưởng nhóm 2 chuyến đang mở.')).toBeVisible();
    expect(within(dialog).getByText('Đang giữ 1 quỹ chưa đóng.')).toBeVisible();
    const reason = within(dialog).getByRole('textbox', { name: 'Lý do' });
    await user.type(reason, 'ngắn');
    await user.click(within(dialog).getByRole('button', { name: 'Khoá tài khoản' }));
    expect(reason).toHaveAccessibleDescription(/Nhập lý do từ 10 đến 500 ký tự/);
    await user.clear(reason);
    await user.type(reason, REASON);
    await user.click(within(dialog).getByRole('button', { name: 'Khoá tài khoản' }));
    expect(await screen.findByText('Đã khoá tài khoản Đỗ Gia Bảo.')).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Mở khoá' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Đăng xuất mọi thiết bị' })).toBeNull();
    const history = await screen.findByRole('table', { name: 'Nhật ký' });
    expect(within(history).getByText(REASON)).toBeVisible();
  });

  it('AD-07 closes on a conflict and shows the account as it is now', async () => {
    const admin = createMockAdminRepository();
    const [target] = (await admin.users({ q: 'ngoclan' })).items;
    const user = open(`/admin/users/${target!.id}`, admin);
    await user.click(await screen.findByRole('button', { name: 'Khoá tài khoản' }, LONG));
    await admin.act({ user: target!, action: 'lock', reason: 'Người khác khoá trước' });
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), REASON);
    await user.click(within(dialog).getByRole('button', { name: 'Khoá tài khoản' }));
    expect(await screen.findByText(/Tài khoản vừa được thay đổi/)).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Mở khoá' })).toBeVisible();
    expect(dialog).not.toBeInTheDocument();
  });

  it('AD-06 offers no action on an administrator; other failures keep the typed reason', async () => {
    const admin = createMockAdminRepository();
    const [operator] = (await admin.users({ q: 'ops@' })).items;
    const user = open(`/admin/users/${operator!.id}`, admin);
    expect(await screen.findByText(/chỉ thay đổi được bằng lệnh/, undefined, LONG)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Khoá tài khoản' })).not.toBeInTheDocument();

    vi.spyOn(admin, 'act').mockRejectedValue(
      new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE' }),
    );
    await user.click(screen.getByRole('link', { name: 'Danh sách người dùng' }));
    await user.click(await screen.findByRole('link', { name: 'Hoàng Mai Chi' }, LONG));
    await user.click(await screen.findByRole('button', { name: 'Đăng xuất mọi thiết bị' }, LONG));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), REASON);
    await user.click(within(dialog).getByRole('button', { name: 'Đăng xuất mọi thiết bị' }));
    expect(await within(dialog).findByRole('alert')).toBeVisible();
    expect(within(dialog).getByRole('textbox')).toHaveValue(REASON);
  });

  it('AD-09 says a count could not be read instead of showing zero', async () => {
    const admin = createMockAdminRepository();
    vi.spyOn(admin, 'impact').mockResolvedValue({ owned_trips: 0, held_funds: null });
    const [target] = (await admin.users({ q: 'maichi' })).items;
    const user = open(`/admin/users/${target!.id}`, admin);
    await user.click(await screen.findByRole('button', { name: 'Khoá tài khoản' }, LONG));
    expect(await screen.findByText('Không lấy được số quỹ họ giữ.')).toBeVisible();
    expect(screen.getByText('Đang làm trưởng nhóm 0 chuyến đang mở.')).toBeVisible();
  });

  it('AD-10/11 opens trip data only after a reason, hides it again and lists the view', async () => {
    const admin = createMockAdminRepository();
    const supportView = vi.spyOn(admin, 'supportView');
    const user = open('/admin/trips', admin);
    await user.type(await screen.findByRole('searchbox', undefined, LONG), 'da lat');
    await waitFor(() => expect(window.location.search).toBe('?q=da+lat'));
    await user.click(await screen.findByRole('link', { name: 'Đà Lạt cuối năm' }));

    const button = await screen.findByRole('button', { name: 'Xem quỹ' }, LONG);
    expect(screen.queryByText(/1\.500\.000/)).not.toBeInTheDocument();
    await user.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Xem quỹ' });
    await user.click(within(dialog).getByRole('button', { name: 'Mở dữ liệu' }));
    expect(supportView).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole('textbox'), REASON);
    await user.click(within(dialog).getByRole('button', { name: 'Mở dữ liệu' }));
    expect(await screen.findByRole('heading', { name: 'Xem hỗ trợ: Quỹ' })).toBeVisible();
    expect(screen.getByText('VCB ••••4556')).toBeVisible();
    expect(screen.getAllByText(/1\.500\.000/).length).toBeGreaterThan(0);
    expect(supportView).toHaveBeenCalledTimes(1);
    expect(window.location.href).not.toContain('reason');
    await user.click(screen.getByRole('button', { name: 'Ẩn dữ liệu' }));
    expect(screen.queryByText('VCB ••••4556')).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Nhật ký' }));
    await user.selectOptions(
      await screen.findByLabelText('Loại nhật ký', undefined, LONG),
      'finance',
    );
    expect(await screen.findByText(REASON)).toBeVisible();
    expect(screen.queryByLabelText('Thao tác')).not.toBeInTheDocument();
  });

  it('keeps the typed reason when a support view fails and offers no fund view without a fund', async () => {
    const admin = createMockAdminRepository();
    const { items } = await admin.trips({});
    const user = open(`/admin/trips/${items[1]!.id}`, admin);
    expect(await screen.findByText('Không lấy được', undefined, LONG)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Xem quỹ' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), REASON);
    await user.click(within(dialog).getByRole('button', { name: 'Mở dữ liệu' }));
    expect(await within(dialog).findByRole('alert')).toBeVisible();
    expect(within(dialog).getByRole('textbox')).toHaveValue(REASON);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('link', { name: 'Danh sách chuyến đi' }));
    await user.click(await screen.findByRole('link', { name: 'Huế – Hội An' }, LONG));
    expect(await screen.findByText('Chưa có quỹ', undefined, LONG)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Xem quỹ' })).not.toBeInTheDocument();
  });

  it('AD-17 prints hostile text as text and keeps log filters in the URL', async () => {
    const admin = createMockAdminRepository();
    const [target] = (await admin.users({ q: 'ngoclan' })).items;
    const hostile = '<img src=x onerror=alert(1)>';
    await admin.act({ user: target!, action: 'revoke-sessions', reason: hostile });
    const user = open('/admin/audit', admin);
    expect(await screen.findByText(hostile, undefined, LONG)).toBeVisible();
    expect(document.querySelector('img[src="x"]')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Thao tác'), 'USER_LOCKED');
    await waitFor(() => expect(screen.queryByText(hostile)).not.toBeInTheDocument());
    expect(window.location.search).toBe('?action=USER_LOCKED');
    expect(screen.getByRole('link', { name: 'Trịnh Quốc Việt' })).toBeVisible();
  });
});
