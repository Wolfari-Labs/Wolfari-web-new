import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CalendarClock, Pencil } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { PlanConflict } from '../conflict-model';
import { formatDuration, formatPlanDay } from '../format';
import { activityDate, localTime } from '../itinerary-model';
import type { Activity, Plan } from '../plan-repository';
import type { Page } from './api';
import type { ValidationProps } from './types';
import { reasonText, validationMessage } from './validation-copy';

type RowContext = {
  plan: Plan;
  timeZone: string;
  onActivity?: ValidationProps['onActivity'];
};
type SummaryProps = RowContext & { page: Page; offset?: number };

function ActivityLinks({
  ids,
  lookup,
  canEdit,
  timeZone,
  onActivity,
}: Omit<RowContext, 'plan'> & {
  ids: string[];
  lookup: Map<string, Activity>;
  canEdit: boolean;
}) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  return (
    <div className="mt-1 grid min-w-0 gap-0.5">
      {ids.map((id) => {
        const activity = lookup.get(id);
        if (!activity) return <span key={id}>{en ? 'New activity' : 'Hoạt động mới'}</span>;
        const date = activityDate(activity, timeZone);
        // In the pre-save dialog the original Plan can still contain the old time.
        const slot =
          date && onActivity
            ? [
                formatPlanDay(date, i18n.language),
                activity.starts_at && localTime(activity.starts_at, timeZone),
              ]
                .filter(Boolean)
                .join(' · ')
            : null;
        if (!onActivity) return <span key={id}>{activity.title}</span>;
        return (
          <div key={id} className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              className="min-h-10 min-w-0 flex-1 py-1 text-left text-primary hover:underline"
              onClick={() => onActivity(id, false)}
            >
              <span className="block font-semibold">{activity.title}</span>
              {slot && <span className="block text-xs text-muted-foreground">{slot}</span>}
            </button>
            {canEdit && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={(en ? 'Edit ' : 'Sửa ') + activity.title}
                onClick={() => onActivity(id, true)}
              >
                <Pencil aria-hidden="true" />
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Evidence({ page, timeZone }: Pick<SummaryProps, 'page' | 'timeZone'>) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const records = useMemo(() => {
    const items = new Set<string>();
    const format = new Intl.DateTimeFormat(en ? 'en-GB' : 'vi-VN', {
      timeZone,
      dateStyle: 'short',
      timeStyle: 'short',
    });
    for (const entry of page.provider_evidence) {
      items.add(
        [
          entry.source,
          entry.fetched_at
            ? format.format(new Date(entry.fetched_at))
            : en
              ? 'Time unknown'
              : 'Chưa rõ thời điểm',
          entry.stale === true ? (en ? 'Out of date' : 'Dữ liệu cũ') : null,
          entry.is_mock ? (en ? 'Simulated' : 'Mô phỏng') : null,
          entry.attribution,
          entry.license,
        ]
          .filter(Boolean)
          .join(' · '),
      );
    }
    return [...items];
  }, [page.provider_evidence, timeZone, en]);
  if (!records.length) return null;
  return (
    <details className="text-xs leading-relaxed text-muted-foreground">
      <summary className="cursor-pointer py-2 font-semibold">
        {en ? 'Route data sources' : 'Nguồn dữ liệu đường đi'}
      </summary>
      <ul className="grid gap-1">
        {records.map((info) => (
          <li key={info}>{info}</li>
        ))}
      </ul>
    </details>
  );
}

/** Shared by the saved-schedule panel and the advisory shown before a manual edit. */
export function ValidationSummary({ page, plan, timeZone, onActivity, offset }: SummaryProps) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const [limit, setLimit] = useState(offset === undefined ? 5 : 20);
  const lookup = useMemo(() => new Map(plan.activities.map((a) => [a.id, a])), [plan.activities]);
  if (page.base_plan_version !== plan.plan_version)
    return <p role="status">{validationMessage('changed', en)}</p>;
  const count = page.total_warnings;
  const incomplete =
    page.travel_check !== 'CHECKED' ||
    Boolean(page.degradation_reason) ||
    page.unchecked_legs > 0 ||
    page.provider_evidence.some((entry) => entry.is_mock || entry.stale);
  const Icon = count || incomplete ? AlertTriangle : CalendarClock;
  const travel =
    page.travel_check === 'PARTIAL'
      ? en
        ? 'Travel times partially checked.'
        : 'Mới kiểm tra được một phần thời gian di chuyển.'
      : incomplete
        ? en
          ? 'Travel times not checked.'
          : 'Chưa kiểm tra được thời gian di chuyển.'
        : en
          ? 'Travel check complete for eligible legs.'
          : 'Đã kiểm tra các chặng đủ thông tin.';
  const rows = page.warnings.slice(0, limit);
  const start = (offset ?? 0) + 1;
  return (
    <div className="grid min-w-0 gap-2 text-sm leading-relaxed [overflow-wrap:anywhere]">
      <div
        role="status"
        className={cn(
          'flex items-start gap-2.5 rounded-2xl px-3 py-3',
          count || incomplete ? 'bg-warning-soft' : 'bg-surface-muted',
        )}
      >
        <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-bold text-ink">
            {count
              ? en
                ? count + (count === 1 ? ' warning' : ' warnings')
                : count + ' cảnh báo'
              : incomplete
                ? en
                  ? 'Some checks remain incomplete.'
                  : 'Còn nội dung chưa xác minh được.'
                : en
                  ? 'No warnings found for this selection.'
                  : 'Chưa phát hiện cảnh báo trong phạm vi đã chọn.'}
          </p>
          <p>{travel}</p>
          {page.unchecked_legs > 0 && (
            <p>
              {en
                ? page.unchecked_legs +
                  (page.unchecked_legs === 1 ? ' leg unchecked.' : ' legs unchecked.')
                : 'Còn ' + page.unchecked_legs + ' chặng chưa kiểm tra được.'}
            </p>
          )}
          {page.degradation_reason && !rows.some((w) => w.reason === page.degradation_reason) && (
            <p>{reasonText({ reason: page.degradation_reason }, en)}</p>
          )}
          {count > rows.length && (
            <p className="mt-1 text-xs">
              {en ? 'Showing ' : 'Đang hiển thị '}
              {start}–{start + rows.length - 1}/{count}
            </p>
          )}
        </div>
      </div>
      {rows.length > 0 && (
        <ol start={start} className="divide-y divide-border">
          {rows.map((w, i) => (
            <li key={start + i} className="min-w-0 py-2.5">
              <p className="font-semibold text-ink">{reasonText(w, en)}</p>
              <ActivityLinks
                ids={w.activity_ids}
                lookup={lookup}
                canEdit={plan.permissions.can_edit}
                timeZone={timeZone}
                onActivity={onActivity}
              />
            </li>
          ))}
        </ol>
      )}
      {rows.length < page.warnings.length && (
        <Button variant="outline" size="sm" onClick={() => setLimit((n) => n + 20)}>
          {en ? 'Show more warnings' : 'Xem thêm cảnh báo'} (
          {Math.min(20, page.warnings.length - limit)})
        </Button>
      )}
      <Evidence page={page} timeZone={timeZone} />
    </div>
  );
}

export function SavedNotes({
  items,
  plan,
  timeZone,
  onActivity,
}: RowContext & { items: PlanConflict[] }) {
  const { t, i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const [limit, setLimit] = useState(5);
  const lookup = useMemo(() => new Map(plan.activities.map((a) => [a.id, a])), [plan.activities]);
  if (!items.length) return null;
  function copy(c: PlanConflict) {
    switch (c.kind) {
      case 'LONG_DAY':
        return t('itinerary.conflicts.longDay', {
          duration: formatDuration(c.planned_seconds ?? 0, t),
        });
      case 'PAST_MIDNIGHT':
        return t('itinerary.conflicts.pastMidnight');
      case 'OVERLAP':
        return reasonText({ reason: 'OVERLAP' }, en);
      case 'TIGHT_TRANSFER':
        return t('itinerary.conflicts.transfer', {
          gap: formatDuration(c.gap_seconds ?? 0, t),
          travel: formatDuration(c.travel_seconds ?? 0, t),
          from:
            lookup.get(c.activity_ids[0] ?? '')?.title ?? (en ? 'the previous stop' : 'điểm trước'),
        });
    }
  }
  return (
    <section className="min-w-0 border-t border-border pt-3 text-sm [overflow-wrap:anywhere]">
      <h4 className="font-bold">
        {en ? 'Other notes from the saved itinerary' : 'Lưu ý khác từ lịch đã lưu'}
      </h4>
      <ul className="divide-y divide-border">
        {items.slice(0, limit).map((item, i) => (
          <li key={i} className="py-2">
            <p className="text-xs text-muted-foreground">
              {formatPlanDay(item.plan_date, i18n.language)}
            </p>
            <p>{copy(item)}</p>
            {item.kind !== 'LONG_DAY' && (
              <ActivityLinks
                ids={item.activity_ids}
                lookup={lookup}
                canEdit={plan.permissions.can_edit}
                timeZone={timeZone}
                onActivity={onActivity}
              />
            )}
          </li>
        ))}
      </ul>
      {limit < items.length && (
        <Button variant="outline" size="sm" onClick={() => setLimit((n) => n + 5)}>
          {en ? 'More saved notes' : 'Xem thêm lưu ý'} ({limit}/{items.length})
        </Button>
      )}
    </section>
  );
}
