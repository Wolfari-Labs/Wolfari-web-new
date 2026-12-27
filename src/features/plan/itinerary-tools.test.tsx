import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { activityStarts, activityTitles, openActivity, undoFor } from '@/test/itinerary';
import { config } from '@/lib/config';
import { dssApi, type Page } from './dss/api';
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

const heading = (name: string) => screen.findByRole('heading', { name });
const grip = (title: string) =>
  screen.getByRole('button', { name: `Kéo để đổi giờ hoặc đổi ngày: ${title}` });

describe('editing activities', () => {
  it('lets the traveller choose the beach activity and stores the duration as a pair of instants', async () => {
    const plan = createMockPlanRepository();
    const location = (await plan.get(trip.id)).selected_locations.find(
      (place) => place.name === 'Biển Mỹ Khê',
    )!;
    const user = renderAt('itinerary?day=2026-12-20', plan);
    await user.click(await screen.findByRole('button', { name: 'Thêm hoạt động' }));
    const form = screen.getByRole('form', { name: 'Thêm hoạt động cho ngày 2026-12-20' });
    await user.type(within(form).getByLabelText('Cả nhóm làm gì?'), 'Ra biển');
    // The kind of activity stays out of the way until a place at the water makes it matter.
    expect(within(form).queryByRole('combobox', { name: 'Loại hoạt động' })).toBeNull();
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Ở đâu?' }), location.id);
    expect(within(form).getByRole('combobox', { name: 'Loại hoạt động' })).toHaveValue('OTHER');
    expect(within(form).getByRole('button', { name: 'Chụp ảnh' })).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Tắm biển' }));
    const duration = within(form).getByRole('spinbutton', { name: 'Thời lượng (phút)' });
    expect(duration).toBeDisabled();
    fireEvent.change(within(form).getByLabelText('Từ'), {
      target: { value: '15:00' },
    });
    await user.clear(duration);
    expect(within(form).getByRole('button', { name: 'Lưu hoạt động' })).toBeDisabled();
    await user.type(duration, '90');
    await user.click(within(form).getByRole('button', { name: 'Lưu hoạt động' }));
    await openActivity(user, 'Ra biển');
    await user.click(screen.getByRole('button', { name: 'Sửa Ra biển' }));
    const created = async () =>
      (await plan.get(trip.id)).activities.find((item) => item.title === 'Ra biển')!;
    expect(await created()).toMatchObject({
      activity_type: 'SWIMMING',
      selected_location_id: location.id,
      starts_at: '2026-12-20T08:00:00.000Z',
      ends_at: '2026-12-20T09:30:00.000Z',
    });
    const edit = screen.getByRole('form', { name: 'Sửa hoạt động Ra biển' });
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
      const user = renderAt('itinerary?day=2026-12-23', plan);
      const current = await plan.get(trip.id);
      const activity = current.activities.find((item) => item.title === 'Mua quà và ra sân bay')!;
      await openActivity(user, activity.title);
      await user.click(screen.getByRole('button', { name: 'Sửa ' + activity.title }));
      const day = screen.getByRole('list', { name: 'Hoạt động trong ngày' });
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

  it('renames, times and moves an activity to another day', async () => {
    const user = renderAt('itinerary?day=2026-12-23');
    await openActivity(user, 'Mua quà và ra sân bay');
    await user.click(screen.getByRole('button', { name: 'Sửa Mua quà và ra sân bay' }));
    const form = screen.getByRole('form', { name: 'Sửa hoạt động Mua quà và ra sân bay' });
    await user.clear(within(form).getByLabelText('Tên hoạt động'));
    await user.type(within(form).getByLabelText('Tên hoạt động'), 'Mua quà chợ Hàn');
    await user.selectOptions(within(form).getByLabelText('Ngày'), '2026-12-22');
    fireEvent.change(within(form).getByLabelText('Bắt đầu'), { target: { value: '16:00' } });
    await user.click(within(form).getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(screen.queryByText('Mua quà chợ Hàn')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Thứ Ba, 22/12' }));
    await heading('Thứ Ba, 22/12');
    expect(activityTitles()).toEqual([
      'Thúng chai rừng dừa',
      'Mua quà chợ Hàn',
      'Thả hoa đăng sông Hoài',
    ]);
    expect(activityStarts()[1]).toBe('16:00');
  });

  it('explains when someone else saved first, and shows their change', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt('itinerary?day=2026-12-23', plan);
    await openActivity(user, 'Mua quà và ra sân bay');
    const day = screen.getByRole('list', { name: 'Hoạt động trong ngày' });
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
    const user = renderAt('itinerary?day=2026-12-21', readOnly(createMockPlanRepository()));
    const row = await openActivity(user, 'Tắm biển sớm');
    expect(within(row).getByRole('link', { name: 'Chỉ đường' })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /^(Sửa|Xoá) / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Kéo để / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm hoạt động' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm địa điểm' })).not.toBeInTheDocument();
    // They still learn that two times do not fit, without a way to change them.
    expect(await screen.findByText('2 chỗ chưa khớp giờ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xem cách sửa/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn lịch trình' }));
    expect(await screen.findByRole('menuitem', { name: 'Danh sách các nơi' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Đi theo đường ngắn hơn' })).toBeNull();
  });
});

describe('moving an activity', () => {
  it('gives it a time that fits its new place with the arrow keys, says so, and undoes it', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt('itinerary?day=2026-12-22', plan);
    await user.click(await screen.findByRole('button', { name: 'Thêm hoạt động' }));
    await user.type(screen.getByRole('textbox', { name: 'Cả nhóm làm gì?' }), 'Cà phê sáng');
    await user.click(screen.getByRole('button', { name: 'Lưu hoạt động' }));
    await screen.findByText('Cà phê sáng', { selector: '[data-face] *' });
    const before = ['Thúng chai rừng dừa', 'Thả hoa đăng sông Hoài', 'Cà phê sáng'];
    expect(activityTitles()).toEqual(before);
    expect(activityStarts()).toEqual(['09:00', '18:30', 'Lúc rảnh']);
    const find = async () =>
      (await plan.get(trip.id)).activities.find((item) => item.title === 'Cà phê sáng')!;
    const original = await find();

    // The last one cannot go further down.
    const write = vi.spyOn(plan, 'updateActivity');
    grip('Cà phê sáng').focus();
    await user.keyboard('{ArrowDown}');
    expect(write).not.toHaveBeenCalled();

    // Between two activities it starts right after the first one, which ends at 11:00.
    await user.keyboard('{ArrowUp}');
    await waitFor(() =>
      expect(activityTitles()).toEqual([
        'Thúng chai rừng dừa',
        'Cà phê sáng',
        'Thả hoa đăng sông Hoài',
      ]),
    );
    expect(activityStarts()).toEqual(['09:00', '11:00', '18:30']);
    const undo = await undoFor('Đã dời Cà phê sáng sang 11:00.');
    expect(grip('Cà phê sáng')).toHaveFocus();
    expect(write).toHaveBeenCalledTimes(1);

    await user.click(undo);
    expect(await screen.findByText('Đã đưa lịch về như cũ.')).toBeInTheDocument();
    expect(activityTitles()).toEqual(before);
    expect(await find()).toMatchObject({
      starts_at: null,
      ends_at: null,
      scheduled_date: '2026-12-22',
      position: original.position,
    });
  });

  it('only swaps two activities that have no time', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt('itinerary?day=2026-12-23', plan);
    await user.click(await screen.findByRole('button', { name: 'Thêm hoạt động' }));
    await user.type(screen.getByRole('textbox', { name: 'Cả nhóm làm gì?' }), 'Mua bánh tráng');
    await user.click(screen.getByRole('button', { name: 'Lưu hoạt động' }));
    await screen.findByText('Mua bánh tráng', { selector: '[data-face] *' });
    grip('Mua bánh tráng').focus();
    await user.keyboard('{ArrowUp}');
    await waitFor(() =>
      expect(activityTitles()).toEqual(['Mua bánh tráng', 'Mua quà và ra sân bay']),
    );
    expect(activityStarts()).toEqual(['Lúc rảnh', 'Lúc rảnh']);
    expect(await screen.findByText('Đã đổi chỗ Mua bánh tráng.')).toBeInTheDocument();
  });

  it('never clears a time: both activities keep one, and each keeps its length', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt('itinerary?day=2026-12-22', plan);
    await screen.findByText('Thả hoa đăng sông Hoài');
    grip('Thả hoa đăng sông Hoài').focus();
    await user.keyboard('{ArrowUp}');
    await waitFor(() =>
      expect(activityTitles()).toEqual(['Thả hoa đăng sông Hoài', 'Thúng chai rừng dừa']),
    );
    await undoFor(/^Đã dời Thả hoa đăng sông Hoài sang/);
    const saved = (await plan.get(trip.id)).activities.filter((item) =>
      ['Thả hoa đăng sông Hoài', 'Thúng chai rừng dừa'].includes(item.title),
    );
    expect(saved).toHaveLength(2);
    for (const item of saved)
      expect(Date.parse(item.ends_at!) - Date.parse(item.starts_at!)).toBe(2 * 3_600_000);
  });

  it('takes an activity to the next day and follows it there', async () => {
    const user = renderAt('itinerary?day=2026-12-22');
    await screen.findByText('Thả hoa đăng sông Hoài');
    grip('Thả hoa đăng sông Hoài').focus();
    await user.keyboard('{ArrowRight}');
    await heading('Thứ Tư, 23/12');
    await waitFor(() => expect(activityTitles()).toContain('Thả hoa đăng sông Hoài'));
    expect(
      await screen.findByText(/^Thả hoa đăng sông Hoài đã sang Thứ Tư, 23\/12/),
    ).toBeInTheDocument();
    await waitFor(() => expect(grip('Thả hoa đăng sông Hoài')).toHaveFocus());
    expect(window.location.search).toBe('?day=2026-12-23');
    // The last day has no day after it.
    await user.keyboard('{ArrowRight}');
    expect(window.location.search).toBe('?day=2026-12-23');
  });

  it('will not undo over a change somebody made since', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt('itinerary?day=2026-12-22', plan);
    await screen.findByText('Thả hoa đăng sông Hoài');
    grip('Thả hoa đăng sông Hoài').focus();
    await user.keyboard('{ArrowLeft}');
    const undo = await undoFor(/^Thả hoa đăng sông Hoài đã sang Thứ Hai, 21\/12/);
    const current = await plan.get(trip.id);
    const moved = current.activities.find((item) => item.title === 'Thả hoa đăng sông Hoài')!;
    await plan.updateActivity(trip.id, current.plan_version, moved.id, {
      startsAt: null,
      endsAt: null,
      scheduledDate: '2026-12-23',
    });
    await user.click(undo);
    expect(await screen.findByText('Lịch trình vừa được người khác thay đổi')).toBeInTheDocument();
    expect((await plan.get(trip.id)).activities.find((item) => item.id === moved.id)).toMatchObject(
      { scheduled_date: '2026-12-23' },
    );
  });

  it('drags an activity onto another day in the day bar', async () => {
    const plan = createMockPlanRepository();
    renderAt('itinerary?day=2026-12-21', plan);
    const face = (await screen.findByText('Ăn trưa hải sản')).closest('[data-face]')!;
    const target = screen.getByRole('button', { name: 'Chủ Nhật, 20/12' });
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(200, 0, 50, 60));
    const pointer = (clientX: number, clientY: number) => ({
      pointerId: 1,
      pointerType: 'mouse',
      clientX,
      clientY,
    });
    fireEvent.pointerDown(face, pointer(20, 400));
    fireEvent.pointerMove(window, pointer(40, 380));
    fireEvent.pointerMove(window, pointer(224, 30));
    await waitFor(() => expect(target).toHaveAttribute('data-aim'));
    fireEvent.pointerUp(window, pointer(224, 30));
    await waitFor(async () =>
      expect(
        (await plan.get(trip.id)).activities.find((item) => item.title === 'Ăn trưa hải sản')
          ?.starts_at,
      ).toMatch(/^2026-12-20/),
    );
  });
});

