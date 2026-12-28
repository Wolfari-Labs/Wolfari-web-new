import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from './fund-repository.mock';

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

const vnd = (amount: string) => new RegExp(`${amount.replaceAll('.', '\\.')}\\s₫`);
/** The KPI card that shows the Fund balance. */
const balanceCard = async () => screen.findByRole('region', { name: 'Số dư và ngân sách' });
async function confirmIn(name: string, user: ReturnType<typeof userEvent.setup>) {
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name }));
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:receipt');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('shared fund: online payment', () => {
  it('pays a contribution through payOS and shows only what the server reports', async () => {
    const user = renderFund(3, '?tab=contributions');
    await user.click(await screen.findByRole('button', { name: 'Thanh toán' }));
    const dialog = await screen.findByRole('dialog', { name: /Góp quỹ 2\.000\.000/ });
    expect(await within(dialog).findByText('0071000123456')).toBeInTheDocument();
    expect(within(dialog).getByRole('img', { name: /Mã VietQR/ })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Thanh toán qua payOS' }));
    expect(
      await within(dialog).findByText('Đang chờ bạn thanh toán trên payOS'),
    ).toBeInTheDocument();
    const link = within(dialog).getByRole('link', { name: /Mở trang thanh toán payOS/ });
    expect(link).toHaveAttribute('target', '_blank');
    // While the payment runs, a manual report would race it.
    expect(within(dialog).getByRole('button', { name: 'Tôi đã chuyển' })).toBeDisabled();
    expect(within(dialog).queryByRole('button', { name: 'Thanh toán qua payOS' })).toBeNull();

    // The mock "webhook" lands after a few reads; the page books nothing by itself.
    for (let read = 0; read < 4 && !screen.queryByText('payOS: Quỹ đã nhận tiền'); read++) {
      const check = screen.queryByRole('button', { name: 'Kiểm tra lại' });
      if (check) await user.click(check);
    }
    expect(await screen.findByText('payOS: Quỹ đã nhận tiền')).toBeInTheDocument();
    expect(await within(await balanceCard()).findAllByText(vnd('5.250.000'))).not.toHaveLength(0);
  });

  it('reads the Fund again after payOS sends the payer back, without trusting the hint', async () => {
    renderFund(3, '?provider=PAYOS&status=PAID&orderCode=123');
    expect(await screen.findByText(/Bạn vừa quay lại từ payOS/)).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe('?tab=contributions'));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Đóng góp' })).toHaveAttribute(
        'aria-selected',
        'true',
      ),
    );
    // Still owed: the return page proves nothing.
    expect(await screen.findByText('Chưa đóng')).toBeInTheDocument();
  });
});

