import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import i18n from '@/i18n';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockTripsRepository, mockTrip } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { ApiError } from '@/lib/api/client';
import { config } from '@/lib/config';
import type { Plan, PlanRepository } from '../plan-repository';
import { createMockPlanRepository } from '../plan-repository.mock';
import { dssApi } from './api';
import {
  activity,
  at,
  DATES,
  day,
  location,
  move,
  planOf,
  proposal,
  uuid,
  visit,
} from './planner.fixtures';
import type { Highlight, Proposal } from './planner-types';
import { problemOf } from './problem';

const trip = mockTrip(7, 'Đà Nẵng 3 ngày', DATES[0], DATES[2], 'UPCOMING', null, null);
const places = [
  location(1, 'Cầu Rồng'),
  location(2, 'Chùa Linh Ứng'),
  location(3, 'Phố cổ Hội An'),
];
const flags = { ...config };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(at('09:00', '2027-01-02')) });
  config.travelDss = { optimize: true, validate: false };
});
afterEach(() => {
  Object.assign(config, flags);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The itinerary of a trip whose plan can be changed under the page. */
function openTrip(start: Plan, patch: Partial<PlanRepository> = {}) {
  const store = { plan: { ...start, trip_id: trip.id } };
  const trips = createMockTripsRepository([trip]);
  const plan: PlanRepository = {
    ...createMockPlanRepository(),
    get: async () => structuredClone(store.plan),
    conflicts: async () => ({
      plan_version: store.plan.plan_version,
      travel_checked: true,
      items: [],
    }),
    ...patch,
  };
  window.history.pushState({}, '', `/app/trips/${trip.id}/itinerary?day=${DATES[0]}`);
  const view = render(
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
  return { store, view, user: userEvent.setup() };
}
/** One button for wide panes and one for narrow ones; tests see both. */
const start = async () => (await screen.findAllByRole('button', { name: 'Gợi ý lịch' }))[0]!;
const panel = () => screen.findByRole('region', { name: 'Gợi ý lịch' });
const press = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) =>
  user.click(await within(await panel()).findByRole('button', { name }));

const suggested = (patch: Partial<Proposal> = {}, summary = {}) =>
  proposal(
    [
      day(
        [
          visit(21, uuid(2), '08:00', '09:00', { reasons: ['BEST_TIME', 'SAME_AREA'] }),
          visit(22, uuid(1), '20:45', '21:15', {
            reasons: ['OPENS_LATE'],
            travel_from_previous: { minutes: 13, km: 12.6 },
            open: { start: '18:00', end: '24:00' },
          }),
        ],
        { breaks: [{ kind: 'LUNCH', starts_at: at('11:30'), ends_at: at('12:30') }] },
      ),
      day([visit(23, uuid(3), '15:00', '18:00', {}, DATES[1])], {}, DATES[1]),
    ],
    {
      before: { travel_minutes: 272, closed_visits: 3 },
      after: { travel_minutes: 158 },
      ...summary,
    },
    { trip_id: trip.id, ...patch },
  );
const receipt = (value: Proposal, version = 4) =>
  ({
    ...value,
    status: 'APPLIED',
    can_undo: true,
    applied_plan_version: version,
    applied: { outcome: 'APPLIED', item_ids: [], created: [], undone_plan_version: null },
  }) as Awaited<ReturnType<typeof dssApi.apply>>;

describe('from saved places to a plan', () => {
  it('needs no typing: opens ready, shows the plan and why, uses it and takes it back', async () => {
    const value = suggested();
    const plan = vi.spyOn(dssApi, 'plan').mockResolvedValue(value);
    const { store, user } = openTrip(planOf(places));
    const apply = vi.spyOn(dssApi, 'apply').mockImplementation(async () => {
      store.plan = { ...store.plan, plan_version: 4 };
      return receipt(value);
    });
    const undo = vi.spyOn(dssApi, 'undo').mockImplementation(async () => {
      store.plan = { ...store.plan, plan_version: 5 };
      return receipt(value);
    });
    await user.click(await start());
    const view = await panel();
    expect(await within(view).findByText('3 nơi · 3 ngày')).toBeInTheDocument();
    for (const { name } of places)
      expect(within(view).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    await press(user, 'Gợi ý lịch');

    expect(
      await within(view).findByRole('heading', { name: 'Đã xếp 3 điểm trong 2 ngày' }),
    ).toHaveFocus();
    expect(plan.mock.calls[0]?.[1]).toMatchObject({
      expected_plan_version: 3,
      travel_mode: 'DRIVING',
      auto: { dates: DATES, pace: 'BALANCED', selected_location_ids: [1, 2, 3].map(uuid) },
    });
    expect(within(view).getByText('1 giờ 54')).toBeInTheDocument();
    expect(within(view).getByText('nơi tránh được giờ đóng cửa')).toBeInTheDocument();
    expect(within(view).getByText(/^So với đi theo thứ tự đã lưu/)).toBeInTheDocument();

    const line = within(view).getByRole('list', { name: 'Lịch gợi ý Thứ Sáu, 8/1' });
    expect(line).toHaveTextContent(
      /Chùa Linh Ứng.*Đúng giờ đẹp.*Nghỉ ăn trưa.*Cầu Rồng.*Mở từ 18:00/,
    );
    expect(line).toHaveTextContent('13 phút · 12,6 km · rảnh 8 giờ 02');
    expect(line).not.toHaveTextContent('Cùng khu');
    await press(user, 'Thứ Bảy, 9/1');
    expect(within(view).getByRole('list', { name: 'Lịch gợi ý Thứ Bảy, 9/1' })).toHaveTextContent(
      'Phố cổ Hội An',
    );

    await press(user, 'Dùng lịch này');
    expect(await screen.findByText('3 điểm đã vào lịch của cả nhóm.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Gợi ý lịch' })).toBeNull();
    expect(apply.mock.calls[0]?.slice(0, 3)).toEqual([
      value.id,
      3,
      value.apply_groups.map((group) => group.item_id),
    ]);
    await user.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    expect(await screen.findByText('Đã đưa lịch về như trước.')).toBeInTheDocument();
    expect(undo).toHaveBeenCalledWith(value.id, expect.any(String));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Hoàn tác' })).toBeNull());
  });

  it('keeps the choices and the plan when the panel is closed by accident', async () => {
    const plan = vi.spyOn(dssApi, 'plan').mockResolvedValue(suggested());
    const { user } = openTrip(planOf(places));
    const opener = await start();
    await user.click(opener);
    await press(user, 'Phố cổ Hội An');
    await user.click(within(await panel()).getByRole('radio', { name: 'Thư thả' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Gợi ý lịch' })).toBeNull();
    await waitFor(() => expect(opener).toHaveFocus());

    await user.click(opener);
    expect(within(await panel()).getByRole('button', { name: 'Phố cổ Hội An' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await press(user, 'Gợi ý lịch');
    await within(await panel()).findByRole('button', { name: 'Dùng lịch này' });
    expect(plan.mock.calls[0]?.[1].auto).toMatchObject({
      pace: 'RELAXED',
      selected_location_ids: [1, 2].map(uuid),
    });
    await user.click(within(await panel()).getByRole('button', { name: 'Đóng' }));
    await user.click(opener);
    expect(
      within(await panel()).getByRole('button', { name: 'Dùng lịch này' }),
    ).toBeInTheDocument();
    expect(plan).toHaveBeenCalledOnce();
  });

  it('can be stopped while it is still thinking', async () => {
    let signal: AbortSignal | undefined;
    vi.spyOn(dssApi, 'plan').mockImplementation((_trip, _request, given) => {
      signal = given;
      return new Promise(() => undefined);
    });
    const { user } = openTrip(planOf(places));
    await user.click(await start());
    await press(user, 'Gợi ý lịch');
    expect(await screen.findByText('Đang xếp 3 nơi vào lịch…')).toBeInTheDocument();
    await press(user, 'Dừng');
    expect(signal?.aborted).toBe(true);
    expect(within(await panel()).getByText('3 nơi · 3 ngày')).toBeInTheDocument();
  });

  it('never calls fewer stops a shorter drive', async () => {
    vi.spyOn(dssApi, 'plan').mockResolvedValue(suggested({}, { comparable: false }));
    const { user } = openTrip(planOf(places));
    await user.click(await start());
    await press(user, 'Gợi ý lịch');
    expect(await screen.findByText('nơi tránh được giờ đóng cửa')).toBeInTheDocument();
    expect(screen.queryByText('bớt đi trên đường')).toBeNull();
  });
});

describe('places that did not fit', () => {
  const crowded = () =>
    suggested(
      {},
      {
        unassigned: [
          { selected_location_id: uuid(1), reason: 'DAYS_FULL' },
          { selected_location_id: uuid(3), reason: 'OUT_OF_SEASON' },
        ],
      },
    );
  it('says why and offers one way forward', async () => {
    const plan = vi.spyOn(dssApi, 'plan').mockImplementation(async () => crowded());
    const { user } = openTrip(planOf(places));
    await user.click(await start());
    await press(user, 'Gợi ý lịch');
    const list = () => screen.getByRole('region', { name: 'Những nơi chưa xếp được' });
    await screen.findByRole('region', { name: 'Những nơi chưa xếp được' });
    expect(list()).toHaveTextContent('Những ngày này đã kín.');
    expect(list()).toHaveTextContent('Chưa đúng mùa đi');
    await user.click(within(list()).getByRole('button', { name: 'Để lần sau' }));
    expect(list()).not.toHaveTextContent('Phố cổ Hội An');
    await user.click(within(list()).getByRole('button', { name: 'Xếp kín hơn' }));
    await waitFor(() => expect(plan).toHaveBeenCalledTimes(2));
    expect(plan.mock.calls[1]?.[1].auto).toMatchObject({
      pace: 'PACKED',
      selected_location_ids: [1, 2].map(uuid),
    });
  });
});

describe('when something is in the way', () => {
  it('lets a viewer look but not use the plan', async () => {
    vi.spyOn(dssApi, 'plan').mockResolvedValue(suggested({ can_apply: false }));
    const viewer = planOf(places);
    viewer.permissions.can_edit = false;
    const { user } = openTrip(viewer);
    await user.click(await start());
    await press(user, 'Gợi ý lịch');
    expect(await screen.findByText(/^Bạn đang xem thử/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dùng lịch này' })).toBeNull();
  });

  it('asks to plan again when a friend changed the itinerary meanwhile', async () => {
    const plan = vi.spyOn(dssApi, 'plan').mockResolvedValue(suggested());
    const { store, user } = openTrip(planOf(places));
    vi.spyOn(dssApi, 'apply').mockImplementation(async () => {
      store.plan = { ...store.plan, plan_version: 9 };
      throw new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
    });
    await user.click(await start());
    await press(user, 'Gợi ý lịch');
    await press(user, 'Dùng lịch này');
    expect(await screen.findByText(/^Lịch vừa có người sửa/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dùng lịch này' })).toBeNull();
    await press(user, 'Xếp lại');
    await waitFor(() => expect(plan).toHaveBeenCalledTimes(2));
    expect(plan.mock.calls[1]?.[1].expected_plan_version).toBe(9);
  });

  it('retries a save nobody answered with the same key, even after a reload', async () => {
    const value = suggested();
    vi.spyOn(dssApi, 'plan').mockResolvedValue(value);
    const apply = vi
      .spyOn(dssApi, 'apply')
      .mockRejectedValueOnce(new ApiError({ status: 0, code: 'NETWORK_ERROR' }));
    const first = openTrip(planOf(places));
    await first.user.click(await start());
    await press(first.user, 'Gợi ý lịch');
    await press(first.user, 'Dùng lịch này');
    expect(await screen.findByText(/^Chưa biết lịch đã lưu hay chưa/)).toBeInTheDocument();
    first.view.unmount();

    const { store, user } = openTrip(planOf(places));
    apply.mockImplementation(async () => {
      store.plan = { ...store.plan, plan_version: 4 };
      return receipt(value);
    });
    await user.click(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('3 điểm đã vào lịch của cả nhóm.')).toBeInTheDocument();
    expect(apply).toHaveBeenCalledTimes(2);
    expect(apply.mock.calls[1]).toEqual(apply.mock.calls[0]);
  });

  it('marks a plan as old once it has expired', async () => {
    vi.spyOn(dssApi, 'plan').mockResolvedValue(
      suggested({ expires_at: new Date(Date.now() - 1).toISOString() }),
    );
    const { user } = openTrip(planOf(places));
    await user.click(await start());
    await press(user, 'Gợi ý lịch');
    expect(await screen.findByText(/^Gợi ý này đã cũ/)).toBeInTheDocument();
    expect(within(await panel()).getByRole('button', { name: 'Xếp lại' })).toBeInTheDocument();
  });

  it.each([
    [{ status: 0, code: 'NETWORK_ERROR' }, { text: 'offline' }],
    [
      { status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 12 },
      { text: 'busyFor', seconds: 12 },
    ],
    [{ status: 503, code: 'SERVICE_UNAVAILABLE' }, { text: 'busy' }],
    [{ status: 422, code: 'DSS_SCOPE_TOO_LARGE' }, { text: 'tooMany' }],
    [{ status: 422, code: 'UNSUPPORTED_DSS_SCOPE', reason: 'NO_TIME_LEFT' }, { text: 'over' }],
    [{ status: 422, code: 'UNSUPPORTED_DSS_SCOPE', reason: 'NO_PLACE_FITS' }, { text: 'noFit' }],
    [
      { status: 422, code: 'UNSUPPORTED_DSS_SCOPE', reason: 'OUTSIDE_SUPPORTED_REGION' },
      { text: 'none', why: 'region' },
    ],
    [{ status: 422, code: 'UNSUPPORTED_DSS_SCOPE', reason: 'BRAND_NEW' }, { text: 'noFit' }],
    [{ status: 409, code: 'STATE_CONFLICT', reason: 'EXPIRED' }, { text: 'expired' }],
    [{ status: 409, code: 'VERSION_CONFLICT' }, { text: 'changed' }],
    [{ status: 404, code: 'RESOURCE_NOT_FOUND' }, { text: 'access' }],
    [{ status: 500, code: 'INTERNAL' }, { text: 'other' }],
  ])('has one sentence for %o', ({ reason, ...error }: Record<string, unknown>, problem) => {
    expect(
      problemOf(
        new ApiError({ ...(error as { status: number; code: string }), details: { reason } }),
      ),
    ).toEqual(problem);
  });
});

describe('an empty trip', () => {
  it('fills up from the highlights, one save after another', async () => {
    const idea = (n: number, name: string) =>
      ({
        id: 'p' + n,
        name,
        provider: 'WOLFARI',
        selection_token: 'token-' + n,
        tip: 'Đẹp nhất buổi sáng',
        coordinates: { latitude: 16, longitude: 108 },
        category_label: 'Tham quan',
      }) as Highlight;
    const highlights = vi
      .spyOn(dssApi, 'highlights')
      .mockResolvedValue([idea(1, 'Cầu Rồng'), idea(2, 'Bà Nà')]);
    const seen: [number, string][] = [];
    const { store, user } = openTrip(planOf([]), {
      async selectPlace(_trip, version, token) {
        seen.push([version, token]);
        const n = Number(token.slice(-1));
        const saved = location(n, n === 1 ? 'Cầu Rồng' : 'Bà Nà', {
          provider: 'WOLFARI',
          provider_place_id: 'p' + n,
        });
        store.plan = {
          ...store.plan,
          plan_version: version + 1,
          selected_locations: [...store.plan.selected_locations, saved],
        };
      },
    });
    await user.click(await start());
    expect(within(await panel()).getByRole('button', { name: 'Gợi ý lịch' })).toBeDisabled();
    await press(user, 'Thêm cả 2 nơi');
    expect(await screen.findByText('2 nơi · 3 ngày')).toBeInTheDocument();
    // Each save starts from the plan the one before it left behind.
    expect(seen).toEqual([
      [3, 'token-1'],
      [4, 'token-2'],
    ]);
    expect(highlights.mock.calls[0]?.[1]).toEqual({
      province: '48',
      from: DATES[0],
      to: DATES[2],
      exclude: [],
    });
    expect(await screen.findByRole('button', { name: 'Đã thêm Bà Nà' })).toBeInTheDocument();
    expect(within(await panel()).getByRole('button', { name: 'Gợi ý lịch' })).toBeEnabled();
  });
});

describe('a day whose times do not fit', () => {
  const clashing = planOf(places, [
    activity(10, 'Ngắm cầu', {
      starts_at: at('09:00'),
      ends_at: at('10:00'),
      selected_location_id: uuid(1),
    }),
    activity(11, 'Viếng chùa', {
      starts_at: at('09:30'),
      ends_at: at('10:30'),
      selected_location_id: uuid(2),
    }),
  ]);
  it('is planned again from its own card, and only that day', async () => {
    const value = proposal(
      [day([move(uuid(10), '08:00', '09:00'), move(uuid(11), '09:30', '10:30')])],
      { baseline: 'CURRENT_PLAN', before: { overlaps: 1 } },
      { trip_id: trip.id },
    );
    const plan = vi.spyOn(dssApi, 'plan').mockResolvedValue(value);
    const clash = {
      kind: 'OVERLAP' as const,
      plan_date: DATES[0],
      activity_ids: [uuid(10), uuid(11)],
      overlap_seconds: 1800,
      gap_seconds: null,
      travel_seconds: null,
      planned_seconds: null,
    };
    const { user } = openTrip(clashing, {
      conflicts: async () => ({ plan_version: 3, travel_checked: true, items: [clash] }),
    });
    await user.click(await screen.findByRole('button', { name: /Xem cách sửa/ }));
    await user.click(await screen.findByRole('button', { name: 'Để Wolfari xếp lại ngày này' }));
    expect(
      await within(await panel()).findByText(/Wolfari xếp lại cả 2 hoạt động/),
    ).toBeInTheDocument();
    await press(user, 'Bỏ chọn tất cả');
    await press(user, 'Gợi ý lịch');
    expect(await screen.findByText('chỗ vướng giờ đã gỡ')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Lịch mới có 2 điểm trong 1 ngày' })).toHaveFocus();
    expect(screen.getByText(/^So với lịch hiện tại/)).toBeInTheDocument();
    expect(plan.mock.calls[0]?.[1].auto).toMatchObject({
      dates: [DATES[0]],
      selected_location_ids: [],
      locked_activity_ids: [],
    });
    // The other button plans the whole trip again.
    await user.keyboard('{Escape}');
    await user.click(await start());
    expect(within(await panel()).getByRole('button', { name: 'Cả chuyến' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

it('speaks English too', async () => {
  vi.spyOn(dssApi, 'plan').mockResolvedValue(suggested());
  const { user } = openTrip(planOf(places));
  await act(() => i18n.changeLanguage('en'));
  await user.click((await screen.findAllByRole('button', { name: 'Suggest a plan' }))[0]!);
  const view = await screen.findByRole('region', { name: 'Suggest a plan' });
  await user.click(within(view).getByRole('button', { name: 'Suggest a plan' }));
  expect(await within(view).findByText('3 places planned in 2 days')).toBeInTheDocument();
  expect(within(view).getByText('Opens at 18:00')).toBeInTheDocument();
  expect(within(view).getByRole('button', { name: 'Use this plan' })).toBeInTheDocument();
});
