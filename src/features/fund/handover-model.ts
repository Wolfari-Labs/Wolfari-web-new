import type { Handover, HandoverSnapshot } from './advanced-repository';

/** The hand-over that is still running, if any; a Fund has at most one. */
export const activeHandover = (rows: Handover[]) =>
  rows.find((row) => row.status === 'NOMINATED' || row.status === 'ACCEPTED');

/** Finished and cancelled hand-overs, the latest first. */
export const endedAt = (row: Handover) => row.completed_at ?? row.cancelled_at ?? row.updated_at;
export const pastHandovers = (rows: Handover[]) =>
  rows
    .filter((row) => row.status === 'COMPLETED' || row.status === 'CANCELLED')
    .sort((first, second) => Date.parse(endedAt(second)) - Date.parse(endedAt(first)));

/** Someone said money changed hands and nobody took it back, so it may really have moved. */
export const isConfirmedOnce = (row: Handover) =>
  row.status === 'ACCEPTED' &&
  (row.confirmation_outstanding ??
    Boolean(row.old_holder_confirmed_at || row.new_holder_confirmed_at));

/** How this viewer may stop the hand-over, or take back what was confirmed, and what it is called. */
export type HandoverStop =
  | { action: 'cancel'; label: 'decline' | 'withdraw' | 'cancel' }
  | { action: 'dispute'; label: 'notReceived' | 'notGiven' | 'takeBack' | 'wrong' };

/**
 * The one rule for stopping a hand-over (SPEC section 7). Until anyone confirms, the Owner and both
 * Holders may cancel it. Afterwards nobody can; the two Holders may only report the confirmation
 * as wrong, which clears it. The server checks again.
 */
export function handoverStop(
  row: Handover,
  viewer: { me: string | null; isOwner: boolean },
): HandoverStop | null {
  const old = viewer.me === row.old_holder_user_id;
  const next = viewer.me === row.new_holder_user_id;
  if (row.status !== 'NOMINATED' && row.status !== 'ACCEPTED') return null;
  if (isConfirmedOnce(row)) {
    if (!old && !next) return null;
    const mine = old ? row.old_holder_confirmed_at : row.new_holder_confirmed_at;
    const theirs = old ? row.new_holder_confirmed_at : row.old_holder_confirmed_at;
    if (mine) return { action: 'dispute', label: 'takeBack' };
    if (theirs) return { action: 'dispute', label: old ? 'notGiven' : 'notReceived' };
    // A new snapshot hides who confirmed; that somebody did is still known.
    return { action: 'dispute', label: 'wrong' };
  }
  if (next) return { action: 'cancel', label: 'decline' };
  if (viewer.isOwner)
    return { action: 'cancel', label: row.status === 'NOMINATED' ? 'withdraw' : 'cancel' };
  return old ? { action: 'cancel', label: 'cancel' } : null;
}

/** Whose turn it is, told from the viewer's side. */
export type HandoverTurn =
  | 'accept'
  | 'waitAccept'
  | 'refresh'
  | 'waitRefresh'
  | 'give'
  | 'giveAfter'
  | 'gaveWait'
  | 'take'
  | 'takeAfter'
  | 'tookWait'
  | 'waitBoth'
  | 'waitOld'
  | 'waitNew';

export function handoverStory(row: Handover, viewer: { me: string | null; isOwner: boolean }) {
  const old = viewer.me === row.old_holder_user_id;
  const next = viewer.me === row.new_holder_user_id;
  const side = old ? ('giver' as const) : next ? ('taker' as const) : ('other' as const);
  const given = Boolean(row.old_holder_confirmed_at);
  const taken = Boolean(row.new_holder_confirmed_at);
  const turn = (): HandoverTurn => {
    if (row.status === 'NOMINATED') return next ? 'accept' : 'waitAccept';
    if (row.snapshot_stale) return old || next || viewer.isOwner ? 'refresh' : 'waitRefresh';
    if (old) return given ? 'gaveWait' : taken ? 'giveAfter' : 'give';
    if (next) return taken ? 'tookWait' : given ? 'takeAfter' : 'take';
    return given ? 'waitNew' : taken ? 'waitOld' : 'waitBoth';
  };
  return { side, turn: turn() };
}

/** What the viewer has to do about the hand-over now; null while others are to act. */
export function handoverDuty(turn: HandoverTurn) {
  if (turn === 'accept' || turn === 'refresh') return turn;
  if (turn === 'give' || turn === 'giveAfter') return 'handOver';
  if (turn === 'take' || turn === 'takeAfter') return 'receive';
  return null;
}

/** The money that changes hands, and why it is not simply the balance. */
export function handoverMoney(snapshot: HandoverSnapshot) {
  return {
    cash: snapshot.cash_to_hand_over ?? snapshot.current_balance,
    balance: snapshot.current_balance,
    refunds: snapshot.reported_refund_amount ?? '0',
    transfers: snapshot.reported_contribution_amount ?? '0',
  };
}

/** Everything a Holder looked at before confirming: another value means they have to look again. */
export const snapshotSeen = (row: Handover) =>
  [
    row.snapshot_finance_version,
    row.snapshot?.fingerprint,
    ...(row.snapshot ? Object.values(handoverMoney(row.snapshot)) : []),
  ].join('|');
