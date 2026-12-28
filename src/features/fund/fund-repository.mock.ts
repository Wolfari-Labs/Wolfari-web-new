import { ApiError } from '@/lib/api/client';
import { MOCK_USER } from '@/features/auth/auth-repository.mock';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import type { Bank, Contribution, Expense, Fund, FundRepository } from './fund-repository';
import {
  createMockAdvanced,
  hasActiveAttempt,
  isOldCode,
  issueNow,
  mockReceiptPdf,
  type MockContext,
  type MockFundWorld,
  type MockStore,
  type NewLedgerEntry,
} from './advanced-repository.mock';
import type { FinancialNote } from './advanced-repository';
import { mockHistoryPage } from './history.mock';

const BANKS: Bank[] = [
  {
    bin: '970436',
    code: 'VCB',
    name: 'Ngân hàng TMCP Ngoại thương Việt Nam',
    short_name: 'Vietcombank',
  },
  {
    bin: '970407',
    code: 'TCB',
    name: 'Ngân hàng TMCP Kỹ thương Việt Nam',
    short_name: 'Techcombank',
  },
  { bin: '970422', code: 'MB', name: 'Ngân hàng TMCP Quân đội', short_name: 'MBBank' },
  {
    bin: '970415',
    code: 'ICB',
    name: 'Ngân hàng TMCP Công thương Việt Nam',
    short_name: 'VietinBank',
  },
  { bin: '970416', code: 'ACB', name: 'Ngân hàng TMCP Á Châu', short_name: 'ACB' },
];

/** Same ids the mock trips repository gives its crew members. */
const crewId = (trip: number, member: number) =>
  `40000000-0000-4000-8000-${String(trip * 100 + member).padStart(12, '0')}`;

type Store = MockStore;

/** Crew sizes of the mock trips (see trips-repository.mock), so the Fund knows who is active. */
const CREW_SIZE: Record<number, number> = { 1: 3, 2: 5, 4: 2 };
function membersOf(tripId: string) {
  const trip = Number(tripId.slice(-12));
  return [
    MOCK_USER.id,
    ...Array.from({ length: CREW_SIZE[trip] ?? 0 }, (_, member) => crewId(trip, member)),
  ];
}

let counter = 0;
const uuid = (prefix: string) =>
  `${prefix}-0000-4000-8000-${String(700_000 + ++counter).padStart(12, '0')}`;

function newFund(tripId: string, holder: string, budget: string | null): Store {
  const id = uuid('70000000');
  return {
    tripId,
    members: membersOf(tripId),
    // Every mock trip is owned by the signed-in demo user.
    ownerId: MOCK_USER.id,
    fund: {
      id,
      trip_id: tripId,
      holder_user_id: holder,
      currency: 'VND',
      budget_amount: budget,
      current_balance: '0',
      available_balance: '0',
      reserved_refund: '0',
      status: 'OPEN',
      closed_at: null,
      finance_version: 1,
    },
    destinations: [
      {
        id: uuid('71000000'),
        fund_id: id,
        destination_type: 'VIETQR',
        bank_code: 'VCB',
        account_number: '0071000123456',
        account_name: 'NGUYEN VAN QUY',
        is_default: true,
        active: true,
        confirmed_by_holder_at: '2026-11-02T00:00:00.000Z',
        version: 1,
      },
    ],
    requests: [],
    expenses: [],
    ledger: [],
    refunds: [],
    closures: [],
    handovers: [],
    attempts: [],
    exceptions: [],
    transfers: [],
    notes: [],
    receipts: new Map(),
    issued: new Map(),
    disputes: [],
    droppedReversals: [],
    payers: new Map(),
  };
}

function append(store: Store, entry: NewLedgerEntry) {
  const balance =
    BigInt(store.fund.current_balance) +
    (entry.direction === 'IN' ? 1n : -1n) * BigInt(entry.amount);
  store.fund = {
    ...store.fund,
    current_balance: String(balance),
    available_balance: String(balance - BigInt(store.fund.reserved_refund)),
  };
  store.ledger = [
    {
      ...entry,
      id: uuid('72000000'),
      fund_id: store.fund.id,
      sequence: String(store.ledger.length + 1),
      balance_after: String(balance),
      created_at: entry.created_at ?? new Date().toISOString(),
    },
    ...store.ledger,
  ];
}

/** A note outside the Fund: kept for the record, never booked. */
function note(
  store: Store,
  author: string,
  description: string,
  amount: string | null,
  payer: string | null,
  at: string,
): FinancialNote {
  return {
    id: uuid('7c000000'),
    fund_id: store.fund.id,
    description,
    amount,
    payer_user_id: payer,
    created_by_user_id: author,
    created_at: at,
    updated_at: at,
    finance_version: store.fund.finance_version,
    version: 1,
  };
}

