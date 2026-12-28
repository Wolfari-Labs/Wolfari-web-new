import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '@/lib/api/client';
import { checkReceipt, refundActions } from './advanced-model';
import { createApiFundRepository } from './fund-repository';
import type { Refund } from './advanced-repository';
import {
  createApiAdvancedRepository,
  type Closure,
  type FinancialNote,
  type Handover,
} from './advanced-repository';
import type { Contribution, Destination, Expense, Fund } from './fund-repository';
import { PAYOS_RETURN_PATH, payosReturnUrl, readPayosReturn } from './payos-return';

function json(status: number, data: unknown) {
  return new Response(JSON.stringify({ data, meta: { correlation_id: 'c-1' } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
const fetchMock = vi.fn<typeof fetch>();
const fund = { id: 'f-1', finance_version: 7 } as Fund;
const contribution = { id: 'c-1', version: 3 } as Contribution;
const attempt = {
  id: 'a-1',
  contribution_id: 'c-1',
  provider: 'PAYOS',
  status: 'CREATED',
  amount: '2000000',
};

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  session.clear();
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const sent = (index: number) => {
  const [url, init] = fetchMock.mock.calls[index]!;
  return {
    url,
    method: init?.method,
    headers: new Headers(init?.headers),
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body,
  };
};

describe('Gateway Finance commands', () => {
  it('keeps an expense advance distinct from the holder payment and permits clearing the draft field', async () => {
    fetchMock.mockResolvedValueOnce(json(201, {})).mockResolvedValueOnce(json(200, {}));
    const repository = createApiFundRepository();
    await repository.createExpense(
      fund,
      {
        title: 'Lunch',
        amount: '30000',
        description: null,
        category: 'FOOD',
        paidAt: null,
        advancedByUserId: 'member',
      },
      false,
    );
    expect(sent(0).body).toMatchObject({ advanced_by_user_id: 'member' });
    expect(sent(0).body).not.toHaveProperty('paid_by_user_id');
    await repository.setExpenseAdvancer(fund, { id: 'e', version: 4 } as Expense, null);
    expect(sent(1)).toMatchObject({
      method: 'PATCH',
      url: '/api/v1/expenses/e',
      body: { expected_finance_version: 7, expected_version: 4, advanced_by_user_id: null },
    });
  });
  it('sends the handover attestation only after the holder explicitly checks it', async () => {
    const repository = createApiFundRepository();
    const old = { ...contribution, previous_holder_confirmation_required: true };
    await expect(
      repository.contributionAction(fund, old, { action: 'confirm' }),
    ).rejects.toMatchObject({ code: 'STATE_CONFLICT' });
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(json(200, {})).mockResolvedValueOnce(json(200, {}));
    await repository.contributionAction(fund, old, {
      action: 'confirm',
      previousHolderTransferConfirmed: true,
    });
    await repository.contributionAction(fund, contribution, { action: 'confirm' });
    expect(sent(0).url).toBe('/api/v1/contributions/c-1/confirm-received');
    expect(sent(0).body).toEqual({
      expected_finance_version: 7,
      expected_version: 3,
      previous_holder_transfer_confirmed: true,
    });
    expect(sent(1).body).toEqual({ expected_finance_version: 7, expected_version: 3 });
  });

  it('replays a pending reissue with its original body and key', async () => {
    fetchMock
      .mockResolvedValueOnce(json(202, { operation_id: 'op-1', state: 'SUCCEEDED' }))
      .mockResolvedValueOnce(json(201, { id: 'c-2' }));
    await createApiFundRepository().contributionAction(fund, contribution, {
      action: 'reissue',
      reason: ' New holder ',
    });
    expect(sent(0).url).toBe('/api/v1/contributions/c-1/reissue');
    expect(sent(0).body).toEqual({
      expected_finance_version: 7,
      expected_version: 3,
      reason: 'New holder',
    });
    expect(sent(1).body).toEqual(sent(0).body);
    expect(sent(0).headers.get('Idempotency-Key')).toBeTruthy();
    expect(sent(1).headers.get('Idempotency-Key')).toBe(sent(0).headers.get('Idempotency-Key'));
  });

  it('uses refund actions after a handover even when the viewer is no longer the holder', () => {
    const viewer = { me: 'me', isHolder: false, isOwner: false, holderId: 'new', memberCount: 3 };
    const row = {
      status: 'HOLDER_REPORTED',
      member_user_id: 'other',
      available_actions: ['CONFIRM_RECEIVED'],
    } as Refund;
    expect(refundActions(row, viewer).confirmReceived).toBe(true);
    expect(
      refundActions({ ...row, member_user_id: 'me', available_actions: [] }, viewer)
        .confirmReceived,
    ).toBe(false);
  });
  it('offers the newer refund actions only when the server lists them', () => {
    const viewer = { me: 'me', isHolder: true, isOwner: true, holderId: 'me', memberCount: 3 };
    const kept = {
      status: 'HOLDER_REPORTED',
      member_user_id: 'other',
      nonreceipt_confirmed_at: '2026-11-30T00:00:00.000Z',
      previous_holder_confirmation_required: true,
      available_actions: ['CANCEL'],
    } as Refund;
    expect(refundActions(kept, viewer)).toMatchObject({ takeBack: true, cancel: false });
    expect(
      refundActions({ ...kept, previous_holder_confirmation_required: false }, viewer),
    ).toMatchObject({ takeBack: false, cancel: true });
    const asked = {
      status: 'CONFIRMED',
      member_user_id: 'me',
      reversal_requested_at: '2026-11-30T00:00:00.000Z',
    } as Refund;
    expect(
      refundActions({ ...asked, available_actions: ['CANCEL_REVERSAL'] }, viewer).cancelReversal,
    ).toBe(true);
    for (const old of [{ ...kept, available_actions: undefined }, asked])
      expect(refundActions(old, viewer)).toMatchObject({ takeBack: false, cancelReversal: false });
  });
  it('sends the former-holder attestation with that one cancel, and drops a reversal', async () => {
    fetchMock.mockImplementation(async () => json(200, {}));
    const repository = createApiFundRepository();
    const refund = { id: 'r-1', version: 4 } as Refund;
    const reason = ' Đã nhận lại ';
    await repository.refundAction(
      fund,
      { ...refund, previous_holder_confirmation_required: true },
      'cancel',
      { reason, previousHolderTransferConfirmed: true },
    );
    await repository.refundAction(fund, refund, 'cancel', {
      reason,
      previousHolderTransferConfirmed: true,
    });
    await repository.refundAction(fund, refund, 'cancel-reversal', { reason });
    const body = { expected_finance_version: 7, expected_version: 4, reason: 'Đã nhận lại' };
    expect(sent(0).url).toBe('/api/v1/refunds/r-1/cancel');
    expect(sent(0).body).toEqual({ ...body, previous_holder_transfer_confirmed: true });
    expect(sent(1).body).toEqual(body);
    expect(sent(2).url).toBe('/api/v1/refunds/r-1/cancel-reversal');
    expect(sent(2).body).toEqual(body);
  });
  it('starts a payOS payment and takes the 202 attempt as the result', async () => {
    fetchMock.mockResolvedValueOnce(json(202, attempt));
    const returnUrl = `http://localhost:3000${PAYOS_RETURN_PATH}abc`;
    const result = await createApiAdvancedRepository().createPayment(
      fund,
      contribution,
      'PAYOS',
      returnUrl,
    );
    expect(result).toEqual(attempt);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = sent(0);
    expect(request.url).toBe('/api/v1/contributions/c-1/payment-attempts');
    expect(request.headers.get('Idempotency-Key')).toBeTruthy();
    expect(request.body).toEqual({
      expected_finance_version: 7,
      expected_version: 3,
      provider: 'PAYOS',
      return_url: returnUrl,
    });
  });

  it('polls an uncertain payment create, then replays it with the same key', async () => {
    fetchMock
      .mockResolvedValueOnce(json(202, { operation_id: 'op-1', state: 'PROCESSING' }))
      .mockResolvedValueOnce(json(200, { operation_id: 'op-1', state: 'SUCCEEDED' }))
      .mockResolvedValueOnce(json(202, attempt));
    const result = await createApiAdvancedRepository().createPayment(
      fund,
      contribution,
      'MOMO_SANDBOX',
    );
    expect(result).toEqual(attempt);
    expect(sent(1).url).toBe('/api/v1/operations/op-1');
    expect(sent(2).headers.get('Idempotency-Key')).toBe(sent(0).headers.get('Idempotency-Key'));
    // A return page is sent for payOS only.
    expect(sent(0).body).not.toHaveProperty('return_url');
  });

  it('ends a reconciliation request once its operation succeeded', async () => {
    fetchMock.mockResolvedValueOnce(json(202, { operation_id: 'op-2', state: 'SUCCEEDED' }));
    await createApiAdvancedRepository().reconcilePayment('a-1', 'Bank shows the money');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sent(0).url).toBe('/api/v1/payment-attempts/a-1/reconcile');
    expect(sent(0).body).toEqual({ reason: 'Bank shows the money' });
  });

  it('takes an accepted closure reminder as done', async () => {
    fetchMock.mockResolvedValueOnce(
      json(202, { accepted: true, closure_id: 'cl-1', operation_id: 'op-3' }),
    );
    await createApiAdvancedRepository().closureAction(
      { id: 'cl-1', snapshot_hash: 'h' } as Closure,
      'remind',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sent(0).body).toEqual({});
  });

  it('adds a VietQR receiving account and patches only what changed', async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, { id: 'd-2' }))
      .mockResolvedValueOnce(json(200, { id: 'd-2' }));
    const repository = createApiAdvancedRepository();
    await repository.createDestination(fund, {
      bankCode: 'MB',
      accountNumber: '0988 123 456',
      accountName: ' BAN DONG HANH ',
      isDefault: true,
    });
    expect(sent(0).url).toBe('/api/v1/funds/f-1/destinations');
    expect(sent(0).body).toEqual({
      expected_finance_version: 7,
      destination_type: 'VIETQR',
      bank_code: 'MB',
      account_number: '0988123456',
      account_name: 'BAN DONG HANH',
      active: true,
      is_default: true,
    });
    await repository.updateDestination(fund, { id: 'd-2', version: 4 } as Destination, {
      active: false,
    });
    expect(sent(1).method).toBe('PATCH');
    expect(sent(1).url).toBe('/api/v1/funds/f-1/destinations/d-2');
    expect(sent(1).body).toEqual({
      expected_finance_version: 7,
      expected_version: 4,
      active: false,
    });
  });

  it('reports a transfer with its photo and reads the photo back', async () => {
    const repository = createApiFundRepository();
    fetchMock.mockImplementation(async () => json(200, {}));
    await repository.contributionAction(fund, contribution, { action: 'report' });
    await repository.contributionAction(fund, contribution, {
      action: 'report',
      evidenceObjectKey: 'key-1',
    });
    await repository.contributionEvidence('c-1');
    expect(sent(0).body).toEqual({ expected_finance_version: 7, expected_version: 3 });
    expect(sent(1)).toMatchObject({
      url: '/api/v1/contributions/c-1/report-transfer',
      body: { expected_finance_version: 7, expected_version: 3, evidence_object_key: 'key-1' },
    });
    expect(sent(2)).toMatchObject({ url: '/api/v1/contributions/c-1/evidence', method: 'GET' });
  });

  it('reports a wrong hand-over confirmation, and says when and how an expense was paid', async () => {
    const repository = createApiFundRepository();
    fetchMock.mockImplementation(async () => json(200, {}));
    await repository.handoverAction(
      fund,
      { id: 'h-1', version: 4 } as Handover,
      'dispute',
      ' Chưa nhận tiền ',
    );
    await repository.expenseAction(
      fund,
      { id: 'e-1', version: 2 } as Expense,
      'confirm',
      undefined,
      { paidAt: '2026-12-01T01:00:00.000Z', method: 'CASH' },
    );
    expect(sent(0)).toMatchObject({
      url: '/api/v1/holder-handovers/h-1/dispute',
      method: 'POST',
      body: { expected_finance_version: 7, expected_version: 4, reason: 'Chưa nhận tiền' },
    });
    expect(sent(1).body).toEqual({
      expected_finance_version: 7,
      expected_version: 2,
      paid_at: '2026-12-01T01:00:00.000Z',
      payment_method: 'CASH',
    });
  });

  it('uploads a receipt as multipart without a JSON content type', async () => {
    fetchMock.mockResolvedValueOnce(
      json(201, { object_key: 'funds/f-1/receipts/x', mime_type: 'image/png', size_bytes: 3 }),
    );
    const file = new File(['png'], 'bill.png', { type: 'image/png' });
    const staged = await createApiAdvancedRepository().uploadReceipt('f-1', file);
    expect(staged.object_key).toBe('funds/f-1/receipts/x');
    const request = sent(0);
    expect(request.url).toBe('/api/v1/funds/f-1/receipts');
    expect(request.headers.get('Content-Type')).toBeNull();
    expect((request.body as FormData).get('file')).toBeInstanceOf(File);
  });
});

