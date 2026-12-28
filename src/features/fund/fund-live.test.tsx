import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import type { RefundAction } from './advanced-repository';
import { createMockFundRepository, createMockFundWorld } from './fund-repository.mock';
import {
  BAO_AN,
  comeBack,
  contributionsOf,
  fundOf,
  GIA_BAO,
  HA,
  handOver,
  LINH,
  ME,
  openFund,
  step,
  tripAt,
} from './fund-test-kit';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:file');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

const people = () => createMockFundWorld({ autoConfirm: false });
const dialog = async (name?: string | RegExp) =>
  within(await screen.findByRole('dialog', name ? { name } : undefined));

describe('fund page: what others do shows up by itself', () => {
  it('shows the other Holder’s step within five seconds, though the Fund version did not move', async () => {
    const world = people();
    const linh = createMockFundRepository(LINH, world);
    const mine = createMockFundRepository(ME, world);
    await step(mine, 3, 'accept');
    const expenses = vi.spyOn(mine, 'expenses');
    openFund(3, { search: '?tab=manage', fund: mine });
    expect(await screen.findByText(/Khi nhận đủ tiền, hãy xác nhận đã nhận/)).toBeVisible();
    await waitFor(() => expect(expenses).toHaveBeenCalledTimes(1));

    const before = await fundOf(linh, 3);
    await step(linh, 3, 'confirm');
    expect((await fundOf(linh, 3)).finance_version).toBe(before.finance_version);
    expect(
      await screen.findByText(/Khánh Linh đã báo giao tiền\. Đến lượt bạn/, undefined, {
        timeout: 6000,
      }),
    ).toBeVisible();
  });

  it('reads at once on coming back, never in a hidden tab, and leaves unchanged lists alone', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const get = vi.spyOn(mine, 'get');
    const requests = vi.spyOn(mine, 'requests');
    const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    openFund(3, { search: '?tab=contributions', fund: mine });
    await screen.findByRole('button', { name: 'Thanh toán' });
    const listed = requests.mock.calls.length;

    visible.mockReturnValue('hidden');
    await comeBack();
    const quiet = get.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 5600));
    expect(get).toHaveBeenCalledTimes(quiet);

    visible.mockReturnValue('visible');
    await comeBack();
    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(quiet));
    expect(requests).toHaveBeenCalledTimes(listed);
  });

  it('keeps what is on screen when a background read fails', async () => {
    const mine = createMockFundRepository(ME, people());
    openFund(3, { search: '?tab=contributions', fund: mine });
    await screen.findByRole('button', { name: 'Thanh toán' });
    const get = vi
      .spyOn(mine, 'get')
      .mockRejectedValue(new ApiError({ status: 403, code: 'PERMISSION_DENIED' }));
    vi.spyOn(mine, 'handovers').mockRejectedValue(
      new ApiError({ status: 403, code: 'PERMISSION_DENIED' }),
    );
    await comeBack();
    await waitFor(() => expect(get).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByRole('button', { name: 'Thanh toán' })).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a member who signed the closure, which does not move the Fund version', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const store = world.stores.get(tripAt(2).id)!;
    store.members.push(GIA_BAO);
    await mine.createClosure(await fundOf(mine, 2));
    openFund(2, { search: '?tab=manage', fund: mine });
    expect(await screen.findByRole('list', { name: 'Xác nhận (0/2)' })).toBeVisible();
    const theirs = createMockFundRepository(GIA_BAO, world);
    await theirs.closureAction((await theirs.closures(store.fund.id))[0]!, 'confirm');
    await comeBack();
    expect(await screen.findByRole('list', { name: 'Xác nhận (1/2)' })).toBeVisible();
  });
});

