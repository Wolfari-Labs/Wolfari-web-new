import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositories, RepositoriesProvider } from '@/app/repositories';
import { ExpenseDialog } from './components/fund-dialogs';
import { ExpenseList } from './components/expense-list';
import { expenseReference, pendingExpense } from './expense-attempt';
import type { Expense } from './fund-repository';
import { fundKeys } from './queries';

const http = vi.fn<typeof fetch>();
const key = 'wolfari.expense:member:trip:fund';
const time = '2026-12-15T03:20:00.000Z';
const draft: Expense = {
  id: 'draft',
  fund_id: 'fund',
  amount: '150000',
  category: 'FOOD',
  title: 'Lunch',
  description: null,
  created_by_user_id: 'member',
  created_at: time,
  updated_at: time,
  paid_at: time,
  paid_by_user_id: null,
  receipt_available: false,
  payment_method: null,
  rejected_reason: null,
  submitted_at: null,
  confirmed_at: null,
  confirmed_by_user_id: null,
  status: 'DRAFT',
  version: 1,
  finance_version: 8,
};
const reply = (data: unknown, status = 200) => Response.json({ data, meta: {} }, { status });
const writes = () => http.mock.calls.filter(([, options]) => options?.method === 'POST');
const operationId = () => new Headers(writes()[1]![1]?.headers).get('Idempotency-Key')!;
const operation = (state: string) => reply({ operation_id: operationId(), trip_id: 'trip', state });

