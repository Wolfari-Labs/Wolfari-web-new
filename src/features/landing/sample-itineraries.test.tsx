import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository, MOCK_LOGIN } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createApiPlanRepository } from '@/features/plan/plan-repository';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { copySample } from '@/features/trips/copy-sample';
import { sampleItinerary } from '@/features/trips/sample-itineraries';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { typeDate } from '@/test/dates';
import { draftPath } from './ask-bar';

function mount(path: string, signedIn = true) {
  const trips = createMockTripsRepository();
  const plan = createMockPlanRepository();
  const create = vi.spyOn(trips, 'create');
  window.history.pushState({}, '', path);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository({ signedIn }),
        account: createMockAccountRepository(),
        crew: createMockCrewRepository(trips),
        fund: createMockFundRepository(),
        weather: createMockWeatherRepository(),
        trips,
        plan,
      }}
    />,
  );
  return { user: userEvent.setup(), create, plan };
}

describe('sample itineraries', () => {
  it('previews days without saving and keeps the selected template through sign-in', async () => {
    const { user, create, plan } = mount('/', false);
    const preview = await screen.findByRole(
      'button',
      { name: 'Xem lịch trình Đà Lạt chậm rãi 3 ngày' },
      { timeout: 15000 },
    );
    expect(screen.queryByText(/50K\+|12K\+|lượt dùng/)).not.toBeInTheDocument();
    await user.click(preview);
    const panel = within(await screen.findByRole('dialog', { name: 'Đà Lạt chậm rãi 3 ngày' }));
    expect(panel.getByText('Ngày 3')).toBeVisible();
    expect(panel.getByText('Đón sáng ở đồi chè Cầu Đất')).toBeVisible();
    await user.click(panel.getByRole('link', { name: 'Dùng lịch trình này' }));
    const signup = within(await screen.findByRole('dialog', { name: /Tạo tài khoản miễn phí/ }));
    await user.click(signup.getByRole('button', { name: 'Đăng nhập' }));
    const login = within(await screen.findByRole('dialog', { name: /Chào mừng trở lại/ }));
    await user.type(login.getByLabelText('Email'), MOCK_LOGIN.email);
    await user.type(login.getByLabelText('Mật khẩu'), MOCK_LOGIN.password);
    await user.click(login.getByRole('button', { name: 'Đăng nhập' }));
    const form = await screen.findByRole('dialog', { name: 'Chuyến đi mới' }, { timeout: 10000 });
    expect(within(form).getByLabelText('Tên chuyến đi')).toHaveValue('Đà Lạt chậm rãi 3 ngày');
    expect(within(form).getByText('Lịch trình mẫu · 3 ngày · 4 điểm dừng')).toBeVisible();
    expect(within(form).getByText(/Các điểm trong mẫu sẽ được thêm tự động/)).toBeVisible();
    expect(create).not.toHaveBeenCalled();
    await typeDate(user, form, 'Ngày đi', '2028-02-28');
    expect(within(form).getByText('3 ngày')).toBeVisible();
    await user.click(within(form).getByRole('button', { name: 'Tạo chuyến đi' }));
    await waitFor(() => expect(window.location.pathname).toMatch(/\/overview$/), {
      timeout: 10000,
    });
    expect(create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ startDate: '2028-02-28', endDate: '2028-03-01' }),
    );
    const trip = await create.mock.results[0]!.value;
    const saved = await plan.get(trip.id);
    expect(saved.activities.map((a) => a.scheduled_date)).toEqual([
      '2028-02-28',
      '2028-02-28',
      '2028-02-29',
      '2028-03-01',
    ]);
    expect(saved.activities.map((a) => a.selected_location_id)).toEqual(
      saved.selected_locations.map((p) => p.id),
    );
    expect(saved.selected_locations.map((p) => p.name)).toEqual([
      'Hồ Xuân Hương',
      'Chợ Đà Lạt',
      'Đỉnh Langbiang',
      'Đồi chè Cầu Đất',
    ]);
  }, 40000);

  it('resumes an interrupted copy without duplicating trips, pins or activities', async () => {
    const { user, create, plan } = mount(draftPath('Hội An', true, 'central'));
    const activity = plan.createActivity.bind(plan);
    vi.spyOn(plan, 'createActivity').mockImplementationOnce(async (...args) => {
      await activity(...args);
      throw new Error('response lost');
    });
    const form = await screen.findByRole('dialog', { name: 'Chuyến đi mới' }, { timeout: 10000 });
    await typeDate(user, form, 'Ngày đi', '2028-12-29');
    await user.click(within(form).getByRole('button', { name: 'Tạo chuyến đi' }));
    const retry = await screen.findByRole('button', { name: 'Thử chép tiếp' });
    expect(screen.getByText(/Đã tạo chuyến “Hội An” nhưng chưa chép xong/)).toBeVisible();
    await user.click(retry);
    await waitFor(() => expect(window.location.pathname).toMatch(/\/overview$/), {
      timeout: 10000,
    });
    expect(create).toHaveBeenCalledTimes(1);
    const trip = await create.mock.results[0]!.value;
    const saved = await plan.get(trip.id);
    expect(saved.selected_locations).toHaveLength(6);
    expect(saved.activities).toHaveLength(6);
    expect(saved.activities.at(-1)?.scheduled_date).toBe('2029-01-02');
  }, 25000);

  it('can open a partially saved trip without trying to create it again', async () => {
    const { user, create, plan } = mount(draftPath('Chuyến đi', true, 'phuquoc'));
    vi.spyOn(plan, 'reorderLocations').mockRejectedValueOnce(new Error('offline'));
    const form = await screen.findByRole('dialog', { name: 'Chuyến đi mới' }, { timeout: 10000 });
    await typeDate(user, form, 'Ngày đi', '2028-04-09');
    await user.click(within(form).getByRole('button', { name: 'Tạo chuyến đi' }));
    await user.click(await screen.findByRole('button', { name: 'Mở chuyến đi' }));
    await waitFor(() => expect(window.location.pathname).toMatch(/\/overview$/), {
      timeout: 10000,
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('');
  }, 25000);

  it('sends versioned, linked writes through the API adapter and saves the complete route', async () => {
    const http = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', http);
    try {
      const sample = sampleItinerary('dalat', 'vi')!;
      const api = createApiPlanRepository();
      http.mockResolvedValueOnce(
        Response.json({
          data: {
            activities: [],
            selected_locations: [],
            plan_version: 10,
            permissions: { can_edit: true },
            capabilities: { locations_write: true, locations_reorder: true },
          },
        }),
      );
      let version = 10;
      const stops = sample.days.flat();
      for (const [i] of stops.entries()) {
        http.mockResolvedValueOnce(
          Response.json({ data: { id: 'pin-' + i, plan_version: ++version } }),
        );
        http.mockResolvedValueOnce(
          Response.json({ data: { id: 'visit-' + i, plan_version: ++version } }),
        );
      }
      http.mockResolvedValueOnce(Response.json({ data: { plan_version: version } }));
      await copySample(api, 'new', '2028-01-31', sample);
      const requests = http.mock.calls.map(([url, init]) => ({
        url: new URL(String(url), window.location.origin).pathname,
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : null,
      }));
      expect(requests[0]).toMatchObject({ method: 'GET', url: '/api/v1/trips/new/plan' });
      expect(requests[1]).toMatchObject({
        method: 'POST',
        url: '/api/v1/trips/new/selected-locations',
        body: {
          expected_plan_version: 10,
          latitude: '11.9416',
          longitude: '108.4419',
          name: 'Hồ Xuân Hương',
        },
      });
      expect(requests[2]).toMatchObject({
        method: 'POST',
        url: '/api/v1/trips/new/activities',
        body: {
          expected_plan_version: 11,
          scheduled_date: '2028-01-31',
          selected_location_id: 'pin-0',
          position: 0,
          activity_type: 'WALKING',
        },
      });
      expect(requests.at(-1)).toMatchObject({
        method: 'PUT',
        url: '/api/v1/trips/new/selected-locations/order',
        body: { expected_plan_version: 18, location_ids: ['pin-0', 'pin-1', 'pin-2', 'pin-3'] },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('distinguishes a beach walk from swimming and keeps food stops across languages', () => {
    expect(sampleItinerary('central', 'vi')?.days[0]?.[0]?.activityType).toBe('WALKING');
    expect(sampleItinerary('phuquoc', 'en')?.days[2]?.[0]?.activityType).toBe('SWIMMING');
    expect(sampleItinerary('dalat', 'en')?.days[0]?.[1]?.activityType).toBe('FOOD');
  });

  it('keeps ordinary drafts separate and rejects unexpected IDs', () => {
    expect(draftPath('Foo & Bar', true)).toBe('/app?draft=Foo%20%26%20Bar');
    expect(sampleItinerary('__proto__', 'vi')).toBeNull();
    expect(sampleItinerary('unknown', 'en')).toBeNull();
  });

  it.each(['hagiang', 'northern', 'central', 'halong', 'dalat', 'phuquoc'])(
    'persists the previewed stops and activity order for %s',
    async (id) => {
      const plan = createMockPlanRepository();
      const saveRoute = vi.spyOn(plan, 'reorderLocations');
      const sample = sampleItinerary(id, 'en')!;
      expect(sample.days.every((day) => day.length > 0)).toBe(true);
      await copySample(plan, id, '2028-04-01', sample);
      const saved = await plan.get(id);
      expect(saved.activities.map((a) => a.activity_type)).toEqual(
        sample.days.flat().map((stop) => stop.activityType),
      );
      expect(saved.activities.map((a) => a.title)).toEqual(sample.days.flat().map((s) => s.title));
      expect(saved.selected_locations.map((p) => p.name)).toEqual(
        sample.days.flat().map((s) => s.name),
      );
      expect(saveRoute).toHaveBeenCalledExactlyOnceWith(
        id,
        saved.plan_version,
        saved.selected_locations.map((p) => p.id),
      );
    },
  );

  it('resumes from a saved pin and refuses to overwrite another editor’s changes', async () => {
    const plan = createMockPlanRepository();
    const sample = sampleItinerary('halong', 'vi')!;
    vi.spyOn(plan, 'createActivity').mockRejectedValueOnce(new Error('offline'));
    await expect(copySample(plan, 'new', '2028-01-02', sample)).rejects.toThrow('offline');
    const partial = await plan.get('new');
    expect(partial.selected_locations).toHaveLength(1);
    await copySample(plan, 'new', '2028-01-02', sample);
    const saved = await plan.get('new');
    expect(saved.selected_locations).toHaveLength(sample.stops);
    await plan.updatePin('new', saved.plan_version, saved.selected_locations[0]!.id, {
      name: 'Edited',
    });
    await expect(copySample(plan, 'new', '2028-01-02', sample)).rejects.toThrow('edited outside');
    expect((await plan.get('new')).selected_locations[0]?.name).toBe('Edited');
  });
});