describe('fund page: dialogs survive what others do', () => {
  it('keeps typed text through a background refresh and then sends the current versions', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const { user } = openFund(0, { search: '?tab=contributions', fund: mine });
    await user.click(await screen.findByRole('button', { name: 'Chưa nhận' }));
    const form = await dialog('Chưa nhận tiền của Bảo An');
    await user.type(form.getByLabelText('Lý do'), 'Chưa thấy tiền về');

    const theirs = createMockFundRepository(HA, world);
    await theirs.createNote(await fundOf(theirs, 0), {
      description: 'Nước uống',
      amount: null,
      payerUserId: null,
    });
    const requests = vi.spyOn(mine, 'requests');
    await comeBack();
    await waitFor(() => expect(requests).toHaveBeenCalled());
    expect(form.getByLabelText('Lý do')).toHaveValue('Chưa thấy tiền về');

    await user.click(form.getByRole('button', { name: 'Từ chối' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const row = (await contributionsOf(mine, 0)).find((item) => item.member_user_id === BAO_AN);
    expect(row).toMatchObject({ status: 'PENDING', rejected_reason: 'Chưa thấy tiền về' });
  });

  it('says why a 409 refused the command, in the dialog that is still open with its text', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const { user } = openFund(0, { search: '?tab=contributions', fund: mine });
    await user.click(await screen.findByRole('button', { name: 'Chưa nhận' }));
    const form = await dialog();
    await user.type(form.getByLabelText('Lý do'), 'Chưa thấy');
    const theirs = createMockFundRepository(HA, world);
    await theirs.createNote(await fundOf(theirs, 0), {
      description: 'Vé xe',
      amount: null,
      payerUserId: null,
    });
    await user.click(form.getByRole('button', { name: 'Từ chối' }));
    expect(await form.findByRole('alert')).toHaveTextContent('Quỹ vừa được người khác cập nhật');
    expect(form.getByLabelText('Lý do')).toHaveValue('Chưa thấy');
    // The same dialog works with the figures read since.
    await user.click(form.getByRole('button', { name: 'Từ chối' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('says so when the action is gone, and offers the menu actions with their explanation', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const { user } = openFund(3, { search: '?tab=contributions', fund: mine });
    await user.click(
      await screen.findByRole('button', {
        name: 'Thao tác khác với khoản góp của Bạn Đồng Hành',
      }),
    );
    expect(
      await screen.findByRole('menuitem', {
        name: /Huỷ khoản góp.*Dùng khi khoản thu được tạo nhầm\./,
      }),
    ).toBeVisible();
    await user.click(
      screen.getByRole('menuitem', {
        name: /Miễn khoản góp.*Dùng khi người này không cần đóng khoản này nữa\./,
      }),
    );
    const form = await dialog('Miễn khoản góp');
    await user.type(form.getByLabelText('Lý do'), 'Đã trả vé giúp nhóm');

    // The same person reports the transfer from another tab.
    const [row] = (await contributionsOf(mine, 3)).filter((item) => item.status === 'PENDING');
    await mine.contributionAction(await fundOf(mine, 3), row!, { action: 'report' });
    await comeBack();
    expect(await form.findByText(/Việc này không còn thực hiện được/)).toBeVisible();
    expect(form.getByLabelText('Lý do')).toHaveValue('Đã trả vé giúp nhóm');
    expect(form.getByRole('button', { name: 'Miễn khoản góp' })).toBeDisabled();
  });

  it('undoes a confirmed receipt from the menu, with the agreed explanation', async () => {
    const mine = createMockFundRepository(ME, people());
    const [reported] = (await contributionsOf(mine, 0)).filter(
      (item) => item.status === 'TRANSFER_REPORTED',
    );
    await mine.contributionAction(await fundOf(mine, 0), reported!, { action: 'confirm' });
    const { user } = openFund(0, { search: '?tab=contributions', fund: mine });
    // Everyone has paid, so the round starts folded.
    await user.click(await screen.findByRole('button', { name: /^Xem từng người/ }));
    await user.click(
      await screen.findByRole('button', { name: 'Thao tác khác với khoản góp của Bảo An' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: /Huỷ xác nhận đã nhận/ }));
    const form = await dialog('Huỷ xác nhận đã nhận');
    expect(form.getByText('Dùng khi bạn bấm Đã nhận nhầm.')).toBeVisible();
    await user.type(form.getByLabelText('Lý do'), 'Bấm nhầm người');
    await user.click(form.getByRole('button', { name: 'Huỷ xác nhận đã nhận' }));
    expect(await screen.findByText('Đã huỷ xác nhận')).toBeVisible();
    expect((await fundOf(mine, 0)).current_balance).toBe('2200000');
  });

  it('asks for the attestation again when the payment changed after it was ticked', async () => {
    const world = people();
    await handOver(world, 0, ME, HA);
    const hers = createMockFundRepository(HA, world);
    const { user } = openFund(0, { search: '?tab=contributions', userId: HA, fund: hers });
    await user.click(await screen.findByRole('button', { name: 'Đã nhận' }));
    const form = await dialog('Xác nhận tiền đã được bàn giao');
    expect(
      form.getByText(/Bảo An đã chuyển 3\.000\.000\s₫ cho Bạn Đồng Hành\. Bạn đã nhận lại chưa\?/),
    ).toBeVisible();
    await user.click(form.getByRole('checkbox'));
    expect(form.getByRole('button', { name: 'Đã nhận' })).toBeEnabled();

    const store = world.stores.get(tripAt(0).id)!;
    const row = store.requests[0]!.contributions.find((item) => item.member_user_id === BAO_AN)!;
    row.version++;
    store.fund = { ...store.fund, finance_version: store.fund.finance_version + 1 };
    await comeBack();
    expect(await form.findByText(/Khoản góp vừa thay đổi/)).toBeVisible();
    expect(form.getByRole('checkbox')).not.toBeChecked();
    expect(form.getByRole('button', { name: 'Đã nhận' })).toBeDisabled();
  });
});

describe('fund page: a hand-over between two people', () => {
  it('goes from nomination to the new Holder, each side seeing the other', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const hers = createMockFundRepository(HA, world);
    const first = openFund(0, { search: '?tab=manage', fund: mine });
    await first.user.click(await screen.findByRole('button', { name: 'Đề cử thủ quỹ mới' }));
    const nominate = await dialog('Đề cử thủ quỹ mới');
    await first.user.click(nominate.getByRole('button', { name: 'Thu Hà' }));
    await first.user.click(nominate.getByRole('button', { name: 'Đề cử thủ quỹ mới' }));
    expect(await screen.findByText('Bạn được đề nghị bàn giao quỹ cho Thu Hà.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Rút đề cử' })).toBeVisible();
    cleanup();

    // Thu Hà finds it among what she has to do, and may say no.
    const second = openFund(0, { userId: HA, fund: hers });
    const todo = within(await screen.findByRole('region', { name: 'Việc cần bạn làm' }));
    await second.user.click(todo.getByRole('button', { name: 'Trả lời đề cử' }));
    expect(await screen.findByRole('button', { name: 'Từ chối nhận quỹ' })).toBeVisible();
    await second.user.click(screen.getByRole('button', { name: 'Đồng ý nhận giữ quỹ' }));
    await second.user.click((await dialog()).getByRole('button', { name: 'Đồng ý nhận giữ quỹ' }));
    expect(await screen.findByText('Bạn Đồng Hành đang bàn giao quỹ cho bạn.')).toBeVisible();
    expect(screen.getByText('Thủ quỹ hiện tại vẫn là Bạn Đồng Hành.')).toBeVisible();
    cleanup();

    const third = openFund(0, { search: '?tab=manage', fund: mine });
    await third.user.click(await screen.findByRole('button', { name: 'Xác nhận đã giao tiền' }));
    await third.user.click((await dialog()).getByRole('button', { name: 'Xác nhận đã giao tiền' }));
    expect(await screen.findByText('Hiện tại bạn vẫn là thủ quỹ.')).toBeVisible();
    // Said by the panel and by the line that names who the group waits for.
    expect(screen.getAllByText(/Bạn đã báo giao tiền, đang chờ Thu Hà xác nhận/)).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Rút lại xác nhận' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Huỷ bàn giao' })).toBeNull();

    await step(hers, 0, 'confirm');
    await comeBack();
    expect(await screen.findByText('Thủ quỹ: Thu Hà')).toBeVisible();
    // The Owner is told what comes next, once.
    expect(screen.getAllByText('Cần tài khoản nhận tiền')).toHaveLength(1);
    expect(screen.getByText(/Thêm tài khoản ngân hàng của thủ quỹ/)).toBeVisible();
  });

  it('cannot be cancelled once confirmed, only reported as wrong, even with a new snapshot', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const hers = createMockFundRepository(HA, world);
    await mine.createHandover(await fundOf(mine, 0), HA);
    await step(hers, 0, 'accept');
    await step(mine, 0, 'confirm');
    await expect(step(hers, 0, 'cancel', 'Thôi')).rejects.toMatchObject({
      details: { reason: 'HANDOVER_CONFIRMED' },
    });

    const locked = 'Đã có người xác nhận giao/nhận tiền nên không huỷ ngang được.';
    const second = openFund(0, { search: '?tab=manage', userId: HA, fund: hers });
    expect(await screen.findByRole('button', { name: 'Tôi chưa nhận được tiền' })).toBeVisible();
    expect(screen.getByText(locked)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Từ chối nhận quỹ|Huỷ bàn giao/ })).toBeNull();

    // The Fund moves on and the snapshot is taken again: the cash may still have changed hands.
    await mine.createNote(await fundOf(mine, 0), {
      description: 'Vé gửi xe',
      amount: null,
      payerUserId: null,
    });
    await step(mine, 0, 'refresh-snapshot');
    await comeBack();
    expect(await screen.findByRole('button', { name: 'Báo sai xác nhận' })).toBeVisible();
    expect(screen.getByText(locked)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Từ chối nhận quỹ|Huỷ bàn giao/ })).toBeNull();

    await step(mine, 0, 'confirm');
    await comeBack();
    await second.user.click(await screen.findByRole('button', { name: 'Tôi chưa nhận được tiền' }));
    const form = await dialog('Tôi chưa nhận được tiền');
    await second.user.type(form.getByLabelText('Lý do'), 'Tài khoản chưa có tiền');
    // A note makes the snapshot stale, which hides who confirmed. The report is still valid.
    await mine.createNote(await fundOf(mine, 0), {
      description: 'Taxi',
      amount: null,
      payerUserId: null,
    });
    await comeBack();
    await screen.findByText(/Số liệu quỹ đã thay đổi sau khi chốt/);
    expect(form.getByLabelText('Lý do')).toHaveValue('Tài khoản chưa có tiền');
    await second.user.click(form.getByRole('button', { name: 'Tôi chưa nhận được tiền' }));
    expect(await screen.findByRole('button', { name: 'Từ chối nhận quỹ' })).toBeVisible();
    cleanup();

    await step(mine, 0, 'refresh-snapshot');
    openFund(0, { search: '?tab=manage', fund: mine });
    expect(await screen.findByRole('button', { name: 'Xác nhận đã giao tiền' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Huỷ bàn giao' })).toBeVisible();
    expect(screen.queryByText(locked)).toBeNull();
  });

  it('makes the Holder look again when the figures change under the open confirmation', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const linh = createMockFundRepository(LINH, world);
    await step(mine, 3, 'accept');
    const { user } = openFund(3, { search: '?tab=manage', fund: mine });
    const figures = await screen.findByLabelText('Bản chốt khi nhận bàn giao');
    // 3.250.000 in the Fund, of which 300.000 was already refunded to you.
    expect(figures).toHaveTextContent(/Tiền cần bàn giao\s*2\.950\.000/);
    await user.click(screen.getByRole('button', { name: 'Xác nhận đã nhận đủ' }));
    const form = await dialog('Xác nhận đã nhận đủ tiền');
    expect(form.getByText(/đã nhận 2\.950\.000\s₫ từ Khánh Linh/)).toBeVisible();
    expect(form.getByText(/Đã trừ 300\.000\s₫ thủ quỹ báo đã hoàn/)).toBeVisible();

    const [due] = (await contributionsOf(mine, 3)).filter((item) => item.status === 'PENDING');
    await mine.contributionAction(await fundOf(mine, 3), due!, { action: 'report' });
    await step(linh, 3, 'refresh-snapshot');
    await comeBack();
    expect(await form.findByText(/Số liệu vừa thay đổi/)).toBeVisible();
    const confirm = form.getByRole('button', { name: 'Xác nhận đã nhận đủ' });
    expect(confirm).toBeDisabled();
    expect(form.getByText(/Chưa gồm 2\.000\.000\s₫ thành viên báo đã chuyển/)).toBeVisible();
    await user.click(form.getByRole('button', { name: 'Tôi đã xem số liệu mới' }));
    expect(confirm).toBeEnabled();
  });

  it('keeps finished and cancelled hand-overs apart from the running one', async () => {
    const world = people();
    // Thu Hà gave the Fund to you long ago (seeded); now you hand it back to her.
    const mine = createMockFundRepository(ME, world);
    const hers = createMockFundRepository(HA, world);
    await mine.createHandover(await fundOf(mine, 0), BAO_AN);
    await step(mine, 0, 'cancel', 'Bảo An bận đi công tác');
    await mine.createHandover(await fundOf(mine, 0), HA);
    await step(hers, 0, 'accept');
    const { user } = openFund(0, { search: '?tab=manage', fund: mine });
    expect(await screen.findByText('Bạn đang bàn giao quỹ cho Thu Hà.')).toBeVisible();
    const old = screen.getByText('Thu Hà đã bàn giao cho Bạn');
    expect(old).not.toBeVisible();

    await user.click(screen.getByText('Lịch sử bàn giao (2)', { selector: 'summary' }));
    const rows = within(screen.getByRole('list', { name: 'Lịch sử bàn giao (2)' })).getAllByRole(
      'listitem',
    );
    expect(rows[0]).toHaveTextContent('Bạn chưa bàn giao cho Bảo An: đã huỷ');
    expect(rows[0]).toHaveTextContent('Lý do: Bảo An bận đi công tác');
    expect(rows[1]).toHaveTextContent('Thu Hà đã bàn giao cho Bạn');
    expect(rows[1]).toHaveTextContent(/10 thg 11/);
    expect(within(rows[1]!).getByText(/10 thg 11/)).toHaveAttribute(
      'datetime',
      '2026-11-10T04:05:00.000Z',
    );
  });
});