function contribution(
  store: Store,
  requestId: string,
  member: string,
  amount: string,
  status: Contribution['status'],
): Contribution {
  const id = uuid('73000000');
  issueNow(store, id);
  return {
    id,
    fund_id: store.fund.id,
    request_id: requestId,
    member_user_id: member,
    amount,
    status,
    self_contribution: member === store.fund.holder_user_id,
    recipient_holder_user_id: store.fund.holder_user_id,
    destination_type: 'VIETQR',
    member_reported_at: status === 'PENDING' ? null : '2026-11-20T03:00:00.000Z',
    confirmed_at: status === 'CONFIRMED' ? '2026-11-20T05:00:00.000Z' : null,
    confirmed_by_user_id: status === 'CONFIRMED' ? store.fund.holder_user_id : null,
    rejected_reason: null,
    waived_reason: null,
    cancelled_reason: null,
    finance_version: 1,
    version: 1,
  };
}

function expense(
  store: Store,
  by: string,
  title: string,
  amount: string,
  category: string,
  paidAt: string,
  status: Expense['status'],
): Expense {
  return {
    id: uuid('74000000'),
    fund_id: store.fund.id,
    title,
    amount,
    category,
    description: null,
    status,
    paid_at: paidAt,
    paid_by_user_id: status === 'CONFIRMED' ? store.fund.holder_user_id : null,
    payment_method: 'FUND',
    receipt_available: false,
    rejected_reason: null,
    created_at: paidAt,
    created_by_user_id: by,
    submitted_at: status === 'DRAFT' ? null : paidAt,
    confirmed_at: status === 'CONFIRMED' ? paidAt : null,
    confirmed_by_user_id: status === 'CONFIRMED' ? store.fund.holder_user_id : null,
    updated_at: paidAt,
    finance_version: 1,
    version: 1,
  };
}

/** Trip 1 history for the Holder's desk: hand-over, refund, payments to review, bank transfers. */
function seedHolderDesk(store: Store) {
  const [ha, , an] = [crewId(1, 0), crewId(1, 1), crewId(1, 2)];
  const flight = store.expenses[0];
  if (flight) {
    flight.receipt_available = true;
    store.receipts.set(
      flight.id,
      mockReceiptPdf([
        'E-ticket receipt',
        'HAN - DAD  20 Dec 2026',
        '4 passengers, economy',
        'Total paid: 4,800,000 VND',
      ]),
    );
  }
  const contributions = store.requests[0]?.contributions ?? [];
  const fromHa = contributions[1];
  const fromAn = contributions[3];
  store.handovers = [
    {
      id: uuid('7b000000'),
      fund_id: store.fund.id,
      old_holder_user_id: ha,
      new_holder_user_id: MOCK_USER.id,
      nominated_by_user_id: MOCK_USER.id,
      status: 'COMPLETED',
      version: 4,
      finance_version: 1,
      snapshot_finance_version: 1,
      snapshot: {
        current_balance: '0',
        reserved_refund: '0',
        available_balance: '0',
        cash_to_hand_over: '0',
        reported_refund_amount: '0',
        reported_contribution_amount: '0',
        ledger_sequence: '0',
        fingerprint: '9c1f0d2a7b4e6c3f8a5d1e0b2c4f6a8d9e1b3c5d7f9a0b2c4e6f8a1b3d5e7f9a',
        pending_contribution_ids: [],
        pending_expense_ids: [],
        pending_refund_ids: [],
        pending_payment_ids: [],
        pending_payment_exception_ids: [],
        payment_destination_ids: [],
      },
      snapshot_stale: false,
      accepted_at: '2026-11-10T03:00:00.000Z',
      old_holder_confirmed_at: '2026-11-10T04:00:00.000Z',
      new_holder_confirmed_at: '2026-11-10T04:05:00.000Z',
      completed_at: '2026-11-10T04:05:00.000Z',
      cancelled_at: null,
      cancellation_reason: null,
      created_at: '2026-11-09T12:00:00.000Z',
      updated_at: '2026-11-10T04:05:00.000Z',
    },
  ];
  store.refunds = [
    {
      id: uuid('79000000'),
      fund_id: store.fund.id,
      member_user_id: an,
      amount: '200000',
      status: 'CANCELLED',
      reason: 'Bảo An không đi tour đêm',
      reversal_reason: null,
      verifier_user_id: null,
      verifier_assigned_by_user_id: null,
      verifier_assigned_at: null,
      confirmed_by_user_id: null,
      confirmation_mode: null,
      independent_verification: null,
      holder_reported_at: null,
      confirmed_at: null,
      nonreceipt_confirmed_at: null,
      reversal_requested_at: null,
      reversal_consented_at: null,
      created_at: '2026-11-18T02:00:00.000Z',
      updated_at: '2026-11-18T05:00:00.000Z',
      version: 2,
      finance_version: 1,
    },
  ];
  // Bảo An's payOS link expired, then the bank reported a short payment for it.
  const expired = {
    id: uuid('76000000'),
    contribution_id: fromAn?.id ?? '',
    provider: 'PAYOS' as const,
    environment: 'LIVE' as const,
    currency: 'VND' as const,
    amount: '3000000',
    status: 'EXPIRED' as const,
    needs_reconciliation: false,
    payment_url: null,
    expires_at: '2026-11-21T08:15:00.000Z',
    error_code: null,
    created_at: '2026-11-21T08:00:00.000Z',
    updated_at: '2026-11-21T08:16:00.000Z',
  };
  store.attempts = [expired];
  store.exceptions = [
    {
      id: uuid('77000000'),
      payment_attempt_id: expired.id,
      processing_status: 'NEEDS_REVIEW',
      review_reason: 'AMOUNT_MISMATCH',
      received_at: '2026-11-21T08:20:00.000Z',
      reviewed_at: null,
    },
    {
      id: uuid('77000000'),
      payment_attempt_id: null,
      processing_status: 'IGNORED',
      review_reason: 'Thông báo thử của ngân hàng, không có tiền.',
      received_at: '2026-11-16T01:00:00.000Z',
      reviewed_at: '2026-11-16T02:00:00.000Z',
    },
  ];
  const transfer = (
    processing_status: 'MATCHED' | 'UNMATCHED' | 'NEEDS_REVIEW' | 'IGNORED',
    amount: string,
    content: string,
    review_reason: 'OUTGOING' | 'NO_REFERENCE' | 'AMOUNT_MISMATCH' | null,
    at: string,
    contributionId: string | null = null,
  ) => ({
    id: uuid('78000000'),
    provider: 'SEPAY' as const,
    provider_transaction_id: String(48_213_300 + counter),
    transfer_type: review_reason === 'OUTGOING' ? ('OUT' as const) : ('IN' as const),
    amount,
    content,
    account_number_masked: '*********3456',
    bank_gateway: 'Vietcombank',
    processing_status,
    contribution_id: contributionId,
    review_reason,
    transaction_at: at,
    received_at: at,
    processed_at: at,
    resolution: null,
    resolution_note: null,
    resolved_by_user_id: null,
    resolved_at: null,
  });
  store.transfers = [
    transfer(
      'NEEDS_REVIEW',
      '2500000',
      'WF8K2D9 BAO AN GOP QUY',
      'AMOUNT_MISMATCH',
      '2026-11-21T09:02:00.000Z',
      fromAn?.id ?? null,
    ),
    transfer(
      'UNMATCHED',
      '150000',
      'CHUYEN TIEN AN SANG',
      'NO_REFERENCE',
      '2026-11-20T23:40:00.000Z',
    ),
    transfer(
      'MATCHED',
      '3000000',
      'WF5C1Q7 THU HA GOP QUY',
      null,
      '2026-11-20T04:58:00.000Z',
      fromHa?.id ?? null,
    ),
    transfer('IGNORED', '4800000', 'THANH TOAN VE MAY BAY', 'OUTGOING', '2026-11-21T03:00:00.000Z'),
  ];
}

