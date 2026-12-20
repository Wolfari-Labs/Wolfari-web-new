import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, session } from '@/lib/api/client';
import { createApiFundRepository, type Fund } from './fund-repository';
import {
  expenseTime,
  expenseAttempt,
  pendingExpense,
  forgetExpense,
  reconcileExpense,
  uncertainExpense,
} from './expense-attempt';
import { pages } from './finance-command';

const fetchMock = vi.fn<typeof fetch>();
const storageKey = 'expense:test:trip:fund';
const fund = { id: 'fund', finance_version: 7 } as Fund;
const input = {
  title: 'Lunch',
  amount: '150000',
  category: 'FOOD',
  paidAt: '2026-12-15T02:00:00.000Z',
  description: null,
  receiptObjectKey: 'private-upload',
};
const draft = { id: 'item', status: 'DRAFT', version: 1, finance_version: 8 };
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ data, meta: {} }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  session.clear();
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  sessionStorage.removeItem(storageKey);
});
const request = (index: number) => {
  const [path, init] = fetchMock.mock.calls[index]!;
  return { path, body: init?.body, key: new Headers(init?.headers).get('Idempotency-Key') };
};

describe('one draft and submit per explicit expense intent', () => {
  it.each(['00:01', '11:54', '11:55', '12:01'])(
    'uses the submission instant at %s in the trip zone',
    (clock) => {
      const now = new Date('2026-12-15T' + clock + ':00+07:00');
      expect(expenseTime('2026-12-15', 'Asia/Ho_Chi_Minh', now)).toBe(now.toISOString());
    },
  );
  it('keeps local noon on past dates and rejects tomorrow across UTC midnight', () => {
    const now = new Date('2026-12-14T15:01:00Z');
    expect(expenseTime('2026-12-14', 'Asia/Tokyo', now)).toBe('2026-12-14T03:00:00.000Z');
    expect(expenseTime('2026-12-16', 'Asia/Tokyo', now)).toBeUndefined();
    expect(expenseTime('', 'Asia/Tokyo', now)).toBeNull();
  });
  it('replays creation with its exact receipt and clock, then only replays submit', async () => {
    const intent = expenseAttempt(storageKey, fund, input, true);
    const repo = createApiFundRepository();
    const retry = () => repo.createExpense(intent.fund, intent.input, intent.submit, intent);
    fetchMock
      .mockRejectedValueOnce(new TypeError('lost creation response'))
      .mockResolvedValueOnce(reply(draft, 201))
      .mockRejectedValueOnce(new TypeError('lost submit response'))
      .mockResolvedValueOnce(reply({ ...draft, status: 'SUBMITTED' }));
    await expect(retry()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(pendingExpense(storageKey)).toBe(intent.createKey);
    await expect(retry()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(request(1)).toEqual(request(0));
    expect(JSON.parse(String(request(1).body))).toMatchObject({
      expected_finance_version: 7,
      paid_at: input.paidAt,
      receipt_object_key: input.receiptObjectKey,
    });
    expect(pendingExpense(storageKey)).toBe(intent.submitKey);
    expect(intent.submitKey).not.toBe(intent.createKey);
    await retry();
    expect(request(3)).toEqual(request(2));
    expect(request(3).path).toBe('/api/v1/expenses/item/submit');
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(expenseAttempt(storageKey, fund, input, true).createKey).not.toBe(intent.createKey);
    forgetExpense(storageKey, intent.createKey);
    expect(pendingExpense(storageKey)).toBe(intent.submitKey);
    forgetExpense(storageKey, intent.submitKey);
    expect(pendingExpense(storageKey)).toBeNull();
  });
  it('preserves the intent if reading a 202 operation fails, then replays the same key', async () => {
    const intent = expenseAttempt(storageKey, fund, input, false);
    const operation = { operation_id: intent.createKey, state: 'PROCESSING' };
    const retry = () => createApiFundRepository().createExpense(fund, input, false, intent);
    fetchMock
      .mockResolvedValueOnce(reply(operation, 202))
      .mockResolvedValueOnce(reply(null, 404))
      .mockResolvedValueOnce(reply({ ...operation, state: 'SUCCEEDED' }, 202))
      .mockResolvedValueOnce(reply(draft));
    await expect(retry()).rejects.toMatchObject({ code: 'OPERATION_PENDING' });
    expect(uncertainExpense(new ApiError({ code: 'OPERATION_PENDING', status: 503 }))).toBe(true);
    await retry();
    expect(request(0)).toEqual(request(2));
    expect(request(2)).toEqual(request(3));
  });
  it('on reload checks the operation and trip with GET and never repeats a write', async () => {
    const result = { operation_id: 'ref', trip_id: 'trip', state: 'SUCCEEDED' };
    fetchMock
      .mockResolvedValueOnce(reply(result))
      .mockResolvedValueOnce(reply(result))
      .mockResolvedValueOnce(reply(null, 404));
    await expect(reconcileExpense('ref', 'trip')).resolves.toBe('recorded');
    await expect(reconcileExpense('ref', 'other')).resolves.toBe('unknown');
    await expect(reconcileExpense('ref', 'trip')).resolves.toBe('missing');
    expect(fetchMock.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true);
  });
  it.each(['create', 'submit'])('never posts a %s step again after NEEDS_REVIEW', async (step) => {
    const attempt = expenseAttempt(storageKey, fund, input, true);
    const repo = createApiFundRepository();
    if (step === 'submit') fetchMock.mockResolvedValueOnce(reply(draft, 201));
    const id = step === 'submit' ? attempt.submitKey : attempt.createKey;
    const operation = { operation_id: id, trip_id: 'trip', state: 'NEEDS_REVIEW' };
    fetchMock.mockResolvedValueOnce(reply(operation, 202));
    for (let run = 0; run < 2; run++) {
      await expect(repo.createExpense(fund, input, true, attempt)).rejects.toMatchObject({
        code: 'NEEDS_REVIEW',
      });
    }
    expect(fetchMock).toHaveBeenCalledTimes(step === 'submit' ? 2 : 1);
    expect(pendingExpense(storageKey)).toBe(id);
    fetchMock.mockResolvedValueOnce(reply(operation));
    await expect(reconcileExpense(id, 'trip')).resolves.toBe('review');
    expect(fetchMock.mock.lastCall?.[1]?.method).toBe('GET');
    expect(uncertainExpense(new ApiError({ status: 409, code: 'NEEDS_REVIEW' }))).toBe(false);
  });
});
describe('complete pages before calculating a total', () => {
  it.each(['expenses', 'requests'] as const)(
    'rejects mixed Fund snapshots across disjoint %s pages',
    async (collection) => {
      const repo = createApiFundRepository();
      const first = { items: [{ id: 'before', finance_version: 7 }], next_cursor: 'more' };
      const second = { items: [{ id: 'different-id', finance_version: 8 }], next_cursor: null };
      fetchMock.mockResolvedValueOnce(reply(first)).mockResolvedValueOnce(reply(second));
      await expect(repo[collection]('fund')).rejects.toMatchObject({
        code: 'INCOMPLETE_FINANCE_LIST',
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      // A fresh read starts at page one. The previous partial snapshot must not leak in.
      fetchMock
        .mockResolvedValueOnce(reply({ ...first, items: [{ id: 'before', finance_version: 8 }] }))
        .mockResolvedValueOnce(reply(second));
      await expect(repo[collection]('fund')).resolves.toEqual([
        { id: 'before', finance_version: 8 },
        ...second.items,
      ]);
      expect(request(2).path).not.toContain('cursor=');
    },
  );
  it('allows empty versioned lists and leaves other financial collections unchanged', async () => {
    const repo = createApiFundRepository();
    fetchMock.mockResolvedValueOnce(reply({ items: [], next_cursor: null })).mockResolvedValueOnce(
      reply({
        items: [
          { id: 'entry-1', finance_version: 9 },
          { id: 'entry-2', finance_version: 7 },
        ],
        next_cursor: null,
      }),
    );
    await expect(repo.requests('fund')).resolves.toEqual([]);
    await expect(repo.ledger('fund')).resolves.toHaveLength(2);
  });
  it.each([
    { id: 'missing' },
    { id: 'invalid', finance_version: '7' },
    { id: 'wrong', finance_version: 9 },
  ])('rejects a malformed snapshot in one page', async (invalid) => {
    fetchMock.mockResolvedValueOnce(
      reply({ items: [{ id: 'entry', finance_version: 7 }, invalid], next_cursor: null }),
    );
    await expect(createApiFundRepository().expenses('fund')).rejects.toMatchObject({
      code: 'INCOMPLETE_FINANCE_LIST',
    });
  });
  it('reads past 1,000 rows', async () => {
    for (let i = 0; i < 11; i++) {
      fetchMock.mockResolvedValueOnce(
        reply({
          items: Array.from({ length: 100 }, (_, j) => ({ id: String(i * 100 + j) })),
          next_cursor: i === 10 ? null : 'p' + (i + 1),
        }),
      );
    }
    expect(await pages('/funds/f/expenses')).toHaveLength(1100);
    expect(request(10).path).toContain('cursor=p10');
  });
  it.each([
    { items: [], next_cursor: 'again' },
    { items: [{ id: 'other' }], next_cursor: 'again' },
    { items: [{ id: 'one' }], next_cursor: null },
    { items: [{ id: 'other' }] },
  ])('rejects an incomplete, repeated or overlapping page', async (invalid) => {
    fetchMock
      .mockResolvedValueOnce(reply({ items: [{ id: 'one' }], next_cursor: 'again' }))
      .mockResolvedValueOnce(reply(invalid));
    await expect(pages('/funds/f/expenses')).rejects.toMatchObject({
      code: 'INCOMPLETE_FINANCE_LIST',
    });
  });
});
