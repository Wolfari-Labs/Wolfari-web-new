import { ApiError } from '@/lib/api/client';
import {
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES,
  isAccountNumber,
  normalizeAccountNumber,
  type AdvancedFundRepository,
  type BankTransfer,
  type Closure,
  type ClosureBlockerKind,
  type FinancialNote,
  type Handover,
  type NoteInput,
  NOTE_MAX_LENGTH,
  type PaymentAttempt,
  type PaymentException,
  type Refund,
} from './advanced-repository';
import type {
  Contribution,
  ContributionRequest,
  Destination,
  Expense,
  Fund,
  LedgerEntry,
} from './fund-repository';

/** One trip's Finance data in the in-memory mock, kept with the server's rules. */
export interface MockStore {
  tripId: string;
  /** Active members (the mock Owner is always the signed-in demo user). */
  members: string[];
  ownerId: string;
  fund: Fund;
  destinations: Destination[];
  requests: ContributionRequest[];
  expenses: Expense[];
  ledger: LedgerEntry[];
  refunds: Refund[];
  closures: Closure[];
  handovers: Handover[];
  attempts: PaymentAttempt[];
  exceptions: PaymentException[];
  transfers: BankTransfer[];
  /** Notes outside the Fund, newest first; deleted ones are gone from reads. */
  notes: FinancialNote[];
  /** Bound receipt bytes by expense ID, and transfer photos by contribution ID. */
  receipts: Map<string, Blob>;
  /** How many hand-overs were already complete when each contribution was issued. */
  issued: Map<string, number>;
  /** Who reported a hand-over confirmation as wrong, for the history. */
  disputes: { handoverId: string; actor: string; reason: string; at: string }[];
  /** Who refused or withdrew a refund reversal; the refund itself forgets the request. */
  droppedReversals: { refundId: string; actor: string; reason: string; at: string }[];
  /** Who paid a refund: the Holder who reported it. */
  payers: Map<string, string>;
}

/** Everything several signed-in people share; each acts on it through their own repository. */
export interface MockFundWorld {
  stores: Map<string, MockStore>;
  /** Uploaded files not bound to anything yet, by object key. */
  staged: Map<string, Blob>;
  /**
   * Demo only: the other Holder, a crew member nobody can sign in as, confirms their side at once
   * so the demo can finish a hand-over. Turn it off to act as both.
   */
  autoConfirm: boolean;
}

const completedHandovers = (store: MockStore) =>
  store.handovers.filter((item) => item.status === 'COMPLETED').length;
export const issueNow = (store: MockStore, contributionId: string) =>
  store.issued.set(contributionId, completedHandovers(store));
/** A code issued before the latest hand-over is dead, even when the same person holds again. */
export const isOldCode = (store: MockStore, contribution: Contribution) =>
  (store.issued.get(contribution.id) ?? 0) < completedHandovers(store) ||
  contribution.recipient_holder_user_id !== store.fund.holder_user_id;
export const hasActiveAttempt = (store: MockStore, contributionId: string) =>
  store.attempts.some(
    (item) =>
      item.contribution_id === contributionId &&
      (item.status === 'CREATED' || item.status === 'PENDING' || item.needs_reconciliation),
  );

export interface MockContext {
  actor: string;
  stores: Map<string, MockStore>;
  byFund(fundId: string): MockStore;
  /** Checks the Finance version the client saw and bumps it, like a committed money write. */
  write(fund: Fund): MockStore;
  /** Checks the Finance version without bumping it (workflow-only writes). */
  check(fund: Fund): MockStore;
  bump(store: MockStore): void;
  append(store: MockStore, entry: NewLedgerEntry): void;
  uuid(prefix: string): string;
  staged: MockFundWorld['staged'];
  autoConfirm: boolean;
  /** Codes of the NAPAS banks the mock bank list offers. */
  bankCodes: string[];
}

export type NewLedgerEntry = Omit<
  LedgerEntry,
  'id' | 'fund_id' | 'sequence' | 'balance_after' | 'created_at'
> & { created_at?: string };

/** The mock payOS channel account: VietQR destinations on it offer payOS (API086). */
export const PAYOS_ACCOUNT = '0071000123456';

const conflict = (reason?: string) =>
  new ApiError({
    status: 409,
    code: 'STATE_CONFLICT',
    ...(reason ? { details: { reason } } : {}),
  });
const versionConflict = () => new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
const forbidden = () => new ApiError({ status: 403, code: 'PERMISSION_DENIED' });
const notFound = () => new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
const invalid = () => new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
const now = () => new Date().toISOString();
const clone = <T>(value: T) => structuredClone(value);

/** A stable 64-hex "SHA-256" for mock snapshots (not a real digest). */
function fakeHash(text: string) {
  let out = '';
  let seed = 2166136261;
  for (let round = 0; out.length < 64; round++) {
    for (const char of `${text}:${round}`) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
    out += (seed >>> 0).toString(16).padStart(8, '0');
  }
  return out.slice(0, 64);
}

/** A small QR-like SVG so the demo looks real; it encodes nothing. */
function fakeQrSvg(seed: string) {
  const size = 25;
  const hash = fakeHash(seed) + fakeHash(`${seed}!`) + fakeHash(`${seed}?`);
  const finder = (x: number, y: number) =>
    `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;
  let path = finder(0, 0) + finder(18, 0) + finder(0, 18);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const inFinder = (x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16);
      const bit = parseInt(hash[(y * size + x) % hash.length] ?? '0', 16) % 2;
      if (!inFinder && bit) path += `M${x} ${y}h1v1h-1z`;
    }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 29 29" shape-rendering="crispEdges"><rect x="-2" y="-2" width="29" height="29" fill="#fff"/><path fill="#000" fill-rule="evenodd" d="${path}"/></svg>`;
}

