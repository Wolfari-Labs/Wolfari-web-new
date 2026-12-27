import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from '@/components/ui/toaster';
import { dresscodeKeys } from '@/features/dresscode/dresscode-queries';
import { tripKeys } from '@/features/trips/queries';
import type { Trip } from '@/features/trips/trips-repository';
import { isApiError, newIdempotencyKey } from '@/lib/api/client';
import { config } from '@/lib/config';
import type { Stop } from '../itinerary-model';
import type { Plan, RouteMode } from '../plan-repository';
import { refreshPlanAndTrip } from '../queries';
import {
  DEFAULTS,
  keepChoices,
  openDates,
  planRequest,
  savedChoices,
  scopeOf,
  type Choices,
} from './choices';
import type { Proposal } from './planner-types';
import { maybeSaved, problemOf, reasonOf, type Problem } from './problem';
import { plannedDays } from './proposal-model';
import { keepSubmission, submissionOf, unfinished, type Submission } from './submission';

/** The plan that was just put in the itinerary, while it can still be taken back. */
export interface Applied {
  id: string;
  key: string;
  version: number;
  count: number;
}
type Task = 'planning' | 'using' | 'undoing';

/**
 * "Gợi ý lịch" from the first choice to undo. It lives with the itinerary, so closing the panel
 * keeps both the choices and a plan that was already suggested.
 */
