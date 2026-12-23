import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository, MOCK_INVITE } from './crew-repository.mock';

function renderAt(
  url: string,
  trips = createMockTripsRepository(),
  crew = createMockCrewRepository(trips),
) {
  window.history.pushState({}, '', url);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan: createMockPlanRepository(),
        fund: createMockFundRepository(),
        crew,
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

const tripId = MOCK_TRIPS[0]?.id ?? '';
/** The visible name; avatars also carry the name for screen readers. */
const named = { selector: '.truncate' };

describe('crew page', () => {
  it('shows departure blockers and prevents removal while the handover remains open', async () => {
    const trips = createMockTripsRepository();
    const crew = createMockCrewRepository(trips);
    const preview = crew.previewDeparture;
    vi.spyOn(crew, 'previewDeparture').mockImplementation(async (id, memberId) => ({
      ...(await preview(id, memberId)),
      can_leave: false,
      blockers: [{ kind: 'HOLDER_HANDOVER_OPEN', count: 1 }],
      packing_items: { count: 1, titles: ['Bình nước'] },
    }));
    const remove = vi.spyOn(crew, 'remove');
    const user = renderAt(`/app/trips/${tripId}/crew`, trips, crew);
    await user.click(await screen.findByRole('button', { name: 'Mời Bảo An ra khỏi chuyến' }));
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Mời Bảo An ra khỏi chuyến?' }),
    );
    expect(await dialog.findByText('Đang chờ hoàn tất bàn giao quỹ.')).toBeVisible();
    expect(dialog.getByText(/Bình nước/)).toBeVisible();
    const confirm = dialog.getByRole('button', { name: 'Mời ra khỏi chuyến' });
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(remove).not.toHaveBeenCalled();
  });
  it('explains what each role may do and opens the roles you hold', async () => {
    renderAt(`/app/trips/${tripId}/crew`);
    const guide = within(await screen.findByRole('region', { name: 'Ai làm được gì' }));
    const role = (name: string) =>
      guide.getByText(name, { selector: 'summary *' }).closest('details') as HTMLElement;
    // Trip 1: the demo user owns it and holds its fund.
    expect(await within(role('Thủ quỹ')).findByText('Bạn')).toBeInTheDocument();
    expect(role('Chủ chuyến')).toHaveAttribute('open');
    expect(within(role('Chủ chuyến')).getByText('Chọn ai được sửa kế hoạch')).toBeVisible();
    expect(role('Thành viên')).toHaveAttribute('open');
    // An owner is not listed as a plan editor; that role stays folded.
    expect(role('Người sửa kế hoạch')).not.toHaveAttribute('open');
  });

  it('as owner: shows roles and invitations, invites, removes someone and limits plan editing', async () => {
    const user = renderAt(`/app/trips/${tripId}/crew`);
    const list = await screen.findByRole('list', { name: 'Thành viên và lời mời' });
    const me = within(list).getByText('Bạn Đồng Hành', named).closest('li') as HTMLElement;
    expect(within(me).getByText('bạn')).toBeInTheDocument();
    expect(within(me).getByText('Chủ chuyến')).toBeInTheDocument();
    expect(await within(me).findByText('Thủ quỹ')).toBeInTheDocument();
    expect(within(list).getByText('lan.chi@example.com')).toBeInTheDocument();

    const summary = screen.getByRole('complementary', { name: 'Tổng quan thành viên' });
    const pending = within(summary).getByText('Đang chờ').closest('div') as HTMLElement;
    expect(within(pending).getByText('2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mời thành viên' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mời thêm bạn đồng hành' });
    await user.type(within(dialog).getByLabelText('Email người được mời'), 'mai@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Gửi lời mời' }));
    expect(await within(list).findByText('mai@example.com')).toBeInTheDocument();
    expect(within(pending).getByText('3')).toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: 'Mời Bảo An ra khỏi chuyến' }));
    const confirm = await screen.findByRole('dialog', { name: 'Mời Bảo An ra khỏi chuyến?' });
    await user.click(within(confirm).getByRole('button', { name: 'Mời ra khỏi chuyến' }));
    await waitFor(() => expect(within(list).queryByText('Bảo An', named)).not.toBeInTheDocument());

    await user.click(within(summary).getByLabelText('Một số người'));
    await user.click(within(summary).getByRole('checkbox', { name: 'Thu Hà' }));
    await user.click(within(summary).getByRole('button', { name: 'Lưu' }));
    const thuHa = (await within(list).findByText('Thu Hà', named)).closest('li') as HTMLElement;
    expect(await within(thuHa).findByText('Sửa kế hoạch')).toBeInTheDocument();
  });

  it('accepts an invitation link, then the new member can leave the trip', async () => {
    const trips = createMockTripsRepository();
    const read = vi.spyOn(trips, 'get');
    const write = vi.spyOn(trips, 'changeMembers');
    const user = renderAt(`/invitations/local#token=${MOCK_INVITE.token}`, trips);
    expect(await screen.findByText('Hà Nội mùa thu')).toBeInTheDocument();
    // The token is taken out of the address bar as soon as it is read.
    expect(window.location.hash).toBe('');
    await user.click(screen.getByRole('button', { name: 'Tham gia chuyến đi' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hà Nội mùa thu' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /Thành viên/ }));
    const list = await screen.findByRole('list', { name: 'Thành viên và lời mời' });
    expect(within(list).getByText('Ngọc Anh', named)).toBeInTheDocument();
    // A member sees neither invitations nor the editing policy.
    expect(screen.queryByRole('tab', { name: /Đang chờ/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Ai được sửa kế hoạch')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Rời chuyến' }));
    const confirm = await screen.findByRole('dialog', { name: 'Rời “Hà Nội mùa thu”?' });
    await user.click(within(confirm).getByRole('button', { name: 'Rời chuyến' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    // A detail refetch after leaving can return 404 and unmount the row before it navigates.
    expect(write).toHaveBeenCalledTimes(1);
    expect(read.mock.invocationCallOrder.at(-1)).toBeLessThan(
      write.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('opens an invitation by its join code when there is no link', async () => {
    const user = renderAt('/invitations/local');
    await user.type(await screen.findByLabelText('Mã mời'), 'hano imua');
    await user.click(screen.getByRole('button', { name: 'Xem lời mời' }));
    expect(await screen.findByText('Ngọc Anh mời bạn tham gia')).toBeInTheDocument();
  });

  it('lists email invitations waiting for me on the dashboard and joins from there', async () => {
    const user = renderAt('/app');
    const pending = await screen.findByRole(
      'region',
      { name: '1 lời mời đang chờ bạn' },
      { timeout: 5000 },
    );
    expect(within(pending).getByText('Hà Nội mùa thu')).toBeInTheDocument();
    expect(within(pending).getByText(/Ngọc Anh mời bạn tham gia/)).toBeInTheDocument();
    await user.click(within(pending).getByRole('button', { name: 'Tham gia chuyến đi' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hà Nội mùa thu' }),
    ).toBeInTheDocument();
  });

  it('declines an email invitation and hides the list', async () => {
    const user = renderAt('/app');
    const pending = await screen.findByRole(
      'region',
      { name: '1 lời mời đang chờ bạn' },
      { timeout: 5000 },
    );
    await user.click(within(pending).getByRole('button', { name: 'Từ chối' }));
    expect(await screen.findByText('Đã từ chối lời mời.')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: '1 lời mời đang chờ bạn' }),
      ).not.toBeInTheDocument(),
    );
  });
});