/** A one-page PDF with a few lines of ASCII text, for the demo receipts. */
export function mockReceiptPdf(lines: string[]) {
  const text = lines
    .map(
      (line, index) =>
        `BT /F1 ${index === 0 ? 16 : 12} Tf 48 ${760 - index * 24} Td (${line}) Tj ET`,
    )
    .join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 820] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([body], { type: 'application/pdf' });
}

const decodeReturnPage = (returnUrl: string | undefined) => {
  try {
    const token = new URL(returnUrl ?? '').pathname.split('/').pop() ?? '';
    return atob(token.replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return null;
  }
};

/** Payments, receipts, reconciliation, refunds, closure and hand-over on mock data. */
export function createMockAdvanced(ctx: MockContext): AdvancedFundRepository {
  const { actor } = ctx;
  /** Attempt reads drive the mock "worker": link first, then the bank's webhook. */
  const reads = new Map<string, number>();
  const pages = new Map<string, string | null>();
  const { staged } = ctx;

  const holderOf = (store: MockStore) => store.fund.holder_user_id;
  const isOpen = (store: MockStore) => store.fund.status === 'OPEN';
  function requireOpen(store: MockStore) {
    if (store.fund.status === 'CLOSING') throw conflict('CLOSURE_PENDING');
    if (store.fund.status !== 'OPEN') throw conflict('FUND_NOT_OPEN');
  }

  function findContribution(contributionId: string) {
    for (const store of ctx.stores.values())
      for (const request of store.requests)
        for (const item of request.contributions)
          if (item.id === contributionId) return { store, request, contribution: item };
    throw notFound();
  }
  function replaceContribution(store: MockStore, next: Contribution) {
    store.requests = store.requests.map((request) => ({
      ...request,
      contributions: request.contributions.map((item) => (item.id === next.id ? next : item)),
    }));
  }
  function findAttempt(attemptId: string) {
    for (const store of ctx.stores.values()) {
      const attempt = store.attempts.find((item) => item.id === attemptId);
      if (attempt) return { store, attempt };
    }
    throw notFound();
  }
  const activeAttempt = (attempt: PaymentAttempt) =>
    attempt.status === 'CREATED' || attempt.status === 'PENDING' || attempt.needs_reconciliation;
  function updateAttempt(store: MockStore, next: PaymentAttempt) {
    store.attempts = store.attempts.map((item) =>
      item.id === next.id ? { ...next, updated_at: now() } : item,
    );
  }

  /** Books a provider payment exactly once: one IN, contribution CONFIRMED, attempt SUCCEEDED. */
  function settle(store: MockStore, attempt: PaymentAttempt) {
    const { contribution } = findContribution(attempt.contribution_id);
    if (contribution.status !== 'PENDING' || !isOpen(store)) throw conflict();
    replaceContribution(store, {
      ...contribution,
      status: 'CONFIRMED',
      confirmed_at: now(),
      confirmed_by_user_id: null,
      version: contribution.version + 1,
    });
    ctx.append(store, {
      direction: 'IN',
      transaction_type: 'CONTRIBUTION',
      amount: contribution.amount,
      actor_user_id: null,
      contribution_id: contribution.id,
      expense_id: null,
      refund_id: null,
      reversal_of_id: null,
      reason: null,
    });
    ctx.bump(store);
    updateAttempt(store, { ...attempt, status: 'SUCCEEDED', needs_reconciliation: false });
  }

  function providersFor(contribution: Contribution, store: MockStore) {
    const destination = store.destinations.find((item) => item.active && item.is_default);
    return contribution.destination_type === 'VIETQR' &&
      destination?.destination_type === 'VIETQR' &&
      destination.account_number === PAYOS_ACCOUNT
      ? (['PAYOS'] as const)
      : ([] as const);
  }

  function readiness(store: MockStore) {
    const blockers: { kind: ClosureBlockerKind; count: number }[] = [];
    const add = (kind: ClosureBlockerKind, count: number) => {
      if (count > 0) blockers.push({ kind, count });
    };
    add('BALANCE_NOT_ZERO', store.fund.current_balance === '0' ? 0 : 1);
    add(
      'CONTRIBUTIONS_OPEN',
      store.requests
        .flatMap((request) => request.contributions)
        .filter((item) => item.status === 'PENDING' || item.status === 'TRANSFER_REPORTED').length,
    );
    add(
      'EXPENSES_OPEN',
      store.expenses.filter((item) => item.status === 'DRAFT' || item.status === 'SUBMITTED')
        .length,
    );
    add(
      'REFUNDS_OPEN',
      store.refunds.filter(
        (item) =>
          item.status === 'PENDING' ||
          item.status === 'HOLDER_REPORTED' ||
          (item.status === 'CONFIRMED' && item.reversal_requested_at),
      ).length,
    );
    add('PAYMENTS_OPEN', store.attempts.filter(activeAttempt).length);
    add(
      'PAYMENT_WEBHOOKS_OPEN',
      store.exceptions.filter((item) => item.processing_status === 'NEEDS_REVIEW').length,
    );
    add(
      'BANK_TRANSFERS_REVIEW',
      store.transfers.filter((item) => item.processing_status === 'NEEDS_REVIEW').length,
    );
    add(
      'HOLDER_HANDOVER_OPEN',
      store.handovers.filter((item) => item.status === 'NOMINATED' || item.status === 'ACCEPTED')
        .length,
    );
    return {
      ready: isOpen(store) && blockers.length === 0,
      fund_status: store.fund.status,
      current_balance: store.fund.current_balance,
      blockers,
      bank_transfers_needing_review:
        blockers.find((item) => item.kind === 'BANK_TRANSFERS_REVIEW')?.count ?? 0,
    };
  }

  function snapshotOf(store: MockStore): NonNullable<Handover['snapshot']> {
    const ids = <T extends { id: string }>(items: T[], open: (item: T) => boolean) =>
      items.filter(open).map((item) => item.id);
    const total = (items: { amount: string }[]) =>
      items.reduce((amount, item) => amount + BigInt(item.amount), 0n);
    const refunded = total(
      store.refunds.filter(
        // A former Holder kept what the recipient did not get, so it is not in the jar either.
        (item) =>
          item.status === 'HOLDER_REPORTED' &&
          (!item.nonreceipt_confirmed_at || keptByFormer(store, item)),
      ),
    );
    return {
      current_balance: store.fund.current_balance,
      reserved_refund: store.fund.reserved_refund,
      available_balance: store.fund.available_balance,
      cash_to_hand_over: String(BigInt(store.fund.current_balance) - refunded),
      reported_refund_amount: String(refunded),
      reported_contribution_amount: String(
        total(
          store.requests
            .flatMap((request) => request.contributions)
            .filter((item) => item.status === 'TRANSFER_REPORTED'),
        ),
      ),
      ledger_sequence: String(store.ledger.length),
      fingerprint: fakeHash(`${store.fund.id}:${store.fund.finance_version}`),
      pending_contribution_ids: ids(
        store.requests.flatMap((request) => request.contributions),
        (item) => item.status === 'PENDING' || item.status === 'TRANSFER_REPORTED',
      ),
      pending_expense_ids: ids(
        store.expenses,
        (item) => item.status === 'DRAFT' || item.status === 'SUBMITTED',
      ),
      pending_refund_ids: ids(
        store.refunds,
        (item) => item.status === 'PENDING' || item.status === 'HOLDER_REPORTED',
      ),
      pending_payment_ids: ids(store.attempts, activeAttempt),
      pending_payment_exception_ids: ids(
        store.exceptions,
        (item) => item.processing_status === 'NEEDS_REVIEW',
      ),
      payment_destination_ids: ids(store.destinations, (item) => item.active),
    };
  }
  /** What a reader sees: a snapshot older than the Fund is stale and hides confirmations. */
  function present(store: MockStore, handover: Handover): Handover {
    const stale =
      handover.status === 'ACCEPTED' &&
      handover.snapshot_finance_version !== store.fund.finance_version;
    return {
      ...handover,
      finance_version: store.fund.finance_version,
      snapshot_stale: stale,
      ...(stale ? { old_holder_confirmed_at: null, new_holder_confirmed_at: null } : {}),
    };
  }
  function findHandover(handoverId: string) {
    for (const store of ctx.stores.values()) {
      const handover = store.handovers.find((item) => item.id === handoverId);
      if (handover) return { store, handover };
    }
    throw notFound();
  }
  function saveHandover(store: MockStore, next: Handover) {
    store.handovers = store.handovers.map((item) =>
      item.id === next.id ? { ...next, version: next.version + 1, updated_at: now() } : item,
    );
  }

  function findRefund(refundId: string) {
    for (const store of ctx.stores.values()) {
      const refund = store.refunds.find((item) => item.id === refundId);
      if (refund) return { store, refund };
    }
    throw notFound();
  }
  const payerOf = (store: MockStore, refund: Refund) =>
    store.payers.get(refund.id) ?? holderOf(store);
  /** A former Holder reported paying and nobody got it: the money never reached today's Holder. */
  const keptByFormer = (store: MockStore, refund: Refund) =>
    refund.status === 'HOLDER_REPORTED' &&
    Boolean(refund.nonreceipt_confirmed_at) &&
    payerOf(store, refund) !== holderOf(store);
  /** Who confirms receipt, and in what capacity. */
  function confirmation(store: MockStore, refund: Refund) {
    const recipient = refund.member_user_id;
    const payer = payerOf(store, refund);
    if (recipient !== payer) return { mode: 'RECIPIENT' as const, by: recipient };
    if (store.ownerId !== payer) return { mode: 'OWNER' as const, by: store.ownerId };
    if (store.members.length === 1) return { mode: 'SELF_UNVERIFIED' as const, by: recipient };
    return { mode: 'ASSIGNED_MEMBER' as const, by: refund.verifier_user_id };
  }
  /** What this viewer may do with a refund, by the rules `refundAction` applies. */
  function refundActionsFor(
    store: MockStore,
    refund: Refund,
  ): NonNullable<Refund['available_actions']> {
    if (!isOpen(store)) return [];
    const holder = actor === holderOf(store);
    const owner = actor === store.ownerId;
    const recipient = actor === refund.member_user_id;
    const { status } = refund;
    if (status === 'CONFIRMED') {
      const asked = Boolean(refund.reversal_requested_at);
      const agreed = Boolean(refund.reversal_consented_at);
      return [
        ...(holder && !asked ? (['REQUEST_REVERSAL'] as const) : []),
        ...(recipient && asked && !agreed ? (['CONSENT_REVERSAL'] as const) : []),
        ...((recipient || holder) && asked ? (['CANCEL_REVERSAL'] as const) : []),
        ...(holder && agreed ? (['REVERSE'] as const) : []),
      ];
    }
    if (status !== 'PENDING' && status !== 'HOLDER_REPORTED') return [];
    const reported = status === 'HOLDER_REPORTED';
    const verifiable =
      owner && recipient && payerOf(store, refund) === actor && store.members.length > 1;
    const canceller = keptByFormer(store, refund) ? holder : owner;
    return [
      ...(verifiable ? (['ASSIGN_VERIFIER'] as const) : []),
      ...(holder && !reported ? (['REPORT_PAID'] as const) : []),
      ...(reported && confirmation(store, refund).by === actor
        ? (['CONFIRM_RECEIVED'] as const)
        : []),
      ...(reported && recipient && !refund.nonreceipt_confirmed_at
        ? (['CONFIRM_NONRECEIPT'] as const)
        : []),
      ...(canceller && (!reported || refund.nonreceipt_confirmed_at) ? (['CANCEL'] as const) : []),
    ];
  }
  function reserve(store: MockStore, delta: bigint) {
    const reserved = BigInt(store.fund.reserved_refund) + delta;
    store.fund = {
      ...store.fund,
      reserved_refund: String(reserved),
      available_balance: String(BigInt(store.fund.current_balance) - reserved),
    };
  }
  /** The server's recipient checks: a bank from the directory, a NAPAS account, a name. */
  function recipient(bankCode: string, accountNumber: string, accountName: string) {
    const number = normalizeAccountNumber(accountNumber);
    if (!ctx.bankCodes.includes(bankCode) || !isAccountNumber(number) || !accountName.trim())
      throw invalid();
    return { bank_code: bankCode, account_number: number, account_name: accountName };
  }
  /** Choosing a default drops the previous default of the same Fund. */
  function demoteDefault(store: MockStore, except: string) {
    store.destinations = store.destinations.map((item) =>
      item.id !== except && item.is_default
        ? { ...item, is_default: false, version: item.version + 1 }
        : item,
    );
  }

  /** The server's checks on a note: text present and short enough, payer still in the trip. */
  function noteFields(store: MockStore, input: NoteInput) {
    const description = input.description.trim();
    if (!description || [...description].length > NOTE_MAX_LENGTH) throw invalid();
    if (input.amount && !/^\d{1,15}$/.test(input.amount)) throw invalid();
    if (input.payerUserId && !store.members.includes(input.payerUserId)) throw conflict();
    return {
      description,
      amount: input.amount || null,
      payer_user_id: input.payerUserId || null,
    };
  }
  /** The note as it stands, if the actor may change it (its creator or the Owner). */
  function ownNote(store: MockStore, target: FinancialNote) {
    const current = store.notes.find((item) => item.id === target.id);
    if (!current) throw notFound();
    if (actor !== current.created_by_user_id && actor !== store.ownerId) throw forbidden();
    if (current.version !== target.version) throw versionConflict();
    return current;
  }

  return {
    async createDestination(fund, input) {
      const store = ctx.check(fund);
      if (actor !== store.ownerId) throw forbidden();
      const fields = recipient(input.bankCode, input.accountNumber, input.accountName.trim());
      ctx.bump(store);
      const id = ctx.uuid('71000000');
      if (input.isDefault) demoteDefault(store, id);
      store.destinations = [
        ...store.destinations,
        {
          id,
          fund_id: store.fund.id,
          destination_type: 'VIETQR',
          ...fields,
          is_default: input.isDefault,
          active: true,
          // A new account always waits for the Holder's consent.
          confirmed_by_holder_at: null,
          version: 1,
        },
      ];
    },
    async updateDestination(fund, target, patch) {
      const store = ctx.check(fund);
      if (actor !== store.ownerId) throw forbidden();
      const current = store.destinations.find((item) => item.id === target.id);
      if (!current) throw notFound();
      if (current.version !== target.version) throw versionConflict();
      const active = patch.active ?? current.active;
      const isDefault = patch.isDefault ?? (active ? current.is_default : false);
      if (!active && isDefault) throw invalid();
      const fields = recipient(
        patch.bankCode ?? current.bank_code ?? '',
        patch.accountNumber ?? current.account_number ?? '',
        patch.accountName?.trim() ?? current.account_name ?? '',
      );
      const recipientChanged =
        fields.bank_code !== current.bank_code ||
        fields.account_number !== current.account_number ||
        fields.account_name !== current.account_name;
      const reactivated = active && !current.active;
      const changed =
        recipientChanged || active !== current.active || isDefault !== current.is_default;
      if (!changed) return;
      ctx.bump(store);
      if (isDefault && !current.is_default) demoteDefault(store, current.id);
      store.destinations = store.destinations.map((item) =>
        item.id === current.id
          ? {
              ...item,
              ...fields,
              active,
              is_default: isDefault,
              // New recipient details or a reactivated account need the Holder's consent again.
              confirmed_by_holder_at:
                recipientChanged || reactivated ? null : item.confirmed_by_holder_at,
              version: item.version + 1,
            }
          : item,
      );
    },
    async paymentInstruction(contributionId) {
      const { store, contribution } = findContribution(contributionId);
      if (contribution.member_user_id !== actor) throw forbidden();
      if (contribution.status !== 'PENDING' || !isOpen(store)) throw conflict();
      if (isOldCode(store, contribution)) throw conflict('DESTINATION_HOLDER_CHANGED');
      const destination = store.destinations.find((item) => item.active && item.is_default);
      if (contribution.destination_type !== 'VIETQR' || !destination?.account_number)
        throw conflict();
      const reference = `WF${contribution.id.replace(/-/g, '').slice(-23).toUpperCase()}`;
      return {
        contribution_id: contribution.id,
        amount: contribution.amount,
        currency: 'VND',
        environment: 'LIVE',
        bank_code: destination.bank_code ?? 'VCB',
        bank_bin: '970436',
        bank_name: destination.bank_code === 'VCB' ? 'Vietcombank' : (destination.bank_code ?? ''),
        account_number: destination.account_number,
        recipient_name: destination.account_name ?? '',
        reference,
        qr_payload: `000201010212${reference}`,
        qr_svg: fakeQrSvg(reference),
        warning: 'Quét mã bằng ứng dụng ngân hàng và giữ nguyên số tiền, nội dung chuyển khoản.',
        online_payment_providers: [...providersFor(contribution, store)],
      };
    },
    async createPayment(fund, target, provider, returnUrl) {
      const { store, contribution } = findContribution(target.id);
      if (contribution.member_user_id !== actor) throw forbidden();
      if (store.fund.finance_version !== fund.finance_version) throw versionConflict();
      if (contribution.version !== target.version) throw versionConflict();
      requireOpen(store);
      if (contribution.status !== 'PENDING') throw conflict();
      if (isOldCode(store, contribution)) throw conflict('DESTINATION_HOLDER_CHANGED');
      const open = store.attempts.find(
        (item) => item.contribution_id === contribution.id && activeAttempt(item),
      );
      // payOS hands back the live attempt while its link is valid; MoMo refuses a second one.
      if (open) {
        if (provider === 'PAYOS' && open.provider === 'PAYOS') return clone(open);
        throw conflict();
      }
      if (provider === 'PAYOS' && providersFor(contribution, store).length === 0)
        throw conflict('PAYMENT_PROVIDER_ACCOUNT_MISMATCH');
      if (provider === 'MOMO_SANDBOX' && contribution.destination_type !== 'MOMO_SANDBOX')
        throw conflict();
      ctx.write(fund);
      const created = now();
      const attempt: PaymentAttempt = {
        id: ctx.uuid('76000000'),
        contribution_id: contribution.id,
        provider,
        environment: provider === 'PAYOS' ? 'LIVE' : 'SANDBOX',
        currency: 'VND',
        amount: contribution.amount,
        status: 'CREATED',
        needs_reconciliation: false,
        payment_url: null,
        expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
        error_code: null,
        created_at: created,
        updated_at: created,
      };
      store.attempts = [attempt, ...store.attempts];
      pages.set(attempt.id, decodeReturnPage(returnUrl));
      return clone(attempt);
    },
    async paymentAttempt(attemptId) {
      const { store, attempt } = findAttempt(attemptId);
      const { contribution } = findContribution(attempt.contribution_id);
      if (actor !== contribution.member_user_id && actor !== holderOf(store)) throw forbidden();
      const count = (reads.get(attemptId) ?? 0) + 1;
      reads.set(attemptId, count);
      if (attempt.status === 'CREATED') {
        // The worker created the hosted link. In the mock it leads back to the Fund page the way
        // the Gateway return page would.
        const page = pages.get(attemptId) ?? `${window.location.origin}/app`;
        updateAttempt(store, {
          ...attempt,
          status: 'PENDING',
          payment_url: `${page}?provider=PAYOS&status=PAID&orderCode=${100000 + count}`,
        });
      } else if (attempt.needs_reconciliation && attempt.status === 'PENDING') {
        // Reconciliation asked payOS again: the link expired unpaid.
        updateAttempt(store, { ...attempt, status: 'EXPIRED', needs_reconciliation: false });
      } else if (attempt.status === 'PENDING' && count >= 3) {
        // The bank's signed webhook arrived: the payment is booked.
        settle(store, attempt);
      }
      return clone(store.attempts.find((item) => item.id === attemptId) as PaymentAttempt);
    },
    async reconcilePayment(attemptId) {
      const { store, attempt } = findAttempt(attemptId);
      if (actor !== holderOf(store)) throw forbidden();
      if (attempt.status === 'SUCCEEDED') throw conflict();
      if (!attempt.needs_reconciliation) {
        updateAttempt(store, { ...attempt, needs_reconciliation: true, error_code: null });
        ctx.bump(store);
      }
    },
    async paymentExceptions(fundId) {
      const store = ctx.byFund(fundId);
      if (actor !== holderOf(store) && actor !== store.ownerId) throw forbidden();
      return clone(store.exceptions);
    },
    async resolvePaymentException(fund, target, input) {
      const store = ctx.byFund(fund.id);
      if (actor !== holderOf(store)) throw forbidden();
      const exception = store.exceptions.find((item) => item.id === target.id);
      if (!exception) throw notFound();
      if (exception.processing_status !== 'NEEDS_REVIEW') throw conflict();
      if (store.fund.finance_version !== fund.finance_version) throw versionConflict();
      requireOpen(store);
      if (input.resolution === 'LINKED') {
        const linked = store.attempts.find((item) => item.id === input.linkedAttemptId);
        if (!linked) throw notFound();
        if (
          exception.review_reason === 'PREVIOUS_HOLDER_REVIEW_REQUIRED' &&
          !input.previousHolderTransferConfirmed
        )
          throw conflict();
        settle(store, linked);
      } else ctx.bump(store);
      store.exceptions = store.exceptions.map((item) =>
        item.id === exception.id
          ? {
              ...item,
              processing_status: input.resolution === 'LINKED' ? 'PROCESSED' : 'IGNORED',
              review_reason: input.reason,
              reviewed_at: now(),
            }
          : item,
      );
    },
    async bankTransfers(fundId) {
      const store = ctx.byFund(fundId);
      if (actor !== holderOf(store) && actor !== store.ownerId) throw forbidden();
      return clone(store.transfers);
    },
    async resolveBankTransfer(fund, target, resolution, note) {
      const store = ctx.byFund(fund.id);
      if (actor !== holderOf(store)) throw forbidden();
      const transfer = store.transfers.find((item) => item.id === target.id);
      if (!transfer) throw notFound();
      if (transfer.processing_status !== 'NEEDS_REVIEW') throw conflict();
      requireOpen(store);
      ctx.write(fund);
      store.transfers = store.transfers.map((item) =>
        item.id === transfer.id
          ? {
              ...item,
              processing_status: 'RESOLVED',
              resolution,
              resolution_note: note.trim(),
              resolved_by_user_id: actor,
              resolved_at: now(),
            }
          : item,
      );
    },

    async uploadReceipt(fundId, file) {
      const store = ctx.byFund(fundId);
      if (!(RECEIPT_TYPES as readonly string[]).includes(file.type)) throw invalid();
      if (file.size < 1 || file.size > RECEIPT_MAX_BYTES) throw invalid();
      requireOpen(store);
      const objectKey = `funds/${fundId}/receipts/${ctx.uuid('7c000000')}`;
      staged.set(objectKey, file);
      return {
        object_key: objectKey,
        mime_type: file.type as (typeof RECEIPT_TYPES)[number],
        size_bytes: file.size,
      };
    },
    async attachReceipt(fund, target, objectKey) {
      const store = ctx.byFund(fund.id);
      const expense = store.expenses.find((item) => item.id === target.id);
      if (!expense) throw notFound();
      if (expense.created_by_user_id !== actor && store.ownerId !== actor) throw forbidden();
      if (expense.version !== target.version) throw versionConflict();
      if (expense.status !== 'DRAFT') throw conflict();
      const file = staged.get(objectKey);
      if (!file) throw notFound();
      ctx.write(fund);
      staged.delete(objectKey);
      store.receipts.set(expense.id, file);
      store.expenses = store.expenses.map((item) =>
        item.id === expense.id
          ? { ...item, receipt_available: true, version: item.version + 1, updated_at: now() }
          : item,
      );
    },
    async expenseReceipt(expenseId) {
      for (const store of ctx.stores.values()) {
        const receipt = store.receipts.get(expenseId);
        if (receipt && store.expenses.some((item) => item.id === expenseId)) return receipt;
      }
      throw notFound();
    },

    async contributionEvidence(contributionId) {
      const { store, contribution } = findContribution(contributionId);
      if (actor !== contribution.member_user_id && actor !== holderOf(store)) throw forbidden();
      const evidence = store.receipts.get(contributionId);
      if (!evidence) throw notFound();
      return evidence;
    },

    async refunds(fundId) {
      const store = ctx.byFund(fundId);
      return clone(store.refunds).map((refund) => ({
        ...refund,
        payer_user_id: payerOf(store, refund),
        previous_holder_confirmation_required: keptByFormer(store, refund),
        available_actions: refundActionsFor(store, refund),
      }));
    },
    async createRefund(fund, input) {
      const store = ctx.byFund(fund.id);
      if (actor !== store.ownerId) throw forbidden();
      if (store.fund.finance_version !== fund.finance_version) throw versionConflict();
      requireOpen(store);
      const amount = BigInt(input.amount);
      if (amount <= 0n || !input.reason.trim()) throw invalid();
      if (BigInt(store.fund.reserved_refund) + amount > BigInt(store.fund.current_balance))
        throw conflict('INSUFFICIENT_AVAILABLE_BALANCE');
      ctx.write(fund);
      const created = now();
      store.refunds = [
        {
          id: ctx.uuid('79000000'),
          fund_id: store.fund.id,
          member_user_id: input.memberUserId,
          amount: input.amount,
          status: 'PENDING',
          reason: input.reason.trim(),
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
          created_at: created,
          updated_at: created,
          version: 1,
          finance_version: store.fund.finance_version,
        },
        ...store.refunds,
      ];
      reserve(store, amount);
    },
    async refundAction(fund, target, action, extra = {}) {
      const { store, refund } = findRefund(target.id);
      if (store.fund.finance_version !== fund.finance_version) throw versionConflict();
      if (refund.version !== target.version) throw versionConflict();
      requireOpen(store);
      const holder = holderOf(store);
      const owner = store.ownerId;
      const recipient = refund.member_user_id;
      const payer = payerOf(store, refund);
      const stamp = now();
      let next: Refund = { ...refund };
      switch (action) {
        case 'report-paid':
          if (actor !== holder) throw forbidden();
          if (refund.status !== 'PENDING') throw conflict();
          store.payers.set(refund.id, actor);
          next = { ...next, status: 'HOLDER_REPORTED', holder_reported_at: stamp };
          break;
        case 'assign-verifier': {
          if (actor !== owner) throw forbidden();
          if (!(owner === recipient && owner === payer)) throw conflict();
          if (refund.status !== 'PENDING' && refund.status !== 'HOLDER_REPORTED') throw conflict();
          const verifier = extra.verifierUserId ?? '';
          if (verifier === owner || !store.members.includes(verifier)) throw invalid();
          next = {
            ...next,
            verifier_user_id: verifier,
            verifier_assigned_by_user_id: actor,
            verifier_assigned_at: stamp,
          };
          break;
        }
        case 'confirm-received': {
          if (refund.status !== 'HOLDER_REPORTED') throw conflict();
          const { mode, by } = confirmation(store, refund);
          if (actor !== by) {
            if (actor === recipient || actor === owner || actor === refund.verifier_user_id)
              throw conflict();
            throw forbidden();
          }
          next = {
            ...next,
            status: 'CONFIRMED',
            confirmed_at: stamp,
            confirmed_by_user_id: actor,
            confirmation_mode: mode,
            independent_verification: mode !== 'SELF_UNVERIFIED',
          };
          reserve(store, -BigInt(refund.amount));
          ctx.append(store, {
            direction: 'OUT',
            transaction_type: 'REFUND',
            amount: refund.amount,
            actor_user_id: actor,
            contribution_id: null,
            expense_id: null,
            refund_id: refund.id,
            reversal_of_id: null,
            reason: refund.reason,
          });
          break;
        }
        case 'confirm-nonreceipt':
          if (actor !== recipient) throw forbidden();
          if (refund.status !== 'HOLDER_REPORTED' || refund.nonreceipt_confirmed_at)
            throw conflict();
          next = { ...next, nonreceipt_confirmed_at: stamp };
          break;
        case 'cancel':
          if (keptByFormer(store, refund)) {
            if (actor !== holder && actor !== owner) throw forbidden();
            if (actor !== holder || !extra.previousHolderTransferConfirmed)
              throw conflict('PREVIOUS_HOLDER_CONFIRMATION_REQUIRED');
          } else {
            if (actor !== owner) throw forbidden();
            if (extra.previousHolderTransferConfirmed) throw conflict();
          }
          if (!extra.reason?.trim()) throw invalid();
          if (!(
            refund.status === 'PENDING' ||
            (refund.status === 'HOLDER_REPORTED' && refund.nonreceipt_confirmed_at)
          ))
            throw conflict();
          next = { ...next, status: 'CANCELLED' };
          reserve(store, -BigInt(refund.amount));
          break;
        case 'request-reversal':
          if (actor !== holder) throw forbidden();
          if (refund.status !== 'CONFIRMED' || refund.reversal_requested_at) throw conflict();
          next = {
            ...next,
            reversal_requested_at: stamp,
            reversal_reason: extra.reason?.trim() ?? '',
          };
          break;
        case 'consent-reversal':
          if (actor !== recipient) throw forbidden();
          if (!refund.reversal_requested_at || refund.reversal_consented_at) throw conflict();
          next = { ...next, reversal_consented_at: stamp };
          break;
        case 'cancel-reversal':
          if (actor !== recipient && actor !== holder) throw forbidden();
          if (refund.status !== 'CONFIRMED' || !refund.reversal_requested_at) throw conflict();
          if (!extra.reason?.trim()) throw invalid();
          next = {
            ...next,
            reversal_requested_at: null,
            reversal_consented_at: null,
            reversal_reason: null,
          };
          store.droppedReversals = [
            { refundId: refund.id, actor, reason: extra.reason.trim(), at: stamp },
            ...store.droppedReversals,
          ];
          break;
        case 'reverse': {
          if (actor !== holder) throw forbidden();
          if (refund.status !== 'CONFIRMED' || !refund.reversal_consented_at) throw conflict();
          if ((extra.reason ?? '').trim() !== refund.reversal_reason) throw conflict();
          next = { ...next, status: 'REVERSED' };
          const original = store.ledger.find((entry) => entry.refund_id === refund.id);
          ctx.append(store, {
            direction: 'IN',
            transaction_type: 'REVERSAL',
            amount: refund.amount,
            actor_user_id: actor,
            contribution_id: null,
            expense_id: null,
            refund_id: refund.id,
            reversal_of_id: original?.id ?? null,
            reason: refund.reversal_reason,
          });
          break;
        }
      }
      ctx.bump(store);
      next = {
        ...next,
        version: refund.version + 1,
        updated_at: stamp,
        finance_version: store.fund.finance_version,
      };
      store.refunds = store.refunds.map((item) => (item.id === refund.id ? next : item));
    },

    async closureReadiness(fundId) {
      return readiness(ctx.byFund(fundId));
    },
    async closures(fundId) {
      return clone(ctx.byFund(fundId).closures);
    },
    async createClosure(fund) {
      const store = ctx.byFund(fund.id);
      if (actor !== store.ownerId) throw forbidden();
      if (store.fund.finance_version !== fund.finance_version) throw versionConflict();
      const check = readiness(store);
      if (check.blockers.some((item) => item.kind === 'HOLDER_HANDOVER_OPEN'))
        throw conflict('HANDOVER_IN_PROGRESS');
      if (!check.ready) throw conflict();
      ctx.bump(store);
      const id = ctx.uuid('7a000000');
      const requested = now();
      store.fund = { ...store.fund, status: 'CLOSING' };
      const records = clone({
        contribution_requests: store.requests,
        contributions: store.requests.flatMap((request) => request.contributions),
        expenses: store.expenses,
        refunds: store.refunds,
        ledger: [...store.ledger].reverse(),
        financial_notes: store.notes,
      }) as unknown as Record<string, Record<string, never>[]>;
      store.closures = [
        {
          id,
          fund_id: store.fund.id,
          requested_by_user_id: actor,
          status: 'PENDING_CONFIRMATIONS',
          snapshot_finance_version: store.fund.finance_version,
          snapshot_schema_version: 1,
          snapshot_hash: fakeHash(`${id}:${store.fund.finance_version}`),
          snapshot: {
            schema_version: 1,
            fund: {
              id: store.fund.id,
              trip_id: store.fund.trip_id,
              holder_user_id: store.fund.holder_user_id,
              currency: 'VND',
              budget_amount: store.fund.budget_amount,
              current_balance: store.fund.current_balance,
              finance_version: store.fund.finance_version,
            },
            required_user_ids: [...store.members],
            contribution_requests: records.contribution_requests ?? [],
            contributions: records.contributions ?? [],
            expenses: records.expenses ?? [],
            financial_notes: records.financial_notes ?? [],
            refunds: records.refunds ?? [],
            ledger: records.ledger ?? [],
          },
          confirmations: store.members.map((user_id) => ({ user_id, confirmed_at: null })),
          requested_at: requested,
          cancelled_at: null,
          cancelled_reason: null,
          closed_at: null,
          finance_version: store.fund.finance_version,
        },
        ...store.closures,
      ];
    },
    async closureAction(target, action, reason) {
      const store = ctx.byFund(target.fund_id);
      const closure = store.closures.find((item) => item.id === target.id);
      if (!closure) throw notFound();
      if (closure.status !== 'PENDING_CONFIRMATIONS') throw conflict();
      const stamp = now();
      let next: Closure = closure;
      if (action === 'confirm') {
        const mine = closure.confirmations.find((item) => item.user_id === actor);
        if (!mine) throw forbidden();
        if (target.snapshot_hash !== closure.snapshot_hash) throw versionConflict();
        if (mine.confirmed_at) return;
        const confirmations = closure.confirmations.map((item) =>
          item.user_id === actor ? { ...item, confirmed_at: stamp } : item,
        );
        const done = confirmations.every((item) => item.confirmed_at);
        // Only the last signature moves the Finance version, like the server.
        if (done) ctx.bump(store);
        next = {
          ...closure,
          confirmations,
          ...(done ? { status: 'COMPLETED', closed_at: stamp } : {}),
        };
        if (done) store.fund = { ...store.fund, status: 'CLOSED', closed_at: stamp };
      } else {
        if (actor !== store.ownerId) throw forbidden();
        if (action === 'remind') return;
        if (!reason?.trim()) throw invalid();
        ctx.bump(store);
        next = { ...closure, status: 'CANCELLED', cancelled_at: stamp, cancelled_reason: reason };
        store.fund = { ...store.fund, status: 'OPEN' };
      }
      store.closures = store.closures.map((item) =>
        item.id === closure.id ? { ...next, finance_version: store.fund.finance_version } : item,
      );
    },

    async notes(fundId) {
      return clone(ctx.byFund(fundId).notes);
    },
    async createNote(fund, input) {
      const store = ctx.check(fund);
      if (!store.members.includes(actor)) throw forbidden();
      const fields = noteFields(store, input);
      ctx.bump(store);
      const at = now();
      store.notes = [
        {
          id: ctx.uuid('7c000000'),
          fund_id: store.fund.id,
          ...fields,
          created_by_user_id: actor,
          created_at: at,
          updated_at: at,
          finance_version: store.fund.finance_version,
          version: 1,
        },
        ...store.notes,
      ];
    },
    async updateNote(fund, target, input) {
      const store = ctx.check(fund);
      const current = ownNote(store, target);
      const fields = noteFields(store, input);
      // An exact no-op changes no version, like the server.
      if (
        fields.description === current.description &&
        fields.amount === current.amount &&
        fields.payer_user_id === current.payer_user_id
      )
        return;
      ctx.bump(store);
      store.notes = store.notes.map((item) =>
        item.id === current.id
          ? {
              ...item,
              ...fields,
              updated_at: now(),
              finance_version: store.fund.finance_version,
              version: item.version + 1,
            }
          : item,
      );
    },
    async deleteNote(fund, target) {
      const store = ctx.check(fund);
      const current = ownNote(store, target);
      ctx.bump(store);
      store.notes = store.notes.filter((item) => item.id !== current.id);
    },

    async handovers(fundId) {
      const store = ctx.byFund(fundId);
      return clone(store.handovers.map((item) => present(store, item)));
    },
    async createHandover(fund, newHolder) {
      const store = ctx.check(fund);
      if (actor !== store.ownerId) throw forbidden();
      requireOpen(store);
      if (store.handovers.some((item) => item.status === 'NOMINATED' || item.status === 'ACCEPTED'))
        throw conflict('HANDOVER_IN_PROGRESS');
      if (newHolder === holderOf(store) || !store.members.includes(newHolder)) throw invalid();
      const created = now();
      store.handovers = [
        {
          id: ctx.uuid('7b000000'),
          fund_id: store.fund.id,
          old_holder_user_id: holderOf(store),
          new_holder_user_id: newHolder,
          nominated_by_user_id: actor,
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
        ...store.handovers,
      ];
    },
    async handoverAction(fund, target, action, reason) {
      const { store, handover } = findHandover(target.id);
      if (store.fund.finance_version !== fund.finance_version) throw versionConflict();
      if (handover.version !== target.version) throw versionConflict();
      const party =
        actor === store.ownerId ||
        actor === handover.old_holder_user_id ||
        actor === handover.new_holder_user_id;
      const stamp = now();
      if (action === 'accept') {
        if (actor !== handover.new_holder_user_id) throw forbidden();
        if (handover.status !== 'NOMINATED') throw conflict();
        requireOpen(store);
        saveHandover(store, {
          ...handover,
          status: 'ACCEPTED',
          accepted_at: stamp,
          snapshot: snapshotOf(store),
          snapshot_finance_version: store.fund.finance_version,
          old_holder_confirmed_at: ctx.autoConfirm ? stamp : null,
          confirmation_outstanding: ctx.autoConfirm,
        });
      } else if (action === 'refresh-snapshot') {
        if (!party) throw forbidden();
        if (handover.status !== 'ACCEPTED') throw conflict();
        saveHandover(store, {
          ...handover,
          snapshot: snapshotOf(store),
          snapshot_finance_version: store.fund.finance_version,
          // The cash may already have moved, so what was confirmed once stays outstanding.
          old_holder_confirmed_at:
            ctx.autoConfirm && actor !== handover.old_holder_user_id ? stamp : null,
          new_holder_confirmed_at: null,
          confirmation_outstanding:
            handover.confirmation_outstanding === true ||
            (ctx.autoConfirm && actor !== handover.old_holder_user_id),
        });
      } else if (action === 'dispute') {
        if (actor !== handover.old_holder_user_id && actor !== handover.new_holder_user_id)
          throw forbidden();
        if (handover.status !== 'ACCEPTED' || !handover.confirmation_outstanding) throw conflict();
        if (!reason?.trim()) throw invalid();
        saveHandover(store, {
          ...handover,
          old_holder_confirmed_at: null,
          new_holder_confirmed_at: null,
          confirmation_outstanding: false,
        });
        store.disputes = [
          { handoverId: handover.id, actor, reason: reason.trim(), at: stamp },
          ...store.disputes,
        ];
      } else if (action === 'confirm') {
        const old = actor === handover.old_holder_user_id;
        if (!old && actor !== handover.new_holder_user_id) throw forbidden();
        if (handover.status !== 'ACCEPTED') throw conflict();
        if (handover.snapshot_finance_version !== store.fund.finance_version)
          throw versionConflict();
        if (old ? handover.old_holder_confirmed_at : handover.new_holder_confirmed_at)
          throw conflict('INVALID_TRANSITION');
        const next: Handover = {
          ...handover,
          confirmation_outstanding: true,
          ...(old ? { old_holder_confirmed_at: stamp } : { new_holder_confirmed_at: stamp }),
        };
        if (next.old_holder_confirmed_at && next.new_holder_confirmed_at) {
          // Responsibility moves; every receiving account must be set up again by the new Holder.
          store.fund = { ...store.fund, holder_user_id: handover.new_holder_user_id };
          store.destinations = store.destinations.map((item) => ({
            ...item,
            active: false,
            is_default: false,
            confirmed_by_holder_at: null,
            version: item.version + 1,
          }));
          ctx.bump(store);
          saveHandover(store, {
            ...next,
            status: 'COMPLETED',
            completed_at: stamp,
            confirmation_outstanding: false,
          });
        } else saveHandover(store, next);
      } else {
        if (!party) throw forbidden();
        if (handover.status !== 'NOMINATED' && handover.status !== 'ACCEPTED') throw conflict();
        if (handover.confirmation_outstanding) throw conflict('HANDOVER_CONFIRMED');
        if (!reason?.trim()) throw invalid();
        saveHandover(store, {
          ...handover,
          status: 'CANCELLED',
          cancelled_at: stamp,
          cancellation_reason: reason.trim(),
        });
      }
    },
  };
}
