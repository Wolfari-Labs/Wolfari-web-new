import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Route } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { formatPlanDay } from '../format';
import { activityDate } from '../itinerary-model';
import { refreshPlanAndTrip } from '../queries';
import { dssApi } from './api';
import { mayApply } from './draft';
import { failureText, issueText, words } from './optimize-copy';
import { OptimizeForm } from './optimize-form';
import { makeDay, optimizeRequest, regions, type Options } from './optimize-model';
import { OptimizeResult } from './optimize-result';
import type { Comparison, OptimizeProps } from './types';

// Read the clock at the point of each user action, even after a suspended browser tab resumes.
function previewTime(expiresAt: string) {
  const now = Date.now();
  return { now, expired: Date.parse(expiresAt) <= now };
}

export function OptimizePanel(props: OptimizeProps) {
  const { tripId, plan, trip } = props;
  const { i18n } = useTranslation();
  const s = words(i18n.language);
  if (
    !plan.permissions.can_read ||
    !trip.permissions.can_read ||
    trip.archived_at ||
    trip.current_membership.left_at ||
    plan.trip_id !== tripId ||
    trip.id !== tripId
  )
    return (
      <p role="status">
        {s(
          'Không thể tạo đề xuất cho chuyến đi này.',
          'Suggestions are unavailable for this trip.',
        )}
      </p>
    );
  const key = [
    tripId,
    trip.current_membership.id,
    trip.current_membership.user_id,
    trip.timezone,
    trip.start_at,
    trip.end_at,
  ].join('|');
  return <OptimizeSession key={key} {...props} />;
}

