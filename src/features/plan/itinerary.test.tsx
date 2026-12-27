import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { DressCode } from './plan-repository';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockPlanRepository } from './plan-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockDresscodeRepository } from '@/features/dresscode/dresscode-repository.mock';
import type { DresscodeRepository, Proposal, Workflow } from '@/features/dresscode/dresscode-types';
import { openActivity } from '@/test/itinerary';
import { tripDates, zonedInstant } from './itinerary-model';

const trip = MOCK_TRIPS[0]!;

function renderItinerary(
  search = '',
  plan = createMockPlanRepository(),
  dresscode?: DresscodeRepository,
) {
  window.history.pushState({}, '', `/app/trips/${trip.id}/itinerary${search}`);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips: createMockTripsRepository(),
        plan,
        ...(dresscode ? { dresscode } : {}),
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

describe('itinerary model', () => {
  it('lists every trip day and turns wall-clock times into instants in the trip zone', () => {
    expect(tripDates(trip)).toEqual(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']);
    expect(zonedInstant('2026-12-20', '07:30', 'Asia/Ho_Chi_Minh')).toBe(
      '2026-12-20T00:30:00.000Z',
    );
  });
});

describe('itinerary page', () => {
  it('warns about active decisions and polls on this activity even if the legacy list is empty', async () => {
    const plan = createMockPlanRepository();
    const dresscode = createMockDresscodeRepository(createMockTripsRepository(), plan);
    const current = await plan.get(trip.id);
    const target = current.activities[0]!;
    const state = await dresscode.get(trip.id);
    expect(current.dress_codes).toEqual([]);
    const specific: Proposal = {
      id: 'active',
      target_id: target.id,
      scope_key: 'ACTIVITY:' + target.id,
      scope_type: 'ACTIVITY',
      title: 'Trang phục kiểm tra',
      selection_mode: 'ALL',
      activity_ids: [],
      required_attributes: ['GARMENT'],
      questions: [],
      rounds: [],
      ready_results: {},
      version: 1,
      status: 'CONFIRMED',
    };
    const workflow: Workflow = {
      ...state,
      proposals: [
        specific,
        { ...specific, id: 'poll', title: 'Bình chọn mới', status: 'VOTING' },
        { ...specific, id: 'inactive', title: 'Lựa chọn cũ' },
        { ...specific, id: 'cancelled', status: 'CANCELLED', title: 'Đã huỷ' },
        {
          ...specific,
          id: 'other',
          status: 'DRAFT',
          target_id: current.activities[1]!.id,
          title: 'Hoạt động khác',
        },
        { ...specific, id: 'day', scope_type: 'DAY', status: 'VOTING', title: 'Cả ngày' },
        { ...specific, id: 'trip', scope_type: 'TRIP', status: 'VOTING', title: 'Cả chuyến' },
      ],
      decisions: [
        {
          id: 'd1',
          proposal_id: specific.id,
          scope_key: specific.scope_key,
          scope_version: 1,
          active: true,
          origins: { GARMENT: 'DIRECT' },
          values: { GARMENT: { mode: 'REQUIRED', name: 'Áo đồng đội' } },
        },
      ],
    };
    let resolveWorkflow!: (data: Workflow) => void;
    vi.spyOn(dresscode, 'get').mockReturnValue(
      new Promise<Workflow>((resolve) => {
        resolveWorkflow = resolve;
      }),
    );
    const user = renderItinerary('', plan, dresscode);
    await openActivity(user, target.title);
    await user.click(screen.getByRole('button', { name: 'Xoá ' + target.title }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Xoá hoạt động' });
    expect(confirm).toBeDisabled();
    resolveWorkflow(workflow);
    await within(dialog).findByText(/Trang phục kiểm tra/);
    expect(confirm).toBeEnabled();
    expect(dialog).toHaveTextContent('Bình chọn mới');
    expect(dialog).not.toHaveTextContent(/Lựa chọn cũ|Đã huỷ|Hoạt động khác|Cả ngày|Cả chuyến/);
  });

  it('explains that outfit details were unavailable when the typed read failed', async () => {
    const plan = createMockPlanRepository();
    const dresscode = createMockDresscodeRepository(createMockTripsRepository(), plan);
    vi.spyOn(dresscode, 'get').mockRejectedValue(new Error('offline'));
    const user = renderItinerary('', plan, dresscode);
    await openActivity(user, 'Ăn sáng mì Quảng gần chợ');
    await user.click(screen.getByRole('button', { name: 'Xoá Ăn sáng mì Quảng gần chợ' }));
    const dialog = await screen.findByRole('alertdialog');
    await within(dialog).findByText(/Chưa kiểm tra được trang phục/);
    expect(within(dialog).getByRole('button', { name: 'Xoá hoạt động' })).toBeEnabled();
  });

  it('shows only dependent outfits, cancels safely and sends at most one confirmed delete', async () => {
    const plan = createMockPlanRepository();
    const current = await plan.get(trip.id);
    const target = current.activities[0]!;
    const remove = vi.spyOn(plan, 'deleteActivity');
    const read = plan.get.bind(plan);
    const dress_codes = [
      { scope_type: 'ACTIVITY', activity_id: target.id, label: 'Đồng phục của nhóm' },
      { scope_type: 'ACTIVITY', activity_id: current.activities[1]!.id, label: 'Đồ đi biển' },
      { scope_type: 'DAY', activity_id: null, label: 'Màu của ngày' },
    ] as DressCode[];
    vi.spyOn(plan, 'get').mockImplementation(async (id) => ({ ...(await read(id)), dress_codes }));
    const user = renderItinerary('', plan);
    await openActivity(user, target.title);
    const open = screen.getByRole('button', { name: 'Xoá ' + target.title });
    await user.click(open);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Đồng phục của nhóm');
    expect(dialog).toHaveTextContent('07:30');
    expect(dialog).toHaveTextContent('Chợ Hàn');
    expect(dialog).not.toHaveTextContent('Đồ đi biển');
    expect(dialog).not.toHaveTextContent('Màu của ngày');
    await user.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    expect(remove).not.toHaveBeenCalled();
    await user.click(open);
    await user.dblClick(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Xoá hoạt động' }),
    );
    expect(remove).toHaveBeenCalledExactlyOnceWith(trip.id, current.plan_version, target.id);
  });

  it('reports a concurrent change instead of deleting an activity whose confirmation is stale', async () => {
    const plan = createMockPlanRepository();
    const user = renderItinerary('', plan);
    const current = await plan.get(trip.id);
    const target = current.activities[0]!;
    await openActivity(user, target.title);
    await user.click(screen.getByRole('button', { name: 'Xoá ' + target.title }));
    const dialog = await screen.findByRole('alertdialog');
    await plan.updateActivity(trip.id, current.plan_version, target.id, { title: 'Nội dung mới' });
    await user.click(within(dialog).getByRole('button', { name: 'Xoá hoạt động' }));
    await screen.findByText('Lịch trình vừa được người khác thay đổi');
    expect((await plan.get(trip.id)).activities.find((item) => item.id === target.id)?.title).toBe(
      'Nội dung mới',
    );
  });

  it('shows the route in order with legs, and adds a destination from search', async () => {
    const user = renderItinerary('?view=route');
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    const stops = within(route).getAllByRole('listitem');
    expect(stops).toHaveLength(6);
    expect(stops[0]).toHaveTextContent('Chợ Hàn');
    expect(stops[0]).toHaveTextContent('1 hoạt động');
    // Driving legs between consecutive stops.
    expect(await within(stops[1]!).findByText(/km$/)).toBeInTheDocument();

    // Suggestions appear while typing; no search button.
    await user.type(screen.getByRole('combobox', { name: 'Tìm điểm đến' }), 'hang mua');
    expect(screen.queryByRole('button', { name: 'Tìm' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: 'Thêm Hang Múa vào lộ trình' }));
    expect(await within(route).findByText('Hang Múa')).toBeInTheDocument();
    expect(within(route).getAllByRole('listitem')).toHaveLength(7);
  });

  it('schedules a place without days straight from the route list', async () => {
    const user = renderItinerary('?view=route');
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    await user.type(screen.getByRole('combobox', { name: 'Tìm điểm đến' }), 'hang mua');
    await user.click(await screen.findByRole('option', { name: 'Thêm Hang Múa vào lộ trình' }));
    // A new place has no day yet: "Xếp ngày" offers the trip's days.
    await user.click(await within(route).findByRole('button', { name: 'Xếp Hang Múa vào ngày' }));
    await user.click(await screen.findByRole('menuitem', { name: /^Ngày 2/ }));

    // The day view opens on that day, with its form open and the place already picked.
    const form = await screen.findByRole('form', { name: 'Thêm hoạt động cho ngày 2026-12-21' });
    expect(await screen.findByRole('heading', { name: 'Thứ Hai, 21/12' })).toBeInTheDocument();
    const place = within(form).getByRole('combobox', { name: 'Ở đâu?' });
    expect((place as HTMLSelectElement).selectedOptions[0]).toHaveTextContent('Hang Múa');
    await user.type(within(form).getByRole('textbox'), 'Leo Hang Múa');
    await user.click(within(form).getByRole('button', { name: 'Lưu hoạt động' }));
    expect(await screen.findByText('Leo Hang Múa')).toBeInTheDocument();
  });

  it('reorders the route: drag handles for editors, and move up or down from the menu', async () => {
    const user = renderItinerary('?view=route');
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    const names = () =>
      within(route)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('.font-bold')?.textContent);
    const [first, second] = names();
    expect(within(route).getByRole('button', { name: `Kéo để đổi thứ tự ${first}` })).toBeEnabled();

    await user.click(within(route).getByRole('button', { name: `Tuỳ chọn cho ${first}` }));
    // The first stop cannot move further up.
    expect(screen.queryByRole('menuitem', { name: 'Đưa lên trên' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Đưa xuống dưới' }));
    expect(
      await screen.findByText(`Đã chuyển ${first} tới vị trí 2/6 trong lộ trình.`),
    ).toBeInTheDocument();
    expect(names().slice(0, 2)).toEqual([second, first]);
  });

  it('plans a day: adds, completes and deletes an activity', async () => {
    const user = renderItinerary();
    // Without a day in the address, a trip that is not running opens on its first day.
    expect(await screen.findByRole('heading', { name: 'Chủ Nhật, 20/12' })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Hoạt động trong ngày' });
    expect(within(list).getByText('Ăn sáng mì Quảng gần chợ')).toBeInTheDocument();
    // Editors can drag an activity by its handle, to another time or onto another day.
    expect(
      within(list).getByRole('button', {
        name: 'Kéo để đổi giờ hoặc đổi ngày: Ăn sáng mì Quảng gần chợ',
      }),
    ).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Thêm hoạt động' }));
    await user.type(screen.getByRole('textbox', { name: 'Cả nhóm làm gì?' }), 'Cà phê muối');
    await user.click(screen.getByRole('button', { name: 'Lưu hoạt động' }));
    const row = await openActivity(user, 'Cà phê muối');
    expect(within(row).getByText('Lúc rảnh')).toBeInTheDocument();

    await user.click(within(row).getByRole('checkbox', { name: 'Đánh dấu xong: Cà phê muối' }));
    expect(
      await within(row).findByRole('checkbox', {
        name: 'Đánh dấu xong: Cà phê muối',
        checked: true,
      }),
    ).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: 'Xoá Cà phê muối' }));
    const dialog = await screen.findByRole('alertdialog', { name: /Xoá hoạt động “Cà phê muối”/ });
    expect(dialog).toHaveTextContent('2026-12-20');
    await user.keyboard('{Escape}');
    expect(within(list).getByText('Cà phê muối')).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'Xoá Cà phê muối' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Xoá hoạt động' }),
    );
    await expect.poll(() => within(list).queryByText('Cà phê muối')).toBeNull();
  });

  it('moves between one day, the whole trip and the list of places, and keeps it in the address', async () => {
    const user = renderItinerary();
    const days = await screen.findByRole('group', { name: 'Chọn ngày' });
    await user.click(within(days).getByRole('button', { name: 'Thứ Ba, 22/12' }));
    expect(await screen.findByRole('heading', { name: 'Thứ Ba, 22/12' })).toBeInTheDocument();
    expect(window.location.search).toBe('?day=2026-12-22');
    expect(within(days).getByRole('button', { name: 'Thứ Ba, 22/12' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Cả chuyến' }));
    expect(await screen.findByRole('heading', { name: 'Cả chuyến' })).toBeInTheDocument();
    const monday = screen.getByRole('listitem', { name: 'Thứ Hai, 21/12' });
    expect(within(monday).getByText('Tắm biển sớm')).toBeInTheDocument();
    // Any day can take a new activity from here.
    await user.click(screen.getByRole('button', { name: 'Thêm hoạt động' }));
    await user.type(screen.getByRole('textbox', { name: 'Cả nhóm làm gì?' }), 'Mua mắm nêm');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ngày nào?' }), '2026-12-21');
    await user.click(screen.getByRole('button', { name: 'Lưu hoạt động' }));
    expect(await within(monday).findByText('Mua mắm nêm')).toBeInTheDocument();
    // An activity opens in its own day.
    await user.click(within(monday).getByText('Tắm biển sớm'));
    expect(await screen.findByRole('heading', { name: 'Thứ Hai, 21/12' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Sửa Tắm biển sớm' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn lịch trình' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Danh sách các nơi' }));
    expect(
      await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' }),
    ).toBeInTheDocument();
    expect(window.location.search).toContain('view=route');
  });
});
