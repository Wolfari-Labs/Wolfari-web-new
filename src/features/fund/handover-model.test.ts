import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/client';
import type { Handover, HandoverSnapshot } from './advanced-repository';
import { AttachmentError, fundError } from './fund-helpers';
import { handoverMoney, handoverStop, isConfirmedOnce } from './handover-model';

const row = (changes: Partial<Handover>) =>
  ({
    status: 'ACCEPTED',
    old_holder_user_id: 'old',
    new_holder_user_id: 'new',
    old_holder_confirmed_at: null,
    new_holder_confirmed_at: null,
    ...changes,
  }) as Handover;
const label = (handover: Handover, me: string, isOwner = false) =>
  handoverStop(handover, { me, isOwner })?.label ?? null;
const at = '2026-12-01T00:00:00.000Z';

describe('stopping a hand-over', () => {
  it('is open to the Owner and both Holders until somebody confirms', () => {
    const nominated = row({ status: 'NOMINATED' });
    expect(label(nominated, 'new')).toBe('decline');
    expect(label(nominated, 'owner', true)).toBe('withdraw');
    expect(label(nominated, 'old')).toBe('cancel');
    expect(label(nominated, 'other')).toBeNull();
    expect(label(row({}), 'new')).toBe('decline');
    expect(label(row({}), 'owner', true)).toBe('cancel');
    expect(label(row({}), 'old')).toBe('cancel');
    // Owner and nominee at once: one button.
    expect(label(nominated, 'new', true)).toBe('decline');
  });

  it('afterwards leaves only the two Holders a way to report a wrong confirmation', () => {
    const given = row({ old_holder_confirmed_at: at });
    expect(label(given, 'new')).toBe('notReceived');
    expect(label(given, 'old')).toBe('takeBack');
    expect(label(given, 'owner', true)).toBeNull();
    const taken = row({ new_holder_confirmed_at: at });
    expect(label(taken, 'old')).toBe('notGiven');
    expect(label(taken, 'new', true)).toBe('takeBack');
    // The server says it outlives a new snapshot, which hides who confirmed.
    const hidden = row({ confirmation_outstanding: true, snapshot_stale: true });
    expect(handoverStop(hidden, { me: 'old', isOwner: true })).toEqual({
      action: 'dispute',
      label: 'wrong',
    });
    expect(
      isConfirmedOnce(row({ old_holder_confirmed_at: at, confirmation_outstanding: false })),
    ).toBe(false);
    expect(label(row({ status: 'COMPLETED', old_holder_confirmed_at: at }), 'old')).toBeNull();
  });
});

describe('money to hand over', () => {
  it('falls back to the balance on an older snapshot', () => {
    const old = { current_balance: '900' } as HandoverSnapshot;
    expect(handoverMoney(old)).toEqual({
      cash: '900',
      balance: '900',
      refunds: '0',
      transfers: '0',
    });
    expect(
      handoverMoney({ ...old, cash_to_hand_over: '700', reported_refund_amount: '200' }),
    ).toMatchObject({ cash: '700', refunds: '200' });
  });
});

describe('fund errors', () => {
  const conflict = (reason: string) =>
    new ApiError({ status: 409, code: 'STATE_CONFLICT', details: { reason } });
  it.each([
    ['HANDOVER_IN_PROGRESS', 'fund.errors.handover'],
    ['HANDOVER_CONFIRMED', 'fund.errors.handoverConfirmed'],
    ['CLOSURE_PENDING', 'fund.errors.closing'],
    ['OPERATION_IN_PROGRESS', 'fund.errors.busy'],
    ['OPERATION_NEEDS_REVIEW', 'fund.errors.review'],
    ['TRIP_ARCHIVED', 'fund.errors.archived'],
    ['FUND_NOT_OPEN', 'fund.errors.notOpen'],
    ['MEMBER_NOT_ACTIVE', 'fund.errors.memberLeft'],
    ['INVALID_TRANSITION', 'fund.errors.state'],
    ['DESTINATION_HOLDER_CHANGED', 'fund.errors.holderChanged'],
    ['SOMETHING_NEW', 'fund.errors.state'],
  ])('reads %s as its own message', (reason, key) => expect(fundError(conflict(reason))).toBe(key));
  it('says that nothing was reported when the photo did not get through', () => {
    expect(fundError(new AttachmentError(ApiError.network(null)))).toBe(
      'fundAdvanced.evidence.uploadFailed',
    );
    expect(fundError(new AttachmentError(conflict('FUND_NOT_OPEN')))).toBe('fund.errors.notOpen');
  });
});
