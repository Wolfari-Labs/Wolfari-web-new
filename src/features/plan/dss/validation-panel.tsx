import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CalendarClock } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { isApiError } from '@/lib/api/client';
import { formatPlanDay } from '../format';
import { ROUTE_MODES, type RouteMode } from '../plan-repository';
import { refreshPlanAndTrip } from '../queries';
import { dssApi, type ValidationRequest } from './api';
import type { ValidationProps } from './types';
import { validationMessage } from './validation-copy';
import {
  acceptPage,
  extraConflicts,
  validationError,
  VALIDATION_PAGE_SIZE,
  type ValidationError,
  type ValidationRun,
} from './validation-model';
import { SavedNotes, ValidationSummary } from './validation-summary';

export { ValidationSummary };

const control =
  'mt-1 h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-2.5 text-sm font-medium text-ink focus:border-primary';

export function ValidationPanel(props: ValidationProps) {
  const { tripId, trip, plan, dates, mode, initialDate } = props;
  const { i18n } = useTranslation();
  if (
    !plan.permissions.can_read ||
    !trip.permissions.can_read ||
    trip.current_membership.left_at ||
    trip.archived_at ||
    trip.id !== tripId ||
    plan.trip_id !== tripId
  ) {
    return <p role="status">{validationMessage('denied', i18n.language.startsWith('en'))}</p>;
  }
  // The result is private to this member, revision and scope. Unmount synchronously
  // to discard previous warnings and abort requests when a collaborator saves.
  const key = [
    tripId,
    trip.current_membership.id,
    trip.current_membership.user_id,
    plan.plan_version,
    plan.permissions.can_edit,
    trip.timezone,
    dates.join(','),
    initialDate,
    mode,
  ].join('|');
  return <ScheduleCheck key={key} {...props} />;
}