export function usePlanner({
  tripId,
  trip,
  plan,
  stops,
  dates,
  onUsed,
}: {
  tripId: string;
  trip: Trip | undefined;
  plan: Plan | undefined;
  stops: Stop[];
  dates: string[];
  /** The suggested plan is saved: show it, starting from this day. */
  onUsed: (day: string, mode: RouteMode) => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const userId = trip?.current_membership.user_id ?? '';
  const timeZone = trip?.timezone ?? 'Asia/Ho_Chi_Minh';
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<Choices>(DEFAULTS);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [day, setDay] = useState('');
  const [side, setSide] = useState<'before' | 'after'>('after');
  const [task, setTask] = useState<Task | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [expired, setExpired] = useState(false);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [loaded, setLoaded] = useState('');
  const [pending, setPending] = useState<Submission | null>(null);
  if (userId && loaded !== userId) {
    setLoaded(userId);
    setChoices(savedChoices(tripId, userId));
    setPending(unfinished(tripId, userId));
  }
  const opener = useRef<HTMLElement | null>(null);
  const request = useRef<AbortController | null>(null);
  /** The days came from one day's own button, not from a choice worth keeping. */
  const oneDay = useRef(false);

  const available = Boolean(
    config.travelDss.optimize &&
    trip &&
    plan &&
    !trip.archived_at &&
    !trip.current_membership.left_at &&
    plan.permissions.can_read &&
    openDates(dates, timeZone).length,
  );
  const scope = useMemo(
    () => (plan && trip ? scopeOf(choices, plan, trip, stops, dates) : null),
    [choices, plan, trip, stops, dates],
  );
  const days = useMemo(
    () => (proposal && plan ? plannedDays(proposal, plan, stops, timeZone) : []),
    [proposal, plan, stops, timeZone],
  );

  useEffect(() => () => request.current?.abort(), []);
  const expiresAt = proposal?.expires_at;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(
      () => setExpired(true),
      Math.max(0, Date.parse(expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  // Somebody else saved in the meantime: the suggestion no longer fits what is there.
  const outdated = Boolean(
    proposal && plan && task !== 'using' && plan.plan_version !== proposal.input_plan_version,
  );
  const trouble: Problem | null = outdated
    ? { text: 'changed' }
    : expired && proposal
      ? { text: 'expired' }
      : problem;

  function change(patch: Partial<Choices>) {
    if (patch.dates !== undefined) oneDay.current = false;
    const next = { ...choices, ...patch };
    setChoices(next);
    setProblem(null);
    keepChoices(tripId, userId, oneDay.current ? { ...next, dates: null } : next);
  }
  function drop() {
    setProposal(null);
    setExpired(false);
    setProblem(null);
  }
  function start(only?: string) {
    opener.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : opener.current;
    if (only) {
      if (proposal && !(proposal.scope.days.length === 1 && day === only)) drop();
      setChoices({ ...choices, dates: [only] });
      oneDay.current = true;
    } else if (oneDay.current) {
      drop();
      setChoices({ ...choices, dates: null });
      oneDay.current = false;
    }
    setOpen(true);
  }
  function stop() {
    request.current?.abort();
    request.current = null;
    setTask((now) => (now === 'planning' ? null : now));
  }
  function close() {
    stop();
    setOpen(false);
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
  }

  /** Asks for a plan; `patch` is a change made from the result, such as a busier pace. */
  async function suggest(patch: Partial<Choices> = {}) {
    if (!plan || !trip || task) return;
    if (pending) forget();
    if (Object.keys(patch).length) change(patch);
    const next = { ...choices, ...patch };
    const controller = new AbortController();
    request.current = controller;
    drop();
    setTask('planning');
    try {
      const { dssApi } = await import('./api');
      const wanted = scopeOf(next, plan, trip, stops, dates);
      const result = await dssApi.plan(
        tripId,
        planRequest(next, wanted, plan.plan_version),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const planned = plannedDays(result, plan, stops, timeZone);
      setSide('after');
      setDay((planned.find((item) => item.visits.length) ?? planned[0])?.date ?? '');
      setExpired(Date.parse(result.expires_at) <= Date.now());
      setProposal(result);
    } catch (error) {
      if (controller.signal.aborted) return;
      const trouble = problemOf(error);
      setProblem(trouble);
      if (trouble.text === 'changed' || trouble.text === 'access')
        void refreshPlanAndTrip(client, tripId);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setTask(null);
      }
    }
  }

  function remember(submission: Submission | null) {
    setPending(submission);
    keepSubmission(tripId, userId, submission);
  }
  async function send(submission: Submission) {
    remember(submission);
    setTask('using');
    setProblem(null);
    try {
      const { dssApi } = await import('./api');
      const { id, version, itemIds, key } = submission;
      const receipt = await dssApi.apply(id, version, itemIds, key);
      if (receipt.trip_id !== tripId) throw new Error('Mismatched receipt');
      remember(null);
      await refreshPlanAndTrip(client, tripId);
      void client.invalidateQueries({ queryKey: dresscodeKeys.trip(tripId) });
      void client.invalidateQueries({ queryKey: tripKeys.reminders(tripId) });
      drop();
      setOpen(false);
      if (receipt.can_undo)
        setApplied({
          id,
          key: newIdempotencyKey(),
          version: receipt.applied_plan_version ?? version + 1,
          count: submission.count,
        });
      onUsed(submission.day, submission.mode);
    } catch (error) {
      if (maybeSaved(error)) setProblem({ text: 'unsure' });
      else {
        const trouble = problemOf(error);
        setProblem(trouble);
        if (trouble.text !== 'busy' && trouble.text !== 'busyFor') {
          remember(null);
          await refreshPlanAndTrip(client, tripId);
        }
      }
    } finally {
      setTask(null);
    }
  }
  async function use() {
    if (task || !plan?.permissions.can_edit) return;
    // An answer still missing is asked for again, unless a newer plan has taken its place.
    if (pending && (!proposal || pending.id === proposal.id)) return send(pending);
    if (!proposal || outdated) return;
    if (Date.parse(proposal.expires_at) <= Date.now()) return setExpired(true);
    await send(submissionOf(proposal, day));
  }
  /** Gives up on an answer that never came and reads what is really there. */
  function forget() {
    remember(null);
    setProblem(null);
    void refreshPlanAndTrip(client, tripId);
  }

  async function undo() {
    if (!applied || task) return;
    setTask('undoing');
    try {
      const { dssApi } = await import('./api');
      await dssApi.undo(applied.id, applied.key);
      setApplied(null);
      toast({ title: t('planner.applied.undone'), tone: 'success' });
    } catch (error) {
      // Somebody was quicker, or the plan has moved on: either way there is nothing left to undo.
      const gone = isApiError(error) && error.status === 409;
      const undone = gone && reasonOf(error.details) === 'ALREADY_UNDONE';
      if (gone) setApplied(null);
      const { text, seconds } = problemOf(error);
      toast(
        undone
          ? { tone: 'success', title: t('planner.applied.undone') }
          : {
              tone: 'error',
              title: gone ? t('planner.applied.noUndo') : t(`planner.problem.${text}`, { seconds }),
            },
      );
    } finally {
      await refreshPlanAndTrip(client, tripId);
      setTask(null);
    }
  }

  return {
    available,
    open,
    start,
    close,
    choices,
    change,
    scope,
    suggest,
    stop,
    task,
    problem: trouble,
    proposal,
    days,
    day,
    setDay,
    side,
    setSide,
    /** Back to the choices, as they were. */
    edit: drop,
    use,
    pending,
    forget,
    applied: applied && plan?.plan_version === applied.version ? applied : null,
    undo,
    dismiss: () => setApplied(null),
    canUse: Boolean(plan?.permissions.can_edit),
  };
}
export type PlannerState = ReturnType<typeof usePlanner>;
