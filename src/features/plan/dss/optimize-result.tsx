import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CircleAlert, Clock3, Map as MapIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatPlanDay } from '../format';
import { localDate, localTime } from '../itinerary-model';
import type { Preview } from './api';
import { explanation, words, type Say } from './optimize-copy';
import type { Comparison, PanelProps } from './types';

type Day = Preview['day_results'][number];
type Outcome = Day['outcomes'][number];
type Assessment = Preview['proposal_assessment'];
const idOf = (o: Outcome) => ('activity_id' in o ? o.activity_id : o.candidate_visit_id);
const muted = 'text-xs leading-relaxed text-muted-foreground';
const title = 'text-sm font-bold text-ink';

function assessment(value: Assessment, s: Say) {
  const complete =
    value.completeness === 'COMPLETE' ? s('Đủ lượt', 'Complete') : s('Một phần', 'Partial');
  const feasibility =
    value.feasibility === 'FEASIBLE'
      ? s('Khả thi', 'Feasible')
      : value.feasibility === 'INFEASIBLE'
        ? s('Có xung đột', 'Conflicts found')
        : s('Chưa đủ dữ liệu', 'Not fully verified');
  return complete + ' · ' + feasibility;
}
function durationSource(o: Exclude<Outcome, { status: 'UNPLACED' }>, s: Say) {
  const origin = o.timing.duration_origin;
  const source = {
    SAVED: s('đã lưu', 'saved'),
    INTERVAL: s('theo giờ đã đặt', 'saved time span'),
    USER_OVERRIDE: s('bạn nhập', 'your input'),
    POI_ESTIMATE: s('ước tính của địa điểm', 'place estimate'),
    POLICY_ESTIMATE: s('ước tính theo loại điểm', 'category estimate'),
  };
  return Number(o.timing.duration_minutes.toFixed(2)) + s(' phút · ', ' min · ') + source[origin];
}
function status(o: Outcome, s: Say) {
  switch (o.status) {
    case 'UNPLACED':
      return s('Chưa xếp được', 'Unplaced');
    case 'SCHEDULED_CHECKED':
      return s('Đã kiểm tra', 'Checked');
    case 'SCHEDULED_CONDITIONAL':
      return s('Cần xác minh', 'Conditional');
    case 'RETAINED_FIXED':
      return s('Giữ giờ cũ', 'Previous time kept');
  }
}

type Props = Pick<PanelProps, 'plan' | 'trip'> & {
  comparison: Comparison;
  routeSummary?: ReactNode;
  change: (v: Comparison) => void;
  disabled: boolean;
  expired: boolean;
};