describe('fund page: after the Holder changed', () => {
  it('treats codes from before a hand-over as dead when the same person holds again', async () => {
    const world = people();
    await handOver(world, 3, LINH, GIA_BAO);
    await handOver(world, 3, GIA_BAO, LINH);
    const mine = createMockFundRepository(ME, world);
    const [row] = (await contributionsOf(mine, 3)).filter((item) => item.status === 'PENDING');
    expect(row).toMatchObject({
      recipient_holder_user_id: LINH,
      instruction_valid: false,
      instruction_invalid_reason: 'DESTINATION_HOLDER_CHANGED',
      previous_holder_confirmation_required: false,
    });
    await expect(mine.paymentInstruction(row!.id)).rejects.toMatchObject({
      details: { reason: 'DESTINATION_HOLDER_CHANGED' },
    });

    openFund(3, { search: '?tab=contributions', fund: mine });
    expect(
      await screen.findByText(/Thủ quỹ đã đổi\. Nếu bạn đã chuyển cho Khánh Linh/),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Thanh toán' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tôi đã chuyển' })).toBeEnabled();
  });

  /** Three members of trip 4 owe a second round when Gia Bảo takes over. */
  async function threeOldCodes() {
    const world = people();
    const linh = createMockFundRepository(LINH, world);
    const mine = createMockFundRepository(ME, world);
    const fund = await fundOf(mine, 3);
    await mine.createRequest(fund, {
      title: 'Đợt 2',
      note: null,
      dueAt: null,
      destinationId: (await linh.destinations(fund.id))[0]!.id,
      allocations: [LINH, GIA_BAO].map((memberUserId) => ({ memberUserId, amount: '500000' })),
    });
    await handOver(world, 3, LINH, GIA_BAO);
    return mine;
  }
  async function reissueAll(mine: ReturnType<typeof createMockFundRepository>) {
    const { user } = openFund(3, { fund: mine });
    const todo = within(await screen.findByRole('region', { name: 'Việc cần bạn làm' }));
    expect(await todo.findByText(/^3 khoản góp còn dùng mã/)).toBeVisible();
    await user.click(todo.getByRole('button', { name: 'Xem khoản cần mã mới' }));
    await user.click(
      await screen.findByRole('button', { name: 'Cấp mã mới cho người chưa chuyển' }),
    );
    const form = await dialog('Cấp mã mới cho người chưa chuyển');
    expect(form.getByText(/Hãy hỏi từng người trước/)).toBeVisible();
    for (const box of form.getAllByRole('checkbox')) expect(box).toBeChecked();
    const submit = form.getByRole('button', { name: 'Cấp mã mới' });
    expect(submit).toBeDisabled();
    await user.type(form.getByLabelText('Lý do'), 'Đổi thủ quỹ');
    await user.click(submit);
    const list = await form.findByRole('list', { name: 'Kết quả' });
    return { form, results: within(list).getAllByRole('listitem') };
  }

  it('gives everyone a new code and reports the one that could not get it', async () => {
    const mine = await threeOldCodes();
    const write = mine.contributionAction;
    const sent = vi.spyOn(mine, 'contributionAction').mockImplementation((fund, row, input) =>
      row.member_user_id === LINH
        ? Promise.reject(
            new ApiError({
              status: 409,
              code: 'STATE_CONFLICT',
              details: { reason: 'PAYMENT_IN_PROGRESS' },
            }),
          )
        : write(fund, row, input),
    );
    const { form, results } = await reissueAll(mine);
    expect(form.getByText('Đã cấp mã mới cho 2/3 người.')).toBeVisible();
    expect(sent).toHaveBeenCalledTimes(3);
    const failed = results.find((item) => item.textContent?.includes('Khánh Linh'));
    expect(failed).toHaveTextContent('Chưa cấp được: Đang có thanh toán trực tuyến chưa xong');
    const rows = await contributionsOf(mine, 3);
    expect(rows.filter((item) => item.replaces_contribution_id)).toHaveLength(2);
  });

  it('stops at an unexpected failure without trying anything again', async () => {
    const mine = await threeOldCodes();
    const sent = vi
      .spyOn(mine, 'contributionAction')
      .mockRejectedValue(new ApiError({ status: 0, code: 'NETWORK_ERROR' }));
    const { form, results } = await reissueAll(mine);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(form.getByRole('alert')).toHaveTextContent('Đã dừng vì có lỗi');
    expect(results[0]).toHaveTextContent('Chưa cấp được');
    expect(results[1]).toHaveTextContent('Chưa gửi vì có lỗi ở người trước');
    expect(results[2]).toHaveTextContent('Chưa gửi vì có lỗi ở người trước');
  });
});

