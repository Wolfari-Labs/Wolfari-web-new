import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from '@/components/ui/toaster';
import { isApiError, newIdempotencyKey } from '@/lib/api/client';
import type { Plan, RouteMode } from '../plan-repository';
import { planKeys, refreshPlanAndTrip } from '../queries';
import type { Page } from './api';
import { draftReview, type Draft } from './draft';
import { SaveCheckDialog, type Prompt } from './save-check-dialog';

type CheckSave = (draft: Draft) => Promise<boolean>;
export const SaveCheck = createContext<CheckSave | null>(null);
export const useSaveCheck = () => useContext(SaveCheck);

/** What a person can act on. Missing data and old sources are the server's own bookkeeping. */
const CLASHES = ['OVERLAP', 'INSUFFICIENT_TRAVEL_TIME'];
/** A quick answer never flashes a dialog. */
const PATIENCE = 500;

/**
 * Looks at a change by hand before it is saved, and only speaks up when a time does not fit or
 * when nobody could check it.
 */
export function useDraftGate(
  tripId: string,
  plan: Plan | undefined,
  timeZone: string,
  mode: RouteMode | undefined,
  archived: boolean,
) {
  const client = useQueryClient();
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const pending = useRef<{
    controller: AbortController;
    resolve: (ok: boolean) => void;
    timer?: number;
    expires?: number;
  } | null>(null);
  const cache = useRef<{ key: string; page: Page } | null>(null);
  const cooldown = useRef(0);
  const version = plan?.plan_version;
  const edit = plan?.permissions.can_edit && !archived;

  function settle(ok: boolean) {
    const task = pending.current;
    if (!task) return;
    pending.current = null;
    window.clearTimeout(task.timer);
    task.controller.abort();
    setPrompt(null);
    task.resolve(ok);
  }
  function finish(ok: boolean) {
    const task = pending.current;
    if (!task) return;
    const current = client.getQueryData<Plan>(planKeys.plan(tripId));
    const stale =
      current?.plan_version !== version ||
      !current?.permissions.can_edit ||
      !edit ||
      (task.expires !== undefined && task.expires <= Date.now());
    if (ok && stale) toast({ title: t('planSafety.changed'), tone: 'error' });
    settle(ok && !stale);
  }
  useEffect(
    () => () => {
      settle(false);
      cache.current = null;
    },
    [tripId, version, edit, timeZone, mode],
  );

  const check: CheckSave = async (draft) => {
    if (!plan || !edit || pending.current) return false;
    const review = draftReview(
      draft,
      plan,
      timeZone,
      mode,
      draft.kind === 'create' ? newIdempotencyKey() : '',
    );
    if ('skip' in review) return true;
    const controller = new AbortController();
    const answer = new Promise<boolean>((resolve) => {
      pending.current = {
        controller,
        resolve,
        timer: window.setTimeout(() => setPrompt({ kind: 'checking' }), PATIENCE),
      };
    });
    const ask = (next: Prompt) => {
      window.clearTimeout(pending.current?.timer);
      setPrompt(next);
    };
    const changed = review.request.proposed_changes?.flatMap((operation) =>
      operation.type === 'SET_TIME' ? [operation.activity_id] : [],
    );
    const present = (page: Page) => {
      const task = pending.current;
      if (!task || task.controller !== controller) return;
      task.expires = Date.parse(page.expires_at);
      if (page.base_plan_version !== version || !(task.expires > Date.now())) {
        settle(false);
        toast({ title: t('planSafety.changed'), tone: 'error' });
        return;
      }
      cache.current = { key, page };
      // The day's other clashes already have their own card in the itinerary.
      const clashes = (page.warnings ?? []).filter(
        (warning) =>
          CLASHES.includes(warning.reason) &&
          (!changed?.length || warning.activity_ids.some((id) => changed.includes(id))),
      );
      if (clashes.length) ask({ kind: 'clashes', clashes });
      else finish(true);
    };
    const key = JSON.stringify([tripId, version, mode, draft]);
    const saved = cache.current;
    if (saved?.key === key && Date.parse(saved.page.expires_at) > Date.now()) present(saved.page);
    else if (cooldown.current > Date.now()) ask({ kind: 'unavailable' });
    else
      try {
        const { dssApi } = await import('./api');
        if (!controller.signal.aborted)
          present(await dssApi.validate(tripId, review.request, controller.signal));
      } catch (error) {
        if (!controller.signal.aborted) {
          if (isApiError(error) && [401, 403, 404, 409].includes(error.status)) {
            settle(false);
            toast({ title: t('planSafety.changed'), tone: 'error' });
            void refreshPlanAndTrip(client, tripId);
          } else {
            if (isApiError(error) && error.status === 429)
              cooldown.current = Date.now() + (error.retryAfterSeconds ?? 30) * 1000;
            ask({ kind: 'unavailable' });
          }
        }
      }
    return answer;
  };
  return {
    check,
    dialog: prompt && plan ? <SaveCheckDialog prompt={prompt} plan={plan} finish={finish} /> : null,
  };
}