function OptimizeSession({
  tripId,
  plan,
  trip,
  dates,
  initialDate,
  mode,
  routeSummary,
  onCompare,
  onApply,
  onClose,
  busy,
}: OptimizeProps) {
  const { i18n } = useTranslation();
  const s = words(i18n.language);
  const queryClient = useQueryClient();
  const first = dates.includes(initialDate) ? initialDate : (dates[0] ?? '');
  const [active, setActive] = useState(first);
  const [form, setForm] = useState<Options>(() => ({
    mode,
    applyMode: 'ORDER_AND_TIME',
    regions: regions.map(([code]) => code),
    days: first ? [makeDay(first, plan, trip.timezone)] : [],
  }));
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [expired, setExpired] = useState(false);
  const [clock, setClock] = useState(0);
  const [wait, setWait] = useState(0);
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<'preview' | 'ignore' | 'apply' | null>(null);
  const pending = useRef<AbortController | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const revision = [plan.plan_version, plan.permissions.can_edit, trip.membership_revision].join(
    '|',
  );
  const [version, setVersion] = useState(revision);
  if (version !== revision) {
    setVersion(revision);
    setComparison(null);
    setAction(null);
    setNotice(
      s(
        'Lịch trình hoặc quyền đã thay đổi. Hãy kiểm tra lựa chọn rồi xem trước lại.',
        'Your itinerary or access changed. Review your choices and preview again.',
      ),
    );
    // Preserve user-entered hours and visit keys. A removed or reassigned activity must not
    // survive as an invisible selection when the refreshed form is submitted.
    const activities = new Map(plan.activities.map((a) => [a.id, a]));
    const locations = new Set(plan.selected_locations.map((p) => p.id));
    setForm({
      ...form,
      days: form.days.map((d) => ({
        ...d,
        start: locations.has(d.start) ? d.start : '',
        end: locations.has(d.end) ? d.end : '',
        visits: d.visits.filter(({ ref }) => {
          if (!('activity_id' in ref)) return locations.has(ref.selected_location_id);
          const a = activities.get(ref.activity_id);
          return (
            !!a && a.status !== 'COMPLETED' && (activityDate(a, trip.timezone) ?? d.date) === d.date
          );
        }),
      })),
    });
  }
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
      onCompare(null);
    },
    [revision, onCompare],
  );
  const expiresAt = comparison?.preview.expires_at;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(
      () => {
        setExpired(true);
        onCompare(null);
      },
      Math.max(0, Date.parse(expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt, onCompare]);
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait((n) => Math.max(0, n - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  function focusTop() {
    requestAnimationFrame(() => {
      anchor.current?.focus({ preventScroll: true });
      anchor.current?.scrollIntoView?.({ block: 'start' });
    });
  }
  function compare(value: Comparison | null) {
    setComparison(value);
    onCompare(value?.preview.apply_groups.length ? value : null);
  }
  function edit() {
    compare(null);
    setNotice('');
    setExpired(false);
    focusTop();
  }
  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setAction(null);
  }
  function report(error: unknown) {
    setNotice(failureText(error, s));
    if (isApiError(error)) {
      if (error.status === 429) setWait(error.retryAfterSeconds ?? 30);
      if ([401, 403, 404, 409].includes(error.status)) {
        compare(null);
        void refreshPlanAndTrip(queryClient, tripId);
      }
    }
  }
  const loading = busy || action !== null;
  const count = form.days.reduce((n, d) => n + d.visits.length, 0);
  async function preview() {
    if (loading || pending.current || wait) return;
    const result = optimizeRequest(form, plan, trip);
    if ('issue' in result) {
      if (result.date) setActive(result.date);
      setNotice(
        (result.date ? formatPlanDay(result.date, i18n.language) + ' · ' : '') +
          issueText(result.issue, s),
      );
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setAction('preview');
    setNotice('');
    try {
      const p = await dssApi.preview(tripId, result.request, controller.signal);
      if (controller.signal.aborted || pending.current !== controller) return;
      const received = previewTime(p.expires_at);
      if (received.expired) {
        setNotice(
          s('Đề xuất đã hết hạn. Hãy xem trước lại.', 'The preview expired. Please try again.'),
        );
        return;
      }
      setClock(received.now);
      setExpired(false);
      const date =
        p.day_results.find((day) => day.scheduled_date === active)?.scheduled_date ??
        p.day_results[0]?.scheduled_date ??
        first;
      compare({
        preview: p,
        itemIds: p.apply_groups.map((g) => g.item_id),
        date,
        side: 'proposed',
      });
      focusTop();
    } catch (error) {
      if (!controller.signal.aborted) report(error);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setAction(null);
      }
    }
  }
  async function decide(which: 'apply' | 'ignore') {
    if (!comparison || loading || wait || pending.current) return;
    const { preview: p, itemIds } = comparison;
    const current = previewTime(p.expires_at);
    if (expired || current.expired) {
      setExpired(true);
      onCompare(null);
      return;
    }
    if (which === 'apply' && !mayApply(p, itemIds, plan, current.now)) return;
    const controller = new AbortController();
    pending.current = controller;
    setAction(which);
    setNotice('');
    try {
      if (which === 'ignore') {
        // A preview in this panel was requested by the current member, including viewers.
        const response = await dssApi.ignore(p.recommendation_id);
        if (controller.signal.aborted) return;
        if (response.trip_id !== tripId) throw new Error('Mismatched trip receipt');
        toast({
          title: s(
            'Đã bỏ qua đề xuất. Lịch trình được giữ nguyên.',
            'Suggestion dismissed. Your itinerary is unchanged.',
          ),
          tone: 'success',
        });
        compare(null);
        onClose();
      } else {
        const result = await onApply(p, [...itemIds]);
        if (controller.signal.aborted || result === 'cancelled') return;
        if (result === 'refresh') {
          edit();
          setNotice(
            s(
              'Cần xem trước lại theo lịch trình mới nhất.',
              'Request a new preview using the latest itinerary.',
            ),
          );
        } else compare(null);
      }
    } catch (error) {
      if (!controller.signal.aborted) report(error);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setAction(null);
      }
    }
  }
  const message = notice && (
    <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm leading-relaxed text-warning">
      {notice}
    </p>
  );
  const readOnly = !plan.permissions.can_edit;
  return (
    <div
      ref={anchor}
      tabIndex={-1}
      className="grid min-w-0 scroll-mt-20 gap-4 text-sm text-foreground outline-none"
    >
      {readOnly && (
        <p role="status" className="rounded-xl bg-surface-muted p-3 text-sm text-muted-foreground">
          {s(
            'Bạn có thể xem và bỏ qua đề xuất của mình. Chỉ người có quyền sửa lịch mới được áp dụng.',
            'You may preview or dismiss your own suggestion. Only plan editors can apply it.',
          )}
        </p>
      )}
      {comparison ? (
        <>
          <OptimizeResult
            routeSummary={routeSummary}
            comparison={comparison}
            change={compare}
            disabled={loading}
            expired={expired}
            plan={plan}
            trip={trip}
          />
          {expired && (
            <p role="status" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
              {s(
                'Đề xuất đã hết hạn. Các lựa chọn được giữ lại để bạn xem trước lần nữa.',
                'This preview expired. Your choices are ready for another preview.',
              )}
            </p>
          )}
          {message}
          <div className="sticky bottom-0 z-10 grid min-w-0 gap-2 border-t border-border bg-surface py-3">
            {!readOnly && comparison.preview.applicable && (
              <Button
                className="w-full"
                loading={action === 'apply'}
                disabled={
                  loading ||
                  !!wait ||
                  expired ||
                  !mayApply(comparison.preview, comparison.itemIds, plan, clock)
                }
                onClick={() => void decide('apply')}
              >
                {s('Áp dụng nhóm đã chọn', 'Apply selected groups')} ({comparison.itemIds.length})
              </Button>
            )}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <Button size="sm" variant="ghost" disabled={loading} onClick={edit}>
                <ChevronLeft />
                {s('Chỉnh lựa chọn', 'Edit choices')}
              </Button>
              {!expired && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={loading || !!wait}
                  loading={action === 'ignore'}
                  onClick={() => void decide('ignore')}
                >
                  {s('Bỏ qua đề xuất', 'Dismiss suggestion')}
                  {wait ? ' (' + wait + 's)' : ''}
                </Button>
              )}
            </div>
          </div>
        </>
      ) : (
        <form
          className="grid min-w-0 gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void preview();
          }}
        >
          <p className="leading-relaxed text-muted-foreground">
            {s(
              'Chọn lượt ghé và giờ rảnh để xem phương án sắp xếp. Lịch chỉ thay đổi khi bạn xác nhận áp dụng.',
              'Choose visits and available hours to preview an itinerary. Your plan changes only after you confirm.',
            )}
          </p>
          <fieldset className="grid min-w-0" disabled={loading}>
            <OptimizeForm
              form={form}
              change={(next) => {
                setForm(next);
                setNotice('');
              }}
              plan={plan}
              trip={trip}
              dates={dates}
              active={active}
              setActive={setActive}
            />
          </fieldset>
          <div className="sticky bottom-0 z-10 grid min-w-0 gap-2 border-t border-border bg-surface py-3">
            {message}
            <p className="text-xs text-muted-foreground">
              {form.days.length}
              {s(' ngày · ', ' days · ')}
              {count}/100 {s('lượt · Tối đa 50 lượt mỗi ngày', 'visits · Up to 50 per day')}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                className="flex-1"
                type="submit"
                disabled={loading || !!wait}
                loading={action === 'preview'}
              >
                {!action && <Route aria-hidden="true" />}
                {action === 'preview'
                  ? s('Đang xếp lịch…', 'Planning…')
                  : s('Xem trước đề xuất', 'Preview suggestion')}
                {wait ? ' (' + wait + 's)' : ''}
              </Button>
              {action === 'preview' && (
                <Button variant="outline" onClick={cancel}>
                  {s('Dừng', 'Cancel')}
                </Button>
              )}
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
