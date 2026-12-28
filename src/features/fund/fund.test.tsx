import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockFundRepository, createMockFundWorld } from './fund-repository.mock';
import { GIA_BAO, handOver, LINH } from './fund-test-kit';
import { MOCK_USER } from '@/features/auth/auth-repository.mock';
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
    await user.click(dialog.getByRole('button', { name: 'Đóng' }));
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
    const world = createMockFundWorld({ autoConfirm: false });
    // The Fund went to Gia Bảo and back, so the old code is dead for everyone.
    await handOver(world, 3, LINH, GIA_BAO);
    await handOver(world, 3, GIA_BAO, LINH);
    const fund = createMockFundRepository(MOCK_USER.id, world);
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
    expect(await screen.findByText(/Thủ quỹ đã đổi\. Đừng chuyển theo mã cũ/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Thanh toán' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tôi đã chuyển' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cấp mã mới' }));
    const dialog = within(await screen.findByRole('dialog'));
    const submit = dialog.getByRole('button', { name: 'Cấp mã mới' });
    expect(submit).toBeDisabled();
    await user.type(dialog.getByLabelText('Lý do'), 'Đổi thủ quỹ');
    await user.click(submit);
    expect(write).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), {
      action: 'reissue',
      reason: 'Đổi thủ quỹ',
    });
    expect(await screen.findByText('Mã mới thay cho mã cũ đã huỷ')).toBeVisible();
    expect(screen.getByText('Đã thay bằng mã mới')).toBeVisible();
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
    const user = renderFund(0, '', fund);
    const card = (await screen.findByText('Vé cáp treo Bà Nà (4 người)')).closest(
      'li',
    ) as HTMLElement;
    expect(within(card).getByText('Quỹ còn thiếu')).toHaveTextContent(/1\.400\.000/);
    expect(within(card).queryByRole('button', { name: 'Duyệt chi' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Từ chối' })).toBeNull();
    // Asking for money belongs with the contributions.
    expect(screen.queryByRole('button', { name: 'Tạo đợt thu' })).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Đóng góp' }));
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
    // The balance cannot cover it yet, so the row says how much is missing instead of offering it.
    expect(within(cableCar).getByText('Quỹ còn thiếu')).toHaveTextContent(/1\.400\.000/);
    expect(within(cableCar).queryByRole('button', { name: 'Duyệt chi' })).toBeNull();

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
    const approve = within(await screen.findByRole('dialog', { name: /^Duyệt “Vé cáp treo/ }));
    expect(approve.getByText('Sau khi duyệt còn').parentElement).toHaveTextContent(/1\.600\.000/);
    await user.click(approve.getByRole('button', { name: 'Duyệt chi' }));
    expect(await within(card).findByText(vnd('1.600.000'))).toBeInTheDocument();
    // The row moved to the paid group and is still the same row.
    const rows = within(again.closest('ul') as HTMLElement).getAllByRole('listitem');
    const paidGroup = rows.findIndex((row) => row.textContent?.startsWith('Đã chi'));
    expect(rows.indexOf(again)).toBeGreaterThan(paidGroup);
    expect(within(again).queryByRole('button')).toBeNull();
    expect(await screen.findByText('Đã duyệt và trừ tiền quỹ.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mục khác' }));
    await user.click(await screen.findByRole('menuitemradio', { name: /Sổ quỹ/ }));
    const ledger = await screen.findByRole('list', { name: 'Sổ quỹ' });
    expect(within(ledger).getAllByRole('listitem')[0]).toHaveTextContent('Vé cáp treo');
  });

  it('as member: reports a transfer and adds an expense for the holder to approve', async () => {
    const user = renderFund(3, '?tab=contributions');
    // Where to send the money and saying it was sent are both in the payment window.
    await user.click(await screen.findByRole('button', { name: 'Thanh toán' }));
    await user.click(await screen.findByRole('button', { name: 'Tôi đã chuyển' }));
    expect(await screen.findByText('Chờ xác nhận')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Only the holder confirms money; a member never sees that action.
    expect(screen.queryByRole('button', { name: 'Đã nhận' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm khoản chi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Khoản chi mới' });
    await user.type(within(dialog).getByLabelText('Nội dung'), 'Bánh mì sáng');
    await user.type(within(dialog).getByLabelText('Số tiền (VND)'), '120000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu khoản chi' }));
    // The page goes to the expenses by itself, where the new one waits.
    const added = (await screen.findByText('Bánh mì sáng')).closest('li') as HTMLElement;
    expect(within(added).getByText('Chờ duyệt')).toBeInTheDocument();
    expect(within(added).queryByRole('button', { name: 'Duyệt chi' })).not.toBeInTheDocument();
  });

  it('adds a quick expense with its category chosen and says what it does to the budget', async () => {
    const user = renderFund(0);
    await user.click(await screen.findByRole('button', { name: 'Thêm khoản chi Mua sắm' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Khoản chi mới' }));
    expect(dialog.getByRole('radio', { name: 'Mua sắm' })).toBeChecked();
    expect(dialog.getByText('Nhập số tiền để xem quỹ có đủ không.')).toBeVisible();
    const amount = dialog.getByLabelText('Số tiền (VND)');
    // 2.200.000 in the fund; 4.600.000 of the budget not spoken for.
    await user.type(amount, '1200000');
    expect(dialog.getByText(/Quỹ đủ tiền, duyệt xong còn 1\.000\.000/)).toBeVisible();
    await user.type(amount, '{Backspace}'.repeat(9) + '3000000');
    expect(dialog.getByText(/Quỹ còn thiếu 800\.000/)).toBeVisible();
    await user.type(amount, '{Backspace}'.repeat(9) + '5000000');
    expect(dialog.getByText(/Vượt ngân sách 400\.000/)).toBeVisible();
  });

  it('points out the expenses of one category or one card, and lets go again', async () => {
    const user = renderFund(0);
    const seePaid = await screen.findByRole('button', { name: 'Xem 2 khoản' });
    await user.click(seePaid);
    expect(seePaid).toHaveAttribute('aria-pressed', 'true');
    const stay = screen.getByRole('button', { name: /^Lưu trú 2\.000\.000/ });
    await user.click(stay);
    expect(stay).toHaveAttribute('aria-pressed', 'true');
    expect(seePaid).toHaveAttribute('aria-pressed', 'false');
    await user.click(stay);
    expect(stay).toHaveAttribute('aria-pressed', 'false');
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
    expect(await screen.findByText('Số dư quỹ')).toBeInTheDocument();
    expect(screen.getByText('Thủ quỹ chưa xác nhận tài khoản nhận tiền')).toBeInTheDocument();
  });
});
