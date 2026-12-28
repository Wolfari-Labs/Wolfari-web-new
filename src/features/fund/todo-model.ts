import { receivingState, refundActions, type ReceivingState, type Viewer } from './advanced-model';
import type { Closure, Handover, Refund } from './advanced-repository';
import type { Contribution, ContributionRequest, Destination, Fund } from './fund-repository';
import { activeHandover, handoverDuty, handoverStory, type HandoverTurn } from './handover-model';

export type Task =
  | { kind: 'accept' | 'refresh' | 'handOver' | 'receive'; tab: 'manage'; handover: Handover }
  | {
      kind: 'confirmAccount' | 'addOwnAccount' | 'addHolderAccount' | 'pickDefault';
      tab: 'manage';
      /** The old Holder's accounts were just switched off by a hand-over. */
      afterHandover: boolean;
    }
  | { kind: 'newCodes' | 'review'; tab: 'contributions'; count: number }
  | { kind: 'takeBack' | 'answerReversal'; tab: 'refunds'; refund: Refund }
  | { kind: 'closure'; tab: 'manage' };

/** What the group is waiting for somebody else to do. */
export type Waiting =
  | { kind: 'handover'; turn: HandoverTurn; handover: Handover }
  | { kind: 'account'; state: Exclude<ReceivingState, 'ready'> }
  | { kind: 'closure'; userIds: string[] };

/** Contributions whose old code no longer works and that the Owner may give a new one. */
export const needNewCode = (requests: ContributionRequest[]): Contribution[] =>
  requests
    .flatMap((request) => request.contributions)
    .filter((item) => item.status === 'PENDING' && item.available_actions?.includes('REISSUE'));

/**
 * What this viewer has to do now, and at most one thing the group waits for from others. Lists that
 * are not loaded yet are left out rather than guessed.
 */
export function fundTodo({
  fund,
  viewer,
  handovers,
  destinations,
  requests,
  refunds,
  closures,
}: {
  fund: Fund;
  viewer: Viewer;
  handovers?: Handover[];
  destinations?: Destination[];
  requests?: ContributionRequest[];
  refunds?: Refund[];
  closures?: Closure[];
}): { tasks: Task[]; waiting: Waiting | null } {
  const tasks: Task[] = [];
  const waiting: Waiting[] = [];
  if (viewer.archived) return { tasks, waiting: null };

  if (fund.status === 'CLOSING') {
    const closure = closures?.find((item) => item.status === 'PENDING_CONFIRMATIONS');
    const missing = (closure?.confirmations ?? [])
      .filter((item) => !item.confirmed_at)
      .map((item) => item.user_id);
    if (viewer.me && missing.includes(viewer.me)) tasks.push({ kind: 'closure', tab: 'manage' });
    const others = missing.filter((userId) => userId !== viewer.me);
    if (others.length > 0) waiting.push({ kind: 'closure', userIds: others });
  }
  if (fund.status !== 'OPEN') return { tasks, waiting: waiting[0] ?? null };

  const handover = activeHandover(handovers ?? []);
  if (handover) {
    const { turn } = handoverStory(handover, viewer);
    const duty = handoverDuty(turn);
    if (duty) tasks.push({ kind: duty, tab: 'manage', handover });
    else waiting.push({ kind: 'handover', turn, handover });
  }

  const state = destinations ? receivingState(destinations) : 'ready';
  if (state !== 'ready' && !(state === 'noDefault' && fund.setup?.step === 'READY')) {
    const afterHandover =
      state === 'none' && Boolean(handovers?.some((item) => item.status === 'COMPLETED'));
    const kind =
      state === 'unconfirmed'
        ? viewer.isHolder && 'confirmAccount'
        : viewer.isOwner &&
          (state === 'noDefault'
            ? 'pickDefault'
            : viewer.isHolder
              ? 'addOwnAccount'
              : 'addHolderAccount');
    if (kind) tasks.push({ kind, tab: 'manage', afterHandover });
    else waiting.push({ kind: 'account', state });
  }

  const codes = viewer.isOwner ? needNewCode(requests ?? []).length : 0;
  if (codes > 0) tasks.push({ kind: 'newCodes', tab: 'contributions', count: codes });
  const reported = viewer.isHolder
    ? (requests ?? [])
        .filter((request) => request.status === 'OPEN')
        .flatMap((request) => request.contributions)
        .filter(
          (item) =>
            item.status === 'TRANSFER_REPORTED' &&
            (item.available_actions?.includes('CONFIRM_RECEIVED') ?? true),
        ).length
    : 0;
  if (reported > 0) tasks.push({ kind: 'review', tab: 'contributions', count: reported });
  for (const refund of refunds ?? []) {
    const { takeBack, consentReversal } = refundActions(refund, viewer);
    if (takeBack) tasks.push({ kind: 'takeBack', tab: 'refunds', refund });
    if (consentReversal) tasks.push({ kind: 'answerReversal', tab: 'refunds', refund });
  }
  return { tasks, waiting: waiting[0] ?? null };
}
