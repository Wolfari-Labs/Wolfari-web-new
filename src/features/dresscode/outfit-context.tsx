import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { useDresscodeCopy } from './dresscode-copy';
import { missingVisitContexts } from './outfit-context-model';
import type { Activity, MissingOutfitContext, OutfitVisitContext } from './dresscode-types';

const selectClass =
  'min-h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25';
const placeTypes: readonly [string, string, string][] = [
  ['beach', 'Bãi biển', 'Beach'],
  ['boat', 'Thuyền/tàu', 'Boat'],
  ['cafe', 'Quán cà phê', 'Café'],
  ['camp_site', 'Khu cắm trại', 'Campsite'],
  ['campus', 'Khuôn viên trường', 'Campus'],
  ['city_street', 'Đường phố đô thị', 'City street'],
  ['coastal_town', 'Đô thị ven biển', 'Coastal town'],
  ['european_architecture', 'Kiến trúc châu Âu', 'European architecture'],
  ['festival', 'Khu lễ hội', 'Festival venue'],
  ['flower_garden', 'Vườn hoa', 'Flower garden'],
  ['forest', 'Rừng', 'Forest'],
  ['heritage_site', 'Di tích/di sản', 'Heritage site'],
  ['highland_town', 'Thị trấn vùng cao', 'Highland town'],
  ['island', 'Đảo', 'Island'],
  ['lakefront', 'Ven hồ', 'Lakefront'],
  ['mountain_trail', 'Đường mòn miền núi', 'Mountain trail'],
  ['museum', 'Bảo tàng', 'Museum'],
  ['night_market', 'Chợ đêm', 'Night market'],
  ['old_town', 'Phố cổ', 'Old town'],
  ['resort', 'Khu nghỉ dưỡng', 'Resort'],
  ['restaurant', 'Nhà hàng', 'Restaurant'],
  ['river_boat', 'Thuyền trên sông', 'River boat'],
  ['riverside', 'Ven sông', 'Riverside'],
  ['sand_dune', 'Đồi cát', 'Sand dune'],
  ['studio', 'Studio', 'Studio'],
  ['tea_hill', 'Đồi chè', 'Tea hill'],
  ['temple', 'Đền/chùa', 'Temple'],
  ['theme_park', 'Khu vui chơi', 'Theme park'],
  ['viewpoint', 'Điểm ngắm cảnh', 'Viewpoint'],
];

type Draft = {
  plan_date?: string;
  place_type_tags?: string;
  planned_duration_hours?: string;
  visit_time_band?: string;
};

