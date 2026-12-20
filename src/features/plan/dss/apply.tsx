import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { dresscodeKeys } from '@/features/dresscode/dresscode-queries';
import { tripKeys } from '@/features/trips/queries';
import type { Trip } from '@/features/trips/trips-repository';
import { isApiError, newIdempotencyKey } from '@/lib/api/client';
import type { Plan, RouteMode } from '../plan-repository';
import { refreshPlanAndTrip, planKeys } from '../queries';
import type { Preview } from './api';
import { mayApply, type Draft } from './draft';
import type { ApplyResult } from './types';

export interface Submission {
  id: string;
  version: number;
  itemIds: string[];
  key: string;
  mode: RouteMode;
  retryAt?: number;
}

function readSubmission(slot: string): Submission | null {
  try {
    const record: Submission | null = JSON.parse(sessionStorage.getItem(slot) ?? 'null');
    if (
      record &&
      typeof record.id === 'string' &&
      typeof record.key === 'string' &&
      Array.isArray(record.itemIds) &&
      record.itemIds.length &&
      Number.isInteger(record.version) &&
      ['DRIVING', 'WALKING', 'CYCLING'].includes(record.mode)
    )
      return record;
  } catch {
    /* Storage may be disabled. The live tab still retains the key. */
  }
  return null;
}

export function submissionFor(preview: Preview, ids: string[]): Submission {
  return {
    id: preview.id,
    version: preview.input_plan_version,
    itemIds: [...ids],
    key: newIdempotencyKey(),
    mode: preview.scope.travel_mode,
  };
}

export function useTravelApply(
  tripId: string,
  trip: Trip | undefined,
  plan: Plan | undefined,
  check: (draft: Draft) => Promise<boolean>,
  onSuccess: (mode: RouteMode) => void,
) {
  const client = useQueryClient();
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const actor = trip?.current_membership.user_id;
  const slot = 'wolfari.dss.apply.' + actor + '.' + tripId;
  const [loaded, setLoaded] = useState(slot);
  const [recovery, setRecovery] = useState<Submission | null>(() =>
    actor ? readSubmission(slot) : null,
  );
  if (loaded !== slot) {
    setLoaded(slot);
    setRecovery(actor ? readSubmission(slot) : null);
  }
  const lock = useRef(false);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(() =>
    Math.max(0, Math.ceil(((recovery?.retryAt ?? 0) - Date.now()) / 1000)),
  );
  useEffect(() => {
    if (!recovery?.retryAt) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil(((recovery.retryAt ?? 0) - Date.now()) / 1000));
      setWait(remaining);
      if (!remaining) window.clearInterval(timer);
    };
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [recovery?.retryAt]);

  function remember(record: Submission | null) {
    setRecovery(record);
    setWait(record?.retryAt ? Math.max(0, Math.ceil((record.retryAt - Date.now()) / 1000)) : 0);
    try {
      if (record) sessionStorage.setItem(slot, JSON.stringify(record));
      else sessionStorage.removeItem(slot);
    } catch {
      /* In-memory recovery is still available. */
    }
  }

  async function send(record: Submission): Promise<ApplyResult> {
    const latest = client.getQueryData<Plan>(planKeys.plan(tripId));
    const current = client.getQueryData<Trip>(tripKeys.detail(tripId));
    if (
      !latest?.permissions.can_edit ||
      !current ||
      current.archived_at ||
      !actor ||
      current.current_membership.user_id !== actor ||
      (record.retryAt ?? 0) > Date.now()
    )
      return 'cancelled';
    remember(record);
    try {
      const { dssApi } = await import('./api');
      const result = await dssApi.apply(record.id, record.version, record.itemIds, record.key);
      if (result.trip_id !== tripId || !result.applied) throw new Error('Mismatched receipt');
      remember(null);
      const changed = result.applied.outcome === 'APPLIED';
      await refreshPlanAndTrip(client, tripId);
      if (changed)
        await Promise.all([
          client.invalidateQueries({ queryKey: dresscodeKeys.trip(tripId) }),
          client.invalidateQueries({ queryKey: tripKeys.reminders(tripId) }),
        ]);
      onSuccess(record.mode);
      toast({
        tone: 'success',
        title: changed
          ? en
            ? 'Itinerary updated. Review affected outfit suggestions.'
            : 'Đã cập nhật lịch. Hãy xem lại gợi ý trang phục liên quan.'
          : en
            ? 'No changes to save.'
            : 'Lịch không có thay đổi.',
      });
      return changed ? 'applied' : 'unchanged';
    } catch (error) {
      if (isApiError(error) && error.status === 429) {
        remember({ ...record, retryAt: Date.now() + 1000 * (error.retryAfterSeconds ?? 30) });
      } else if (
        isApiError(error) &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408
      ) {
        remember(null);
        await refreshPlanAndTrip(client, tripId);
        toast({
          tone: 'error',
          title: [401, 403, 404].includes(error.status)
            ? en
              ? 'Check your access to this trip.'
              : 'Hãy kiểm tra lại quyền truy cập chuyến đi.'
            : en
              ? 'This proposal is no longer valid. Generate another one.'
              : 'Đề xuất không còn hợp lệ. Vui lòng tạo lại.',
        });
        return 'refresh';
      }
      toast({
        tone: 'error',
        title: en
          ? 'Apply is unconfirmed. Retry the same request.'
          : 'Chưa xác nhận được kết quả. Hãy thử lại cùng yêu cầu.',
      });
      return 'cancelled';
    }
  }

  async function apply(preview: Preview, itemIds: string[]): Promise<ApplyResult> {
    if (lock.current || recovery) return 'cancelled';
    if (!plan || !trip || trip.archived_at || !mayApply(preview, itemIds, plan, Date.now()))
      return 'refresh';
    lock.current = true;
    setBusy(true);
    try {
      if (!(await check({ kind: 'apply', preview, itemIds }))) return 'cancelled';
      const latest = client.getQueryData<Plan>(planKeys.plan(tripId));
      if (!latest || !mayApply(preview, itemIds, latest, Date.now())) return 'refresh';
      return await send(submissionFor(preview, itemIds));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function retry() {
    if (!recovery || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await send(recovery);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (recovery && !busy) noticeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [recovery, busy]);
  const notice = recovery && !busy && plan?.permissions.can_edit && !trip?.archived_at && (
    <div
      ref={noticeRef}
      role="status"
      className="m-3 flex flex-wrap items-center gap-2 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm"
    >
      <p className="min-w-0 flex-1 basis-44">
        {en
          ? 'The last apply request has no confirmed result. Retry with its original key.'
          : 'Lần áp dụng trước chưa có phản hồi. Thử lại sẽ dùng đúng yêu cầu cũ.'}
      </p>
      <Button size="sm" disabled={busy || wait > 0} onClick={() => void retry()}>
        {en ? 'Retry' : 'Thử lại'}
        {wait ? ' (' + wait + 's)' : ''}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        onClick={() => {
          remember(null);
          void refreshPlanAndTrip(client, tripId);
        }}
      >
        {en ? 'Reload itinerary' : 'Đọc lại lịch'}
      </Button>
    </div>
  );
  return { apply, busy: busy || Boolean(recovery), notice };
}
