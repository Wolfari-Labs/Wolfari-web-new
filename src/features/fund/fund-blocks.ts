import { useTranslation } from 'react-i18next';
import { receivingState } from './advanced-model';
import type { Closure, Handover } from './advanced-repository';
import type { People } from './fund-helpers';
import type { Destination, Fund } from './fund-repository';
import { activeHandover } from './handover-model';

/**
 * Why nothing new can be written now, and who has to do what about it; null when it can. Buttons
 * that are off show this next to them, because a disabled button has no tooltip.
 */
export function useFundBlocks({
  fund,
  archived,
  handovers,
  closures,
  destinations,
  ownerId,
  people,
}: {
  fund: Fund | null | undefined;
  archived: boolean;
  handovers: Handover[];
  closures: Closure[];
  /** Unknown until loaded. */
  destinations: Destination[] | undefined;
  ownerId: string | null;
  people: People;
}): { write: string | null; request: string | null } {
  const { t } = useTranslation();
  if (!fund) return { write: null, request: null };

  const writing = () => {
    if (archived) return t('fundAdvanced.blocked.archived');
    if (fund.status === 'CLOSED') return t('fundAdvanced.blocked.closed');
    if (fund.status === 'CLOSING') {
      const missing = closures
        .find((item) => item.status === 'PENDING_CONFIRMATIONS')
        ?.confirmations.filter((item) => !item.confirmed_at)
        .map((item) => people.whom(item.user_id));
      return missing?.length
        ? t('fundAdvanced.blocked.closing', { names: missing.join(', ') })
        : t('fundAdvanced.blocked.closingAll');
    }
    const handover = activeHandover(handovers);
    if (handover?.status !== 'ACCEPTED') return null;
    const names = {
      from: people.whom(handover.old_holder_user_id),
      to: people.whom(handover.new_holder_user_id),
    };
    if (handover.snapshot_stale) return t('fundAdvanced.blocked.handoverStale', names);
    if (handover.old_holder_confirmed_at) return t('fundAdvanced.blocked.handoverNew', names);
    if (handover.new_holder_confirmed_at) return t('fundAdvanced.blocked.handoverOld', names);
    return t('fundAdvanced.blocked.handover', names);
  };
  const write = writing();

  const requesting = () => {
    if (write) return write;
    const state = destinations && receivingState(destinations);
    const owner = people.whom(ownerId);
    if (state === 'none') return t('fundAdvanced.blocked.needAccount', { owner });
    if (state === 'unconfirmed')
      return t('fundAdvanced.blocked.needConfirm', { holder: people.whom(fund.holder_user_id) });
    if (state === 'noDefault' && fund.setup?.step !== 'READY')
      return t('fundAdvanced.blocked.needDefault', { owner });
    if (fund.viewer?.can_create_contribution_request === false || !state)
      return t('fundAdvanced.blocked.notReady');
    return fund.setup && fund.setup.step !== 'READY' ? t('fundAdvanced.blocked.notReady') : null;
  };
  return { write, request: requesting() };
}