describe('shared fund: receipts', () => {
  it('attaches a receipt to a new expense and opens it from the list', async () => {
    const user = renderFund(0);
    await user.click(await screen.findByRole('button', { name: 'Thêm khoản chi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Khoản chi mới' });
    await user.type(within(dialog).getByLabelText('Nội dung'), 'Bánh mì sáng');
    await user.type(within(dialog).getByLabelText('Số tiền (VND)'), '120000');
    await user.upload(
      within(dialog).getByLabelText('Biên lai (không bắt buộc)'),
      new File(['png'], 'bill.png', { type: 'image/png' }),
    );
    expect(within(dialog).getByText('bill.png')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Lưu khoản chi' }));

    await user.click(await screen.findByRole('button', { name: 'Xem biên lai của Bánh mì sáng' }));
    const viewer = await screen.findByRole('dialog', { name: 'Biên lai: Bánh mì sáng' });
    expect(
      await within(viewer).findByRole('img', { name: 'Biên lai của Bánh mì sáng' }),
    ).toHaveAttribute('src', 'blob:receipt');
    expect(within(viewer).getByRole('button', { name: 'Tải về' })).toBeInTheDocument();
  });
});

describe('shared fund: reconciliation', () => {
  it('lets the Holder record how a bank transfer and a payment exception were handled', async () => {
    const user = renderFund(0, '?tab=reconcile');
    const transfers = await screen.findByRole('list', { name: 'Tiền về tài khoản' });
    await user.click(within(transfers).getByRole('button', { name: 'Ghi nhận cách xử lý' }));
    let dialog = await screen.findByRole('dialog', { name: 'Ghi nhận cách xử lý giao dịch' });
    await user.click(within(dialog).getByLabelText('Đã trả lại người gửi'));
    await user.type(within(dialog).getByLabelText('Ghi chú'), 'Đã chuyển trả Bảo An');
    await confirmIn('Ghi nhận cách xử lý', user);
    expect(
      await within(transfers).findByText(
        'Đã trả lại người gửi · Bạn Đồng Hành: Đã chuyển trả Bảo An',
      ),
    ).toBeInTheDocument();

    const exceptions = screen.getByRole('list', { name: 'Thanh toán cần xem lại' });
    await user.click(within(exceptions).getByRole('button', { name: 'Không ảnh hưởng số dư' }));
    dialog = await screen.findByRole('dialog', { name: 'Đánh dấu không ảnh hưởng số dư' });
    await user.type(within(dialog).getByLabelText('Lý do'), 'Link hết hạn, chưa trả tiền');
    await confirmIn('Không ảnh hưởng số dư', user);
    expect(await within(exceptions).findByText('Link hết hạn, chưa trả tiền')).toBeInTheDocument();
    expect(within(exceptions).queryByRole('button', { name: 'Ghi nhận tiền' })).toBeNull();
  });

  it('shows the Owner who is not the Holder the lists without the Holder actions', async () => {
    renderFund(3, '?tab=reconcile');
    expect(await screen.findByText(/Chỉ thủ quỹ xử lý được các mục này/)).toBeInTheDocument();
    expect(await screen.findByText('Không có thanh toán nào cần xem lại.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ghi nhận cách xử lý' })).toBeNull();
    expect(screen.queryByText('Tra cứu thanh toán')).toBeNull();
  });
});

describe('shared fund: refunds', () => {
  it('as recipient: confirms a refund and the Fund pays it out', async () => {
    const user = renderFund(3, '?tab=refunds');
    const list = await screen.findByRole('list', { name: 'Các khoản hoàn tiền' });
    expect(within(list).getByText('Chờ xác nhận đã nhận')).toBeInTheDocument();
    // Only the Holder reports a refund as paid; the recipient never sees it.
    expect(within(list).queryByRole('button', { name: 'Báo đã chuyển' })).toBeNull();
    await user.click(within(list).getByRole('button', { name: 'Đã nhận tiền' }));
    await confirmIn('Đã nhận tiền', user);
    expect(await within(list).findByText('Đã nhận')).toBeInTheDocument();
    expect(await within(await balanceCard()).findByText(vnd('2.950.000'))).toBeInTheDocument();
  });

  it('as Owner and Holder: creates a refund, which reserves money, then reports it paid', async () => {
    const user = renderFund(0, '?tab=refunds');
    await user.click(await screen.findByRole('button', { name: 'Tạo khoản hoàn' }));
    const dialog = await screen.findByRole('dialog', { name: 'Khoản hoàn tiền mới' });
    await user.click(within(dialog).getByRole('button', { name: 'Thu Hà' }));
    await user.type(within(dialog).getByLabelText('Số tiền hoàn (VND)'), '150000');
    await user.type(within(dialog).getByLabelText('Lý do hoàn tiền'), 'Về sớm một ngày');
    await confirmIn('Tạo khoản hoàn', user);

    const list = await screen.findByRole('list', { name: 'Các khoản hoàn tiền' });
    expect(await within(list).findByText('Về sớm một ngày')).toBeInTheDocument();
    // The balance is the same money; part of it is now kept aside.
    expect(await screen.findByText(vnd('2.050.000'))).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: 'Báo đã chuyển' }));
    await confirmIn('Báo đã chuyển', user);
    expect(await within(list).findByText('Chờ xác nhận đã nhận')).toBeInTheDocument();
    // Thu Hà confirms, not the Holder who paid.
    expect(
      within(list).queryByRole('button', { name: /Đã nhận tiền|Xác nhận đã hoàn/ }),
    ).toBeNull();
  });
});