/** Trip 4: Linh hands the Fund to you, and she has paid you a refund you have to confirm. */
function seedMemberDesk(store: Store) {
  const linh = crewId(4, 0);
  const created = '2026-11-28T02:00:00.000Z';
  store.handovers = [
    {
      id: uuid('7b000000'),
      fund_id: store.fund.id,
      old_holder_user_id: linh,
      new_holder_user_id: MOCK_USER.id,
      nominated_by_user_id: MOCK_USER.id,
      status: 'NOMINATED',
      version: 1,
      finance_version: store.fund.finance_version,
      snapshot_finance_version: null,
      snapshot: null,
      snapshot_stale: false,
      accepted_at: null,
      old_holder_confirmed_at: null,
      new_holder_confirmed_at: null,
      completed_at: null,
      cancelled_at: null,
      cancellation_reason: null,
      created_at: created,
      updated_at: created,
    },
  ];
  store.refunds = [
    {
      id: uuid('79000000'),
      fund_id: store.fund.id,
      member_user_id: MOCK_USER.id,
      amount: '300000',
      status: 'HOLDER_REPORTED',
      reason: 'Vé thuyền Tràng An mua dư một vé',
      reversal_reason: null,
      verifier_user_id: null,
      verifier_assigned_by_user_id: null,
      verifier_assigned_at: null,
      confirmed_by_user_id: null,
      confirmation_mode: null,
      independent_verification: null,
      holder_reported_at: '2026-11-29T10:00:00.000Z',
      confirmed_at: null,
      nonreceipt_confirmed_at: null,
      reversal_requested_at: null,
      reversal_consented_at: null,
      created_at: '2026-11-29T09:00:00.000Z',
      updated_at: '2026-11-29T10:00:00.000Z',
      version: 2,
      finance_version: 1,
    },
  ];
  for (const refund of store.refunds) store.payers.set(refund.id, linh);
  const reserved = 300000n;
  store.fund = {
    ...store.fund,
    reserved_refund: String(reserved),
    available_balance: String(BigInt(store.fund.current_balance) - reserved),
  };
}