describe('payOS return page', () => {
  it('encodes this page as the Gateway return URL and reads the hint back', () => {
    const url = payosReturnUrl('/app/trips/t-1/budget', 'http://localhost:3000');
    expect(url).toBe(
      `http://localhost:3000${PAYOS_RETURN_PATH}${btoa('http://localhost:3000/app/trips/t-1/budget')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')}`,
    );
    expect(readPayosReturn(new URLSearchParams('provider=PAYOS&status=PAID'))).toBe('PAID');
    expect(readPayosReturn(new URLSearchParams('provider=PAYOS&status=weird'))).toBe('UNKNOWN');
    expect(readPayosReturn(new URLSearchParams('status=PAID'))).toBeNull();
  });
});

describe('receipt check', () => {
  it('accepts JPEG, PNG and PDF up to 10 MiB only', () => {
    expect(checkReceipt(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).toBeNull();
    expect(checkReceipt(new File(['x'], 'a.txt', { type: 'text/plain' }))).toBe(
      'fundAdvanced.receipt.wrongType',
    );
    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    expect(checkReceipt(big)).toBe('fundAdvanced.receipt.tooBig');
  });
});

describe('financial notes', () => {
  const note = { id: 'n-1', version: 2 } as FinancialNote;

  it('creates a note with the Fund version and leaves out a blank amount and payer', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { id: 'n-1' }));
    await createApiAdvancedRepository().createNote(fund, {
      description: '  Taxi sân bay  ',
      amount: '',
      payerUserId: null,
    });
    const request = sent(0);
    expect(request.url).toBe('/api/v1/funds/f-1/notes');
    expect(request.method).toBe('POST');
    expect(request.headers.get('Idempotency-Key')).toBeTruthy();
    expect(request.body).toEqual({
      expected_finance_version: 7,
      description: 'Taxi sân bay',
      amount: null,
      payer_user_id: null,
    });
  });

  it('updates and deletes against both the Fund and the note version', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { id: 'n-1' }))
      .mockResolvedValueOnce(json(200, { operation_id: 'op-1', state: 'SUCCEEDED' }));
    const repo = createApiAdvancedRepository();
    await repo.updateNote(fund, note, {
      description: 'Taxi',
      amount: '350000',
      payerUserId: 'u-2',
    });
    await repo.deleteNote(fund, note);
    expect(sent(0)).toMatchObject({
      url: '/api/v1/notes/n-1',
      method: 'PATCH',
      body: {
        expected_finance_version: 7,
        expected_version: 2,
        description: 'Taxi',
        amount: '350000',
        payer_user_id: 'u-2',
      },
    });
    expect(sent(1)).toMatchObject({
      url: '/api/v1/notes/n-1',
      method: 'DELETE',
      body: { expected_finance_version: 7, expected_version: 2 },
    });
  });
});