describe('shared fund: hand-over and closure', () => {
  it('accepts a Holder hand-over, which freezes new spending, then confirms as new Holder', async () => {
    const user = renderFund(3, '?tab=manage');
    await user.click(await screen.findByRole('button', { name: 'Đồng ý nhận giữ quỹ' }));
    await confirmIn('Đồng ý nhận giữ quỹ', user);
    expect(await screen.findByLabelText('Bản chốt khi nhận bàn giao')).toBeInTheDocument();

    const addExpense = screen.getByRole('button', { name: 'Thêm khoản chi' });
    expect(addExpense).toBeDisabled();
    // Why, and who has to do what, is written on the page: a disabled button has no tooltip.
    const why = 'Quỹ đang bàn giao nên tạm khoá. Còn chờ bạn xác nhận đã nhận đủ.';
    expect(addExpense).toHaveAccessibleDescription(why);
    expect(screen.getByText(why)).toBeVisible();
    await user.click(addExpense);
    expect(screen.queryByRole('dialog', { name: 'Khoản chi mới' })).toBeNull();

    // In the mock, Khánh Linh confirms her side as soon as the snapshot exists.
    expect(
      screen.getByText(/Khánh Linh đã báo giao tiền\. Đến lượt bạn xác nhận/),
    ).toBeInTheDocument();
    expect(screen.getByText('Thủ quỹ hiện tại vẫn là Khánh Linh.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Xác nhận đã nhận đủ' }));
    await confirmIn('Xác nhận đã nhận đủ', user);
    const past = await screen.findByText('Khánh Linh đã bàn giao cho Bạn');
    expect(past).not.toBeVisible();
    await user.click(screen.getByText(/^Lịch sử bàn giao/, { selector: 'summary' }));
    expect(past).toBeVisible();
    expect(addExpense).toBeEnabled();

    // The previous Holder's accounts are switched off: the new Holder is told to add one.
    const prompt = await screen.findByText('Cần tài khoản nhận tiền');
    expect(prompt.parentElement).toHaveTextContent('Bàn giao đã xong');

    const accounts = await screen.findByRole('list', { name: 'Thông tin nhận tiền' });
    expect(within(accounts).getByText('Đã tắt')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thêm tài khoản' }));
    const add = await screen.findByRole('dialog', { name: 'Thêm tài khoản nhận tiền' });
    await user.selectOptions(within(add).getByLabelText('Ngân hàng'), 'MB');
    await user.type(within(add).getByLabelText('Số tài khoản'), '0988 123 456');
    await user.type(within(add).getByLabelText('Tên chủ tài khoản'), 'ban dong hanh');
    await confirmIn('Lưu tài khoản', user);
    expect(await within(accounts).findByText('0988 1234 56')).toBeInTheDocument();
    expect(within(accounts).getByText('BAN DONG HANH')).toBeInTheDocument();

    await user.click(within(accounts).getByRole('button', { name: 'Xác nhận tài khoản' }));
    await confirmIn('Xác nhận tài khoản', user);
    await waitFor(() => expect(screen.queryByText('Cần tài khoản nhận tiền')).toBeNull());

    await user.click(screen.getByRole('tab', { name: 'Đóng góp' }));
    expect(await screen.findByRole('button', { name: 'Tạo đợt thu' })).toBeEnabled();
    expect(
      await screen.findByText(
        'Thủ quỹ đã đổi. Nếu bạn đã chuyển cho Khánh Linh, hãy bấm Tôi đã chuyển. Nếu chưa, hãy chờ mã mới.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Thanh toán' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cấp mã mới' })).toBeEnabled();
    // A member who already sent the money still needs to report it.
    await user.click(screen.getByRole('button', { name: 'Tôi đã chuyển' }));
    await confirmIn('Tôi đã chuyển', user);
    await user.click(await screen.findByRole('button', { name: 'Đã nhận' }));
    const review = within(
      await screen.findByRole('dialog', { name: 'Xác nhận tiền đã được bàn giao' }),
    );
    expect(
      review.getByText(/đã chuyển 2\.000\.000\s₫ cho Khánh Linh\. Bạn đã nhận lại chưa\?/),
    ).toBeVisible();
    expect(review.getByRole('button', { name: 'Đã nhận' })).toBeDisabled();
    await user.click(review.getByRole('checkbox'));
    await user.click(review.getByRole('button', { name: 'Đã nhận' }));
    expect(await within(await balanceCard()).findAllByText(vnd('5.250.000'))).not.toHaveLength(0);
  });

  it('lets the Owner edit, switch off and back on a receiving account the Holder confirms', async () => {
    const user = renderFund(0, '?tab=manage');
    const accounts = await screen.findByRole('list', { name: 'Thông tin nhận tiền' });
    expect(within(accounts).getByText('Thủ quỹ đã xác nhận')).toBeInTheDocument();

    await user.click(within(accounts).getByRole('button', { name: 'Sửa' }));
    const edit = await screen.findByRole('dialog', { name: 'Sửa tài khoản nhận tiền' });
    const save = within(edit).getByRole('button', { name: 'Lưu tài khoản' });
    expect(save).toBeDisabled();
    const number = within(edit).getByLabelText('Số tài khoản');
    await user.clear(number);
    await user.type(number, '12-34');
    expect(
      within(edit).getByText('Số tài khoản gồm 1–19 chữ cái hoặc chữ số.'),
    ).toBeInTheDocument();
    await user.clear(number);
    await user.type(number, '0071000999999');
    await user.click(save);
    // New recipient details need the Holder's consent again.
    expect(await within(accounts).findByText('Chờ thủ quỹ xác nhận')).toBeInTheDocument();
    expect(
      await screen.findByText('Xác nhận tài khoản nhận tiền để bắt đầu thu quỹ.'),
    ).toBeInTheDocument();
    await user.click(within(accounts).getByRole('button', { name: 'Xác nhận tài khoản' }));
    await confirmIn('Xác nhận tài khoản', user);
    expect(await within(accounts).findByText('Thủ quỹ đã xác nhận')).toBeInTheDocument();

    await user.click(within(accounts).getByRole('button', { name: 'Tắt' }));
    await confirmIn('Tắt', user);
    expect(await within(accounts).findByText('Đã tắt')).toBeInTheDocument();
    expect(
      await screen.findByText(/Thêm tài khoản ngân hàng của bạn rồi xác nhận nó/),
    ).toBeInTheDocument();
    await user.click(within(accounts).getByRole('button', { name: 'Bật lại' }));
    await confirmIn('Bật lại', user);
    expect(await within(accounts).findByText('Chờ thủ quỹ xác nhận')).toBeInTheDocument();
  });

  it('closes a settled Fund once every member confirms the same snapshot', async () => {
    const user = renderFund(2, '?tab=manage');
    expect(await screen.findByText('Đủ điều kiện')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bắt đầu chốt quỹ' }));
    await confirmIn('Bắt đầu chốt quỹ', user);

    await user.click(await screen.findByRole('button', { name: 'Xác nhận bản chốt' }));
    const dialog = await screen.findByRole('dialog', { name: 'Xác nhận bản chốt quỹ' });
    expect(dialog).toHaveTextContent('sau đó không mở lại được');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận bản chốt' }));
    expect((await screen.findAllByText('Đã đóng quỹ')).length).toBeGreaterThanOrEqual(2);
    // A closed Fund takes no new writes.
    expect(screen.getByRole('button', { name: 'Thêm khoản chi' })).toBeDisabled();
  });
});

describe('shared fund: notes outside the fund', () => {
  const notes = async () =>
    (await screen.findByRole('heading', { name: 'Chi ngoài quỹ' })).closest(
      'section',
    ) as HTMLElement;

  it('adds, edits and deletes notes without touching the balance', async () => {
    const user = renderFund(0);
    const section = await notes();
    expect(await within(section).findByText(/Taxi sân bay Đà Nẵng/)).toBeInTheDocument();
    const balance = within(await balanceCard()).getAllByText(/₫/)[0]?.textContent;

    await user.click(within(section).getByRole('button', { name: 'Thêm ghi chú' }));
    const form = await within(section).findByRole('form', { name: 'Ghi chú chi ngoài quỹ' });
    // Text is the only required field.
    const save = within(form).getByRole('button', { name: 'Lưu ghi chú' });
    expect(save).toBeDisabled();
    await user.type(within(form).getByLabelText('Nội dung'), 'Vé gửi xe máy');
    expect(save).toBeEnabled();
    await user.type(within(form).getByLabelText('Số tiền (VND, không bắt buộc)'), '50000');
    await user.selectOptions(within(form).getByLabelText('Người trả (không bắt buộc)'), 'Bảo An');
    await user.click(save);

    const added = (await within(section).findByText('Vé gửi xe máy')).closest('li') as HTMLElement;
    expect(added).toHaveTextContent(vnd('50.000'));
    expect(added).toHaveTextContent('Ghi bởi bạn · Bảo An trả');
    expect(within(await balanceCard()).getAllByText(/₫/)[0]?.textContent).toBe(balance);

    // The Owner may change a note another member wrote.
    await user.click(within(section).getByRole('button', { name: /Sửa ghi chú: Taxi sân bay/ }));
    const edit = await within(section).findByRole('form', { name: 'Sửa ghi chú' });
    const amount = within(edit).getByLabelText('Số tiền (VND, không bắt buộc)');
    await user.clear(amount);
    await user.type(amount, '300000');
    await user.click(within(edit).getByRole('button', { name: 'Lưu ghi chú' }));
    expect(await within(section).findByText(vnd('300.000'))).toBeInTheDocument();

    await user.click(within(section).getByRole('button', { name: 'Xoá ghi chú: Vé gửi xe máy' }));
    await waitFor(() => expect(within(section).queryByText('Vé gửi xe máy')).toBeNull());
  });

  it("lets a member add a note but not change someone else's", async () => {
    // Trip 4 as Gia Bảo, a member who is neither the Owner nor the note's writer.
    const repo = createMockFundRepository('40000000-0000-4000-8000-000000000401');
    const trip = MOCK_TRIPS[3]!;
    const fund = (await repo.get(trip.id))!;
    const [theirs] = await repo.notes(fund.id);
    await expect(
      repo.updateNote(fund, theirs!, { description: 'x', amount: null, payerUserId: null }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await expect(repo.deleteNote(fund, theirs!)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });

    await repo.createNote(fund, { description: 'Nước uống', amount: '60000', payerUserId: null });
    const next = (await repo.get(trip.id))!;
    // A note bumps the Finance version but never the balance.
    expect(next.finance_version).toBe(fund.finance_version + 1);
    expect(next.current_balance).toBe(fund.current_balance);
    const [mine] = await repo.notes(fund.id);
    expect(mine).toMatchObject({ description: 'Nước uống', amount: '60000' });
    await repo.deleteNote(next, mine!);
    expect(await repo.notes(fund.id)).toHaveLength(1);
  });
});
