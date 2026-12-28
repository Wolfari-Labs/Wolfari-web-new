import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from './trips-repository.mock';

function renderAt(url: string, trips = createMockTripsRepository()) {
  window.history.pushState({}, '', url);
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

const [first, second] = MOCK_TRIPS;

describe('trip workspace shell', () => {
  it('keeps a route to page two when the first 20 archived trips do not match', async () => {
    const trips = createMockTripsRepository();
    const list = vi.spyOn(trips, 'list').mockImplementation(async (options) => {
      if (options?.lifecycle !== 'ARCHIVED') return { items: [], nextCursor: null };
      const archived = {
        ...first!,
        lifecycle: 'ARCHIVED' as const,
        archived_at: '2026-12-01T00:00:00Z',
      };
      if (options.cursor)
        return { items: [{ ...archived, id: 'archive-21', name: 'Vân Đồn' }], nextCursor: null };
      return {
        items: Array.from({ length: 20 }, (_, index) => ({
          ...archived,
          id: 'archive-' + index,
          name: 'Chuyến ' + index,
        })),
        nextCursor: 'next',
      };
    });
    const user = renderAt('/app', trips);
    await user.type(await screen.findByRole('searchbox', { name: 'Tìm chuyến đi' }), 'van don');
    expect(screen.queryByText(/Không có chuyến đi phù hợp/)).toBeNull();
    expect(list.mock.calls.filter(([opts]) => opts?.cursor)).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Xem thêm' }));
    expect(await screen.findByRole('link', { name: 'Vân Đồn' })).toBeInTheDocument();
    expect(list.mock.calls.filter(([opts]) => opts?.cursor === 'next')).toHaveLength(1);
  });

  it('asks for a choice when another member renamed the trip while settings were open', async () => {
    const trips = createMockTripsRepository();
    const user = renderAt('/app/trips/' + first!.id + '/itinerary', trips);
    await user.click(await screen.findByRole('button', { name: 'Thêm tuỳ chọn cho chuyến đi' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cài đặt chuyến đi' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Cài đặt chuyến đi' }));
    const name = dialog.getByLabelText('Tên chuyến đi');
    await user.clear(name);
    await user.type(name, 'Mùa hạ');
    await trips.update(await trips.get(first!.id), { name: 'Mùa xuân', budgetAmount: '18000000' });
    const update = vi.spyOn(trips, 'update');
    await user.click(dialog.getByRole('button', { name: 'Lưu' }));
    const review = await dialog.findByRole('button', { name: 'Xem lại thay đổi' });
    expect(review).toBeDisabled();
    expect(dialog.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    await user.click(dialog.getByRole('radio', { name: /Bản của tôi · Mùa hạ/ }));
    await user.click(review);
    expect(name).toHaveValue('Mùa hạ');
    expect(dialog.getByLabelText('Ngân sách dự kiến (VND)')).toHaveValue('18.000.000');
    await user.click(dialog.getByRole('button', { name: 'Lưu' }));
    await screen.findByRole('heading', { level: 1, name: 'Mùa hạ' });
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Mùa xuân' }), {
      name: 'Mùa hạ',
    });
    expect((await trips.get(first!.id)).budget_amount).toBe('18000000');
  });

  it('shows one header, grouped sections with to-do counts, and collapses the sidebar', async () => {
    localStorage.setItem('wolfari.workspace.collapsed', '0');
    const user = renderAt(`/app/trips/${first?.id}/itinerary`);
    expect(await screen.findByRole('heading', { level: 1, name: first?.name })).toBeInTheDocument();
    // The app header (with its main menu) steps aside inside a trip.
    expect(screen.queryByRole('navigation', { name: 'Menu chính' })).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Mọi thứ trong chuyến đi' });
    expect(within(nav).getByRole('list', { name: 'Lên kế hoạch' })).toBeInTheDocument();
    expect(within(nav).getByRole('list', { name: 'Cùng nhau' })).toBeInTheDocument();
    // Holder of trip 1: a transfer to confirm and an expense to approve.
    expect(
      await within(nav).findByRole('link', { name: /Quỹ chung.*2 việc cần bạn xử lý/ }),
    ).toBeInTheDocument();
    // Owner: two invitations still pending.
    expect(
      await within(nav).findByRole('link', { name: /Thành viên.*2 việc cần bạn xử lý/ }),
    ).toBeInTheDocument();

    // Back to the trip list from the trip's name, on phones too, where the logo is out of sight.
    const header = screen.getByRole('banner');
    await user.click(within(header).getByRole('button', { name: /Chuyển sang chuyến khác/ }));
    expect(await screen.findByRole('menuitem', { name: 'Tất cả chuyến đi' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    // The Owner changes the trip's dates (and so its days) straight from the dates beside its name.
    await user.click(within(header).getByRole('button', { name: /Đổi ngày đi/ }));
    expect(await screen.findByRole('dialog', { name: 'Cài đặt chuyến đi' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    // They stay there on the overview, whose photo only says how long is left.
    await user.click(within(nav).getByRole('link', { name: 'Tổng quan' }));
    await screen.findByRole('region', { name: 'Cần xử lý' });
    expect(within(header).getByRole('button', { name: /Đổi ngày đi/ })).toBeInTheDocument();

    // The sidebar folds from its own toggle, next to the logo.
    await user.click(within(nav).getByRole('button', { name: 'Thu gọn' }));
    expect(within(nav).getByRole('button', { name: 'Mở rộng' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(localStorage.getItem('wolfari.workspace.collapsed')).toBe('1');
    // Labels stay available to screen readers when collapsed.
    expect(within(nav).getByRole('link', { name: /Hành lý/ })).toBeInTheDocument();
  });

  it('reveals the current section within a short sidebar without moving the page', async () => {
    localStorage.setItem('wolfari.workspace.collapsed', '0');
    const user = renderAt(`/app/trips/${first!.id}/crew`);
    const nav = await screen.findByRole('navigation', { name: 'Mọi thứ trong chuyến đi' });
    await screen.findByRole('heading', { level: 1 });
    const crew = within(nav).getByRole('link', { name: /Thành viên/ });
    const links = Array.from(nav.children).find((child) => child.contains(crew))!;
    Object.defineProperties(links, {
      clientHeight: { value: 250 },
      scrollHeight: { value: 500 },
    });
    vi.spyOn(links, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 72, 250));
    vi.spyOn(crew, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(0, 390 - links.scrollTop, 72, 44),
    );
    await user.click(within(nav).getByRole('button', { name: 'Thu gọn' }));
    expect(links.scrollTop).toBe(84);
    expect(nav.scrollTop).toBe(0);
    const packing = within(nav).getByRole('link', { name: /Hành lý/ });
    vi.spyOn(packing, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 50, 72, 44));
    await user.click(packing);
    await waitFor(() => expect(links.scrollTop).toBe(34));
    expect(nav.scrollTop).toBe(0);
  });

  it('switches to another trip on the same section', async () => {
    const user = renderAt(`/app/trips/${first?.id}/packing`);
    // The name itself opens the list of trips.
    await user.click(
      await screen.findByRole('button', {
        name: new RegExp(`^${first?.name}.*Chuyển sang chuyến khác$`),
      }),
    );
    await user.click(await screen.findByRole('menuitem', { name: second?.name }));
    await waitFor(() => expect(window.location.pathname).toBe(`/app/trips/${second?.id}/packing`));
    expect(
      await screen.findByRole('heading', { level: 1, name: second?.name }),
    ).toBeInTheDocument();
  });

  it('updates the trip name and formatted budget from trip settings', async () => {
    const trips = createMockTripsRepository();
    const user = renderAt(`/app/trips/${first?.id}/itinerary`, trips);
    await user.click(await screen.findByRole('button', { name: 'Thêm tuỳ chọn cho chuyến đi' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cài đặt chuyến đi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cài đặt chuyến đi' });
    const name = within(dialog).getByLabelText('Tên chuyến đi');
    await user.clear(name);
    await user.type(name, 'Đà Nẵng mùa đông');
    const budget = within(dialog).getByLabelText('Ngân sách dự kiến (VND)');
    expect(budget).toHaveValue('15.000.000');
    await user.clear(budget);
    await user.type(budget, '25000000abc');
    expect(budget).toHaveValue('25.000.000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Đà Nẵng mùa đông' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Cài đặt chuyến đi' })).not.toBeInTheDocument();
    expect((await trips.get(first!.id)).budget_amount).toBe('25000000');
  });

  it('lists the crew and invites by email from trip settings', async () => {
    const user = renderAt(`/app/trips/${first?.id}/itinerary`);
    await user.click(await screen.findByRole('button', { name: 'Thêm tuỳ chọn cho chuyến đi' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cài đặt chuyến đi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cài đặt chuyến đi' });
    await user.click(within(dialog).getByRole('tab', { name: 'Thành viên' }));
    expect(await within(dialog).findByText('Chủ chuyến')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('radio', { name: 'Một người' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tạo link mời' }));
    expect(await within(dialog).findByText('K4PX-R2VD')).toBeVisible();
    expect(within(dialog).getByRole('status')).toHaveTextContent('Một người');
    const email = within(dialog).getByLabelText('Mời qua email');
    await user.type(email, 'sai-email');
    await user.click(within(dialog).getByRole('button', { name: 'Gửi lời mời' }));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();
    await user.clear(email);
    await user.type(email, 'minh@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Gửi lời mời' }));
    expect(
      (await screen.findAllByText('Đã gửi lời mời tới minh@example.com.'))[0],
    ).toBeInTheDocument();
    expect(email).toHaveValue('');
  });
});