describe('with the travel checks of the server', () => {
  const flags = { ...config.travelDss };
  beforeEach(() => Object.assign(config.travelDss, { optimize: true, validate: true }));
  afterEach(() => {
    Object.assign(config.travelDss, flags);
    vi.restoreAllMocks();
  });
  const checked = (patch: object = {}) =>
    ({
      expires_at: new Date(Date.now() + 600_000).toISOString(),
      travel_check: 'CHECKED',
      unchecked_legs: 0,
      total_warnings: 0,
      degradation_reason: null,
      provider_evidence: [],
      ...patch,
    }) as unknown as Page;

  it('checks a move before it is saved, and puts the activity back when somebody decides not to', async () => {
    const plan = createMockPlanRepository();
    const { plan_version } = await plan.get(trip.id);
    const validate = vi.spyOn(dssApi, 'validate').mockRejectedValueOnce(new Error('offline'));
    const write = vi.spyOn(plan, 'updateActivity');
    const user = renderAt('itinerary?day=2026-12-22', plan);
    await screen.findByText('Thả hoa đăng sông Hoài');
    const before = ['Thúng chai rừng dừa', 'Thả hoa đăng sông Hoài'];
    grip('Thả hoa đăng sông Hoài').focus();
    await user.keyboard('{ArrowUp}');
    const dialog = await screen.findByRole('dialog', { name: 'Kiểm tra trước khi lưu' });
    // The new place shows while the question is open; nothing is saved yet.
    expect(activityTitles()).toEqual([...before].reverse());
    await user.click(await within(dialog).findByRole('button', { name: 'Quay lại chỉnh sửa' }));
    await waitFor(() => expect(activityTitles()).toEqual(before));
    expect(write).not.toHaveBeenCalled();

    validate.mockResolvedValue(checked({ base_plan_version: plan_version }));
    grip('Thả hoa đăng sông Hoài').focus();
    await user.keyboard('{ArrowUp}');
    await undoFor(/^Đã dời Thả hoa đăng sông Hoài sang/);
    expect(activityTitles()).toEqual([...before].reverse());
    expect(validate).toHaveBeenCalledTimes(2);
    expect(validate.mock.calls[1]?.[1]).toMatchObject({ dates: ['2026-12-22'] });
  });

  it('opens each tool from the menu and gives the focus back when it closes', async () => {
    const user = renderAt('itinerary?day=2026-12-21');
    const menu = await screen.findByRole('button', { name: 'Tuỳ chọn lịch trình' });
    await screen.findByText('Ăn trưa hải sản');
    await user.click(menu);
    expect(await screen.findByRole('menuitem', { name: 'Tối ưu lịch' })).toBeInTheDocument();
    // The server plans the order here, so the simpler suggestion stays away.
    expect(screen.queryByRole('menuitem', { name: 'Đi theo đường ngắn hơn' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Kiểm tra lịch' }));
    const panel = await screen.findByRole('region', { name: 'Kiểm tra lịch' });
    await user.click(within(panel).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('region', { name: 'Kiểm tra lịch' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tuỳ chọn lịch trình' })).toHaveFocus(),
    );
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
    const user = renderAt('itinerary?view=route', plan);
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

  it('works out an 8-stop day once while editing, and again only when that day changes', async () => {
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
      const user = renderAt('itinerary?day=2026-12-20', repo, trips);
      await openActivity(user, 'Lượt ghé 0');
      const initial = tries.mock.calls.length;
      expect(initial).toBeGreaterThan(0);
      const days = () => tries.mock.calls.map(([list]) => list[0]?.id);
      // Only the day on screen: the other six cost nothing until somebody opens them.
      expect(new Set(days())).toEqual(new Set(['visit-0']));
      await user.click(screen.getByRole('button', { name: 'Sửa Lượt ghé 0' }));
      const form = screen.getByRole('form', { name: 'Sửa hoạt động Lượt ghé 0' });
      await user.selectOptions(
        within(form).getByLabelText('Địa điểm'),
        current.selected_locations[1]!.id,
      );
      expect(tries.mock.calls.length).toBe(initial);
      await user.click(within(form).getByRole('button', { name: 'Lưu thay đổi' }));
      await waitFor(() => expect(tries.mock.calls.length).toBeGreaterThan(initial));
      expect(new Set(days())).toEqual(new Set(['visit-0']));
    } finally {
      tries.mockRestore();
    }
  }, 30000);

  it('keeps reordering hidden on an older server and lists every activity using a place before any delete', async () => {
    const plan = createMockPlanRepository();
    const current = await plan.get(trip.id);
    const remove = vi.spyOn(plan, 'removeLocation');
    const user = renderAt('itinerary?view=route', {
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
    const user = renderAt('itinerary?day=2026-12-22');
    await heading('Thứ Ba, 22/12');
    const menu = async () => {
      await user.click(screen.getByRole('button', { name: 'Tuỳ chọn lịch trình' }));
      return screen.findByRole('menu');
    };
    // Only the day that goes back and forth gets an offer.
    expect(within(await menu()).queryByText('Đi theo đường ngắn hơn')).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /^Thứ Hai, 21\/12/ }));
    await heading('Thứ Hai, 21/12');
    expect(within(await menu()).getByText(/^Đổi thứ tự để đỡ phải đi vòng/)).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Đi theo đường ngắn hơn' }));

    const panel = await screen.findByRole('region', { name: 'Gợi ý thứ tự cho ngày 2' });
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
      expect(activityTitles()).toEqual([
        'Tắm biển sớm',
        'Ăn trưa hải sản',
        'Ăn sáng trên đỉnh Bà Nà',
        'Cáp treo lên Bà Nà',
      ]),
    );
    expect(screen.queryByRole('region', { name: /Gợi ý thứ tự/ })).not.toBeInTheDocument();
  });
});

describe('adding a place from the map of a day', () => {
  const panel = () => screen.findByRole('region', { name: 'Thêm địa điểm' });
  const dayForm = () => screen.findByRole('form', { name: 'Thêm hoạt động cho ngày 2026-12-20' });
  const placeOf = (form: HTMLElement) =>
    within(form).getByRole('combobox', { name: 'Ở đâu?' }).querySelector('option:checked');

  it('finds a place by name and opens the form of that day with it', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt('itinerary?day=2026-12-20', plan);
    await user.click(await screen.findByRole('button', { name: 'Thêm địa điểm' }));
    const search = within(await panel()).getByRole('combobox', { name: 'Tìm điểm đến' });
    expect(search).toHaveFocus();
    await user.type(search, 'chua cau');
    await user.click(await screen.findByRole('option', { name: 'Thêm Chùa Cầu vào lộ trình' }));
    const form = await dayForm();
    expect(placeOf(form)).toHaveTextContent('Chùa Cầu');
    expect(screen.queryByRole('region', { name: 'Thêm địa điểm' })).toBeNull();

    await user.type(within(form).getByLabelText('Cả nhóm làm gì?'), 'Dạo phố cổ');
    await user.click(within(form).getByRole('button', { name: 'Lưu hoạt động' }));
    await screen.findByText('Dạo phố cổ');
    const { activities, selected_locations: places } = await plan.get(trip.id);
    const saved = activities.find((item) => item.title === 'Dạo phố cổ');
    expect(places.find((item) => item.id === saved?.selected_location_id)?.name).toBe('Chùa Cầu');
  });

  it('keeps what is already typed, and picks a place the trip already has without adding it twice', async () => {
    const plan = createMockPlanRepository();
    const select = vi.spyOn(plan, 'selectPlace');
    const user = renderAt('itinerary?day=2026-12-20', plan);
    await user.click(await screen.findByRole('button', { name: 'Thêm hoạt động' }));
    const form = await dayForm();
    await user.type(within(form).getByLabelText('Cả nhóm làm gì?'), 'Chụp ảnh');
    await user.click(within(form).getByRole('button', { name: 'Thêm nơi mới' }));
    await user.type(
      within(await panel()).getByRole('combobox', { name: 'Tìm điểm đến' }),
      'cau rong',
    );
    await user.click(await screen.findByRole('option', { name: 'Cầu Rồng · Chọn' }));
    await waitFor(() => expect(placeOf(form)).toHaveTextContent('Cầu Rồng'));
    expect(within(form).getByLabelText('Cả nhóm làm gì?')).toHaveValue('Chụp ảnh');
    expect(select).not.toHaveBeenCalled();
  });

  it('saves a picked place without a name of its own, called after the place', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt('itinerary?day=2026-12-20', plan);
    await user.click(await screen.findByRole('button', { name: 'Thêm hoạt động' }));
    const form = await dayForm();
    const save = within(form).getByRole('button', { name: 'Lưu hoạt động' });
    expect(save).toBeDisabled();
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Ở đâu?' }), 'Cầu Rồng');
    expect(within(form).getByLabelText('Cả nhóm làm gì?')).toHaveAttribute(
      'placeholder',
      'Cầu Rồng',
    );
    const before = (await plan.get(trip.id)).activities.length;
    await user.click(save);
    await waitFor(() => expect(form).not.toBeInTheDocument());
    const { activities, selected_locations: places } = await plan.get(trip.id);
    expect(activities).toHaveLength(before + 1);
    const saved = activities.find((item) => item.title === 'Cầu Rồng');
    expect(places.find((item) => item.id === saved?.selected_location_id)?.name).toBe('Cầu Rồng');
  });

  it('opens the form with a pin entered by hand', async () => {
    const user = renderAt('itinerary?day=2026-12-20');
    await user.click(await screen.findByRole('button', { name: 'Thêm địa điểm' }));
    await user.click(within(await panel()).getByRole('button', { name: 'Nhập toạ độ' }));
    const dialog = await screen.findByRole('dialog', { name: 'Thêm ghim' });
    await user.type(within(dialog).getByLabelText('Tên địa điểm'), 'Quán ven đường');
    await user.clear(within(dialog).getByLabelText('Vĩ độ'));
    await user.click(within(dialog).getByLabelText('Vĩ độ'));
    await user.paste('16.0717, 108.2264');
    await user.click(within(dialog).getByRole('button', { name: 'Thêm ghim' }));
    const form = await dayForm();
    await waitFor(() => expect(placeOf(form)).toHaveTextContent('Quán ven đường'));
  });

  /** Opens the edit form of an activity, changes its title and looks for a new place. */
  async function editAndFind(plan: PlanRepository) {
    const user = renderAt('itinerary?day=2026-12-23', plan);
    await openActivity(user, 'Mua quà và ra sân bay');
    await user.click(screen.getByRole('button', { name: 'Sửa Mua quà và ra sân bay' }));
    const form = screen.getByRole('form', { name: 'Sửa hoạt động Mua quà và ra sân bay' });
    await user.clear(within(form).getByLabelText('Tên hoạt động'));
    await user.type(within(form).getByLabelText('Tên hoạt động'), 'Mua quà');
    await user.click(within(form).getByRole('button', { name: 'Thêm nơi mới' }));
    await user.type(
      within(await panel()).getByRole('combobox', { name: 'Tìm điểm đến' }),
      'chua cau',
    );
    const option = () => screen.findByRole('option', { name: 'Thêm Chùa Cầu vào lộ trình' });
    return { user, form, option };
  }

  it('gives the place to the edit form that asked, without calling its own change a conflict', async () => {
    const plan = createMockPlanRepository();
    const change = vi.spyOn(plan, 'updateActivity');
    const { user, form, option } = await editAndFind(plan);
    await user.click(await option());
    const place = within(form).getByRole('combobox', { name: 'Địa điểm' });
    await waitFor(() =>
      expect(place.querySelector('option:checked')).toHaveTextContent('Chùa Cầu'),
    );
    expect(place).toHaveFocus();
    expect(within(form).getByLabelText('Tên hoạt động')).toHaveValue('Mua quà');
    expect(screen.queryByRole('button', { name: 'Xem lại thay đổi' })).toBeNull();
    expect(screen.queryByRole('form', { name: /^Thêm hoạt động cho ngày/ })).toBeNull();

    await user.click(within(form).getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
    const saved = (await plan.get(trip.id)).selected_locations.find(
      (item) => item.name === 'Chùa Cầu',
    );
    expect(change).toHaveBeenCalledExactlyOnceWith(
      trip.id,
      expect.any(Number),
      expect.any(String),
      { title: 'Mua quà', selectedLocationId: saved?.id },
    );
  });

  it('keeps the edit savable when only another part of the Plan changed while the map is open', async () => {
    const plan = createMockPlanRepository();
    const { user, form, option } = await editAndFind(plan);
    const current = await plan.get(trip.id);
    const other = current.activities.find((item) => item.title !== 'Mua quà và ra sân bay')!;
    await plan.updateActivity(trip.id, current.plan_version, other.id, { description: 'Mới' });
    await user.click(await option());
    const notice = await screen.findByRole('alertdialog');
    await user.click(within(notice).getByRole('button', { name: 'Xem bản mới nhất' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(await panel()).toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: 'Xem lại thay đổi' })).toBeNull();
    await user.click(within(form).getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect((await plan.get(trip.id)).activities.map((item) => item.title)).toContain('Mua quà');
  });

  it('still asks to review when someone else changed that activity meanwhile', async () => {
    const plan = createMockPlanRepository();
    const { user, form, option } = await editAndFind(plan);
    const current = await plan.get(trip.id);
    const activity = current.activities.find((item) => item.title === 'Mua quà và ra sân bay')!;
    await plan.updateActivity(trip.id, current.plan_version, activity.id, { description: 'Mới' });
    await user.click(await option());
    // The first try is refused because the Plan is newer; the place is still there to try again.
    const notice = await screen.findByRole('alertdialog');
    await user.click(within(notice).getByRole('button', { name: 'Xem bản mới nhất' }));
    await user.click(await option());
    expect(
      await within(form).findByRole('button', { name: 'Xem lại thay đổi' }),
    ).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
    expect(
      within(form).getByRole('combobox', { name: 'Địa điểm' }).querySelector('option:checked'),
    ).toHaveTextContent('Chùa Cầu');
  });

  it('empties the search with Escape, then closes and gives the focus back', async () => {
    const user = renderAt('itinerary?day=2026-12-20');
    const button = await screen.findByRole('button', { name: 'Thêm địa điểm' });
    await user.click(button);
    const search = within(await panel()).getByRole('combobox', { name: 'Tìm điểm đến' });
    await user.type(search, 'cau');
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Thêm địa điểm' })).toBeNull();
    await waitFor(() => expect(button).toHaveFocus());
  });
});

describe('pins and travel modes', () => {
  it('adds a pin by coordinates, edits it and removes it', async () => {
    const user = renderAt('itinerary?view=route');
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
    const user = renderAt('itinerary?view=route');
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    const modes = screen.getByRole('radiogroup', { name: 'Cách di chuyển' });
    expect(within(modes).getByRole('radio', { name: 'Ô tô' })).toBeChecked();
    const second = within(route).getAllByRole('listitem')[1]!;
    expect(await within(second).findByText(/km$/)).toBeInTheDocument();
    expect(within(second).getByText('Ô tô')).toBeInTheDocument();
    expect(within(modes).getByRole('radio', { name: 'Ô tô' })).toHaveAccessibleDescription(
      /ước tính, chưa tính kẹt xe/,
    );
    // The open map names the route sources in its own corner.
    expect(screen.queryByText(/Đường đi:/)).toBeNull();

    await user.click(within(modes).getByRole('radio', { name: 'Đi bộ' }));
    expect(within(modes).getByRole('radio', { name: 'Đi bộ' })).toBeChecked();
    expect(await within(second).findByText('Đi bộ')).toBeInTheDocument();
    expect(localStorage.getItem('wolfari.itinerary.mode')).toBe('WALKING');

    // Arrow keys move between the choices.
    await user.keyboard('{ArrowRight}');
    expect(within(modes).getByRole('radio', { name: 'Xe đạp' })).toBeChecked();
    expect(within(modes).getByRole('radio', { name: 'Xe đạp' })).toHaveFocus();

    // With the map put away the list has to name them.
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn lịch trình' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Ẩn bản đồ' }));
    expect(
      await screen.findByRole('link', { name: 'OpenStreetMap (dữ liệu mô phỏng)' }),
    ).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    expect(screen.getByRole('link', { name: 'Góp ý sửa bản đồ' })).toBeInTheDocument();
  });
});
