import { ApiError } from '@/lib/api/client';
import { MOCK_USER } from '@/features/auth/auth-repository.mock';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import type {
  Bank,
  Contribution,
  ContributionRequest,
  Destination,
  Expense,
  Fund,
  FundRepository,
  LedgerEntry,
} from './fund-repository';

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

interface Store {
  fund: Fund;
  destinations: Destination[];
  requests: ContributionRequest[];
  expenses: Expense[];
  ledger: LedgerEntry[];
}

let counter = 0;
const uuid = (prefix: string) =>
  `${prefix}-0000-4000-8000-${String(700_000 + ++counter).padStart(12, '0')}`;

function newFund(tripId: string, holder: string, budget: string | null): Store {
  const id = uuid('70000000');
  return {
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
  };
}

function append(
  store: Store,
  entry: Omit<LedgerEntry, 'id' | 'fund_id' | 'sequence' | 'balance_after' | 'created_at'> & {
    created_at?: string;
  },
) {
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

function contribution(
  store: Store,
  requestId: string,
  member: string,
  amount: string,
  status: Contribution['status'],
): Contribution {
  return {
    id: uuid('73000000'),
    fund_id: store.fund.id,
    request_id: requestId,
    member_user_id: member,
    amount,
    status,
    self_contribution: member === store.fund.holder_user_id,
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

/** Trip 1: you hold the money. Trip 4: Khánh Linh holds it and you still owe a transfer. */
function seed(): Map<string, Store> {
  const stores = new Map<string, Store>();
  const [first, , , fourth] = MOCK_TRIPS;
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
    stores.set(first.id, store);
  }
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
    stores.set(fourth.id, store);
  }
  return stores;
}

const conflict = () => new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
const forbidden = () => new ApiError({ status: 403, code: 'PERMISSION_DENIED' });

/** In-memory Fund with the server's rules for roles, versions and ledger effects. */
export function createMockFundRepository(actor = MOCK_USER.id): FundRepository {
  const stores = seed();

  function byFund(fundId: string) {
    const store = [...stores.values()].find((item) => item.fund.id === fundId);
    if (!store) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    return store;
  }
  /** Checks the version the client saw, then bumps it like a committed write. */
  function write(fund: Fund) {
    const store = byFund(fund.id);
    if (store.fund.finance_version !== fund.finance_version) throw conflict();
    store.fund = { ...store.fund, finance_version: store.fund.finance_version + 1 };
    return store;
  }
  const clone = <T>(value: T) => structuredClone(value);

  return {
    async get(tripId) {
      const store = stores.get(tripId);
      return store ? clone(store.fund) : null;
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
      return clone(byFund(fundId).destinations);
    },
    async confirmDestination(fund, target) {
      const store = write(fund);
      if (store.fund.holder_user_id !== actor) throw forbidden();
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
    async expenses(fundId) {
      return clone(byFund(fundId).expenses);
    },
    async requests(fundId) {
      return clone(byFund(fundId).requests);
    },
    async createExpense(fund, input, submit) {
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
      store.expenses = [
        { ...created, description: input.description, paid_at: input.paidAt, created_at: now },
        ...store.expenses,
      ];
    },
    async expenseAction(fund, target, action, reason) {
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
      if (action === 'delete' || action === 'submit') {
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
          Object.assign(next, {
            status: 'CONFIRMED',
            confirmed_at: next.updated_at,
            confirmed_by_user_id: actor,
            paid_by_user_id: actor,
            paid_at: current.paid_at ?? next.updated_at,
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
    async contributionAction(fund, target, action, reason) {
      const store = write(fund);
      const request = store.requests.find((item) => item.id === target.request_id);
      const current = request?.contributions.find((item) => item.id === target.id);
      if (!request || !current) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (current.version !== target.version) throw conflict();
      const now = new Date().toISOString();
      let next: Contribution;
      if (action === 'report') {
        if (current.member_user_id !== actor) throw forbidden();
        if (current.status !== 'PENDING')
          throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
        next = { ...current, status: 'TRANSFER_REPORTED', member_reported_at: now };
      } else {
        if (store.fund.holder_user_id !== actor) throw forbidden();
        if (current.status !== 'TRANSFER_REPORTED')
          throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
        next =
          action === 'confirm'
            ? { ...current, status: 'CONFIRMED', confirmed_at: now, confirmed_by_user_id: actor }
            : { ...current, status: 'PENDING', rejected_reason: reason ?? null };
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
      next = { ...next, version: current.version + 1 };
      store.requests = store.requests.map((item) =>
        item.id === request.id
          ? {
              ...item,
              contributions: item.contributions.map((entry) =>
                entry.id === current.id ? next : entry,
              ),
            }
          : item,
      );
    },
  };
}