function ScheduleCheck({
  tripId,
  trip,
  plan,
  dates,
  mode,
  initialDate,
  conflicts,
  onActivity,
  onOptimize,
}: ValidationProps) {
  const { t, i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const queryClient = useQueryClient();
  const [date, setDate] = useState(dates.includes(initialDate) ? initialDate : '');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [travelMode, setTravelMode] = useState<RouteMode | undefined>(mode);
  const [run, setRun] = useState<ValidationRun | null>(null);
  const [error, setError] = useState<ValidationError | null>(null);
  const [checking, setChecking] = useState(false);
  const [wait, setWait] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const heading = useRef<HTMLDivElement>(null);
  const scope =
    date === 'custom' ? dates.filter((day) => selected.has(day)) : date ? [date] : dates;
  const singleDay = scope.length === 1 ? scope[0] : undefined;
  const version = plan.plan_version;
  const expiresAt = run?.first.expires_at;

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait((n) => Math.max(0, n - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(
      () => {
        pending.current?.abort();
        pending.current = null;
        setRun(null);
        setChecking(false);
        setError('expired');
      },
      Math.max(0, Date.parse(expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  function reset() {
    pending.current?.abort();
    pending.current = null;
    setRun(null);
    setChecking(false);
    setError(wait ? 'busy' : null);
  }

  async function check(index?: number) {
    if (pending.current || !scope.length || wait) return;
    const previous = index === undefined ? undefined : (run ?? undefined);
    const step = previous?.steps[index ?? 0];
    if (index !== undefined && (!step || !previous)) return;
    if (previous && Date.parse(previous.first.expires_at) <= Date.now()) {
      setRun(null);
      setError('expired');
      return;
    }
    const request: ValidationRequest =
      previous && step?.cursor
        ? {
            validation_id: previous.first.validation_id,
            cursor: step.cursor,
            expected_plan_version: version,
          }
        : {
            expected_plan_version: version,
            dates: scope,
            page_size: VALIDATION_PAGE_SIZE,
            ...(travelMode && { travel_mode: travelMode }),
          };
    const controller = new AbortController();
    pending.current = controller;
    if (!previous) setRun(null);
    setChecking(true);
    setError(null);
    try {
      const page =
        previous && index === 0
          ? previous.first
          : await dssApi.validate(tripId, request, controller.signal);
      if (controller.signal.aborted) return;
      const next = acceptPage(page, version, previous, index);
      const known = new Set(plan.activities.map((a) => a.id));
      if (!next || page.warnings.some((w) => w.activity_ids.some((id) => !known.has(id)))) {
        setRun(null);
        setError('invalid');
        return;
      }
      if (Date.parse(page.expires_at) <= Date.now()) {
        setRun(null);
        setError('expired');
        return;
      }
      setRun(next);
      if (previous) heading.current?.scrollIntoView?.({ block: 'start' });
    } catch (cause) {
      if (controller.signal.aborted) return;
      const kind = validationError(cause);
      setError(kind);
      if (kind === 'busy' && isApiError(cause)) setWait(cause.retryAfterSeconds ?? 30);
      if (kind !== 'busy' && kind !== 'unavailable') setRun(null);
      if (kind === 'changed' || kind === 'denied') void refreshPlanAndTrip(queryClient, tripId);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setChecking(false);
      }
    }
  }

  const notes =
    error === 'denied' || error === 'changed'
      ? []
      : extraConflicts(conflicts, scope, travelMode, run);
  return (
    <div className="grid min-w-0 gap-4 text-sm text-foreground">
      <p className="leading-relaxed text-muted-foreground">
        {en
          ? 'Check the saved itinerary for overlapping activities and short transfers. This leaves the schedule unchanged.'
          : 'Kiểm tra hoạt động trùng giờ và các chặng thiếu thời gian di chuyển. Lịch đã lưu vẫn giữ nguyên.'}
      </p>
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
        <label className="min-w-0 text-xs font-semibold text-muted-foreground">
          {en ? 'Dates to check' : 'Ngày cần kiểm tra'}
          <select
            className={control}
            value={date}
            onChange={(event) => {
              reset();
              if (event.target.value === 'custom') {
                const current = date || (dates.includes(initialDate) ? initialDate : dates[0]);
                setSelected(new Set(current ? [current] : []));
              }
              setDate(event.target.value);
            }}
          >
            <option value="">{en ? 'Entire trip' : 'Cả chuyến đi'}</option>
            {dates.length > 1 && (
              <option value="custom">{en ? 'Choose several days' : 'Chọn nhiều ngày'}</option>
            )}
            {dates.map((day, index) => (
              <option key={day} value={day}>
                {t('tripMap.dayNumber', { number: index + 1 })} ·{' '}
                {formatPlanDay(day, i18n.language, { day: '2-digit', month: '2-digit' })}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 text-xs font-semibold text-muted-foreground">
          {t('planTools.route.mode')}
          <select
            className={control}
            value={travelMode ?? ''}
            onChange={(event) => {
              reset();
              setTravelMode(ROUTE_MODES.find((value) => value === event.target.value));
            }}
          >
            <option value="">{en ? 'Times only' : 'Chỉ kiểm tra giờ'}</option>
            {ROUTE_MODES.map((m) => (
              <option key={m} value={m}>
                {t(`planTools.route.modes.${m}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {date === 'custom' && (
        <fieldset className="min-w-0">
          <legend className="mb-2 text-xs font-semibold text-muted-foreground">
            {en ? 'Days selected' : 'Ngày đã chọn'} · {scope.length}/{dates.length}
          </legend>
          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto p-0.5">
            {dates.map((day, index) => (
              <label
                key={day}
                className="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-border px-3 text-xs font-semibold has-checked:border-primary has-checked:bg-primary-soft"
              >
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={selected.has(day)}
                  onChange={(event) => {
                    reset();
                    const next = new Set(selected);
                    if (event.target.checked) next.add(day);
                    else next.delete(day);
                    setSelected(next);
                  }}
                />
                {t('tripMap.dayNumber', { number: index + 1 })} ·{' '}
                {formatPlanDay(day, i18n.language, { day: '2-digit', month: '2-digit' })}
              </label>
            ))}
          </div>
          {!scope.length && (
            <p role="status" className="mt-2 text-xs">
              {en ? 'Choose at least one day.' : 'Chọn ít nhất một ngày.'}
            </p>
          )}
        </fieldset>
      )}
      <Button
        className="w-full"
        disabled={!scope.length || wait > 0}
        loading={checking}
        onClick={() => void check()}
      >
        <CalendarClock aria-hidden="true" />
        {checking
          ? en
            ? 'Checking…'
            : 'Đang kiểm tra…'
          : run || error
            ? en
              ? 'Check again'
              : 'Kiểm tra lại'
            : en
              ? 'Check schedule'
              : 'Kiểm tra lịch'}
      </Button>
      {error && (
        <p role="alert" className="rounded-xl bg-warning-soft p-3 leading-relaxed">
          {validationMessage(error, en)} {wait > 0 && '(' + wait + (en ? 's)' : ' giây)')}
        </p>
      )}
      {run && (
        <div ref={heading} className="grid min-w-0 scroll-mt-3 gap-3" aria-busy={checking}>
          <ValidationSummary
            key={run.first.validation_id + '-' + run.index}
            page={run.page}
            plan={plan}
            timeZone={trip.timezone}
            offset={run.steps[run.index]?.offset ?? 0}
            onActivity={(id, edit) => onActivity(id, edit, travelMode)}
          />
          {run.first.has_more && (
            <nav
              className="flex flex-wrap items-center justify-between gap-2"
              aria-label={en ? 'Warning pages' : 'Các trang cảnh báo'}
            >
              <Button
                size="sm"
                variant="outline"
                disabled={checking || wait > 0 || run.index === 0}
                onClick={() => void check(run.index - 1)}
              >
                {en ? 'Previous' : 'Trang trước'}
              </Button>
              <span className="text-xs text-muted-foreground">
                {en ? 'Page ' : 'Trang '}
                {run.index + 1}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={checking || wait > 0 || !run.page.has_more}
                onClick={() => void check(run.index + 1)}
              >
                {en ? 'Next' : 'Trang sau'}
              </Button>
            </nav>
          )}
          {singleDay && onOptimize && run.page.total_warnings > 0 && (
            <Button variant="secondary" size="sm" onClick={() => onOptimize(singleDay, travelMode)}>
              {en ? 'Suggest a new order' : 'Gợi ý thứ tự mới'}
            </Button>
          )}
        </div>
      )}
      <SavedNotes
        key={scope.join(',') + travelMode}
        items={notes}
        plan={plan}
        timeZone={trip.timezone}
        onActivity={(id, edit) => onActivity(id, edit, travelMode)}
      />
    </div>
  );
}