/** Trip 3 is over and settled to zero: the Owner can close the Fund. */
function seedSettled(tripId: string) {
  const store = newFund(tripId, MOCK_USER.id, '20000000');
  const requestId = uuid('75000000');
  const paid = contribution(store, requestId, MOCK_USER.id, '5000000', 'CONFIRMED');
  store.requests = [
    {
      id: requestId,
      fund_id: store.fund.id,
      title: 'Góp quỹ Phú Quốc',
      note: null,
      due_at: null,
      amount_per_member: null,
      closed_at: '2026-10-06T02:00:00.000Z',
      status: 'CLOSED',
      created_at: '2026-09-20T02:00:00.000Z',
      created_by_user_id: MOCK_USER.id,
      contributions: [paid],
      finance_version: 1,
      version: 2,
    },
  ];
  const base = {
    actor_user_id: MOCK_USER.id,
    contribution_id: null,
    expense_id: null,
    refund_id: null,
    reversal_of_id: null,
    reason: null,
  };
  append(store, {
    ...base,
    direction: 'IN',
    transaction_type: 'CONTRIBUTION',
    amount: paid.amount,
    contribution_id: paid.id,
    created_at: '2026-09-25T02:00:00.000Z',
  });
  store.expenses = [
    expense(
      store,
      MOCK_USER.id,
      'Ca nô 3 đảo',
      '1000000',
      'ACTIVITY',
      '2026-10-04T02:00:00.000Z',
      'CONFIRMED',
    ),
    expense(
      store,
      MOCK_USER.id,
      'Resort Bãi Sao 3 đêm',
      '3600000',
      'STAY',
      '2026-10-02T07:00:00.000Z',
      'CONFIRMED',
    ),
  ];
  for (const item of [...store.expenses].reverse())
    append(store, {
      ...base,
      direction: 'OUT',
      transaction_type: 'EXPENSE',
      amount: item.amount,
      expense_id: item.id,
      created_at: item.created_at,
    });
  const refundId = uuid('79000000');
  store.refunds = [
    {
      id: refundId,
      fund_id: store.fund.id,
      member_user_id: MOCK_USER.id,
      amount: '400000',
      status: 'CONFIRMED',
      reason: 'Hoàn phần tiền quỹ còn dư',
      reversal_reason: null,
      verifier_user_id: null,
      verifier_assigned_by_user_id: null,
      verifier_assigned_at: null,
      confirmed_by_user_id: MOCK_USER.id,
      confirmation_mode: 'SELF_UNVERIFIED',
      independent_verification: false,
      holder_reported_at: '2026-10-06T01:00:00.000Z',
      confirmed_at: '2026-10-06T02:00:00.000Z',
      nonreceipt_confirmed_at: null,
      reversal_requested_at: null,
      reversal_consented_at: null,
      created_at: '2026-10-05T12:00:00.000Z',
      updated_at: '2026-10-06T02:00:00.000Z',
      version: 3,
      finance_version: 1,
    },
  ];
  append(store, {
    ...base,
    direction: 'OUT',
    transaction_type: 'REFUND',
    amount: '400000',
    refund_id: refundId,
    reason: 'Hoàn phần tiền quỹ còn dư',
    created_at: '2026-10-06T02:00:00.000Z',
  });
  return store;
}

/**
 * Trip 1: you hold the money. Trip 3: settled, ready to close. Trip 4: Khánh Linh holds it, you
 * still owe a transfer and she is handing the Fund over to you.
 */