describe('fund page: buttons that are off say why', () => {
  it('names who has to act while the Fund changes hands', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    await step(mine, 3, 'accept');
    const { user } = openFund(3, { fund: mine });
    const why = 'Quỹ đang bàn giao nên tạm khoá. Cần Khánh Linh báo giao tiền và bạn báo nhận đủ.';
    const add = await screen.findByRole('button', { name: 'Thêm khoản chi' });
    await waitFor(() => expect(add).toBeDisabled());
    expect(add).toHaveAccessibleDescription(why);
    expect(screen.getByRole('button', { name: 'Thêm khoản chi Ăn uống' })).toBeDisabled();
    for (const text of screen.getAllByText(why)) expect(text).toBeVisible();

    await user.click(screen.getByRole('tab', { name: 'Đóng góp' }));
    const request = screen.getByRole('button', { name: 'Tạo đợt thu' });
    expect(request).toBeDisabled();
    expect(request).toHaveAccessibleDescription(why);
    await expect(
      mine.createRequest(await fundOf(mine, 3), {
        title: 'x',
        note: null,
        dueAt: null,
        destinationId: 'x',
        allocations: [],
      }),
    ).rejects.toMatchObject({ details: { reason: 'HANDOVER_IN_PROGRESS' } });
  });

  it('lists what keeps the Fund from being closed and who deals with it', async () => {
    openFund(3, { search: '?tab=manage', fund: createMockFundRepository(ME, people()) });
    const start = await screen.findByRole('button', { name: 'Bắt đầu chốt quỹ' });
    expect(start).toBeDisabled();
    expect(start).toHaveAccessibleDescription(
      expect.stringContaining('Khánh Linh xác nhận khoản đã chuyển, bạn miễn hoặc huỷ'),
    );
  });
});