beforeEach(() => {
  http.mockReset();
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function mount(showDraft = false) {
  const repositories = await createRepositories('api');
  const user = userEvent.setup();
  const client = new QueryClient();
  client.setQueryData(fundKeys.fund('trip'), { id: 'fund', finance_version: 7 });
  const review = vi.fn(async () => {
    await repositories.fund.expenses('fund');
    return true;
  });
  const view = render(
    <QueryClientProvider client={client}>
      <RepositoriesProvider repositories={repositories}>
        <ExpenseDialog
          tripId="trip"
          recoveryKey={key}
          timeZone="Asia/Ho_Chi_Minh"
          trigger={<button type="button">Open</button>}
          reviewExpenses={review}
        />
        {showDraft && (
          <ExpenseList
            tripId="trip"
            recoveryKey={key}
            timeZone="Asia/Ho_Chi_Minh"
            expenses={[draft]}
            people={{ me: 'member', whom: () => 'x', name: () => 'Member' }}
            isHolder={false}
            isOwner={false}
          />
        )}
      </RepositoriesProvider>
    </QueryClientProvider>,
  );
  const open = () => user.click(screen.getByRole('button', { name: 'Open' }));
  const list = async () =>
    user.click(await screen.findByRole('button', { name: 'Xem lại danh sách khoản chi' }));
  const submit = async () => {
    await open();
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText('Nội dung'), draft.title);
    await user.type(dialog.getByLabelText('Số tiền (VND)'), draft.amount);
    await user.click(dialog.getByRole('button', { name: 'Lưu khoản chi' }));
  };
  return { view, open, user, list, submit, review };
}

describe('expense recovery after submit', () => {
  it('keeps a rejected submission across remount until the expense list loads successfully', async () => {
    const original = await mount();
    http
      .mockResolvedValueOnce(reply(draft, 201))
      .mockResolvedValueOnce(
        Response.json({ error: { code: 'VERSION_CONFLICT' } }, { status: 409 }),
      );
    await original.submit();
    await screen.findByText(/Đã lưu nháp nhưng chưa gửi được/);
    expect(pendingExpense(key)).toBe(operationId());
    expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual({
      id: operationId(),
      draftId: draft.id,
    });
    original.view.unmount();
    const reloaded = await mount(true);
    expect(screen.queryByRole('button', { name: 'Gửi duyệt' })).toBeNull();
    http.mockResolvedValueOnce(operation('FAILED'));
    await reloaded.open();
    await screen.findByText(/Thao tác trước không thành công/);
    expect(screen.queryByLabelText('Số tiền (VND)')).toBeNull();
    http.mockRejectedValueOnce(new TypeError('offline'));
    await reloaded.list();
    await screen.findByText('Chưa tải đủ dữ liệu.');
    expect(pendingExpense(key)).toBe(operationId());
    http.mockResolvedValueOnce(reply({ items: [draft], next_cursor: null }));
    await reloaded.list();
    expect(await screen.findByRole('button', { name: 'Gửi duyệt' })).toBeVisible();
    expect(pendingExpense(key)).toBeNull();
    expect(writes()).toHaveLength(2);
    expect(http.mock.calls.slice(2).map(([path]) => path)).toEqual([
      '/api/v1/operations/' + operationId(),
      '/api/v1/funds/fund/expenses?limit=100',
      '/api/v1/funds/fund/expenses?limit=100',
    ]);
  });

  it('allows only status and list reads during operator review, including reload and a transient 404', async () => {
    const original = await mount();
    http.mockResolvedValueOnce(reply(draft, 201)).mockImplementationOnce(async (_url, options) => {
      const id = new Headers(options?.headers).get('Idempotency-Key');
      return reply({ operation_id: id, trip_id: 'trip', state: 'NEEDS_REVIEW' }, 202);
    });
    await original.submit();
    await screen.findByText(/Khoản chi cần được đối soát/);
    expect(expenseReference(key)).toEqual({ id: operationId(), draftId: draft.id, review: true });
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    http.mockResolvedValueOnce(reply({ items: [draft], next_cursor: null }));
    await original.list();
    expect(pendingExpense(key)).toBe(operationId());
    original.view.unmount();

    const reloaded = await mount(true);
    expect(screen.queryByRole('button', { name: 'Gửi duyệt' })).toBeNull();
    http.mockResolvedValueOnce(reply(null, 404));
    await reloaded.open();
    await screen.findByText(/Khoản chi cần được đối soát/);
    http.mockResolvedValueOnce(operation('NEEDS_REVIEW'));
    await reloaded.user.click(screen.getByRole('button', { name: 'Kiểm tra trạng thái' }));
    await screen.findByText(/Khoản chi cần được đối soát/);
    http.mockResolvedValueOnce(operation('FAILED'));
    await reloaded.user.click(screen.getByRole('button', { name: 'Kiểm tra trạng thái' }));
    await screen.findByText(/Thao tác trước không thành công/);
    http.mockResolvedValueOnce(reply({ items: [draft], next_cursor: null }));
    await reloaded.list();
    expect(await screen.findByRole('button', { name: 'Gửi duyệt' })).toBeVisible();
    expect(pendingExpense(key)).toBeNull();
    expect(writes()).toHaveLength(2);
    expect(http.mock.calls.slice(2).every(([, options]) => options?.method === 'GET')).toBe(true);
  });

  it('upgrades an older operation ID on its first status read and keeps review read-only until resolved', async () => {
    sessionStorage.setItem(key, 'legacy-id');
    const previous = await mount();
    const result = (state: string) => reply({ operation_id: 'legacy-id', trip_id: 'trip', state });
    http.mockResolvedValueOnce(result('NEEDS_REVIEW'));
    await previous.open();
    await screen.findByText(/Khoản chi cần được đối soát/);
    expect(expenseReference(key)).toEqual({ id: 'legacy-id', review: true });
    http.mockResolvedValueOnce(result('SUCCEEDED'));
    await previous.user.click(screen.getByRole('button', { name: 'Kiểm tra trạng thái' }));
    await screen.findByText(/Hệ thống đã ghi nhận thao tác trước/);
    expect(pendingExpense(key)).toBe('legacy-id');
    http.mockResolvedValueOnce(reply({ items: [draft], next_cursor: null }));
    await previous.list();
    expect(pendingExpense(key)).toBeNull();
    expect(writes()).toHaveLength(0);
  });
});