function seed(): Map<string, Store> {
  const stores = new Map<string, Store>();
  const [first, , third, fourth] = MOCK_TRIPS;
  if (first) {
    const store = newFund(first.id, MOCK_USER.id, '15000000');
    const requestId = uuid('75000000');
    const members = [MOCK_USER.id, crewId(1, 0), crewId(1, 1), crewId(1, 2)];
    const contributions = members.map((member, at) =>
      contribution(store, requestId, member, '3000000', at < 3 ? 'CONFIRMED' : 'TRANSFER_REPORTED'),
    );
    store.requests = [
      {
        id: requestId,
        fund_id: store.fund.id,
        title: 'Đợt 1 · Vé máy bay và khách sạn',
        note: null,
        due_at: '2026-12-10T17:00:00.000Z',
        amount_per_member: null,
        closed_at: null,
        status: 'OPEN',
        created_at: '2026-11-15T02:00:00.000Z',
        created_by_user_id: MOCK_USER.id,
        contributions,
        finance_version: 1,
        version: 1,
      },
    ];
    for (const item of contributions.filter((entry) => entry.status === 'CONFIRMED'))
      append(store, {
        direction: 'IN',
        transaction_type: 'CONTRIBUTION',
        amount: item.amount,
        actor_user_id: MOCK_USER.id,
        contribution_id: item.id,
        expense_id: null,
        refund_id: null,
        reversal_of_id: null,
        reason: null,
        created_at: '2026-11-20T05:00:00.000Z',
      });
    store.expenses = [
      expense(
        store,
        MOCK_USER.id,
        'Vé máy bay Hà Nội – Đà Nẵng',
        '4800000',
        'TRANSPORT',
        '2026-11-21T03:00:00.000Z',
        'CONFIRMED',
      ),
      expense(
        store,
        crewId(1, 0),
        'Đặt cọc homestay An Thượng',
        '2000000',
        'STAY',
        '2026-11-22T08:00:00.000Z',
        'CONFIRMED',
      ),
      expense(
        store,
        crewId(1, 1),
        'Vé cáp treo Bà Nà (4 người)',
        '3600000',
        'ACTIVITY',
        '2026-11-25T09:30:00.000Z',
        'SUBMITTED',
      ),
      expense(
        store,
        MOCK_USER.id,
        'Hải sản Bé Mặn',
        '1250000',
        'FOOD',
        '2026-11-26T12:00:00.000Z',
        'DRAFT',
      ),
    ];
    for (const item of store.expenses.filter((entry) => entry.status === 'CONFIRMED'))
      append(store, {
        direction: 'OUT',
        transaction_type: 'EXPENSE',
        amount: item.amount,
        actor_user_id: MOCK_USER.id,
        contribution_id: null,
        expense_id: item.id,
        refund_id: null,
        reversal_of_id: null,
        reason: null,
        created_at: item.confirmed_at ?? item.created_at,
      });
    store.notes = [
      note(
        store,
        crewId(1, 0),
        'Taxi sân bay Đà Nẵng về homestay, trả tiền mặt',
        '350000',
        crewId(1, 0),
        '2026-11-27T06:00:00.000Z',
      ),
      note(
        store,
        MOCK_USER.id,
        'Cà phê cả nhóm ở Hội An, mỗi người tự trả phần mình',
        null,
        null,
        '2026-11-26T02:30:00.000Z',
      ),
    ];
    seedHolderDesk(store);
    stores.set(first.id, store);
  }
  if (third) stores.set(third.id, seedSettled(third.id));
  if (fourth) {
    const holder = crewId(4, 0);
    const store = newFund(fourth.id, holder, '6000000');
    const requestId = uuid('75000000');
    const contributions = [
      contribution(store, requestId, holder, '2000000', 'CONFIRMED'),
      contribution(store, requestId, crewId(4, 1), '2000000', 'CONFIRMED'),
      contribution(store, requestId, MOCK_USER.id, '2000000', 'PENDING'),
    ];
    store.requests = [
      {
        id: requestId,
        fund_id: store.fund.id,
        title: 'Góp quỹ cuối tuần Ninh Bình',
        note: 'Chuyển khoản theo mã QR của Linh nhé.',
        due_at: null,
        amount_per_member: null,
        closed_at: null,
        status: 'OPEN',
        created_at: '2026-11-25T02:00:00.000Z',
        created_by_user_id: MOCK_USER.id,
        contributions,
        finance_version: 1,
        version: 1,
      },
    ];
    for (const item of contributions.filter((entry) => entry.status === 'CONFIRMED'))
      append(store, {
        direction: 'IN',
        transaction_type: 'CONTRIBUTION',
        amount: item.amount,
        actor_user_id: holder,
        contribution_id: item.id,
        expense_id: null,
        refund_id: null,
        reversal_of_id: null,
        reason: null,
      });
    store.expenses = [
      expense(
        store,
        holder,
        'Thuyền Tràng An (3 vé)',
        '750000',
        'ACTIVITY',
        new Date().toISOString(),
        'CONFIRMED',
      ),
    ];
    append(store, {
      direction: 'OUT',
      transaction_type: 'EXPENSE',
      amount: '750000',
      actor_user_id: holder,
      contribution_id: null,
      expense_id: store.expenses[0]?.id ?? null,
      refund_id: null,
      reversal_of_id: null,
      reason: null,
    });
    store.notes = [
      note(
        store,
        holder,
        'Vé xe khách Hà Nội – Ninh Bình, mỗi người tự mua',
        '480000',
        holder,
        '2026-11-28T00:30:00.000Z',
      ),
    ];
    seedMemberDesk(store);
    stores.set(fourth.id, store);
  }
  // Every seeded round was opened after the hand-overs seeded beside it.
  for (const store of stores.values())
    for (const request of store.requests)
      for (const item of request.contributions) issueNow(store, item.id);
  return stores;
}

const conflict = () => new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
const forbidden = () => new ApiError({ status: 403, code: 'PERMISSION_DENIED' });

/** One set of Funds. Give it to several repositories to act as several people on the same data. */
export const createMockFundWorld = ({ autoConfirm = true } = {}): MockFundWorld => ({
  stores: seed(),
  staged: new Map(),
  autoConfirm,
});

