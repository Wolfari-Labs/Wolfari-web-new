import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockPlanRepository } from './plan-repository.mock';
import type { PlanRepository } from './plan-repository';
import * as routeOrder from './route-order-model';

const trip = MOCK_TRIPS[0]!; // Đà Nẵng – Hội An, 20–23 Dec 2026

function renderAt(
  path: string,
  plan: PlanRepository = createMockPlanRepository(),
  trips = createMockTripsRepository(),
) {
  window.history.pushState({}, '', `/app/trips/${trip.id}/${path}`);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan,
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(trips),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

/** The same plan, seen by a member who may not edit it. */
function readOnly(plan: PlanRepository): PlanRepository {
  return {
    ...plan,
    async get(tripId, signal) {
      const current = await plan.get(tripId, signal);
      return { ...current, permissions: { ...current.permissions, can_edit: false } };
    },
  };
}

const rowTitles = (day: HTMLElement) =>
  within(day)
    .getAllByRole('checkbox', { name: /^Đánh dấu xong: / })
    .map((box) => box.getAttribute('aria-label')?.replace('Đánh dấu xong: ', ''));

describe('editing activities', () => {
  it('lets the traveller choose the beach activity and stores the duration as a pair of instants', async () => {
    const plan = createMockPlanRepository();
    const location = (await plan.get(trip.id)).selected_locations.find(
      (place) => place.name === 'Biển Mỹ Khê',
    )!;
    const user = renderAt('itinerary?view=days', plan);
    const day = await screen.findByRole('listitem', { name: /20 tháng 12/i });
    await user.click(within(day).getByRole('button', { name: 'Thêm hoạt động' }));
    const form = within(day).getByRole('form', { name: /Thêm hoạt động cho ngày/ });
    await user.type(within(form).getByLabelText('Tên hoạt động'), 'Ra biển');
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Địa điểm' }), location.id);
    expect(within(form).getByRole('combobox', { name: 'Loại hoạt động' })).toHaveValue('OTHER');
    expect(within(form).getByRole('button', { name: 'Chụp ảnh' })).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Tắm biển' }));
    const duration = within(form).getByRole('spinbutton', { name: 'Thời lượng (phút)' });
    expect(duration).toBeDisabled();
    fireEvent.change(within(form).getByLabelText('Giờ bắt đầu (không bắt buộc)'), {
      target: { value: '15:00' },
    });
    await user.clear(duration);
    expect(within(form).getByRole('button', { name: 'Thêm' })).toBeDisabled();
    await user.type(duration, '90');
    await user.click(within(form).getByRole('button', { name: 'Thêm' }));
    await user.click(await within(day).findByRole('button', { name: 'Sửa Ra biển' }));
    const created = async () =>
      (await plan.get(trip.id)).activities.find((item) => item.title === 'Ra biển')!;
    expect(await created()).toMatchObject({
      activity_type: 'SWIMMING',
      selected_location_id: location.id,
      starts_at: '2026-12-20T08:00:00.000Z',
      ends_at: '2026-12-20T09:30:00.000Z',
    });
    const edit = within(day).getByRole('form', { name: 'Sửa hoạt động Ra biển' });
    await user.click(within(edit).getByRole('button', { name: 'Dạo biển' }));
    const minutes = within(edit).getByRole('spinbutton', { name: 'Thời lượng (phút)' });
    expect(minutes).toHaveValue(90);
    await user.clear(minutes);
    await user.type(minutes, '30');
    expect(within(edit).getByLabelText('Kết thúc')).toHaveValue('15:30');
    await user.click(within(edit).getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(async () =>
      expect(await created()).toMatchObject({
        activity_type: 'WALKING',
        ends_at: '2026-12-20T08:30:00.000Z',
      }),
    );
  });

  it.each([false, true])(
    'preserves a draft after a conflict and resolves shared fields explicitly (same field: %s)',
    async (same) => {
      const plan = createMockPlanRepository();
      const user = renderAt('itinerary?view=days', plan);
      const day = await screen.findByRole('listitem', { name: /23 tháng 12/i });
      const current = await plan.get(trip.id);
      const activity = current.activities.find((item) => item.title === 'Mua quà và ra sân bay')!;
      await user.click(within(day).getByRole('button', { name: 'Sửa ' + activity.title }));
      const title = within(day).getByLabelText('Tên hoạt động');
      await user.clear(title);
      await user.type(title, 'Mua trà');
      await plan.updateActivity(trip.id, current.plan_version, activity.id, {
        description: 'Ghi chú mới',
        ...(same ? { title: 'Mua bánh' } : {}),
      });
      const change = vi.spyOn(plan, 'updateActivity');
      await user.click(within(day).getByRole('button', { name: 'Lưu thay đổi' }));
      const notice = await screen.findByRole('alertdialog');
      await user.click(within(notice).getByRole('button', { name: 'Xem bản mới nhất' }));
      const review = await within(day).findByRole('button', { name: 'Xem lại thay đổi' });
      expect(change).toHaveBeenCalledTimes(1);
      expect(within(day).getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
      if (same) {
        expect(review).toBeDisabled();
        await user.click(within(day).getByRole('radio', { name: /Bản của tôi · Mua trà/ }));
      } else expect(within(day).queryByRole('radio')).toBeNull();
      await user.click(review);
      expect(within(day).getByLabelText('Tên hoạt động')).toHaveValue('Mua trà');
      expect(within(day).getByDisplayValue('Ghi chú mới')).toBeInTheDocument();
      await user.click(within(day).getByRole('button', { name: 'Lưu thay đổi' }));
      await within(day).findByText('Mua trà');
      expect(change).toHaveBeenLastCalledWith(trip.id, current.plan_version + 1, activity.id, {
        title: 'Mua trà',
      });
      expect(
        (await plan.get(trip.id)).activities.find((item) => item.id === activity.id),
      ).toMatchObject({ title: 'Mua trà', description: 'Ghi chú mới' });
    },
  );

  it('disables the 14:00 → 08:00 no-op and explains how to change it', async () => {
    const plan = createMockPlanRepository();
    const current = await plan.get(trip.id);
    const [late, early] = current.activities;
    const activities = [
      {
        ...late!,
        title: 'Buổi chiều',
        starts_at: '2026-12-20T14:00:00+07:00',
        ends_at: '2026-12-20T15:00:00+07:00',
      },
      {
        ...early!,
        title: 'Buổi sáng',
        starts_at: '2026-12-20T08:00:00+07:00',
        ends_at: '2026-12-20T09:00:00+07:00',
      },
    ];
    const write = vi.spyOn(plan, 'reorderActivities');
    const user = renderAt('itinerary?view=days', {
      ...plan,
      get: async () => ({ ...current, activities }),
    });
    const down = await screen.findByRole('button', { name: 'Đưa Buổi sáng xuống dưới' });
    expect(down).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Đưa Buổi chiều lên trên' })).toBeDisabled();
    expect(screen.getByText(/Giờ bắt đầu đang quyết định/)).toBeInTheDocument();
    await user.click(down);
    expect(write).not.toHaveBeenCalled();
  });

  it('renames, times and moves an activity to another day', async () => {
    const user = renderAt('itinerary?view=days');
    const lastDay = await screen.findByRole('listitem', { name: /23 tháng 12/i });
    await user.click(within(lastDay).getByRole('button', { name: 'Sửa Mua quà và ra sân bay' }));
    const form = within(lastDay).getByRole('form', { name: 'Sửa hoạt động Mua quà và ra sân bay' });
    await user.clear(within(form).getByLabelText('Tên hoạt động'));
    await user.type(within(form).getByLabelText('Tên hoạt động'), 'Mua quà chợ Hàn');
    await user.selectOptions(within(form).getByLabelText('Ngày'), '2026-12-22');
    fireEvent.change(within(form).getByLabelText('Bắt đầu'), { target: { value: '16:00' } });
    await user.click(within(form).getByRole('button', { name: 'Lưu thay đổi' }));

    const thirdDay = screen.getByRole('listitem', { name: /22 tháng 12/i });
    expect(await within(thirdDay).findByText('Mua quà chợ Hàn')).toBeInTheDocument();
    expect(rowTitles(thirdDay)).toEqual([
      'Thúng chai rừng dừa',
      'Mua quà chợ Hàn',
      'Thả hoa đăng sông Hoài',
    ]);
    expect(within(thirdDay).getByText('16:00')).toBeInTheDocument();
    expect(within(lastDay).queryByText('Mua quà chợ Hàn')).not.toBeInTheDocument();
  });

  it('reorders with the keyboard and keeps focus on the moved activity', async () => {
    const user = renderAt('itinerary?view=days');
    const day = await screen.findByRole('listitem', { name: /23 tháng 12/i });
    await user.click(within(day).getByRole('button', { name: 'Thêm hoạt động' }));
    await user.type(within(day).getByRole('textbox', { name: 'Tên hoạt động' }), 'Cà phê sáng');
    await user.click(within(day).getByRole('button', { name: 'Thêm' }));
    await within(day).findByText('Cà phê sáng');
    expect(rowTitles(day)).toEqual(['Mua quà và ra sân bay', 'Cà phê sáng']);

    within(day).getByRole('button', { name: 'Đưa Cà phê sáng lên trên' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(rowTitles(day)).toEqual(['Cà phê sáng', 'Mua quà và ra sân bay']));
    expect(
      await screen.findByText('Đã chuyển Cà phê sáng tới vị trí 1/2 trong ngày.'),
    ).toBeInTheDocument();
    // At the top it cannot go further up, so focus moves to its other arrow.
    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName('Đưa Cà phê sáng xuống dưới'),
    );
  });

  it('asks before a move that clears a time, then saves it', async () => {
    const user = renderAt('itinerary?view=days');
    const day = await screen.findByRole('listitem', { name: /22 tháng 12/i });
    await user.click(
      within(day).getByRole('button', { name: 'Đưa Thả hoa đăng sông Hoài lên trên' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Đổi thứ tự sẽ bỏ giờ' });
    expect(within(dialog).getByText('Thúng chai rừng dừa')).toBeInTheDocument();
    expect(within(dialog).getByText('09:00')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Vẫn đổi thứ tự' }));

    await waitFor(() =>
      expect(rowTitles(day)).toEqual(['Thả hoa đăng sông Hoài', 'Thúng chai rừng dừa']),
    );
    const moved = within(day).getByText('Thúng chai rừng dừa').closest('li') as HTMLElement;
    expect(within(moved).getByText('Cả ngày')).toBeInTheDocument();
  });

  it('explains when someone else saved first, and shows their change', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt('itinerary?view=days', plan);
    const day = await screen.findByRole('listitem', { name: /23 tháng 12/i });
    // Another member saves a change the screen has not seen yet.
    const current = await plan.get(trip.id);
    await plan.createActivity(trip.id, current.plan_version, {
      title: 'Ghé tiệm bánh',
      activityType: 'OTHER',
      scheduledDate: '2026-12-23',
      startsAt: null,
      endsAt: null,
      selectedLocationId: null,
      position: current.activities.length,
    });

    await user.click(within(day).getByRole('button', { name: 'Sửa Mua quà và ra sân bay' }));
    await user.type(within(day).getByLabelText('Tên hoạt động'), ' sớm');
    await user.click(within(day).getByRole('button', { name: 'Lưu thay đổi' }));

    const notice = await screen.findByRole('alertdialog');
    expect(notice).toHaveTextContent('Lịch trình vừa được người khác thay đổi');
    expect(await within(day).findByText('Ghé tiệm bánh')).toBeInTheDocument();
    await user.click(within(notice).getByRole('button', { name: 'Xem bản mới nhất' }));
    expect(screen.queryByText('Lịch trình vừa được người khác thay đổi')).not.toBeInTheDocument();
  });

  it('shows no editing controls to members who cannot edit the plan', async () => {
    renderAt('itinerary?view=days', readOnly(createMockPlanRepository()));
    const day = await screen.findByRole('listitem', { name: /21 tháng 12/i });
    expect(within(day).getByText('Tắm biển sớm')).toBeInTheDocument();
    expect(within(day).queryByRole('button', { name: /^Sửa / })).not.toBeInTheDocument();
    expect(within(day).queryByRole('button', { name: /^Đưa / })).not.toBeInTheDocument();
    expect(within(day).queryByRole('button', { name: /Gợi ý thứ tự/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đặt ghim' })).not.toBeInTheDocument();
  });
});

describe('route suggestions', () => {
  it('reloads the activities that linked to a place between the initial read and removal', async () => {
    const plan = createMockPlanRepository();
    const initial = await plan.get(trip.id);
    const pin = await plan.createPin(trip.id, initial.plan_version, {
      name: 'Ghim mới',
      latitude: '16.003',
      longitude: '108.00',
      address: null,
    });
    const user = renderAt('itinerary', plan);
    const options = await screen.findByRole('button', { name: 'Tuỳ chọn cho Ghim mới' });
    const current = await plan.get(trip.id);
    await plan.createActivity(trip.id, current.plan_version, {
      title: 'Hoạt động vừa liên kết',
      activityType: 'OTHER',
      scheduledDate: '2026-12-20',
      startsAt: null,
      endsAt: null,
      selectedLocationId: pin.id,
      position: current.activities.length,
    });
    await user.click(options);
    await user.click(await screen.findByRole('menuitem', { name: 'Bỏ khỏi lộ trình' }));
    const first = await screen.findByRole('alertdialog');
    await user.click(within(first).getByRole('button', { name: 'Xem bản mới nhất' }));
    const message = await screen.findByRole('dialog', { name: /Chưa thể bỏ Ghim mới/ });
    expect(message).toHaveTextContent('Hoạt động vừa liên kết');
    expect((await plan.get(trip.id)).selected_locations.some((place) => place.id === pin.id)).toBe(
      true,
    );
  });

  it('reuses all seven 8-stop suggestions while editing, and recomputes only the changed day', async () => {
    const tries = vi.spyOn(routeOrder, 'suggestDayOrder');
    try {
      const trips = createMockTripsRepository();
      const plan = createMockPlanRepository();
      const current = await plan.get(trip.id);
      const longer = { ...trip, end_at: '2026-12-27T00:00:00+07:00' };
      vi.spyOn(trips, 'get').mockResolvedValue(longer);
      const activities = Array.from({ length: 56 }, (_, position) => ({
        ...current.activities[0]!,
        position,
        id: 'visit-' + position,
        title: 'Lượt ghé ' + position,
        starts_at: null,
        ends_at: null,
        scheduled_date: '2026-12-' + (20 + Math.floor(position / 8)),
        selected_location_id: current.selected_locations[position % 6]!.id,
      }));
      const repo: PlanRepository = {
        ...plan,
        get: async () => ({ ...current, activities: [...activities] }),
        async updateActivity(_trip, _version, id, change) {
          const index = activities.findIndex((item) => item.id === id);
          activities[index] = {
            ...activities[index]!,
            selected_location_id: change.selectedLocationId!,
          };
          return activities[index]!;
        },
      };
      const user = renderAt('itinerary?view=days', repo, trips);
      const day = await screen.findByRole('listitem', { name: /20 tháng 12/i });
      const initial = tries.mock.calls.length;
      expect(initial).toBeGreaterThanOrEqual(7);
      await user.click(within(day).getByRole('button', { name: 'Sửa Lượt ghé 0' }));
      const form = within(day).getByRole('form', { name: 'Sửa hoạt động Lượt ghé 0' });
      await user.selectOptions(
        within(form).getByLabelText('Địa điểm'),
        current.selected_locations[1]!.id,
      );
      expect(tries.mock.calls.length).toBe(initial);
      await user.click(within(form).getByRole('button', { name: 'Lưu thay đổi' }));
      await waitFor(() => expect(tries.mock.calls.length).toBeGreaterThan(initial));
      expect(
        new Set(tries.mock.calls.slice(initial).map(([list]) => list[0]?.scheduled_date)),
      ).toEqual(new Set(['2026-12-20']));
    } finally {
      tries.mockRestore();
    }
  }, 30000);

  it('keeps reordering hidden on an older server and lists every activity using a place before any delete', async () => {
    const plan = createMockPlanRepository();
    const current = await plan.get(trip.id);
    const remove = vi.spyOn(plan, 'removeLocation');
    const user = renderAt('itinerary', {
      ...plan,
      get: async () => ({
        ...current,
        capabilities: { ...current.capabilities, locations_reorder: false },
      }),
    });
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    expect(within(route).queryByRole('button', { name: /Kéo để đổi thứ tự/ })).toBeNull();
    await user.click(within(route).getByRole('button', { name: 'Tuỳ chọn cho Biển Mỹ Khê' }));
    expect(screen.queryByRole('menuitem', { name: 'Đưa lên trên' })).toBeNull();
    await user.click(await screen.findByRole('menuitem', { name: 'Bỏ khỏi lộ trình' }));
    const dialog = await screen.findByRole('dialog', { name: /Chưa thể bỏ Biển Mỹ Khê/ });
    expect(dialog).toHaveTextContent('Tắm biển sớm');
    expect(dialog).toHaveTextContent('Ăn trưa hải sản');
    expect(remove).not.toHaveBeenCalled();
  });

  it('offers a shorter order for a day and applies it with the real reorder', async () => {
    const user = renderAt('itinerary?view=days');
    const day = await screen.findByRole('listitem', { name: /21 tháng 12/i });
    // Only the day that goes back and forth gets an offer.
    expect(screen.getAllByRole('button', { name: /Gợi ý thứ tự đi ngắn hơn/ })).toHaveLength(1);
    await user.click(within(day).getByRole('button', { name: /Gợi ý thứ tự đi ngắn hơn khoảng/ }));

    const panel = within(day).getByRole('region', { name: 'Gợi ý thứ tự cho ngày 2' });
    expect(
      within(panel)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      '1Tắm biển sớmBiển Mỹ Khê',
      '2Ăn trưa hải sảnBiển Mỹ Khê',
      '3Ăn sáng trên đỉnh Bà NàBà Nà Hills',
      '4Cáp treo lên Bà NàBà Nà Hills',
    ]);
    expect(within(panel).getByRole('note')).toHaveTextContent(
      'Áp dụng sẽ bỏ giờ của 2 hoạt động: Ăn sáng trên đỉnh Bà Nà (08:20), Cáp treo lên Bà Nà (13:00)',
    );
    // Real routes for both orders, by the chosen way of travelling.
    expect(await within(panel).findByText('Theo tuyến đường (Ô tô):')).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Dùng thứ tự này' }));
    await waitFor(() =>
      expect(rowTitles(day)).toEqual([
        'Tắm biển sớm',
        'Ăn trưa hải sản',
        'Ăn sáng trên đỉnh Bà Nà',
        'Cáp treo lên Bà Nà',
      ]),
    );
    expect(within(day).queryByRole('region', { name: /Gợi ý thứ tự/ })).not.toBeInTheDocument();
  });
});

describe('pins and travel modes', () => {
  it('adds a pin by coordinates, edits it and removes it', async () => {
    const user = renderAt('itinerary');
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    await user.click(screen.getByRole('button', { name: 'Nhập toạ độ' }));
    let dialog = await screen.findByRole('dialog', { name: 'Thêm ghim' });
    await user.click(within(dialog).getByRole('button', { name: 'Thêm ghim' }));
    expect(within(dialog).getByText('Vui lòng nhập tên địa điểm.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Tên địa điểm'), 'Khách sạn Sông Hàn');
    await user.click(within(dialog).getByLabelText('Vĩ độ'));
    await user.paste('16.0717, 108.2264');
    expect(within(dialog).getByLabelText('Kinh độ')).toHaveValue('108.2264');
    await user.click(within(dialog).getByRole('button', { name: 'Thêm ghim' }));
    expect(await within(route).findByText('Khách sạn Sông Hàn')).toBeInTheDocument();
    expect(within(route).getAllByRole('listitem')).toHaveLength(7);

    await user.click(
      within(route).getByRole('button', { name: 'Tuỳ chọn cho Khách sạn Sông Hàn' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Sửa địa điểm' }));
    dialog = await screen.findByRole('dialog', { name: 'Sửa địa điểm' });
    expect(within(dialog).getByLabelText('Vĩ độ')).toHaveValue('16.0717');
    await user.clear(within(dialog).getByLabelText('Tên địa điểm'));
    await user.type(within(dialog).getByLabelText('Tên địa điểm'), 'Khách sạn của nhóm');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(route).findByText('Khách sạn của nhóm')).toBeInTheDocument();

    await user.click(
      within(route).getByRole('button', { name: 'Tuỳ chọn cho Khách sạn của nhóm' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Bỏ khỏi lộ trình' }));
    await waitFor(() => expect(within(route).queryByText('Khách sạn của nhóm')).toBeNull());
  });

  it('switches route legs between car, walking and cycling, with the route credits', async () => {
    const user = renderAt('itinerary');
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    const modes = screen.getByRole('radiogroup', { name: 'Cách di chuyển' });
    expect(within(modes).getByRole('radio', { name: 'Ô tô' })).toBeChecked();
    const second = within(route).getAllByRole('listitem')[1]!;
    expect(await within(second).findByText(/km$/)).toBeInTheDocument();
    expect(within(second).getByText('Ô tô')).toBeInTheDocument();
    expect(screen.getAllByText(/thời gian đi ô tô là ước tính/i).length).toBeGreaterThan(0);

    await user.click(within(modes).getByRole('radio', { name: 'Đi bộ' }));
    expect(within(modes).getByRole('radio', { name: 'Đi bộ' })).toBeChecked();
    expect(await within(second).findByText('Đi bộ')).toBeInTheDocument();
    expect(localStorage.getItem('wolfari.itinerary.mode')).toBe('WALKING');
    expect(
      screen.getAllByRole('link', { name: 'OpenStreetMap (dữ liệu mô phỏng)' })[0],
    ).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');

    // Arrow keys move between the choices.
    await user.keyboard('{ArrowRight}');
    expect(within(modes).getByRole('radio', { name: 'Xe đạp' })).toBeChecked();
    expect(within(modes).getByRole('radio', { name: 'Xe đạp' })).toHaveFocus();
  });
});
