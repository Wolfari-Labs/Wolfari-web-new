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
import { ApiError } from '@/lib/api/client';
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
  it.each([20, 1] as const)(
    'creates a link and code for %i people and resets on close',
    async (maxUses) => {
      const trips = createMockTripsRepository();
      const crew = createMockCrewRepository(trips);
      const invite = vi.spyOn(crew, 'invite');
      const user = renderAt(`/app/trips/${tripId}/crew`, trips, crew);
      await user.click(await screen.findByRole('button', { name: 'Mời thành viên' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Mời thêm bạn đồng hành' }));
      await user.click(dialog.getByRole('tab', { name: 'Bằng link' }));
      expect(dialog.getByRole('radio', { name: /Cả nhóm.*20/ })).toBeChecked();
      if (maxUses === 1) await user.click(dialog.getByRole('radio', { name: 'Một người' }));
      await user.click(dialog.getByRole('button', { name: 'Tạo link mời' }));
      expect(await dialog.findByText('K4PX-R2VD')).toBeVisible();
      expect(dialog.getByRole('status')).toHaveTextContent(
        maxUses === 1 ? 'Một người' : /Cả nhóm.*20/,
      );
      expect(invite).toHaveBeenCalledExactlyOnceWith(tripId, expect.any(Number), {
        type: 'LINK',
        maxUses,
      });
      await user.click(dialog.getByText('Đóng', { selector: 'button' }));
      await user.click(screen.getByRole('button', { name: 'Mời thành viên' }));
      expect(screen.queryByText('K4PX-R2VD')).toBeNull();
      expect(screen.getByRole('radio', { name: /Cả nhóm.*20/ })).toBeChecked();
      await user.click(screen.getByRole('button', { name: 'Xem lại mã mời' }));
      const ticket = within(await screen.findByRole('dialog', { name: 'Phiếu mời' }));
      expect(await ticket.findByText('K4PX-R2VD')).toBeVisible();
      expect(ticket.getByRole('img', { name: 'Mã QR lời mời' })).toBeVisible();
      expect(invite).toHaveBeenCalledTimes(1);
      expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('K4PX-R2VD');

      await user.keyboard('{Escape}');
      const created = (await crew.invitations(tripId)).find((item) => item.code_hint === 'R2VD');
      if (!created) throw new Error('Missing invitation');
      await crew.revoke(tripId, created);
      await user.click(screen.getByRole('button', { name: 'Xem lại mã mời' }));
      expect(await screen.findByText('Không thể mở lại phiếu mời này.')).toBeVisible();
      expect(screen.queryByText('K4PX-R2VD')).toBeNull();
    },
  );
  it('opens a previously created ticket in a fresh app and replaces just that link', async () => {
    const trips = createMockTripsRepository();
    const crew = createMockCrewRepository(trips);
    const original = await crew.invite(tripId, (await trips.get(tripId)).membership_revision, {
      type: 'LINK',
      maxUses: 20,
    });
    const read = vi.spyOn(crew, 'ticket');
    const user = renderAt(`/app/trips/${tripId}/crew`, trips, crew);
    await user.click(await screen.findByRole('tab', { name: 'Đang chờ 3' }));
    expect(read).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Xem lại mã mời' }));
    const ticket = within(await screen.findByRole('dialog', { name: 'Phiếu mời' }));
    expect(await ticket.findByText('K4PX-R2VD')).toBeVisible();
    await user.click(ticket.getByRole('button', { name: 'Tạo mã mới' }));
    await user.click(ticket.getByRole('button', { name: 'Xác nhận tạo mã mới' }));
    expect(await screen.findByText('Q82B-M9TV')).toBeVisible();
    const list = await crew.invitations(tripId);
    expect(list.find((entry) => entry.id === original.invitation.id)?.status).toBe('REVOKED');
    expect(list.find((entry) => entry.code_hint === 'Q7KM')?.status).toBe('PENDING');
  });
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
    await user.click(await screen.findByRole('button', { name: 'Tuỳ chọn cho Bảo An' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Mời Bảo An ra khỏi chuyến' }));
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
  it('says what a former holder still has to settle, and copes with a reason it does not know', async () => {
    const trips = createMockTripsRepository();
    const crew = createMockCrewRepository(trips);
    const preview = crew.previewDeparture;
    vi.spyOn(crew, 'previewDeparture').mockImplementation(async (id, memberId) => ({
      ...(await preview(id, memberId)),
      can_leave: false,
      blockers: [
        { kind: 'UNSETTLED_HOLDER_MONEY', count: 2 },
        { kind: 'SOMETHING_NEWER' as 'UNSETTLED_HOLDER_MONEY', count: 1 },
      ],
    }));
    const user = renderAt(`/app/trips/${tripId}/crew`, trips, crew);
    await user.click(await screen.findByRole('button', { name: 'Tuỳ chọn cho Bảo An' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Mời Bảo An ra khỏi chuyến' }));
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Mời Bảo An ra khỏi chuyến?' }),
    );
    expect(
      await dialog.findByText('Còn khoản tiền thủ quỹ cũ phải bàn giao hoặc đối chiếu xong. (2)'),
    ).toBeVisible();
    expect(dialog.getByText('Còn việc cần xử lý xong trước khi rời chuyến.')).toBeVisible();
    expect(dialog.getByRole('button', { name: 'Mời ra khỏi chuyến' })).toBeDisabled();
  });
  it('explains what each role may do, folded, and marks the roles you hold', async () => {
    const user = renderAt(`/app/trips/${tripId}/crew`);
    const guide = within(await screen.findByRole('region', { name: 'Ai làm được gì' }));
    const role = (name: string) =>
      guide.getByText(name, { selector: 'summary *' }).closest('details') as HTMLElement;
    // Trip 1: the demo user owns it and holds its fund; an owner is not listed as a plan editor.
    expect(await within(role('Thủ quỹ')).findByText('Bạn')).toBeInTheDocument();
    expect(within(role('Chủ chuyến')).getByText('Bạn')).toBeInTheDocument();
    expect(within(role('Người sửa kế hoạch')).queryByText('Bạn')).toBeNull();
    expect(role('Chủ chuyến')).not.toHaveAttribute('open');
    await user.click(guide.getByText('Chủ chuyến', { selector: 'summary *' }));
    expect(role('Chủ chuyến')).toHaveAttribute('open');
    expect(within(role('Chủ chuyến')).getByText('Chọn ai được sửa kế hoạch')).toBeVisible();
  });

  it('as owner: shows roles and invitations, invites, removes someone and limits plan editing', async () => {
    const user = renderAt(`/app/trips/${tripId}/crew`);
    const list = await screen.findByRole('list', { name: 'Thành viên và lời mời' });
    const me = within(list).getByText('Bạn Đồng Hành', named).closest('li') as HTMLElement;
    expect(within(me).getByText('(bạn)')).toBeInTheDocument();
    expect(within(me).getByText('Chủ chuyến')).toBeInTheDocument();
    expect(await within(me).findByText('Thủ quỹ')).toBeInTheDocument();
    const people = () => within(screen.getByRole('list', { name: 'Thành viên và lời mời' }));

    await user.click(await screen.findByRole('tab', { name: 'Đang chờ 2' }));
    expect(people().getByText('lan.chi@example.com')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mời thành viên' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mời thêm bạn đồng hành' });
    await user.type(within(dialog).getByLabelText('Email người được mời'), 'mai@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Gửi lời mời' }));
    expect(await people().findByText('mai@example.com')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Đang chờ 3' })).toBeInTheDocument();

    // Someone who said no can be asked once more, but not twice.
    await user.click(screen.getByRole('tab', { name: 'Lời mời cũ 1' }));
    await user.click(screen.getByRole('button', { name: 'Mời lại tuan.kiet@example.com' }));
    expect(await screen.findByRole('tab', { name: 'Đang chờ 4' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Mời lại/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Trong chuyến 4' }));
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn cho Bảo An' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Mời Bảo An ra khỏi chuyến' }));
    const confirm = await screen.findByRole('dialog', { name: 'Mời Bảo An ra khỏi chuyến?' });
    await user.click(within(confirm).getByRole('button', { name: 'Mời ra khỏi chuyến' }));
    await waitFor(() => expect(people().queryByText('Bảo An', named)).not.toBeInTheDocument());
  });

  it('shows who a change of editing rights would mean before it is saved', async () => {
    const trips = createMockTripsRepository();
    const crew = createMockCrewRepository(trips);
    const save = vi.spyOn(crew, 'setPolicy');
    const user = renderAt(`/app/trips/${tripId}/crew`, trips, crew);
    const list = await screen.findByRole('list', { name: 'Thành viên và lời mời' });
    const row = (name: string) =>
      within(within(list).getByText(name, named).closest('li') as HTMLElement);
    expect(await row('Thu Hà').findByText('Sửa kế hoạch')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Một số người' }));
    expect(row('Thu Hà').queryByText('Sửa kế hoạch')).toBeNull();
    expect(row('Bạn Đồng Hành').getByText('Sửa kế hoạch')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Thu Hà' }));
    expect(row('Thu Hà').getByText('Sửa kế hoạch')).toBeInTheDocument();
    expect(row('Minh Quân').queryByText('Sửa kế hoạch')).toBeNull();
    expect(save).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(row('Minh Quân').getByText('Sửa kế hoạch')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Chỉ chủ chuyến' }));
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Đã lưu quyền sửa kế hoạch.')).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(1);
    expect(row('Thu Hà').queryByText('Sửa kế hoạch')).toBeNull();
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
    await user.type(await screen.findByLabelText('Mã mời'), 'hano m2th');
    await user.click(screen.getByRole('button', { name: 'Xem lời mời' }));
    expect(await screen.findByText('Ngọc Anh mời bạn tham gia')).toBeInTheDocument();
    // The ticket has turned over: the keyboard is on the main button.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tham gia chuyến đi' })).toHaveFocus(),
    );

    // Back to an empty front for another code.
    await user.click(screen.getByRole('button', { name: 'Nhập mã khác' }));
    expect(screen.getByLabelText('Mã mời')).toHaveValue('');
    expect(screen.getByLabelText('Mã mời')).toHaveFocus();
  });

  it('opens the join code page from the account menu', async () => {
    const user = renderAt('/app');
    await user.click(await screen.findByRole('button', { name: 'Tài khoản' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Nhập mã mời' }));
    expect(await screen.findByLabelText('Mã mời')).toHaveValue('');
    expect(window.location.pathname).toBe('/invitations');
  });

  it('says what is wrong with a join code and lets it be corrected', async () => {
    const crew = createMockCrewRepository(createMockTripsRepository());
    const preview = vi.spyOn(crew, 'preview');
    const user = renderAt('/invitations', undefined, crew);
    const code = await screen.findByLabelText('Mã mời');
    const open = screen.getByRole('button', { name: 'Xem lời mời' });
    await user.click(open);
    expect(screen.getByRole('alert')).toHaveTextContent('Bạn chưa nhập mã.');
    await user.type(code, 'HAN0-M');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(open);
    expect(screen.getByRole('alert')).toHaveTextContent('Còn thiếu 3 ký tự.');
    expect(preview).not.toHaveBeenCalled();

    await user.type(code, '2TT');
    await user.click(open);
    expect(await screen.findByRole('alert')).toHaveTextContent('mã chưa đúng');
    expect(preview).toHaveBeenLastCalledWith({ code: 'HAN0-M2TT' });

    // The server is out of reach: the code is fine, and the same one can be tried again.
    preview.mockRejectedValueOnce(new ApiError({ status: 0, code: 'NETWORK_ERROR' }));
    await user.type(code, '{End}{Backspace}H');
    await user.click(open);
    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được máy chủ.');
    await user.click(open);
    expect(await screen.findByText('Ngọc Anh mời bạn tham gia')).toBeInTheDocument();
    expect(preview).toHaveBeenCalledTimes(3);
  });

  it('shows a closed invitation without buttons to answer it', async () => {
    const crew = createMockCrewRepository(createMockTripsRepository());
    const found = await crew.preview({ code: MOCK_INVITE.code });
    vi.spyOn(crew, 'preview').mockResolvedValue({ ...found, status: 'EXPIRED' });
    renderAt(`/invitations#code=${MOCK_INVITE.code}`, undefined, crew);
    expect(await screen.findByText('Lời mời đã hết hạn. Hãy xin một lời mời mới.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nhập mã khác' })).toBeEnabled();
    // The next visit starts with an empty form.
    expect(sessionStorage.getItem('wolfari.invitation')).toBeNull();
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