/** In-memory Fund with the server's rules for roles, versions and ledger effects. */
export function createMockFundRepository(
  actor = MOCK_USER.id,
  world = createMockFundWorld(),
): FundRepository {
  const { stores } = world;

  function byFund(fundId: string) {
    const store = [...stores.values()].find((item) => item.fund.id === fundId);
    if (!store) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    return store;
  }
  /** Checks the version the client saw and that the Fund still takes writes. */
  function check(fund: Fund) {
    const store = byFund(fund.id);
    if (store.fund.finance_version !== fund.finance_version) throw conflict();
    if (store.fund.status !== 'OPEN')
      throw new ApiError({
        status: 409,
        code: 'STATE_CONFLICT',
        details: { reason: store.fund.status === 'CLOSING' ? 'CLOSURE_PENDING' : 'FUND_NOT_OPEN' },
      });
    return store;
  }
  function bump(store: Store) {
    store.fund = { ...store.fund, finance_version: store.fund.finance_version + 1 };
  }
  /** Checks the version the client saw, then bumps it like a committed write. */
  function write(fund: Fund) {
    const store = check(fund);
    bump(store);
    return store;
  }
  /** An accepted hand-over freezes new spending until both Holders confirm. */
  function noAcceptedHandover(store: Store) {
    if (store.handovers.some((item) => item.status === 'ACCEPTED'))
      throw new ApiError({
        status: 409,
        code: 'STATE_CONFLICT',
        details: { reason: 'HANDOVER_IN_PROGRESS' },
      });
  }
  const clone = <T>(value: T) => structuredClone(value);
  const refuse = (reason: string) =>
    new ApiError({ status: 409, code: 'STATE_CONFLICT', details: { reason } });
  const accountReady = (store: Store) =>
    store.destinations.some(
      (item) => item.active && item.is_default && item.confirmed_by_holder_at,
    );
  const needsAttestation = (store: Store, row: Contribution) =>
    (row.status === 'PENDING' || row.status === 'TRANSFER_REPORTED') &&
    row.recipient_holder_user_id !== store.fund.holder_user_id;
  /** What this viewer may do with a contribution, by the rules the writes below apply. */
  function actionsFor(store: Store, row: Contribution): Contribution['available_actions'] {
    const paying = hasActiveAttempt(store, row.id);
    const owner = store.ownerId === actor;
    const holder = store.fund.holder_user_id === actor;
    if (row.status === 'PENDING' && !paying)
      return [
        ...(row.member_user_id === actor ? (['REPORT_TRANSFER'] as const) : []),
        ...(owner ? (['UPDATE_AMOUNT', 'WAIVE', 'CANCEL'] as const) : []),
        ...(owner && isOldCode(store, row) && accountReady(store) ? (['REISSUE'] as const) : []),
      ];
    if (row.status === 'TRANSFER_REPORTED' && holder)
      return ['CONFIRM_RECEIVED', 'REJECT_TRANSFER'];
    if (
      row.status === 'CONFIRMED' &&
      holder &&
      BigInt(store.fund.available_balance) >= BigInt(row.amount)
    )
      return ['REVERSE'];
    return [];
  }
  const context: MockContext = {
    actor,
    stores,
    byFund,
    write,
    check,
    bump,
    append,
    uuid,
    staged: world.staged,
    autoConfirm: world.autoConfirm,
    bankCodes: BANKS.map((bank) => bank.code),
  };

  return {
    ...createMockAdvanced(context),
    async get(tripId) {
      const store = stores.get(tripId);
      if (!store) return null;
      return {
        ...clone(store.fund),
        viewer: {
          is_owner: store.ownerId === actor,
          is_holder: store.fund.holder_user_id === actor,
          can_create_contribution_request:
            store.ownerId === actor &&
            store.fund.status === 'OPEN' &&
            accountReady(store) &&
            !store.handovers.some((item) => item.status === 'ACCEPTED'),
        },
      };
    },
    async enable(tripId, input) {
      if (stores.has(tripId)) throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      const store = newFund(tripId, input.holderUserId, input.budgetAmount || null);
      const [destination] = store.destinations;
      if (destination)
        store.destinations = [
          {
            ...destination,
            bank_code: input.bankCode,
            account_number: input.accountNumber,
            account_name: input.accountName,
            // Only the Holder confirms where money goes; until then it cannot receive transfers.
            confirmed_by_holder_at: null,
          },
        ];
      stores.set(tripId, store);
    },
    async destinations(fundId) {
      const store = byFund(fundId);
      const manager = actor === store.ownerId || actor === store.fund.holder_user_id;
      // Ordinary members get metadata only; recipient details stay with Owner and Holder.
      return clone(store.destinations).map((item) =>
        manager
          ? item
          : {
              id: item.id,
              fund_id: item.fund_id,
              destination_type: item.destination_type,
              is_default: item.is_default,
              active: item.active,
              version: item.version,
              confirmed_by_holder_at: item.confirmed_by_holder_at,
            },
      );
    },
    async confirmDestination(fund, target) {
      const store = check(fund);
      // Only the Holder consents to receive money, and only on an active account.
      if (store.fund.holder_user_id !== actor) throw forbidden();
      const current = store.destinations.find((item) => item.id === target.id);
      if (!current) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (current.version !== target.version) throw conflict();
      if (!current.active) throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      bump(store);
      store.destinations = store.destinations.map((item) =>
        item.id === target.id
          ? { ...item, confirmed_by_holder_at: new Date().toISOString(), version: item.version + 1 }
          : item,
      );
    },
    async banks() {
      return BANKS;
    },
    async ledger(fundId) {
      return clone(byFund(fundId).ledger);
    },
    async history(fundId, cursor) {
      return clone(mockHistoryPage(byFund(fundId), cursor));
    },
    async expenses(fundId) {
      const store = byFund(fundId);
      return clone(store.expenses).map((row) => ({
        ...row,
        finance_version: store.fund.finance_version,
      }));
    },
    async requests(fundId) {
      const store = byFund(fundId);
      // Each row carries the Fund's version at read time, as the server's lists do.
      const { finance_version, status } = store.fund;
      return clone(store.requests).map((request) => ({
        ...request,
        finance_version,
        contributions: request.contributions.map((row) => {
          const open = status === 'OPEN' && request.status === 'OPEN';
          const problem = !open
            ? 'REQUEST_NOT_OPEN'
            : row.status !== 'PENDING'
              ? 'CONTRIBUTION_NOT_PENDING'
              : hasActiveAttempt(store, row.id)
                ? 'PAYMENT_IN_PROGRESS'
                : isOldCode(store, row)
                  ? 'DESTINATION_HOLDER_CHANGED'
                  : null;
          return {
            ...row,
            finance_version,
            instruction_valid: problem === null,
            instruction_invalid_reason: problem,
            previous_holder_confirmation_required: needsAttestation(store, row),
            transfer_evidence_available: store.receipts.has(row.id),
            available_actions: open ? actionsFor(store, row) : [],
          };
        }),
      }));
    },
    async createExpense(fund, input, submit) {
      noAcceptedHandover(check(fund));
      const receipt = input.receiptObjectKey ? context.staged.get(input.receiptObjectKey) : null;
      if (input.receiptObjectKey && !receipt)
        throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      const store = write(fund);
      const now = new Date().toISOString();
      const created = expense(
        store,
        actor,
        input.title.trim(),
        input.amount,
        input.category,
        input.paidAt ?? now,
        submit ? 'SUBMITTED' : 'DRAFT',
      );
      if (receipt && input.receiptObjectKey) {
        context.staged.delete(input.receiptObjectKey);
        store.receipts.set(created.id, receipt);
      }
      store.expenses = [
        {
          ...created,
          advanced_by_user_id: input.advancedByUserId,
          description: input.description,
          paid_at: input.paidAt,
          created_at: now,
          receipt_available: Boolean(receipt),
        },
        ...store.expenses,
      ];
    },
    async setExpenseAdvancer(fund, target, member) {
      const store = check(fund);
      const row = store.expenses.find((item) => item.id === target.id);
      if (!row || row.version !== target.version || row.status !== 'DRAFT') throw conflict();
      if (row.created_by_user_id !== actor && store.ownerId !== actor) throw forbidden();
      if (member && !store.members.includes(member)) throw conflict();
      bump(store);
      row.advanced_by_user_id = member ?? undefined;
      row.version++;
      row.updated_at = new Date().toISOString();
    },
    async expenseAction(fund, target, action, reason, payment) {
      if (action === 'submit') noAcceptedHandover(check(fund));
      const store = write(fund);
      const current = store.expenses.find((item) => item.id === target.id);
      if (!current) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (current.version !== target.version) throw conflict();
      const holder = store.fund.holder_user_id === actor;
      const next = {
        ...current,
        version: current.version + 1,
        updated_at: new Date().toISOString(),
      };
      if (action === 'withdraw') {
        if (current.created_by_user_id !== actor || current.status !== 'SUBMITTED')
          throw forbidden();
        Object.assign(next, { status: 'DRAFT', submitted_at: null });
      } else if (action === 'reverse') {
        if (!holder || current.status !== 'CONFIRMED') throw forbidden();
        const original = store.ledger.find((row) => row.expense_id === current.id);
        if (!original) throw conflict();
        next.status = 'REVERSED';
        append(store, {
          direction: 'IN',
          transaction_type: 'REVERSAL',
          amount: current.amount,
          actor_user_id: actor,
          contribution_id: null,
          expense_id: current.id,
          refund_id: null,
          reversal_of_id: original.id,
          reason: reason ?? null,
        });
      } else if (action === 'delete' || action === 'submit') {
        if (current.status !== 'DRAFT') throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
        if (action === 'delete') {
          store.expenses = store.expenses.filter((item) => item.id !== current.id);
          return;
        }
        Object.assign(next, { status: 'SUBMITTED', submitted_at: next.updated_at });
      } else {
        if (!holder) throw forbidden();
        if (current.status !== 'SUBMITTED')
          throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
        if (action === 'reject')
          Object.assign(next, { status: 'REJECTED', rejected_reason: reason ?? null });
        else {
          if (BigInt(store.fund.available_balance) < BigInt(current.amount))
            throw new ApiError({
              status: 409,
              code: 'STATE_CONFLICT',
              details: { reason: 'INSUFFICIENT_AVAILABLE_BALANCE' },
            });
          const paidAt = payment?.paidAt ?? current.paid_at ?? next.updated_at;
          if (!(Date.parse(paidAt) <= Date.now()))
            throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
          Object.assign(next, {
            status: 'CONFIRMED',
            confirmed_at: next.updated_at,
            confirmed_by_user_id: actor,
            paid_by_user_id: actor,
            paid_at: paidAt,
            payment_method: payment?.method ?? current.payment_method,
          });
          append(store, {
            direction: 'OUT',
            transaction_type: 'EXPENSE',
            amount: current.amount,
            actor_user_id: actor,
            contribution_id: null,
            expense_id: current.id,
            refund_id: null,
            reversal_of_id: null,
            reason: null,
          });
        }
      }
      store.expenses = store.expenses.map((item) => (item.id === current.id ? next : item));
    },
    async createRequest(fund, input) {
      const target = check(fund);
      if (target.ownerId !== actor) throw forbidden();
      noAcceptedHandover(target);
      if (
        !target.destinations.some(
          (item) =>
            item.id === input.destinationId && item.active && item.confirmed_by_holder_at !== null,
        )
      )
        throw refuse('DEFAULT_DESTINATION_NOT_READY');
      const store = write(fund);
      const requestId = uuid('75000000');
      store.requests = [
        {
          id: requestId,
          fund_id: store.fund.id,
          title: input.title.trim(),
          note: input.note,
          due_at: input.dueAt,
          amount_per_member: null,
          closed_at: null,
          status: 'OPEN',
          created_at: new Date().toISOString(),
          created_by_user_id: actor,
          contributions: input.allocations.map((item) =>
            contribution(store, requestId, item.memberUserId, item.amount, 'PENDING'),
          ),
          finance_version: store.fund.finance_version,
          version: 1,
        },
        ...store.requests,
      ];
    },
    async contributionAction(fund, target, input) {
      const { action } = input;
      const store = check(fund);
      const request = store.requests.find((item) => item.id === target.request_id);
      const current = request?.contributions.find((item) => item.id === target.id);
      if (!request || !current) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (current.version !== target.version) throw conflict();
      const now = new Date().toISOString();
      let next: Contribution;
      let replacement: Contribution | undefined;
      if (action === 'reverse') {
        if (store.fund.holder_user_id !== actor || current.status !== 'CONFIRMED')
          throw forbidden();
        const original = store.ledger.find((row) => row.contribution_id === current.id);
        if (!original || BigInt(store.fund.available_balance) < BigInt(current.amount))
          throw conflict();
        next = { ...current, status: 'REVERSED' };
        append(store, {
          direction: 'OUT',
          transaction_type: 'REVERSAL',
          amount: current.amount,
          actor_user_id: actor,
          contribution_id: current.id,
          expense_id: null,
          refund_id: null,
          reversal_of_id: original.id,
          reason: input.reason,
        });
      } else if (
        action === 'amount' ||
        action === 'waive' ||
        action === 'cancel' ||
        action === 'reissue'
      ) {
        if (store.ownerId !== actor || current.status !== 'PENDING' || request.status !== 'OPEN')
          throw forbidden();
        if (hasActiveAttempt(store, current.id)) throw refuse('PAYMENT_IN_PROGRESS');
        if (action === 'amount') next = { ...current, amount: input.amount };
        else if (action === 'waive')
          next = { ...current, status: 'WAIVED', waived_reason: input.reason };
        else {
          next = { ...current, status: 'CANCELLED', cancelled_reason: input.reason };
          if (action === 'reissue') {
            if (!accountReady(store)) throw refuse('DEFAULT_DESTINATION_NOT_READY');
            if (!isOldCode(store, current)) throw refuse('INSTRUCTION_STILL_VALID');
            replacement = {
              ...contribution(store, request.id, current.member_user_id, current.amount, 'PENDING'),
              replaces_contribution_id: current.id,
            };
            next.replaced_by_contribution_id = replacement.id;
          }
        }
      } else if (action === 'report') {
        if (current.member_user_id !== actor) throw forbidden();
        if (current.status !== 'PENDING')
          throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
        if (hasActiveAttempt(store, current.id)) throw refuse('PAYMENT_IN_PROGRESS');
        const key = input.evidenceObjectKey;
        const evidence = key ? world.staged.get(key) : undefined;
        if (key && !evidence) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
        if (key) world.staged.delete(key);
        if (evidence) store.receipts.set(current.id, evidence);
        else store.receipts.delete(current.id);
        next = { ...current, status: 'TRANSFER_REPORTED', member_reported_at: now };
      } else {
        if (store.fund.holder_user_id !== actor) throw forbidden();
        if (current.status !== 'TRANSFER_REPORTED')
          throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
        if (
          action === 'confirm' &&
          needsAttestation(store, current) &&
          !input.previousHolderTransferConfirmed
        )
          throw refuse('PREVIOUS_HOLDER_CONFIRMATION_REQUIRED');
        next =
          action === 'confirm'
            ? { ...current, status: 'CONFIRMED', confirmed_at: now, confirmed_by_user_id: actor }
            : { ...current, status: 'PENDING', rejected_reason: input.reason };
        if (action === 'confirm')
          append(store, {
            direction: 'IN',
            transaction_type: 'CONTRIBUTION',
            amount: current.amount,
            actor_user_id: actor,
            contribution_id: current.id,
            expense_id: null,
            refund_id: null,
            reversal_of_id: null,
            reason: null,
          });
      }
      bump(store);
      next = { ...next, version: current.version + 1 };
      store.requests = store.requests.map((item) =>
        item.id === request.id
          ? {
              ...item,
              contributions: [
                ...item.contributions.map((entry) => (entry.id === current.id ? next : entry)),
                ...(replacement ? [replacement] : []),
              ],
            }
          : item,
      );
    },
  };
}
