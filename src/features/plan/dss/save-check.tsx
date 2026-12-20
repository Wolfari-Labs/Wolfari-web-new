import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from '@/components/ui/toaster';
import { isApiError, newIdempotencyKey } from '@/lib/api/client';
import type { Plan, RouteMode } from '../plan-repository';
import { planKeys, refreshPlanAndTrip } from '../queries';
import type { Page } from './api';
import { draftReview, type Draft } from './draft';

import { Confirmation, type Prompt } from './confirmation';
type CheckSave = (draft: Draft) => Promise<boolean>;
export const SaveCheck = createContext<CheckSave | null>(null);
export const useSaveCheck = () => useContext(SaveCheck);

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
    expires?: number;
  } | null>(null);
  const cache = useRef<{ key: string; page: Page } | null>(null);
  const cooldown = useRef(0);
  const version = plan?.plan_version;
  const edit = plan?.permissions.can_edit && !archived;
  function finish(ok: boolean) {
    const task = pending.current;
    if (!task) return;
    pending.current = null;
    task.controller.abort();
    setPrompt(null);
    const current = client.getQueryData<Plan>(planKeys.plan(tripId));
    if (
      ok &&
      (current?.plan_version !== version ||
        !current?.permissions.can_edit ||
        !edit ||
        (task.expires !== undefined && task.expires <= Date.now()))
    ) {
      toast({ title: t('planSafety.changed'), tone: 'error' });
      task.resolve(false);
    } else task.resolve(ok);
  }
  useEffect(
    () => () => {
      const task = pending.current;
      if (task) {
        task.controller.abort();
        task.resolve(false);
        pending.current = null;
        setPrompt(null);
      }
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
      pending.current = { controller, resolve };
    });
    const { kind } = draft;
    if ('unsupported' in review) {
      setPrompt({ kind, unsupported: review.unsupported });
      return answer;
    }
    const key = JSON.stringify([tripId, version, mode, draft]);
    const saved = cache.current;
    setPrompt({ kind, loading: true });
    const present = (page: Page) => {
      const task = pending.current;
      if (!task || task.controller !== controller) return;
      task.expires = Date.parse(page.expires_at);
      if (page.base_plan_version !== version || !(task.expires > Date.now())) {
        finish(false);
        toast({ title: t('planSafety.changed'), tone: 'error' });
        return;
      }
      cache.current = { key, page };
      if (
        kind !== 'apply' &&
        page.travel_check === 'CHECKED' &&
        !page.unchecked_legs &&
        !page.total_warnings &&
        !page.degradation_reason &&
        !page.provider_evidence.some((e) => e.stale || e.is_mock)
      )
        finish(true);
      else setPrompt({ kind, page });
    };
    if (saved?.key === key && Date.parse(saved.page.expires_at) > Date.now()) present(saved.page);
    else if (cooldown.current > Date.now())
      setPrompt({ kind, cooldown: Math.ceil((cooldown.current - Date.now()) / 1000) });
    else {
      try {
        const { dssApi } = await import('./api');
        if (!controller.signal.aborted)
          present(await dssApi.validate(tripId, review.request, controller.signal));
      } catch (error) {
        if (!controller.signal.aborted) {
          if (isApiError(error) && [401, 403, 404, 409].includes(error.status)) {
            finish(false);
            toast({ title: t('planSafety.changed'), tone: 'error' });
            void refreshPlanAndTrip(client, tripId);
          } else {
            const wait =
              isApiError(error) && error.status === 429 ? (error.retryAfterSeconds ?? 30) : 0;
            if (wait) cooldown.current = Date.now() + wait * 1000;
            setPrompt({
              kind,
              cooldown: wait,
              overLimit: isApiError(error) && error.status === 422,
            });
          }
        }
      }
    }
    return answer;
  };
  return {
    check,
    dialog:
      prompt && plan ? (
        <Confirmation prompt={prompt} plan={plan} timeZone={timeZone} finish={finish} />
      ) : null,
  };
}
