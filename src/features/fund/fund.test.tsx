import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockFundRepository } from './fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';

function renderFund(tripIndex: number, search = '') {
  const trip = MOCK_TRIPS[tripIndex];
  if (!trip) throw new Error('missing mock trip');
  window.history.pushState({}, '', `/app/trips/${trip.id}/budget${search}`);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips: createMockTripsRepository(),
        plan: createMockPlanRepository(),
        fund: createMockFundRepository(),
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
  it('as holder: blocks an expense the balance cannot cover, then confirms money in and pays it', async () => {
    const user = renderFund(0);
    const balance = await screen.findByText('Số dư quỹ');
    const card = balance.closest('div.overflow-hidden') as HTMLElement;
    // Balance and available balance are equal here.
    expect(within(card).getAllByText(vnd('2.200.000'))).toHaveLength(2);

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
    expect(await within(card).findAllByText(vnd('5.200.000'))).toHaveLength(2);

    await user.click(screen.getByRole('tab', { name: 'Chi tiêu' }));
    const again = (await screen.findByText('Vé cáp treo Bà Nà (4 người)')).closest(
      'li',
    ) as HTMLElement;
    await user.click(within(again).getByRole('button', { name: 'Duyệt chi' }));
    expect(await within(card).findAllByText(vnd('1.600.000'))).toHaveLength(2);
    expect(within(again).getByText('Đã chi')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Sổ quỹ' }));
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
    expect(await screen.findByText('Số dư quỹ')).toBeInTheDocument();
    expect(screen.getByText('Thủ quỹ chưa xác nhận tài khoản nhận tiền')).toBeInTheDocument();
  });
});