describe('fund page: evidence and approval', () => {
  const photo = () => new File(['png'], 'chuyen-khoan.png', { type: 'image/png' });

  it('keeps the form when the upload fails, reports with the photo, and lets the Holder open it', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const upload = vi
      .spyOn(mine, 'uploadReceipt')
      .mockRejectedValueOnce(new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE' }));
    const report = vi.spyOn(mine, 'contributionAction');
    const { user } = openFund(3, { search: '?tab=contributions', fund: mine });
    await user.click(await screen.findByRole('button', { name: 'Thanh toán' }));
    const form = await dialog(/Góp quỹ/);
    await user.upload(form.getByLabelText('Ảnh chuyển khoản (không bắt buộc)'), photo());
    await user.click(form.getByRole('button', { name: 'Tôi đã chuyển' }));
    expect(await form.findByRole('alert')).toHaveTextContent('Chưa tải được ảnh');
    expect(form.getByText('chuyen-khoan.png')).toBeVisible();
    expect(report).not.toHaveBeenCalled();

    await user.click(form.getByRole('button', { name: 'Tôi đã chuyển' }));
    expect(await screen.findByText('Chờ xác nhận')).toBeVisible();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), {
      action: 'report',
      evidenceObjectKey: expect.any(String),
    });
    cleanup();

    const hers = createMockFundRepository(LINH, world);
    const holder = openFund(3, { search: '?tab=contributions', userId: LINH, fund: hers });
    await holder.user.click(
      await screen.findByRole('button', { name: 'Xem ảnh chuyển khoản của Bạn Đồng Hành' }),
    );
    expect(
      await (
        await dialog('Xem ảnh chuyển khoản')
      ).findByRole('img', {
        name: 'Biên lai của khoản chuyển của Bạn Đồng Hành',
      }),
    ).toHaveAttribute('src', 'blob:file');
    cleanup();

    const other = createMockFundRepository(GIA_BAO, world);
    const [row] = (await contributionsOf(other, 3)).filter((item) => item.member_user_id === ME);
    await expect(other.contributionEvidence(row!.id)).rejects.toMatchObject({ status: 403 });
    openFund(3, { search: '?tab=contributions', userId: GIA_BAO, fund: other });
    expect(await screen.findByText('Chờ xác nhận')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Xem ảnh chuyển khoản/ })).toBeNull();
  });

  it('asks when and how an expense was paid before approving it', async () => {
    const mine = createMockFundRepository(ME, people());
    const [reported] = (await contributionsOf(mine, 0)).filter(
      (item) => item.status === 'TRANSFER_REPORTED',
    );
    await mine.contributionAction(await fundOf(mine, 0), reported!, { action: 'confirm' });
    const approve = vi.spyOn(mine, 'expenseAction');
    const { user } = openFund(0, { fund: mine });
    await user.click(await screen.findByRole('button', { name: 'Duyệt chi' }));
    const form = await dialog(/^Duyệt/);
    const when = form.getByLabelText('Đã chi lúc nào');
    // 25 November 09:30 UTC in the trip's own time zone.
    expect(when).toHaveValue('2026-11-25T16:30');
    await user.clear(when);
    await user.type(when, '2099-01-01T08:00');
    expect(form.getByText(/không sau hiện tại/)).toBeVisible();
    expect(form.getByRole('button', { name: 'Duyệt chi' })).toBeDisabled();
    await user.clear(when);
    await user.type(when, '2026-11-26T08:15');
    await user.selectOptions(form.getByLabelText('Trả bằng cách nào'), 'Tiền mặt');
    await user.click(form.getByRole('button', { name: 'Duyệt chi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(approve).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.anything(),
      'confirm',
      undefined,
      { paidAt: '2026-11-26T01:15:00.000Z', method: 'CASH' },
    );
  });
});

