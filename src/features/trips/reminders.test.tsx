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
import { reminderTimeProblem, reminderSources } from './reminder-model';
import { createMockTripsRepository, MOCK_TRIPS } from './trips-repository.mock';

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
  return { user: userEvent.setup(), trips };
}

// Ninh Bình runs from yesterday to tomorrow, so its last activity (tomorrow 08:00) is always ahead.
const ninhbinh = MOCK_TRIPS[3]!;
const CYCLING = 'Đạp xe quanh Tam Cốc';

async function openReminders(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Thêm tuỳ chọn cho chuyến đi' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Nhắc nhở của tôi' }));
  const dialog = await screen.findByRole('dialog', { name: 'Cài đặt chuyến đi' });
  expect(within(dialog).getByRole('tab', { name: 'Nhắc nhở' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  return dialog;
}

describe('personal reminders', () => {
  it('checks reminder times like the server', () => {
    const now = Date.parse('2026-12-01T00:00:00Z');
    const source = '2026-12-10T01:00:00Z';
    expect(reminderTimeProblem('2026-11-30T00:00:00Z', source, now)).toBe('past');
    expect(reminderTimeProblem('2026-12-10T02:00:00Z', source, now)).toBe('afterSource');
    expect(reminderTimeProblem('2026-12-10T01:00:00Z', source, now)).toBeNull();
    expect(reminderTimeProblem('2028-01-01T00:00:00Z', '2028-02-01T00:00:00Z', now)).toBe('tooFar');
    expect(reminderSources(undefined)).toEqual([]);
  });

  it('lists your reminders and sets a new one for a timed activity', async () => {
    const { user, trips } = renderAt(`/app/trips/${ninhbinh.id}/itinerary`);
    const dialog = await openReminders(user);
    const list = await within(dialog).findByRole('list');
    expect(within(list).getByText(CYCLING)).toBeInTheDocument();
    expect(within(list).getByText('Đang chờ')).toBeInTheDocument();
    expect(within(list).getByText('Đã gửi')).toBeInTheDocument();

    const form = within(dialog).getByRole('form', { name: 'Thêm lời nhắc' });
    await user.click(within(form).getByRole('button', { name: 'Đặt lời nhắc' }));
    expect(within(form).getByRole('alert')).toHaveTextContent('Hãy chọn mục cần nhắc.');

    const create = vi.spyOn(trips, 'createReminder');
    const select = within(form).getByLabelText('Nhắc cho');
    const option = within(select).getByRole('option', { name: new RegExp(CYCLING) });
    await user.selectOptions(select, option);
    await user.click(within(form).getByRole('radio', { name: 'Trước 15 phút' }));
    await user.click(within(form).getByRole('button', { name: 'Đặt lời nhắc' }));
    expect((await screen.findAllByText('Đã đặt lời nhắc.'))[0]).toBeInTheDocument();
    const input = create.mock.calls[0]?.[1];
    expect(input?.sourceType).toBe('ACTIVITY');
    expect(Date.parse(input!.sourceAt!) - Date.parse(input!.remindAt)).toBe(15 * 60_000);
    await waitFor(() => expect(within(list).getAllByText(CYCLING)).toHaveLength(2));
  });

  it('changes the time of a waiting reminder, then cancels one', async () => {
    const { user, trips } = renderAt(`/app/trips/${ninhbinh.id}/itinerary`);
    const dialog = await openReminders(user);
    const list = await within(dialog).findByRole('list');
    const cancel = vi.spyOn(trips, 'cancelReminder');

    await user.click(within(list).getByRole('button', { name: `Đổi giờ: ${CYCLING}` }));
    const edit = within(list).getByRole('form', { name: `Đổi giờ: ${CYCLING}` });
    await user.click(within(edit).getByRole('radio', { name: 'Đúng giờ' }));
    await user.click(within(edit).getByRole('button', { name: 'Lưu giờ mới' }));
    expect((await screen.findAllByText('Đã đổi giờ nhắc.'))[0]).toBeInTheDocument();
    // A new reminder replaces the old one, which is cancelled.
    expect(cancel).toHaveBeenCalledOnce();
    await waitFor(() => expect(within(list).getByText('Đã huỷ')).toBeInTheDocument());

    await user.click(within(list).getByRole('button', { name: `Huỷ: ${CYCLING}` }));
    expect((await screen.findAllByText('Đã huỷ lời nhắc.'))[0]).toBeInTheDocument();
    await waitFor(() => expect(within(list).getAllByText('Đã huỷ')).toHaveLength(2));
    expect(within(list).queryByRole('button', { name: `Huỷ: ${CYCLING}` })).not.toBeInTheDocument();
  });

  it('only lists reminders, without new ones, on an archived trip', async () => {
    const archived = MOCK_TRIPS[4]!;
    const { user } = renderAt(`/app/trips/${archived.id}/itinerary`);
    const dialog = await openReminders(user);
    expect(
      await within(dialog).findByText('Chuyến đi đã lưu trữ nên không đặt thêm lời nhắc được.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('form', { name: 'Thêm lời nhắc' })).not.toBeInTheDocument();
  });
});
