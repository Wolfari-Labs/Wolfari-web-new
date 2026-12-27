import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Clock3, LockKeyhole, MapPinPlus, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TimePicker } from '@/components/ui/time-picker';
import { newIdempotencyKey } from '@/lib/api/client';
import { clockOf, minutesOf } from '@/lib/clock';
import { cn } from '@/lib/utils';
import { ModeIcon } from '../components/route-mode';
import { formatPlanDay } from '../format';
import { activityDate, byPosition, localTime } from '../itinerary-model';
import { ROUTE_MODES, type Plan } from '../plan-repository';
import { words } from './optimize-copy';
import {
  makeDay,
  newVisit,
  regions,
  visitKey,
  type EditDay,
  type Options,
  type Visit,
} from './optimize-model';
import type { PanelProps } from './types';

const control =
  'min-w-0 w-full h-10 bg-surface border border-input rounded-xl text-sm text-ink px-2 focus-visible:outline-primary';
const small = 'text-xs leading-relaxed text-muted-foreground';
const title = 'text-sm font-bold text-ink';
const box = 'size-4 shrink-0 accent-primary';
const row = 'flex min-w-0 items-center gap-2';

function PlaceSelect({
  plan,
  label,
  value,
  onChange,
  placeholder,
}: {
  plan: Plan;
  label: string;
  value: string;
  onChange: (id: string) => void;
  placeholder: string;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-xs font-semibold">
      {label}
      <select className={control} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{placeholder}</option>
        {plan.selected_locations.map((p, i) => (
          <option key={p.id} value={p.id}>
            {i + 1}. {p.name}
            {p.address ? ' · ' + p.address : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

function DayEditor({
  day,
  plan,
  form,
  zone,
  edit,
  copy,
}: {
  day: EditDay;
  plan: Plan;
  form: Options;
  zone: string;
  edit: (day: EditDay) => void;
  copy: () => void;
}) {
  const { i18n } = useTranslation(),
    s = words(i18n.language);
  const [place, setPlace] = useState('');
  const ends = useRef<(HTMLInputElement | null)[]>([]);
  const date = formatPlanDay(day.date, i18n.language);
  const timed = form.applyMode === 'ORDER_AND_TIME';
  const otherDays = new Set(
    form.days.filter((d) => d.date !== day.date).flatMap((d) => d.visits.map(visitKey)),
  );
  const activities = plan.activities
    .filter((a) => activityDate(a, zone) === day.date)
    .sort(byPosition);
  const undated = plan.activities
    .filter(
      (a) => a.status !== 'COMPLETED' && activityDate(a, zone) === null && !otherDays.has(a.id),
    )
    .sort(byPosition);
  const lookup = new Map(plan.selected_locations.map((p) => [p.id, p]));
  const visits = new Map(day.visits.map((v) => [visitKey(v), v]));
  const add = (visit: Visit) => edit({ ...day, visits: [...day.visits, visit] });
  const remove = (key: string) =>
    edit({ ...day, visits: day.visits.filter((v) => visitKey(v) !== key) });
  const revise = (v: Visit, patch: Partial<Pick<Visit, 'minutes' | 'movable'>>) =>
    edit({ ...day, visits: day.visits.map((item) => (item === v ? { ...v, ...patch } : item)) });
  const duration = (v: Visit, name: string) => (
    <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
      <input
        type="number"
        min="0.01"
        step="any"
        inputMode="decimal"
        placeholder="—"
        aria-label={s('Thời lượng (phút) · ', 'Minutes · ') + name}
        className={cn(control, 'h-9 w-16 px-1.5 text-center')}
        value={v.minutes}
        onChange={(e) => revise(v, { minutes: e.target.value })}
      />
      {s('phút', 'min')}
    </label>
  );
  const activityRow = (a: Plan['activities'][number]) => {
    const v = visits.get(a.id);
    const fixed = !!a.starts_at && (!timed || !v?.movable);
    const p = lookup.get(a.selected_location_id ?? '');
    const done = a.status === 'COMPLETED';
    return (
      <li
        key={a.id}
        className="grid min-w-0 gap-1.5 border-b border-border py-2.5 last:border-none"
      >
        <div className={row}>
          <label aria-label={a.title} className={cn(row, 'min-h-9 flex-1 cursor-pointer')}>
            <input
              type="checkbox"
              className={box}
              checked={!!v}
              disabled={done}
              onChange={() => (v ? remove(a.id) : add(newVisit({ activity_id: a.id })))}
            />
            <span className="grid min-w-0 gap-0.5">
              <span className="text-sm font-semibold break-words text-ink">{a.title}</span>
              <span className={small}>
                {[
                  a.starts_at && a.ends_at
                    ? localTime(a.starts_at, zone) + '–' + localTime(a.ends_at, zone)
                    : s('Chưa có giờ', 'Untimed'),
                  done
                    ? s('Đã hoàn thành', 'Completed')
                    : (p?.name ?? s('Chưa gắn địa điểm', 'No place attached')),
                ].join(' · ')}
              </span>
            </span>
          </label>
          {v && !fixed && duration(v, a.title)}
          {v && fixed && (
            <LockKeyhole
              className="size-4 shrink-0 text-muted-foreground"
              aria-label={s('Đã khóa giờ', 'Time locked')}
            />
          )}
        </div>
        {v && a.starts_at && timed && (
          <label className={cn(row, 'ml-6 min-h-8 text-xs font-medium')}>
            <input
              type="checkbox"
              className={box}
              checked={v.movable}
              onChange={(e) => revise(v, { movable: e.target.checked })}
            />
            {s('Cho phép đổi giờ', 'Allow rescheduling')}
            <span className="sr-only">{a.title}</span>
          </label>
        )}
      </li>
    );
  };
  const candidates = day.visits.filter((v) => 'selected_location_id' in v.ref);
  return (
    <div className="grid min-w-0 gap-4">
      <fieldset className="grid min-w-0 gap-2">
        <legend className={cn(row, title, 'mb-2')}>
          <Clock3 aria-hidden="true" className="size-4 text-primary" />
          {s('Giờ rảnh', 'Available hours')} · {date}
        </legend>
        {day.windows.map((w, i) => (
          <div key={i} className="flex min-w-0 items-end gap-2">
            {(['from', 'to'] as const).map((key) => (
              <label key={key} className="grid min-w-0 flex-1 gap-1 text-xs font-medium">
                {key === 'from' ? s('Từ', 'From') : s('Đến', 'To')}
                <span className="sr-only">{i + 1}</span>
                <TimePicker
                  className={control}
                  required
                  clearable={false}
                  ref={(box) => {
                    if (key === 'to') ends.current[i] = box;
                  }}
                  value={w[key]}
                  suggest={
                    key === 'from'
                      ? day.windows[i - 1]?.to || '08:00'
                      : w.from < '18:00'
                        ? '18:00'
                        : clockOf(minutesOf(w.from) + 60)
                  }
                  onChange={(clock) =>
                    edit({
                      ...day,
                      windows: day.windows.map((x, n) => (n === i ? { ...x, [key]: clock } : x)),
                    })
                  }
                  onDone={
                    key === 'from'
                      ? () => requestAnimationFrame(() => ends.current[i]?.focus())
                      : undefined
                  }
                />
              </label>
            ))}
            {day.windows.length > 1 && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={s('Xóa khung giờ ', 'Remove time window ') + (i + 1)}
                onClick={() => edit({ ...day, windows: day.windows.filter((_, n) => n !== i) })}
              >
                <X />
              </Button>
            )}
          </div>
        ))}
        <p className={small}>
          {zone} ·{' '}
          {s('Giờ kết thúc 00:00 là hết ngày.', 'An end time of 00:00 means the end of this day.')}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Button
            variant="link"
            size="sm"
            className="px-0"
            onClick={() => edit({ ...day, windows: [...day.windows, { from: '', to: '' }] })}
          >
            <Plus />
            {s('Thêm khung giờ', 'Add time window')}
          </Button>
          {form.days.length > 1 && (
            <Button size="sm" variant="link" className="px-0" onClick={copy}>
              {s('Dùng giờ này cho các ngày đã chọn', 'Copy hours to selected days')}
            </Button>
          )}
        </div>
      </fieldset>
      <section className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h4 className={title}>{s('Hoạt động có sẵn', 'Existing activities')}</h4>
          {!!activities.length && (
            <Button
              variant="link"
              size="sm"
              className="px-0"
              onClick={() => {
                const ids = new Set(activities.map((a) => a.id));
                const eligible = activities.filter((a) => a.status !== 'COMPLETED');
                const all = eligible.every((a) => visits.has(a.id));
                edit({
                  ...day,
                  visits: all
                    ? day.visits.filter((v) => !ids.has(visitKey(v)))
                    : [
                        ...day.visits,
                        ...eligible
                          .filter((a) => !visits.has(a.id))
                          .map((a) => newVisit({ activity_id: a.id })),
                      ],
                });
              }}
            >
              {activities.every((a) => a.status === 'COMPLETED' || visits.has(a.id))
                ? s('Bỏ chọn', 'Clear selection')
                : s('Chọn tất cả', 'Select all')}
            </Button>
          )}
        </div>
        {activities.length ? (
          <>
            <p className={small}>
              {s(
                'Mục bỏ chọn vẫn ở trong lịch. Bạn có thể nhập số phút muốn ghé.',
                'Unselected activities stay in your plan. Add a visit duration if needed.',
              )}
            </p>
            <ul>{activities.map(activityRow)}</ul>
          </>
        ) : (
          <p className={cn(small, 'mt-1')}>
            {s(
              'Ngày này chưa có hoạt động. Hãy thêm lượt ghé bên dưới.',
              'This day is empty. Add a visit below.',
            )}
          </p>
        )}
        {!!undated.length && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer py-1.5 font-semibold text-primary">
              {s('Chưa có ngày', 'Undated activities')} ({undated.length})
            </summary>
            {timed ? (
              <ul>{undated.map(activityRow)}</ul>
            ) : (
              <p className={small}>
                {s(
                  'Chọn “Thứ tự và giờ” để gán ngày cho các hoạt động này.',
                  'Choose “Order and times” to assign a date to these activities.',
                )}
              </p>
            )}
          </details>
        )}
      </section>
      <section className="grid min-w-0 gap-2">
        <h4 className={cn(title, row)}>
          <MapPinPlus aria-hidden="true" className="size-4 text-primary" />
          {s('Lượt ghé mới', 'New visits')}
        </h4>
        {plan.selected_locations.length ? (
          <>
            <div className="flex min-w-0 items-end gap-2">
              <div className="min-w-0 flex-1">
                <PlaceSelect
                  plan={plan}
                  label={s('Điểm đã lưu', 'Saved place')}
                  placeholder={s('Chọn địa điểm', 'Select a place')}
                  value={place}
                  onChange={setPlace}
                />
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="h-10 px-3"
                disabled={!lookup.has(place) || day.visits.length >= 50}
                onClick={() =>
                  add(
                    newVisit({
                      intent: 'CREATE_ACTIVITY',
                      occurrence_key: newIdempotencyKey(),
                      selected_location_id: place,
                    }),
                  )
                }
              >
                <Plus />
                {s('Thêm lượt', 'Add visit')}
              </Button>
            </div>
            <p className={small}>
              {s(
                'Mỗi lượt được xếp sẽ tạo một hoạt động riêng khi áp dụng, kể cả khi trùng địa điểm.',
                'Each scheduled visit creates its own activity on Apply, even at the same place.',
              )}
            </p>
            <ul>
              {candidates.map((v, i) => {
                if (!('selected_location_id' in v.ref)) return null;
                const name =
                  lookup.get(v.ref.selected_location_id)?.name ??
                  s('Điểm đã bị xóa', 'Place removed');
                return (
                  <li className={cn(row, 'py-1')} key={visitKey(v)}>
                    <span className="min-w-0 flex-1 text-sm font-semibold break-words">
                      {i + 1}. {name}
                    </span>
                    {duration(v, name + ' ' + (i + 1))}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={s('Bỏ lượt ', 'Remove visit ') + (i + 1) + ' · ' + name}
                      onClick={() => remove(visitKey(v))}
                    >
                      <X />
                    </Button>
                  </li>
                );
              })}
            </ul>
            <details>
              <summary className="cursor-pointer py-1.5 text-sm font-semibold text-primary">
                {s('Điểm đầu và cuối', 'Start and end points')}
                {s(' (tùy chọn)', ' (optional)')}
              </summary>
              <div className="mt-1 grid min-w-0 gap-2">
                <PlaceSelect
                  plan={plan}
                  label={s('Khởi hành từ', 'Start from')}
                  placeholder={s('Bắt đầu tại lượt ghé đầu tiên', 'Begin at the first visit')}
                  value={day.start}
                  onChange={(start) => edit({ ...day, start })}
                />
                <PlaceSelect
                  plan={plan}
                  label={s('Kết thúc ở', 'End at')}
                  placeholder={s('Dừng ở lượt ghé cuối', 'Finish at the last visit')}
                  value={day.end}
                  onChange={(end) => edit({ ...day, end })}
                />
                <p className={small}>
                  {s(
                    'Hai mốc này chỉ dùng để tính đường đi.',
                    'These points are used for routing only.',
                  )}
                </p>
              </div>
            </details>
          </>
        ) : (
          <p className={small}>
            {s(
              'Lưu một địa điểm trên bản đồ để thêm lượt ghé.',
              'Save a place on the map to add visits.',
            )}
          </p>
        )}
      </section>
    </div>
  );
}

export function OptimizeForm({
  form,
  change,
  plan,
  trip,
  dates,
  active,
  setActive,
}: {
  form: Options;
  change: (value: Options) => void;
  active: string;
  setActive: (value: string) => void;
} & Pick<PanelProps, 'plan' | 'trip' | 'dates'>) {
  const { t, i18n } = useTranslation(),
    s = words(i18n.language);
  const selected = form.days.find((d) => d.date === active) ?? form.days[0];
  const toggle = (date: string) => {
    const current = form.days.find((d) => d.date === date);
    const days = current
      ? form.days.filter((d) => d !== current)
      : [...form.days, makeDay(date, plan, trip.timezone)];
    change({ ...form, days });
    if (!current) setActive(date);
    else if (date === active) setActive(days[0]?.date ?? '');
  };
  return (
    <div className="grid min-w-0 gap-4">
      <fieldset className="grid min-w-0 gap-1">
        <legend className={cn(title, 'mb-1.5')}>{s('Phương tiện', 'Travel mode')}</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {ROUTE_MODES.map((mode) => (
            <label
              key={mode}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-xl border border-border px-1 text-xs font-semibold focus-within:ring-2 focus-within:ring-ring',
                mode === form.mode && 'border-primary bg-primary-soft text-primary-soft-foreground',
              )}
            >
              <input
                type="radio"
                className="sr-only"
                name="optimize-mode"
                checked={mode === form.mode}
                onChange={() => change({ ...form, mode })}
              />
              <ModeIcon mode={mode} className="size-4 shrink-0" />
              {t(`planTools.route.modes.${mode}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className={cn(title, 'mb-1.5')}>{s('Thay đổi khi áp dụng', 'What to save')}</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {(['ORDER_ONLY', 'ORDER_AND_TIME'] as const).map((value) => (
            <label
              key={value}
              className={cn(
                row,
                'min-h-11 cursor-pointer rounded-xl border border-border px-2 text-xs font-semibold',
                form.applyMode === value && 'border-primary/60 bg-primary-soft/60',
              )}
            >
              <input
                type="radio"
                className={box}
                name="optimize-apply"
                checked={form.applyMode === value}
                onChange={() => change({ ...form, applyMode: value })}
              />
              {value === 'ORDER_ONLY'
                ? s('Chỉ thứ tự', 'Order only')
                : s('Thứ tự và giờ', 'Order and times')}
            </label>
          ))}
        </div>
        <p className={cn(small, 'mt-1.5')}>
          {form.applyMode === 'ORDER_ONLY'
            ? s(
                'Giữ giờ hiện tại. Lượt ghé mới chỉ có ngày, không lưu giờ mô phỏng.',
                'Existing times stay fixed. New visits get a date only. Simulated times are not saved.',
              )
            : s(
                'Giờ đã có được khóa cho tới khi bạn cho phép đổi. Mục chưa có giờ có thể được xếp giờ.',
                'Existing times stay locked unless you allow changes. Untimed activities may receive times.',
              )}
        </p>
      </fieldset>
      <fieldset className="min-w-0">
        <legend className={cn(title, row, 'mb-2')}>
          <CalendarDays aria-hidden="true" className="size-4 text-primary" />
          {s('Ngày cần xếp', 'Days to plan')}
        </legend>
        {dates.length > 1 && (
          <Button
            variant="link"
            size="sm"
            className="mb-1 px-0"
            onClick={() => {
              const all = form.days.length === dates.length;
              const keep = selected?.date ?? dates[0];
              const days = dates
                .filter((d) => !all || d === keep)
                .map(
                  (d) =>
                    form.days.find((item) => item.date === d) ?? makeDay(d, plan, trip.timezone),
                );
              change({ ...form, days });
              if (!active && keep) setActive(keep);
            }}
          >
            {form.days.length === dates.length
              ? s('Chỉ ngày đang chỉnh', 'Only the current day')
              : s('Chọn cả chuyến đi', 'Select whole trip')}
          </Button>
        )}
        <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto p-0.5">
          {dates.map((d, i) => {
            const included = form.days.some((day) => day.date === d);
            return (
              <label
                key={d}
                className={cn(
                  row,
                  'min-h-9 cursor-pointer rounded-full border border-border px-3 text-xs font-semibold',
                  included && 'border-primary/60 bg-primary-soft text-primary-soft-foreground',
                )}
              >
                <input
                  type="checkbox"
                  className="size-3.5 accent-primary"
                  checked={included}
                  onChange={() => toggle(d)}
                />
                {s('Ngày ', 'Day ') + (i + 1)} ·{' '}
                {formatPlanDay(d, i18n.language, { day: '2-digit', month: '2-digit' })}
              </label>
            );
          })}
        </div>
      </fieldset>
      {selected && (
        <section className="grid min-w-0 gap-3 rounded-2xl border border-border bg-surface p-3">
          {form.days.length > 1 && (
            <label className="grid min-w-0 gap-1 text-xs font-semibold">
              {s('Đang chỉnh ngày', 'Editing day')}
              <select
                className={control}
                value={selected.date}
                onChange={(e) => setActive(e.target.value)}
              >
                {[...form.days]
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((d) => (
                    <option value={d.date} key={d.date}>
                      {formatPlanDay(d.date, i18n.language)} · {d.visits.length}/50
                    </option>
                  ))}
              </select>
            </label>
          )}
          <DayEditor
            key={selected.date}
            form={form}
            day={selected}
            plan={plan}
            zone={trip.timezone}
            edit={(next) =>
              change({ ...form, days: form.days.map((d) => (d === selected ? next : d)) })
            }
            copy={() =>
              change({
                ...form,
                days: form.days.map((d) => ({
                  ...d,
                  windows: selected.windows.map((w) => ({ ...w })),
                })),
              })
            }
          />
        </section>
      )}
      <details className="min-w-0">
        <summary className="cursor-pointer py-1 text-sm font-semibold text-ink">
          {s('Khu vực hỗ trợ', 'Supported regions')} · {form.regions.length}/6
        </summary>
        <div className="mt-2 grid grid-cols-2 gap-1">
          {regions.map(([code, name]) => (
            <label key={code} className={cn(row, 'min-h-9 text-xs')}>
              <input
                type="checkbox"
                className={box}
                checked={form.regions.includes(code)}
                onChange={(e) =>
                  change({
                    ...form,
                    regions: e.target.checked
                      ? [...form.regions, code]
                      : form.regions.filter((r) => r !== code),
                  })
                }
              />
              {name}
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}