describe('fund page: a task button always leads somewhere', () => {
  it('opens the new account form, also from the tab it is on', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const hers = createMockFundRepository(HA, world);
    await mine.createHandover(await fundOf(mine, 0), HA);
    await step(hers, 0, 'accept');
    await step(mine, 0, 'confirm');
    await step(hers, 0, 'confirm');
    const { user } = openFund(0, { search: '?tab=manage', fund: mine });
    const go = await screen.findByRole('button', { name: 'Thêm tài khoản của thủ quỹ' });
    await user.click(go);
    const form = await dialog('Thêm tài khoản nhận tiền');
    // The account the group is missing is the default one.
    expect(form.getByRole('checkbox')).toBeChecked();
    await user.type(form.getByLabelText('Số tài khoản'), '123');
    await user.click(form.getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    // And again, starting afresh.
    await user.click(go);
    expect((await dialog()).getByLabelText('Số tài khoản')).toHaveValue('');
    await user.click((await dialog()).getByRole('button', { name: 'Đóng' }));

    await user.click(screen.getByRole('tab', { name: 'Đóng góp' }));
    await user.click(await screen.findByRole('button', { name: 'Thêm tài khoản của thủ quỹ' }));
    expect(await dialog('Thêm tài khoản nhận tiền')).toBeTruthy();
    expect(window.location.search).toBe('?tab=manage');
  });

  it('takes the reader to the hand-over on the open tab', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const { user } = openFund(3, { search: '?tab=manage', fund: mine });
    await user.click(await screen.findByRole('button', { name: 'Trả lời đề cử' }));
    expect(screen.getByRole('region', { name: 'Bàn giao thủ quỹ' })).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('takes the Holder to the transfer that waits', async () => {
    const mine = createMockFundRepository(ME, people());
    const { user } = openFund(0, { search: '?tab=contributions', fund: mine });
    await user.click(await screen.findByRole('button', { name: 'Xem khoản chờ xác nhận' }));
    const row = document.activeElement as HTMLElement;
    expect(within(row).getByRole('button', { name: 'Đã nhận' })).toBeVisible();
  });
});

describe('fund page: refunds after the Holder changed, and reversals', () => {
  type Repo = ReturnType<typeof createMockFundRepository>;
  const refundOf = async (repo: Repo, index = 3) =>
    (await repo.refunds((await fundOf(repo, index)).id))[0]!;
  const act = async (repo: Repo, action: RefundAction, reason?: string) =>
    repo.refundAction(await fundOf(repo, 3), await refundOf(repo), action, { reason });

  it('lets only the new Holder cancel a refund the former one kept, once the money is back', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const bao = createMockFundRepository(GIA_BAO, world);
    await handOver(world, 3, LINH, GIA_BAO);
    await act(mine, 'confirm-nonreceipt', 'Chưa thấy tiền');
    const balance = (await fundOf(mine, 3)).current_balance;

    // You own the trip and were to get the money: you see who is awaited, and cannot cancel.
    openFund(3, { search: '?tab=refunds', fund: mine });
    expect(
      await screen.findByText(/^Đang chờ Gia Bảo nhận lại 300\.000\s₫ từ Khánh Linh\.$/),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /Huỷ khoản hoàn|Đã nhận lại tiền/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Đã nhận tiền' })).toBeVisible();
    await expect(act(mine, 'cancel', 'Thôi')).rejects.toMatchObject({
      details: { reason: 'PREVIOUS_HOLDER_CONFIRMATION_REQUIRED' },
    });
    cleanup();

    const { user } = openFund(3, { userId: GIA_BAO, fund: bao });
    const todo = within(await screen.findByRole('region', { name: 'Việc cần bạn làm' }));
    expect(await todo.findByText('Nhận lại tiền hoàn từ thủ quỹ cũ')).toBeVisible();
    await user.click(todo.getByRole('button', { name: 'Xem khoản cần nhận lại' }));
    await waitFor(() => expect(document.activeElement?.tagName).toBe('LI'));
    const row = within(document.activeElement as HTMLElement);
    await user.click(row.getByRole('button', { name: 'Đã nhận lại tiền' }));
    const form = await dialog('Xác nhận đã nhận lại tiền');
    expect(
      form.getByText(/Khánh Linh báo đã hoàn 300\.000\s₫ cho Bạn Đồng Hành nhưng/),
    ).toBeVisible();
    const confirm = form.getByRole('button', { name: 'Đã nhận lại tiền' });
    await user.type(form.getByLabelText('Lý do'), 'Linh đã đưa lại');
    expect(confirm).toBeDisabled();
    await user.click(form.getByRole('checkbox'));
    expect(confirm).toBeEnabled();

    // The refund changes under the open dialog: the tick no longer counts.
    const store = world.stores.get(tripAt(3).id)!;
    store.refunds[0]!.version++;
    store.fund = { ...store.fund, finance_version: store.fund.finance_version + 1 };
    await comeBack();
    expect(await form.findByText(/Khoản hoàn vừa thay đổi/)).toBeVisible();
    expect(confirm).toBeDisabled();
    await user.click(form.getByRole('checkbox'));
    await user.click(confirm);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await refundOf(bao)).status).toBe('CANCELLED');
    expect(await fundOf(bao, 3)).toMatchObject({ current_balance: balance, reserved_refund: '0' });
    await waitFor(() => expect(screen.queryByText('Nhận lại tiền hoàn từ thủ quỹ cũ')).toBeNull());
  });

  it('does not ask the new Holder to hand on money the former one kept', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    await handOver(world, 3, LINH, GIA_BAO);
    await act(mine, 'confirm-nonreceipt', 'Chưa thấy tiền');
    await mine.createHandover(await fundOf(mine, 3), ME);
    await step(mine, 3, 'accept');
    openFund(3, { search: '?tab=manage', fund: mine });
    expect(await screen.findByLabelText('Bản chốt khi nhận bàn giao')).toHaveTextContent(
      /Tiền cần bàn giao\s*2\.950\.000/,
    );
    expect(
      screen.getByText(/Đã trừ 300\.000\s₫ thủ quỹ báo đã hoàn, kể cả thủ quỹ cũ/),
    ).toBeVisible();
  });

  it('lets the recipient refuse a reversal: the refund stands and the history says why', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const linh = createMockFundRepository(LINH, world);
    await act(mine, 'confirm-received');
    await act(linh, 'request-reversal', 'Hoàn nhầm người');
    const before = await fundOf(mine, 3);
    const entries = (await mine.ledger(before.id)).length;

    const { user } = openFund(3, { fund: mine });
    const todo = within(await screen.findByRole('region', { name: 'Việc cần bạn làm' }));
    expect(await todo.findByText('Trả lời yêu cầu đảo khoản hoàn')).toBeVisible();
    await user.click(todo.getByRole('button', { name: 'Xem khoản hoàn' }));
    await waitFor(() => expect(document.activeElement?.tagName).toBe('LI'));
    const row = within(document.activeElement as HTMLElement);
    expect(row.getByRole('button', { name: 'Đồng ý đảo' })).toBeVisible();
    await user.click(row.getByRole('button', { name: 'Không đồng ý đảo' }));
    const form = await dialog('Không đồng ý đảo');
    expect(form.getByText('Khoản hoàn giữ nguyên là đã nhận. Số dư quỹ không đổi.')).toBeVisible();
    await user.type(form.getByLabelText('Lý do'), 'Tôi đã nhận đúng');
    await user.click(form.getByRole('button', { name: 'Không đồng ý đảo' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await refundOf(mine)).toMatchObject({
      status: 'CONFIRMED',
      reversal_requested_at: null,
      reversal_reason: null,
    });
    expect((await fundOf(mine, 3)).current_balance).toBe(before.current_balance);
    expect(await mine.ledger(before.id)).toHaveLength(entries);
    cleanup();

    openFund(3, { search: '?tab=history', fund: mine });
    expect(await screen.findByText('Huỷ yêu cầu đảo khoản hoàn')).toBeVisible();
    expect(screen.getByText(/Tôi đã nhận đúng/)).toBeVisible();
  });

  it('lets the Holder withdraw a reversal even after consent, and nobody else', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const linh = createMockFundRepository(LINH, world);
    await act(mine, 'confirm-received');
    await act(linh, 'request-reversal', 'Hoàn nhầm');
    await act(mine, 'consent-reversal');
    await expect(
      act(createMockFundRepository(GIA_BAO, world), 'cancel-reversal', 'Thôi'),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    const { user } = openFund(3, { search: '?tab=refunds', userId: LINH, fund: linh });
    await user.click(await screen.findByRole('button', { name: 'Rút yêu cầu đảo' }));
    const form = await dialog('Rút yêu cầu đảo');
    await user.type(form.getByLabelText('Lý do'), 'Không cần nữa');
    await user.click(form.getByRole('button', { name: 'Rút yêu cầu đảo' }));
    expect(await screen.findByRole('button', { name: 'Đề nghị đảo' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Đảo khoản hoàn' })).toBeNull();
  });

  it('asks the recipient to look again when another request replaced the open one', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const linh = createMockFundRepository(LINH, world);
    await act(mine, 'confirm-received');
    await act(linh, 'request-reversal', 'Hoàn nhầm');
    const { user } = openFund(3, { search: '?tab=refunds', fund: mine });
    await user.click(await screen.findByRole('button', { name: 'Đồng ý đảo' }));
    const form = await dialog('Đồng ý đảo khoản hoàn');
    await act(linh, 'cancel-reversal', 'Ghi sai lý do');
    await act(linh, 'request-reversal', 'Trả thừa một vé');
    await comeBack();
    expect(await form.findByText(/Số liệu vừa thay đổi/)).toBeVisible();
    expect(form.getByText(/Trả thừa một vé/)).toBeVisible();
    expect(form.getByRole('button', { name: 'Đồng ý đảo' })).toBeDisabled();
  });

  it('calls it withdrawing for a Holder who is the recipient too', async () => {
    const world = people();
    const mine = createMockFundRepository(ME, world);
    const store = world.stores.get(tripAt(0).id)!;
    store.refunds = store.refunds.map((refund) => ({
      ...refund,
      status: 'CONFIRMED',
      member_user_id: ME,
      reversal_requested_at: '2026-11-20T02:00:00.000Z',
      reversal_reason: 'Hoàn nhầm',
    }));
    openFund(0, { search: '?tab=refunds', fund: mine });
    expect(await screen.findByRole('button', { name: 'Rút yêu cầu đảo' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Không đồng ý đảo' })).toBeNull();
  });
});
