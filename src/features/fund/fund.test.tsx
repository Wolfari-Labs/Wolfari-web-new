import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockFundRepository } from './fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';

function renderFund(tripIndex: number, search = '', fund = createMockFundRepository()) {
  const trip = MOCK_TRIPS[tripIndex];
  if (!trip) throw new Error('missing mock trip');
  window.history.pushState({}, '', `/app/trips/${trip.id}/budget${search}`);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips: createMockTripsRepository(),
        plan: createMockPlanRepository(),
        fund,
        crew: createMockCrewRepository(),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

/** "2.200.000 ₫" with any kind of space before the currency sign. */
const vnd = (amount: string) => new RegExp(`^${amount.replaceAll('.', '\\.')}\\s₫$`);

describe('group fund page', () => {
  it('requires fresh explicit consent before confirming a payment to the previous holder', async () => {
    const fund = createMockFundRepository();
    const read = fund.requests;
    fund.requests = async (id) => {
      const requests = await read(id);
      for (const row of requests.flatMap((request) => request.contributions)) {
        if (row.status !== 'TRANSFER_REPORTED') continue;
        row.previous_holder_confirmation_required = true;
        row.recipient_holder_user_id = 'former-holder';
        row.available_actions = ['CONFIRM_RECEIVED'];
      }
      return requests;
    };
    const write = vi.spyOn(fund, 'contributionAction');
    const user = renderFund(0, '?tab=contributions', fund);
    await user.click(await screen.findByRole('button', { name: 'Đã nhận' }));
    let dialog = within(
      await screen.findByRole('dialog', { name: 'Xác nhận tiền đã được bàn giao' }),
    );
    expect(dialog.getByRole('button', { name: 'Đã nhận' })).toBeDisabled();
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByRole('button', { name: 'Huỷ' }));
    expect(write).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Đã nhận' }));
    dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByRole('checkbox')).not.toBeChecked();
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByRole('button', { name: 'Đã nhận' }));
    expect(write).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ status: 'TRANSFER_REPORTED' }),
      { action: 'confirm', previousHolderTransferConfirmed: true },
    );
  });

  it('hides invalid QR and unavailable reports, and requires a reason to reissue', async () => {
    const fund = createMockFundRepository();
    const read = fund.requests;
    fund.requests = async (id) => {
      const requests = await read(id);
      for (const row of requests.flatMap((request) => request.contributions)) {
        if (row.status !== 'PENDING' || row.replaces_contribution_id) continue;
        row.instruction_valid = false;
        row.instruction_invalid_reason = 'DESTINATION_HOLDER_CHANGED';
        row.available_actions = ['REISSUE'];
      }
      return requests;
    };
    const write = vi.spyOn(fund, 'contributionAction');
    const user = renderFund(3, '?tab=contributions', fund);
    expect(await screen.findByText(/Thủ quỹ đã thay đổi/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Thanh toán' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tôi đã chuyển' })).toBeNull();
    expect(screen.queryByText('Chuyển khoản góp quỹ tới')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cấp lại khoản góp' }));
    const dialog = within(await screen.findByRole('dialog'));
    const submit = dialog.getByRole('button', { name: 'Cấp lại khoản góp' });
    expect(submit).toBeDisabled();
    await user.type(dialog.getByLabelText('Lý do'), 'Đổi thủ quỹ');
    await user.click(submit);
    expect(write).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), {
      action: 'reissue',
      reason: 'Đổi thủ quỹ',
    });
    expect(await screen.findByText('Khoản góp mới thay cho khoản đã huỷ')).toBeVisible();
    expect(screen.getByText('Đã thay bằng khoản góp mới')).toBeVisible();
  });

  it('obeys empty viewer actions and explains why an expense cannot be confirmed', async () => {
    const fund = createMockFundRepository();
    const read = fund.expenses;
    fund.expenses = async (id) =>
      (await read(id)).map((expense) => ({
        ...expense,
        available_actions: [],
        shortfall_amount: '1400000',
      }));
    const get = fund.get;
    fund.get = async (id) => {
      const row = await get(id);
      return (
        row && {
          ...row,
          viewer: { is_owner: true, is_holder: true, can_create_contribution_request: false },
        }
      );
    };
    renderFund(0, '', fund);
    const card = (await screen.findByText('Vé cáp treo Bà Nà (4 người)')).closest(
      'li',
    ) as HTMLElement;
    expect(within(card).getByText('Quỹ còn thiếu')).toHaveTextContent(/1\.400\.000/);
    expect(within(card).queryByRole('button', { name: 'Duyệt chi' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Từ chối' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tạo đợt thu' })).toBeDisabled();
  });
  it('as holder: blocks an expense the balance cannot cover, then confirms money in and pays it', async () => {
    const user = renderFund(0);
    const card = await screen.findByRole('region', { name: 'Số dư và ngân sách' });
    // Everything in the fund is free to use, so the amount is written once.
    expect(within(card).getByText(vnd('2.200.000'))).toBeInTheDocument();
    expect(await within(card).findByText(vnd('3.600.000'))).toBeInTheDocument();

    const cableCar = (await screen.findByText('Vé cáp treo Bà Nà (4 người)')).closest(
      'li',
    ) as HTMLElement;
    await user.click(within(cableCar).getByRole('button', { name: 'Duyệt chi' }));
    expect(
      await screen.findByText('Số dư khả dụng của quỹ không đủ cho khoản chi này.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Đóng góp' }));
    const reported = (
      await within(screen.getByRole('tabpanel')).findByText('Bảo An', { selector: '.truncate' })
    ).closest('li') as HTMLElement;
    await user.click(within(reported).getByRole('button', { name: 'Đã nhận' }));
    expect(await within(card).findByText(vnd('5.200.000'))).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Chi tiêu' }));
    const again = (await screen.findByText('Vé cáp treo Bà Nà (4 người)')).closest(
      'li',
    ) as HTMLElement;
    await user.click(within(again).getByRole('button', { name: 'Duyệt chi' }));
    expect(await within(card).findByText(vnd('1.600.000'))).toBeInTheDocument();
    // The row moved to the paid group and is still the same row.
    expect(within(again).getByText('Đã chi')).toBeInTheDocument();
    expect(await screen.findByText('Đã duyệt và trừ tiền quỹ.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mục khác' }));
    await user.click(await screen.findByRole('menuitemradio', { name: /Sổ quỹ/ }));
    const ledger = await screen.findByRole('list', { name: 'Sổ quỹ' });
    expect(within(ledger).getAllByRole('listitem')[0]).toHaveTextContent('Vé cáp treo');
  });

  it('as member: reports a transfer and adds an expense for the holder to approve', async () => {
    const user = renderFund(3, '?tab=contributions');
    expect(await screen.findByText('Chuyển khoản góp quỹ tới')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Tôi đã chuyển' }));
    expect(await screen.findByText('Chờ xác nhận')).toBeInTheDocument();
    // Only the holder confirms money; a member never sees that action.
    expect(screen.queryByRole('button', { name: 'Đã nhận' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm khoản chi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Khoản chi mới' });
    await user.type(within(dialog).getByLabelText('Nội dung'), 'Bánh mì sáng');
    await user.type(within(dialog).getByLabelText('Số tiền (VND)'), '120000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu khoản chi' }));
    await user.click(screen.getByRole('tab', { name: 'Chi tiêu' }));
    const added = (await screen.findByText('Bánh mì sáng')).closest('li') as HTMLElement;
    expect(within(added).getByText('Chờ duyệt')).toBeInTheDocument();
    expect(within(added).queryByRole('button', { name: 'Duyệt chi' })).not.toBeInTheDocument();
  });

  it('lets the owner set up a fund when the trip has none', async () => {
    const user = renderFund(1);
    expect(await screen.findByText('Chuyến đi chưa có quỹ chung')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lập quỹ chung' }));
    const dialog = await screen.findByRole('dialog', { name: 'Lập quỹ chung' });
    await user.selectOptions(within(dialog).getByLabelText('Ngân hàng'), 'VCB');
    await user.type(within(dialog).getByLabelText('Số tài khoản'), '0123456789');
    await user.type(within(dialog).getByLabelText('Tên chủ tài khoản'), 'nguyen van a');
    await user.click(within(dialog).getByRole('button', { name: 'Lập quỹ' }));
    expect(await screen.findByText('Quỹ đang còn')).toBeInTheDocument();
    expect(screen.getByText('Thủ quỹ chưa xác nhận tài khoản nhận tiền')).toBeInTheDocument();
  });
});
