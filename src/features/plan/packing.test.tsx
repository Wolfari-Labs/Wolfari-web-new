import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockPlanRepository } from './plan-repository.mock';
import { deadlineInstant, deadlineLocal } from './itinerary-model';
import { eveningBefore, listIcon, packingRows, parseItem } from './packing-model';

function renderPacking(
  tripIndex = 0,
  plan = createMockPlanRepository(),
  trips = createMockTripsRepository(),
) {
  window.history.pushState({}, '', `/app/trips/${MOCK_TRIPS[tripIndex]?.id ?? ''}/packing`);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan,
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

describe('packing model', () => {
  it('groups only matching items carried by different people, in first-seen order', async () => {
    const plan = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const base = { ...plan.packing_items[0]!, assigned_member_id: 'a' };
    const duplicate = { ...base, id: 'duplicate' };
    const other = { ...base, id: 'other', assigned_member_id: 'b' };
    const different = [
      { ...base, id: 'unassigned', assigned_member_id: null },
      { ...other, id: 'quantity', quantity: '9' },
      { ...other, id: 'note', note: 'Cho bé' },
      { ...other, id: 'due', due_at: '2026-12-19T13:00:00Z' },
      { ...other, id: 'unit', unit: 'bộ' },
      { ...other, id: 'category', category: 'Dự phòng' },
    ];
    expect(packingRows([base, ...different, duplicate, other])).toEqual([
      [base, other],
      ...different.map((item) => [item]),
      [duplicate],
    ]);
  });

  it('uses the trip calendar for the evening before, rejecting skipped local hours', () => {
    const zone = 'Asia/Ho_Chi_Minh';
    const before = eveningBefore('2026-12-19T17:30:00Z', zone);
    expect(before).toBe('2026-12-19T20:00');
    expect(deadlineInstant(before, zone)).toBe('2026-12-19T13:00:00.000Z');
    expect(deadlineLocal('2026-12-19T13:00:00Z', zone)).toBe(before);
    expect(deadlineInstant('2026-03-29T01:30', 'Europe/London')).toBeUndefined();
    expect(deadlineInstant('', zone)).toBeNull();
  });

  it('reads a quantity typed before or after the item name', () => {
    expect(parseItem('3x Áo thun')).toEqual({ name: 'Áo thun', quantity: '3' });
    expect(parseItem('Áo thun ×2')).toEqual({ name: 'Áo thun', quantity: '2' });
    expect(parseItem('  Kem chống nắng ')).toEqual({ name: 'Kem chống nắng', quantity: '1' });
  });

  it('guesses a list icon from whole words only', () => {
    expect(listIcon('Quần áo')).toBe('👕');
    expect(listIcon('Giấy tờ & tiền')).toBe('🪪');
    // "nhan" contains "an" but is not the word "ăn".
    expect(listIcon('Đồ cá nhân')).toBe('🎒');
  });
});

describe('packing page', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows the carriers on one row and keeps their packing status independent', async () => {
    const trip = MOCK_TRIPS[0]!;
    const plan = createMockPlanRepository();
    const trips = createMockTripsRepository();
    const user = renderPacking(0, plan, trips);
    const rows = async (name: string) =>
      (await plan.get(trip.id)).packing_items.filter((item) => item.name === name);
    await user.click(await screen.findByRole('button', { name: 'Tuỳ chọn cho Áo khoác mỏng' }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: /Bảo An/ }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /Bạn Đồng Hành/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Giao cho 2 người' }));
    await waitFor(async () => expect(await rows('Áo khoác mỏng')).toHaveLength(2));
    expect(new Set((await rows('Áo khoác mỏng')).map((item) => item.assigned_member_id)).size).toBe(
      2,
    );
    const an = await screen.findByRole('checkbox', { name: /Đã xếp: Áo khoác mỏng · Bảo An/ });
    const coat = within(screen.getByText('Áo khoác mỏng').closest('li')!);
    expect(coat.getAllByRole('button', { name: /Tuỳ chọn cho Áo khoác mỏng/ })).toHaveLength(2);
    expect(coat.getAllByRole('checkbox')).toHaveLength(2);
    await user.click(an);
    expect(await coat.findByText('1/2')).toBeInTheDocument();
    expect(an).toBeChecked();
    expect(coat.getByRole('checkbox', { name: /Bạn Đồng Hành/ })).not.toBeChecked();
    await waitFor(async () =>
      expect(
        (await rows('Áo khoác mỏng')).filter((item) => item.status === 'COMPLETED'),
      ).toHaveLength(1),
    );
    await user.click(screen.getByRole('button', { name: 'Chọn người mang món mới trong Quần áo' }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Chọn tất cả' }));
    await user.click(screen.getByRole('menuitem', { name: 'Giao cho 4 người' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Thêm món vào Quần áo' }),
      'Khăn lạnh{Enter}',
    );
    await waitFor(async () => expect(await rows('Khăn lạnh')).toHaveLength(4));
    const towel = within((await screen.findByText('Khăn lạnh')).closest('li')!);
    expect(towel.getAllByRole('button', { name: /Tuỳ chọn cho Khăn lạnh/ })).toHaveLength(4);
    await user.click(screen.getByRole('tab', { name: /Của tôi/ }));
    expect(screen.getByRole('checkbox', { name: 'Đã xếp: Áo khoác mỏng' })).not.toBeChecked();
  }, 25000);

  it('keeps both avatars visible when only my own checkbox is enabled', async () => {
    const trip = MOCK_TRIPS[0]!;
    const trips = createMockTripsRepository();
    const plan = createMockPlanRepository();
    const data = await plan.get(trip.id);
    const other = (await trips.members(trip.id)).find(
      (member) => member.display_name === 'Bảo An',
    )!;
    const mine = data.packing_items.find((item) => item.name === 'Đồ bơi')!;
    vi.spyOn(plan, 'get').mockResolvedValue({
      ...data,
      permissions: { ...data.permissions, can_edit: false },
      packing_items: [
        { ...mine, can_change_completion: true },
        { ...mine, id: 'other', assigned_member_id: other.id, can_change_completion: false },
      ],
    });
    renderPacking(0, plan, trips);
    const row = within((await screen.findByText('Đồ bơi')).closest('li')!);
    expect(await row.findByTitle('Bảo An')).toBeInTheDocument();
    expect(row.getByTitle('Bạn Đồng Hành')).toBeInTheDocument();
    expect(row.getByRole('checkbox', { name: /Bảo An/ })).toBeDisabled();
    expect(row.getByRole('checkbox', { name: /Bạn Đồng Hành/ })).toBeEnabled();
    expect(row.queryByRole('button', { name: /Tuỳ chọn/ })).toBeNull();
  });

  it('assigns new items and templates to my membership in the personal tab', async () => {
    const trip = MOCK_TRIPS[0]!;
    const plan = createMockPlanRepository();
    const user = renderPacking(0, plan);
    await user.click(await screen.findByRole('tab', { name: /Của tôi/ }));
    await user.type(
      screen.getByRole('textbox', { name: 'Thêm món vào Quần áo' }),
      'Khăn choàng{Enter}',
    );
    expect(await screen.findByText('Khăn choàng')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thêm mẫu Đi biển' }));
    expect(await screen.findByRole('region', { name: 'Đi biển' })).toBeInTheDocument();
    const created = (await plan.get(trip.id)).packing_items.filter(
      (item) => item.name === 'Khăn choàng' || item.category === 'Đi biển',
    );
    expect(created).toHaveLength(7);
    expect(created.every((item) => item.assigned_member_id === trip.current_membership.id)).toBe(
      true,
    );
  });

  it('limits filtered moves to visible items and only packs the full list after opting in', async () => {
    const trip = MOCK_TRIPS[0]!;
    const plan = createMockPlanRepository();
    const user = renderPacking(0, plan);
    const search = await screen.findByRole('searchbox', { name: 'Tìm món đồ…' });
    await user.type(search, 'thun');
    const options = () => screen.getByRole('button', { name: 'Tuỳ chọn cho danh sách Quần áo' });
    await user.click(options());
    expect(
      screen.getByRole('menuitemradio', { name: 'Áp dụng cho 1 món đang hiện' }),
    ).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('menuitem', { name: 'Chuyển 1 món sang danh sách khác' }));
    const name = screen.getByRole('textbox', { name: 'Tên danh sách đích' });
    await user.type(name, 'Quần áo dự phòng{Enter}');
    await screen.findByRole('region', { name: 'Quần áo dự phòng' });
    const clothes = async () =>
      (await plan.get(trip.id)).packing_items.filter((item) => item.category === 'Quần áo');
    expect(await clothes()).toHaveLength(3);
    await user.clear(search);
    await user.type(search, 'khoác');
    await user.click(options());
    await user.click(screen.getByRole('menuitemradio', { name: 'Toàn bộ 3 món' }));
    await user.click(screen.getByRole('menuitem', { name: 'Đánh dấu đã xếp 2 món' }));
    await waitFor(async () =>
      expect((await clothes()).every((item) => item.status === 'COMPLETED')).toBe(true),
    );
  });

  it('confirms the exact visible count before deleting and retains hidden items', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const trip = MOCK_TRIPS[0]!;
    const plan = createMockPlanRepository();
    const user = renderPacking(0, plan);
    await user.type(await screen.findByRole('searchbox', { name: 'Tìm món đồ…' }), 'đồ bơi');
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn cho danh sách Quần áo' }));
    await user.click(screen.getByRole('menuitem', { name: 'Xoá 1 món đang hiện' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Xoá 1 món đang hiện'));
    await waitFor(() => expect(screen.queryByText('Đồ bơi')).not.toBeInTheDocument());
    const remaining = (await plan.get(trip.id)).packing_items.filter(
      (item) => item.category === 'Quần áo',
    );
    expect(remaining).toHaveLength(3);
    expect(remaining.some((item) => item.name === 'Áo khoác mỏng')).toBe(true);
  });

  it('creates a deadline, schedules a reminder for that item, changes and clears the deadline', async () => {
    vi.setSystemTime(new Date('2026-12-18T03:00:00Z'));
    const trip = MOCK_TRIPS[0]!;
    const plan = createMockPlanRepository();
    const trips = createMockTripsRepository();
    const create = vi.spyOn(trips, 'createReminder');
    const user = renderPacking(0, plan, trips);
    const item = async () =>
      (await plan.get(trip.id)).packing_items.find((row) => row.name === 'Kính bơi')!;
    const input = await screen.findByRole('textbox', { name: 'Thêm món vào Quần áo' });
    await user.click(screen.getByRole('button', { name: 'Đặt hạn cho món mới trong Quần áo' }));
    await user.click(screen.getByRole('button', { name: 'Tối trước ngày đi' }));
    expect(screen.getByLabelText('Hạn chuẩn bị')).toHaveValue('2026-12-19T20:00');
    await user.type(input, 'Kính bơi{Enter}');
    const remind = { name: 'Tạo nhắc việc cho Kính bơi' };
    await user.click(await screen.findByRole('button', remind));
    const current = await item();
    expect(current.due_at).toBe('2026-12-19T13:00:00.000Z');
    await user.click(await screen.findByRole('radio', { name: 'Trước 15 phút' }));
    await user.click(screen.getByRole('button', { name: 'Đặt lời nhắc' }));
    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(create.mock.calls[0]?.[1]).toMatchObject({
      sourceType: 'PACKING',
      sourceId: current.id,
      sourceAt: current.due_at,
      remindAt: '2026-12-19T12:45:00.000Z',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const edit = { name: 'Hạn chuẩn bị cho Kính bơi' };
    await user.click(screen.getByRole('button', edit));
    fireEvent.change(screen.getByLabelText('Hạn chuẩn bị'), {
      target: { value: '2026-12-20T08:30' },
    });
    await user.click(screen.getByRole('button', { name: 'Lưu hạn chuẩn bị' }));
    await waitFor(async () => expect((await item()).due_at).toBe('2026-12-20T01:30:00.000Z'));
    await user.click(await screen.findByRole('button', edit));
    await user.click(screen.getByRole('button', { name: 'Bỏ hạn' }));
    await user.click(screen.getByRole('button', { name: 'Lưu hạn chuẩn bị' }));
    await waitFor(() => expect(screen.queryByRole('button', remind)).not.toBeInTheDocument());
    expect((await item()).due_at).toBeNull();
  });

  it('offers quick reminders only for pending items with a future deadline', async () => {
    vi.setSystemTime(new Date('2026-12-18T03:00:00Z'));
    const plan = createMockPlanRepository();
    const trip = MOCK_TRIPS[0]!;
    const data = await plan.get(trip.id);
    const item = data.packing_items.find((row) => row.name === 'Đồ bơi')!;
    const other = data.packing_items.find((row) => row.name === 'Áo khoác mỏng')!;
    const next = await plan.updatePacking(trip.id, data.plan_version, item.id, {
      dueAt: '2026-12-19T13:00:00.000Z',
    });
    await plan.updatePacking(trip.id, next, other.id, { dueAt: '2026-12-17T13:00:00.000Z' });
    const user = renderPacking(0, plan);
    const remind = { name: 'Tạo nhắc việc cho Đồ bơi' };
    expect(await screen.findByRole('button', remind)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo nhắc việc cho Áo khoác mỏng' })).toBeNull();
    const packed = screen.getByRole('checkbox', { name: 'Đã xếp: Đồ bơi' });
    await user.click(packed);
    await waitFor(() => expect(packed).toBeChecked());
    expect(screen.queryByRole('button', remind)).toBeNull();
  });

  it('respects an explicit item-level completion denial even for an editor', async () => {
    const plan = createMockPlanRepository();
    const get = plan.get;
    vi.spyOn(plan, 'get').mockImplementation(async (...args) => {
      const data = await get(...args);
      return {
        ...data,
        packing_items: data.packing_items.map((item) => ({
          ...item,
          can_change_completion: false,
        })),
      };
    });
    renderPacking(0, plan);
    expect(await screen.findByRole('checkbox', { name: 'Đã xếp: Đồ bơi' })).toBeDisabled();
  });
  it('packs, takes an item, adds items and templates, searches and filters to mine', async () => {
    const user = renderPacking();
    const summary = await screen.findByRole('complementary', { name: 'Tổng quan hành lý' });
    expect(within(summary).getByText('4/11')).toBeInTheDocument();
    expect(within(summary).getByText(/3 món chưa có ai mang\./)).toBeInTheDocument();
    expect(screen.getByText('4 danh sách, 11 món')).toBeInTheDocument();

    const clothes = screen.getByRole('region', { name: 'Quần áo' });
    expect(within(clothes).getByText('Đã xếp 2/4')).toBeInTheDocument();
    await user.click(within(clothes).getByRole('checkbox', { name: 'Đã xếp: Đồ bơi' }));
    expect(await within(clothes).findByText('Đã xếp 3/4')).toBeInTheDocument();
    expect(within(summary).getByText('5/11')).toBeInTheDocument();

    // One tap takes an unassigned item; the button then goes away.
    await user.click(within(clothes).getByRole('button', { name: 'Tôi sẽ mang Áo khoác mỏng' }));
    expect(await within(summary).findByText(/2 món chưa có ai mang\./)).toBeInTheDocument();
    expect(
      within(clothes).queryByRole('button', { name: 'Tôi sẽ mang Áo khoác mỏng' }),
    ).not.toBeInTheDocument();

    await user.type(
      within(clothes).getByRole('textbox', { name: 'Thêm món vào Quần áo' }),
      '3x Nón{Enter}',
    );
    expect(await within(clothes).findByText('Nón')).toBeInTheDocument();
    expect(within(clothes).getByText('3x')).toBeInTheDocument();

    await user.click(within(summary).getByRole('button', { name: 'Thêm mẫu Đi biển' }));
    const beach = await screen.findByRole('region', { name: 'Đi biển' });
    expect(within(beach).getByText('Đã xếp 0/6')).toBeInTheDocument();
    expect(within(summary).getByRole('button', { name: 'Thêm mẫu Đi biển' })).toBeDisabled();

    await user.type(screen.getByRole('searchbox', { name: 'Tìm món đồ…' }), 'kem chong');
    expect(screen.queryByRole('region', { name: 'Quần áo' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Vệ sinh cá nhân' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xoá tìm kiếm' }));

    await user.click(screen.getByRole('tab', { name: /Của tôi/ }));
    const mine = await screen.findByRole('region', { name: 'Quần áo' });
    expect(within(mine).getByText('Đã xếp 1/2')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Đi biển' })).not.toBeInTheDocument();
  });

  it('offers templates and a new list from the empty state', async () => {
    const user = renderPacking(2);
    expect(await screen.findByText('Chưa có danh sách hành lý nào')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thêm mẫu Leo núi' }));
    const hiking = await screen.findByRole('region', { name: 'Leo núi' });
    expect(within(hiking).getByText('Đã xếp 0/6')).toBeInTheDocument();
    expect(screen.getByText('1 danh sách, 6 món')).toBeInTheDocument();
  });
});
