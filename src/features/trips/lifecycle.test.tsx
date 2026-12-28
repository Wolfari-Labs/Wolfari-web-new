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
import { ApiError } from '@/lib/api/client';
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

const [danang, hagiang, phuquoc] = MOCK_TRIPS;

async function openManage(user: ReturnType<typeof userEvent.setup>, item: string) {
  await user.click(await screen.findByRole('button', { name: 'Thêm tuỳ chọn cho chuyến đi' }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
  const settings = await screen.findByRole('dialog', { name: 'Cài đặt chuyến đi' });
  expect(within(settings).getByRole('tab', { name: 'Quản lý' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  return settings;
}

describe('trip lifecycle', () => {
  it('archives a trip, shows it read-only, then reopens it', async () => {
    const { user } = renderAt(`/app/trips/${hagiang?.id}/itinerary`);
    const settings = await openManage(user, 'Lưu trữ chuyến đi');
    const card = within(settings).getByRole('region', { name: 'Lưu trữ chuyến đi' });
    await user.click(within(card).getByRole('button', { name: 'Lưu trữ' }));

    const confirm = await screen.findByRole('dialog', { name: `Lưu trữ “${hagiang?.name}”?` });
    await user.click(within(confirm).getByRole('button', { name: 'Lưu trữ chuyến đi' }));
    expect((await screen.findAllByText('Đã lưu trữ chuyến đi.'))[0]).toBeInTheDocument();
    expect(await screen.findByText(/Chuyến đi đã lưu trữ ngày/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Cài đặt chuyến đi' })).not.toBeInTheDocument();
    // Read-only: nobody can invite into an archived trip.
    expect(screen.queryByRole('button', { name: 'Mời bạn' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mở lại' }));
    const reopen = await screen.findByRole('dialog', { name: `Mở lại “${hagiang?.name}”?` });
    await user.click(within(reopen).getByRole('button', { name: 'Mở lại chuyến đi' }));
    expect((await screen.findAllByText('Đã mở lại chuyến đi.'))[0]).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText(/Chuyến đi đã lưu trữ ngày/)).not.toBeInTheDocument(),
    );
  });

  it('refuses to archive while the shared fund is open', async () => {
    const { user } = renderAt(`/app/trips/${danang?.id}/itinerary`);
    const settings = await openManage(user, 'Lưu trữ chuyến đi');
    const card = within(settings).getByRole('region', { name: 'Lưu trữ chuyến đi' });
    await user.click(within(card).getByRole('button', { name: 'Lưu trữ' }));
    const confirm = await screen.findByRole('dialog', { name: `Lưu trữ “${danang?.name}”?` });
    await user.type(within(confirm).getByLabelText('Lý do'), 'Hết mùa du lịch');
    await user.click(within(confirm).getByRole('button', { name: 'Lưu trữ chuyến đi' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent(
      'Quỹ chung của chuyến còn mở.',
    );
    expect(screen.queryByText(/Chuyến đi đã lưu trữ ngày/)).not.toBeInTheDocument();
  });

  it('replays the same request after an unknown outcome', async () => {
    const { user, trips } = renderAt(`/app/trips/${hagiang?.id}/itinerary`);
    const manage = vi
      .spyOn(trips, 'manage')
      .mockRejectedValueOnce(ApiError.network(new Error('offline')));
    const settings = await openManage(user, 'Lưu trữ chuyến đi');
    const card = within(settings).getByRole('region', { name: 'Lưu trữ chuyến đi' });
    await user.click(within(card).getByRole('button', { name: 'Lưu trữ' }));
    const confirm = await screen.findByRole('dialog', { name: `Lưu trữ “${hagiang?.name}”?` });
    await user.click(within(confirm).getByRole('button', { name: 'Lưu trữ chuyến đi' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('Chưa rõ thao tác');

    await user.click(within(confirm).getByRole('button', { name: 'Lưu trữ chuyến đi' }));
    expect((await screen.findAllByText('Đã lưu trữ chuyến đi.'))[0]).toBeInTheDocument();
    expect(manage).toHaveBeenCalledTimes(2);
    expect(manage.mock.calls[1]?.[2]).toBe(manage.mock.calls[0]?.[2]);
    expect(manage.mock.calls[0]?.[1]).toEqual({
      action: 'ARCHIVE',
      reason: 'Chuyến đi đã kết thúc',
    });
  });

  it('hands the trip to another member, who becomes the owner', async () => {
    const { user } = renderAt(`/app/trips/${danang?.id}/itinerary`);
    const settings = await openManage(user, 'Lưu trữ chuyến đi');
    const card = within(settings).getByRole('region', { name: 'Chuyển quyền chủ chuyến' });
    await user.click(await within(card).findByRole('button', { name: 'Chọn người nhận' }));

    const confirm = await screen.findByRole('dialog', {
      name: `Chuyển quyền chủ “${danang?.name}”`,
    });
    const submit = within(confirm).getByRole('button', { name: 'Chuyển quyền' });
    expect(submit).toBeDisabled();
    await user.click(within(confirm).getByRole('radio', { name: 'Thu Hà' }));
    await user.click(submit);
    expect((await screen.findAllByText('Thu Hà giờ là chủ chuyến.'))[0]).toBeInTheDocument();

    // Now a regular member: the trip settings are no longer offered, the PDF still is.
    const nav = screen.getByRole('navigation', { name: 'Mọi thứ trong chuyến đi' });
    await waitFor(() =>
      expect(
        within(nav).queryByRole('button', { name: 'Cài đặt chuyến đi' }),
      ).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'Thêm tuỳ chọn cho chuyến đi' }));
    expect(await screen.findByRole('menuitem', { name: 'Tải kế hoạch (PDF)' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Cài đặt chuyến đi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Lưu trữ chuyến đi' })).not.toBeInTheDocument();
  });

  it('deletes a trip only after its name is typed, then leaves it', async () => {
    const { user } = renderAt(`/app/trips/${phuquoc?.id}/itinerary`);
    const settings = await openManage(user, 'Lưu trữ chuyến đi');
    const card = within(settings).getByRole('region', { name: 'Xoá chuyến đi' });
    await user.click(within(card).getByRole('button', { name: 'Xoá' }));

    const confirm = await screen.findByRole('dialog', { name: `Xoá “${phuquoc?.name}”?` });
    const submit = within(confirm).getByRole('button', { name: 'Xoá vĩnh viễn' });
    expect(submit).toBeDisabled();
    await user.type(
      within(confirm).getByLabelText(/Gõ tên chuyến đi để xác nhận/),
      '  phu   quoc  nghi duong  ',
    );
    await user.click(submit);

    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    expect((await screen.findAllByText(`Đã xoá “${phuquoc?.name}”.`))[0]).toBeInTheDocument();
    // The trips page is a lazy chunk; give it time to load on a busy machine.
    expect(
      (await screen.findAllByRole('link', { name: hagiang?.name }, { timeout: 15_000 }))[0],
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: phuquoc?.name })).not.toBeInTheDocument();
  });
});
