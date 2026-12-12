import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type * as ConfigModule from '@/lib/config';
import { App } from '@/app/app';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { sortTasks } from './tasks-model';
import { createMockTasksRepository } from './tasks-repository.mock';
import type { TripTask } from './tasks-repository';

// Tasks only exist behind their flag; this build is the real-API one with the flag on.
vi.mock('@/lib/config', async (importOriginal) => {
  const actual = await importOriginal<typeof ConfigModule>();
  return {
    ...actual,
    config: { ...actual.config, features: { ...actual.config.features, tasks: true } },
  };
});

const trip = MOCK_TRIPS[0]!;

describe('tasks model', () => {
  it('puts open tasks first, soonest due on top', () => {
    const task = (id: string, done: boolean, due: string | null): TripTask => ({
      id,
      trip_id: 't',
      title: id,
      assignee_member_id: null,
      due_date: due,
      done,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    });
    expect(
      sortTasks([
        task('done', true, '2026-12-01'),
        task('undated', false, null),
        task('late', false, '2026-12-10'),
        task('soon', false, '2026-12-05'),
      ]).map((item) => item.id),
    ).toEqual(['soon', 'late', 'undated', 'done']);
  });

  it('keeps tasks in the given storage between visits', async () => {
    const storage = window.localStorage;
    const first = createMockTasksRepository({ storage });
    await first.create(trip.id, { title: 'Mua sim', assigneeMemberId: null, dueDate: null });
    const again = createMockTasksRepository({ storage });
    expect((await again.list(trip.id)).map((task) => task.title)).toEqual(['Mua sim']);
    await expect(
      again.create(trip.id, { title: '  ', assigneeMemberId: null, dueDate: null }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('tasks page', () => {
  it('adds a task for me, takes one, finishes it and deletes it', async () => {
    window.history.pushState({}, '', `/app/trips/${trip.id}/tasks`);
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
          tasks: createMockTasksRepository(),
        }}
      />,
    );
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', { name: 'Việc cần làm' }, { timeout: 15_000 }),
    ).toBeVisible();
    // Real-API build: the list is not shared yet, and says so.
    expect(screen.getByText(/chỉ lưu trên trình duyệt của bạn/)).toBeVisible();
    const list = within(screen.getByRole('list', { name: 'Danh sách việc' }));
    expect(list.getByText('Mua vé cáp treo Bà Nà trước')).toBeVisible();
    expect(list.queryByText('Đặt phòng homestay ở Hội An')).not.toBeInTheDocument();

    const form = within(screen.getByRole('form', { name: 'Thêm việc' }));
    await user.type(form.getByRole('textbox', { name: 'Việc cần làm' }), 'Mua sim du lịch');
    await user.selectOptions(form.getByRole('combobox', { name: 'Người làm' }), 'Bạn');
    await user.click(form.getByRole('button', { name: 'Thêm việc' }));
    expect(await list.findByText('Mua sim du lịch')).toBeVisible();

    const nobody = list.getByText('Kiểm tra CCCD của cả nhà').closest('li') as HTMLElement;
    await user.click(within(nobody).getByRole('button', { name: 'Tôi nhận' }));
    await user.click(screen.getByRole('tab', { name: 'Của tôi' }));
    const mine = within(screen.getByRole('list', { name: 'Danh sách việc' }));
    expect(await mine.findByText('Kiểm tra CCCD của cả nhà')).toBeVisible();
    expect(mine.getByText('Mua sim du lịch')).toBeVisible();

    await user.click(mine.getByRole('checkbox', { name: 'Đánh dấu xong: Mua sim du lịch' }));
    await waitFor(() => expect(mine.queryByText('Mua sim du lịch')).not.toBeInTheDocument());
    await user.click(screen.getByRole('tab', { name: 'Đã xong' }));
    const done = within(screen.getByRole('list', { name: 'Danh sách việc' }));
    await user.click(await done.findByRole('button', { name: 'Xoá việc: Mua sim du lịch' }));
    await waitFor(() => expect(done.queryByText('Mua sim du lịch')).not.toBeInTheDocument());
    expect(screen.getByText(/^Đã xong \d\/\d việc$/)).toBeVisible();

    // "Undo" in the toast puts the deleted task back, still done.
    await user.click(await screen.findByRole('button', { name: 'Hoàn tác' }));
    expect(await done.findByText('Mua sim du lịch')).toBeVisible();
    expect(done.getByRole('checkbox', { name: 'Mở lại: Mua sim du lịch' })).toBeChecked();
  });
});