export function OptimizeResult({
  comparison,
  plan,
  trip,
  change,
  disabled,
  expired,
  routeSummary,
}: Props) {
  const { i18n, t } = useTranslation(),
    s = words(i18n.language);
  const { preview: p, itemIds, date, side } = comparison;
  const { timezone } = trip;
  const day = p.day_results.find((d) => d.scheduled_date === date) ?? p.day_results[0];
  if (!day) return null;
  const days = (values: string[]) => values.map((d) => formatPlanDay(d, i18n.language)).join(' · ');
  const time = (instant: string) => localTime(instant, timezone);
  const times = (from: string, to: string) =>
    time(from) +
    '–' +
    time(to) +
    (localDate(from, timezone) !== localDate(to, timezone) ? s(' hôm sau', ' next day') : '');
  const activities = new Map(plan.activities.map((a) => [a.id, a]));
  const names = new Map(plan.activities.map((a) => [a.id, a.title]));
  const locations = new Map(plan.selected_locations.map((l) => [l.id, l.name]));
  const createdVisits = p.day_results.flatMap((d) =>
    d.outcomes.filter((o) => 'candidate_visit_id' in o),
  );
  const labels = new Map<string, number>();
  for (const o of createdVisits) {
    const n = (labels.get(o.selected_location_id) ?? 0) + 1;
    labels.set(o.selected_location_id, n);
    names.set(
      o.candidate_visit_id,
      (locations.get(o.selected_location_id) ?? s('Điểm đã lưu', 'Saved place')) +
        s(' · lượt ', ' · visit ') +
        n,
    );
  }
  const name = (id: string) => names.get(id) ?? s('Hoạt động khác', 'Another activity');
  const counts = p.counts;
  const group = p.apply_groups.find((g) => g.dates.includes(day.scheduled_date));
  const isSelected = !!group && itemIds.includes(group.item_id);
  const selected = p.apply_groups.filter((g) => itemIds.includes(g.item_id));
  const ops = selected.flatMap((g) => g.operations);
  const created = ops.filter((op) => op.type === 'CREATE_ACTIVITY');
  const retimed = ops.filter((op) => op.type === 'SET_TIME');
  const proposal = p.scope.apply_mode === 'ORDER_AND_TIME';
  const notes = [
    ...day.warnings.map((note) => ({ note, kind: s('Cảnh báo', 'Warning') })),
    ...day.unchecked_constraints.map((note) => ({ note, kind: s('Chưa kiểm tra', 'Unchecked') })),
    ...day.assumptions.map((note) => ({ note, kind: s('Giả định', 'Assumption') })),
  ];
  const outcomes = new Map(day.outcomes.map((o) => [idOf(o), o]));
  const ordered = [
    ...day.ordered_occurrence_ids,
    ...day.outcomes.map(idOf).filter((id) => !day.ordered_occurrence_ids.includes(id)),
  ];
  const fmt = new Intl.DateTimeFormat(i18n.language.startsWith('en') ? 'en-GB' : 'vi-VN', {
    timeZone: timezone,
    dateStyle: 'short',
    timeStyle: 'short',
  });
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <section className="grid min-w-0 gap-2 rounded-2xl bg-primary-soft/60 p-3.5 text-ink">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <h3 className="font-bold">{s('Bản xem trước', 'Preview')}</h3>
          <span className="text-xs font-semibold">
            {t(`planTools.route.modes.${p.scope.travel_mode}`)} ·{' '}
            {proposal ? s('Thứ tự và giờ', 'Order and times') : s('Chỉ thứ tự', 'Order only')}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-1.5">
          {[
            [s('Đã kiểm tra', 'Checked'), counts.scheduled_checked],
            [s('Cần xác minh', 'Conditional'), counts.scheduled_conditional],
            [s('Giữ cố định', 'Fixed'), counts.retained_fixed],
            [s('Chưa xếp được', 'Unplaced'), counts.unplaced],
          ].map(([label, count]) => (
            <div
              className="flex min-w-0 items-center justify-between gap-1 rounded-lg bg-surface/80 px-2 py-1.5"
              key={label}
            >
              <dt className="text-xs">{label}</dt>
              <dd className="font-bold tabular-nums">{count}</dd>
            </div>
          ))}
        </dl>
        <dl className="grid gap-1 text-xs leading-relaxed">
          <div>
            <dt className="inline font-semibold">{s('Mô phỏng', 'Simulation')}</dt>
            <dd className="inline"> · {assessment(p.proposal_assessment, s)}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">
              {s('Nếu lưu toàn bộ', 'If all groups are saved')}
            </dt>
            <dd className="inline"> · {assessment(p.resulting_plan_assessment, s)}</dd>
          </div>
        </dl>
        <p className={cn(muted, 'flex items-center gap-1.5')}>
          <Clock3 aria-hidden="true" className="size-3.5" />
          {s('Hết hạn lúc ', 'Expires ')}
          {fmt.format(new Date(p.expires_at))} · {timezone}
        </p>
      </section>
      {!proposal && (
        <p className="rounded-xl bg-warning-soft p-3 text-xs leading-relaxed text-warning">
          {s(
            'Giờ trong bản xem trước chỉ để tham khảo. Lịch cũ giữ nguyên giờ, lượt ghé mới chỉ lưu ngày.',
            'Preview times are illustrative. Existing times stay unchanged and new visits get a date only.',
          )}
        </p>
      )}
      {!p.apply_groups.length ? (
        <p role="status" className="rounded-xl bg-surface-muted p-3 text-sm">
          {s(
            'Chưa có nhóm nào có thể áp dụng. Xem lý do bên dưới rồi chỉnh lại lựa chọn.',
            'No group can be applied. Review the reasons below and adjust your choices.',
          )}
        </p>
      ) : (
        <fieldset className="grid min-w-0 gap-2" disabled={disabled || expired}>
          <legend className={cn(title, 'mb-1')}>{s('Nhóm áp dụng', 'Groups to apply')}</legend>
          <p className={muted}>
            {s(
              'Chọn trọn nhóm. Sau khi áp dụng, cần tạo đề xuất mới cho các nhóm còn lại.',
              'Select whole groups. You will need another preview to apply any remaining groups.',
            )}
          </p>
          {p.apply_groups.map((g) => {
            const checked = itemIds.includes(g.item_id);
            const newCount = g.operations.filter((op) => op.type === 'CREATE_ACTIVITY').length;
            const timeCount = g.operations.filter((op) => op.type === 'SET_TIME').length;
            const changed =
              g.before_order.length !== g.resulting_order.length ||
              g.before_order.some((id, i) => id !== g.resulting_order[i]);
            return (
              <div
                key={g.item_id}
                className={cn(
                  'grid min-w-0 gap-1 rounded-xl border border-border px-3 py-2.5',
                  checked && 'border-primary/50 bg-primary-soft/30',
                )}
              >
                <label
                  aria-label={days(g.dates)}
                  className="flex min-h-9 cursor-pointer items-center gap-2.5"
                >
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={checked}
                    onChange={() =>
                      change({
                        ...comparison,
                        itemIds: checked
                          ? itemIds.filter((id) => id !== g.item_id)
                          : [...itemIds, g.item_id],
                        date: g.dates[0] ?? date,
                        side: 'proposed',
                      })
                    }
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink">{days(g.dates)}</span>
                    <span className={muted}>
                      {!changed && !timeCount
                        ? s('Giữ nguyên lịch', 'No changes')
                        : s(
                            'Thêm ' + newCount + ' lượt · Đặt giờ cho ' + timeCount + ' mục',
                            'New visits ' + newCount + ' · Time changes ' + timeCount,
                          )}
                    </span>
                  </span>
                </label>
                {g.dates.length > 1 && (
                  <p className={muted}>
                    {s(
                      'Các ngày này có hoạt động liên quan và phải lưu cùng nhau.',
                      'These dates share activities and must be saved together.',
                    )}
                  </p>
                )}
                <details className="min-w-0 text-xs">
                  <summary className="cursor-pointer py-1.5 font-semibold text-primary">
                    {s('So sánh thay đổi', 'Compare changes')}
                  </summary>
                  <dl className="grid min-w-0 gap-1.5 leading-relaxed break-words">
                    <div>
                      <dt className="font-semibold">{s('Hiện tại', 'Current order')}</dt>
                      <dd>
                        {g.before_order.map(name).join(' → ') ||
                          s('Chưa có hoạt động', 'No activities yet')}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold">{s('Sau khi áp dụng', 'After applying')}</dt>
                      <dd>{g.resulting_order.map(name).join(' → ')}</dd>
                    </div>
                  </dl>
                  <ul className="mt-2 grid gap-1.5">
                    {g.operations.map((op) => {
                      if (op.type === 'REORDER') return null;
                      if (op.type === 'CREATE_ACTIVITY')
                        return (
                          <li key={'new' + op.candidate_visit_id} className="break-words">
                            <strong>{s('Thêm', 'Add')}</strong> · {name(op.candidate_visit_id)} ·{' '}
                            {days([op.scheduled_date])} · {op.duration_minutes} {s('phút', 'min')}
                          </li>
                        );
                      const a = activities.get(op.activity_id);
                      return (
                        <li key={'time' + op.activity_id} className="break-words">
                          <strong>{name(op.activity_id)}</strong> ·{' '}
                          {days([localDate(op.starts_at, timezone)])}
                          <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                            {a?.starts_at && a.ends_at
                              ? times(a.starts_at, a.ends_at)
                              : s('Chưa có giờ', 'Untimed')}
                            <ArrowRight aria-hidden="true" className="size-3" />
                            {times(op.starts_at, op.ends_at)}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              </div>
            );
          })}
          <p className={muted}>
            {s(
              'Đã chọn ' +
                itemIds.length +
                ' nhóm · Thêm ' +
                created.length +
                ' lượt · Đặt giờ cho ' +
                retimed.length +
                ' mục',
              itemIds.length +
                ' groups selected · ' +
                created.length +
                ' new visits · ' +
                retimed.length +
                ' time changes',
            )}
          </p>
        </fieldset>
      )}
      <section className="grid min-w-0 gap-2">
        <h4 className={title}>{s('Chi tiết theo ngày', 'Day details')}</h4>
        <select
          className="h-10 w-full min-w-0 rounded-xl border border-input bg-surface px-2.5 font-medium"
          aria-label={s('Ngày xem trước', 'Preview day')}
          disabled={disabled}
          value={date}
          onChange={(e) => change({ ...comparison, date: e.target.value })}
        >
          {p.day_results.map((d) => (
            <option key={d.scheduled_date} value={d.scheduled_date}>
              {days([d.scheduled_date])}
            </option>
          ))}
        </select>
        {group && (
          <div className="flex flex-wrap items-center gap-1.5">
            <MapIcon aria-hidden="true" className="size-4 text-primary" />
            {(['current', 'proposed'] as const).map((option) => (
              <Button
                key={option}
                size="sm"
                variant={side === option ? 'secondary' : 'ghost'}
                aria-pressed={side === option}
                disabled={disabled || expired || (option === 'proposed' && !isSelected)}
                onClick={() => change({ ...comparison, side: option })}
              >
                {option === 'current'
                  ? s('Bản đồ hiện tại', 'Current map')
                  : s('Bản đồ đề xuất', 'Proposed map')}
              </Button>
            ))}
          </div>
        )}
        {group && routeSummary}
        {group && !isSelected && (
          <p className={muted}>
            {s(
              'Nhóm này chưa được chọn. Lịch lưu và bản đồ giữ nguyên.',
              'This group is unselected. The itinerary and map stay unchanged.',
            )}
          </p>
        )}
        <p className={muted}>
          {s('Mô phỏng', 'Simulation')} · {assessment(day.proposal_assessment, s)}
          <br />
          {s('Sau khi áp dụng nhóm', 'After applying this group')} ·{' '}
          {assessment(day.resulting_plan_assessment, s)}
        </p>
        <ol className="grid min-w-0 divide-y divide-border">
          {ordered.map((id, i) => {
            const outcome = outcomes.get(id);
            const current = activities.get(id);
            return (
              <li key={id} className="flex min-w-0 items-start gap-2.5 py-2.5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-muted text-xs font-bold tabular-nums">
                  {i + 1}
                </span>
                <div className="grid min-w-0 gap-0.5">
                  <span className="font-semibold break-words text-ink">{name(id)}</span>
                  {!outcome ? (
                    <p className={muted}>
                      {s('Giữ nguyên', 'Unchanged')}
                      {current?.starts_at && current.ends_at
                        ? ' · ' + times(current.starts_at, current.ends_at)
                        : ''}
                    </p>
                  ) : outcome.status === 'UNPLACED' ? (
                    <p className="text-xs leading-relaxed text-warning">
                      {status(outcome, s)} · {explanation(outcome.reason, s)}
                    </p>
                  ) : (
                    <>
                      <p className="text-xs font-semibold tabular-nums">
                        {times(outcome.timing.starts_at, outcome.timing.ends_at)} ·{' '}
                        {status(outcome, s)}
                      </p>
                      <p className={muted}>{durationSource(outcome, s)}</p>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {!!notes.length && (
          <details
            className="rounded-xl border border-border px-3 py-2"
            open={day.unchecked_constraints.length > 0 || day.warnings.length > 0}
          >
            <summary className="cursor-pointer py-1 text-xs font-semibold">
              {s('Lưu ý và điều kiện', 'Notes and assumptions')} ({notes.length})
            </summary>
            <ul className="mt-1 grid min-w-0 gap-2">
              {notes.map(({ note, kind }, i) => (
                <li key={i} className={cn(muted, 'break-words')}>
                  <strong>{kind}</strong>
                  {note.occurrence_ids.length
                    ? ' · ' + note.occurrence_ids.map(name).join(' → ')
                    : ''}
                  <span className="block">{explanation(note.reason, s)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      {p.provider_evidence.some((e) => e.is_mock || e.stale) && (
        <p className="flex gap-2 rounded-xl bg-warning-soft p-3 text-xs text-warning">
          <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
          {s(
            'Có dữ liệu mô phỏng hoặc đã cũ. Hãy kiểm tra trước khi đi.',
            'Some information is simulated or out of date. Verify it before travelling.',
          )}
        </p>
      )}
      <details className="grid min-w-0 gap-1 text-xs">
        <summary className="cursor-pointer py-2 font-semibold text-primary">
          {s('Nguồn dữ liệu', 'Data sources')} ({p.provider_evidence.length})
        </summary>
        {!p.provider_evidence.length && (
          <p className={muted}>
            {s('Không có dữ liệu nguồn kèm theo.', 'No source information provided.')}
          </p>
        )}
        <ul className="grid max-h-48 gap-2 overflow-y-auto">
          {p.provider_evidence.map((e) => (
            <li key={e.id} className="grid min-w-0 gap-0.5 break-words">
              <strong>
                {e.source}
                {e.is_mock ? ' · ' + s('Mô phỏng', 'Simulated') : ''}
                {e.stale ? ' · ' + s('Đã cũ', 'Outdated') : ''}
              </strong>
              <span className={muted}>
                {[
                  e.attribution,
                  e.license,
                  e.fetched_at
                    ? fmt.format(new Date(e.fetched_at))
                    : s('Chưa rõ ngày lấy', 'Retrieval date unknown'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