export function MissingOutfitContextForm({
  missing,
  activities,
  pending,
  placeTypeLabels,
  onSubmit,
}: {
  missing: readonly MissingOutfitContext[];
  activities: readonly Pick<Activity, 'id' | 'title'>[];
  pending: boolean;
  placeTypeLabels?: Readonly<Record<string, string>>;
  onSubmit: (contexts: OutfitVisitContext[]) => void;
}) {
  const { language } = useDresscodeCopy();
  const english = language === 'en';
  const heading = useId();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState('');
  const visibleMissing = missingVisitContexts(missing);
  if (!visibleMissing.length) return null;
  function change(activityId: string, field: keyof Draft, value: string) {
    setDrafts((previous) => ({
      ...previous,
      [activityId]: { ...previous[activityId], [field]: value },
    }));
    setError('');
  }
  function submit() {
    const contexts: OutfitVisitContext[] = [];
    for (const item of visibleMissing) {
      const draft = drafts[item.activity_id] ?? {};
      const value: OutfitVisitContext = { activity_id: item.activity_id };
      if (item.fields.includes('plan_date') && draft.plan_date) value.plan_date = draft.plan_date;
      if (item.fields.includes('place_type_tags') && draft.place_type_tags)
        value.place_type_tags = [draft.place_type_tags];
      if (item.fields.includes('planned_duration_hours') && draft.planned_duration_hours) {
        const hours = Number(draft.planned_duration_hours);
        if (!Number.isFinite(hours) || hours <= 0) {
          setError(
            english ? 'Visit duration must be greater than zero.' : 'Thời gian ghé phải lớn hơn 0.',
          );
          return;
        }
        value.planned_duration_hours = hours;
      }
      if (item.fields.includes('visit_time_band') && draft.visit_time_band)
        value.visit_time_band = draft.visit_time_band as OutfitVisitContext['visit_time_band'];
      if (Object.keys(value).length > 1) contexts.push(value);
    }
    if (!contexts.length) {
      setError(
        english
          ? 'Add at least one known fact to update suggestions.'
          : 'Bổ sung ít nhất một thông tin bạn biết để cập nhật gợi ý.',
      );
      return;
    }
    onSubmit(contexts);
  }
  return (
    <section
      aria-labelledby={heading}
      className="grid gap-3 rounded-xl border border-border bg-surface p-3"
    >
      <h5 id={heading} className="text-sm font-semibold">
        {english ? 'Add missing visit details' : 'Bổ sung thông tin lượt ghé'}
      </h5>
      <p className="text-xs text-muted-foreground">
        {english
          ? 'Only enter facts you know. These details update this suggestion preview without changing the itinerary.'
          : 'Chỉ nhập thông tin bạn biết. Dữ liệu chỉ dùng cập nhật gợi ý này, không thay đổi lịch trình.'}
      </p>
      {visibleMissing.map((item) => {
        const draft = drafts[item.activity_id] ?? {};
        const title =
          activities.find((activity) => activity.id === item.activity_id)?.title ??
          item.activity_id;
        return (
          <fieldset key={item.activity_id} className="grid gap-2">
            <legend className="mb-2 text-xs font-semibold">{title}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {item.fields.includes('plan_date') && (
                <Field label={`${english ? 'Visit date' : 'Ngày ghé'} · ${title}`}>
                  {(control) => (
                    <Input
                      {...control}
                      type="date"
                      value={draft.plan_date ?? ''}
                      onChange={(event) =>
                        change(item.activity_id, 'plan_date', event.target.value)
                      }
                    />
                  )}
                </Field>
              )}
              {item.fields.includes('place_type_tags') && (
                <Field label={`${english ? 'Place type' : 'Loại địa điểm'} · ${title}`}>
                  {(control) => (
                    <select
                      {...control}
                      className={selectClass}
                      value={draft.place_type_tags ?? ''}
                      onChange={(event) =>
                        change(item.activity_id, 'place_type_tags', event.target.value)
                      }
                    >
                      <option value="">
                        {english ? 'Unknown / not selected' : 'Chưa biết / chưa chọn'}
                      </option>
                      {(placeTypeLabels
                        ? Object.entries(placeTypeLabels)
                        : placeTypes.map(([value, vi]) => [value, vi])
                      ).map(([value, vi]) => (
                        <option key={value} value={value}>
                          {english
                            ? (placeTypes.find(([key]) => key === value)?.[2] ?? vi)
                            : vi === value
                              ? (placeTypes.find(([key]) => key === value)?.[1] ?? vi)
                              : vi}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              {item.fields.includes('planned_duration_hours') && (
                <Field
                  label={`${english ? 'Visit duration (hours)' : 'Thời gian ghé (giờ)'} · ${title}`}
                >
                  {(control) => (
                    <Input
                      {...control}
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={draft.planned_duration_hours ?? ''}
                      onChange={(event) =>
                        change(item.activity_id, 'planned_duration_hours', event.target.value)
                      }
                    />
                  )}
                </Field>
              )}
              {item.fields.includes('visit_time_band') && (
                <Field label={`${english ? 'Visit time' : 'Buổi ghé'} · ${title}`}>
                  {(control) => (
                    <select
                      {...control}
                      className={selectClass}
                      value={draft.visit_time_band ?? ''}
                      onChange={(event) =>
                        change(item.activity_id, 'visit_time_band', event.target.value)
                      }
                    >
                      <option value="">
                        {english ? 'Unknown / not selected' : 'Chưa biết / chưa chọn'}
                      </option>
                      <option value="morning">{english ? 'Morning' : 'Buổi sáng'}</option>
                      <option value="afternoon">{english ? 'Afternoon' : 'Buổi chiều'}</option>
                      <option value="evening">{english ? 'Evening' : 'Buổi tối'}</option>
                    </select>
                  )}
                </Field>
              )}
            </div>
          </fieldset>
        );
      })}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      <Button
        type="button"
        onClick={submit}
        size="sm"
        variant="outline"
        className="justify-self-start rounded-xl"
        disabled={pending}
      >
        {english ? 'Update suggestions' : 'Cập nhật gợi ý'}
      </Button>
    </section>
  );
}
