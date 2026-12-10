import type { Ref } from 'react';
import { CalendarDays, Clock3, MapPin, Moon, Sunrise, Sunset } from 'lucide-react';
import { Field } from '@/components/ui/input';
import { useDresscodeCopy } from './dresscode-copy';
import {
  dresscodeScopeActivities,
  dresscodeScopeNames,
  formatDresscodeScopeDate,
} from './dresscode-scope-model';
import type { Scope, Workflow } from './dresscode-types';
import styles from './dresscode-editor.module.css';

export function DresscodeScopeFields({
  state,
  dates,
  scope,
  onChange,
  locked = false,
  headingRef,
}: {
  state: Workflow;
  dates: string[];
  scope: Scope;
  onChange: (scope: Scope) => void;
  locked?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const scopeNames = dresscodeScopeNames(english);
  const formatDate = (value: string) => formatDresscodeScopeDate(value, english);
  const selectedActivity = state.activities.find((activity) => activity.id === scope.target_id);
  const activities = dresscodeScopeActivities(scope, state);
  const tripDatesLabel = dates.length
    ? `${formatDate(dates[0] ?? '')}${dates.length > 1 ? ` – ${formatDate(dates.at(-1) ?? '')}` : ''}`
    : '';

  return (
    <>
      <div className={styles.stageHeading}>
        <h3 ref={headingRef} tabIndex={-1}>
          {english ? 'When does your dress code apply?' : 'Trang phục áp dụng khi nào?'}
        </h3>
        <p>
          {english
            ? 'Only an identical time window is blocked. A whole-day dress code still allows dress codes for individual sessions.'
            : 'Chỉ chặn khi trùng toàn bộ khoảng thời gian. Trang phục cả ngày vẫn cho phép thêm trang phục theo buổi.'}
        </p>
      </div>
      <div className={styles.scopeGrid} role="group" aria-label={copy.scope}>
        {(
          [
            [
              'TRIP',
              MapPin,
              tripDatesLabel && scope.scope_type === 'TRIP'
                ? tripDatesLabel
                : english
                  ? 'All itinerary days'
                  : 'Suốt hành trình',
            ],
            ['DAY', CalendarDays, english ? 'Choose a day' : 'Chọn ngày'],
            ['SESSION', Sunrise, english ? 'Morning / Afternoon / Evening' : 'Sáng / Chiều / Tối'],
            ['ACTIVITY', MapPin, english ? 'From your itinerary' : 'Từ lịch trình'],
          ] as const
        ).map(([value, Icon, hint]) => (
          <button
            type="button"
            key={value}
            className={styles.scopeCard}
            aria-label={scopeNames[value]}
            aria-pressed={scope.scope_type === value}
            disabled={locked}
            onClick={() =>
              onChange({
                ...scope,
                scope_type: value,
                activity_ids: [],
                selection_mode: 'ALL',
              })
            }
          >
            <Icon aria-hidden="true" />
            <span>
              <strong>{scopeNames[value]}</strong>
              <small>{hint}</small>
            </span>
          </button>
        ))}
      </div>
      {(scope.scope_type === 'DAY' || scope.scope_type === 'SESSION') && (
        <fieldset className={styles.subchoices}>
          <legend>{english ? 'Choose a day' : 'Chọn ngày'}</legend>
          <div className={styles.chipRow}>
            {dates.map((day, index) => (
              <button
                type="button"
                key={day}
                className={styles.chip}
                aria-pressed={scope.plan_date === day}
                onClick={() => onChange({ ...scope, plan_date: day, activity_ids: [] })}
              >
                <CalendarDays aria-hidden="true" />
                {english ? 'Day' : 'Ngày'} {index + 1}
                <small>{formatDate(day)}</small>
              </button>
            ))}
          </div>
          {!dates.length && (
            <p className={styles.helper}>
              {english
                ? 'Add trip dates before choosing a day.'
                : 'Thêm ngày cho chuyến đi trước khi chọn phạm vi này.'}
            </p>
          )}
        </fieldset>
      )}
      {scope.scope_type === 'SESSION' && (
        <fieldset className={styles.subchoices}>
          <legend>{english ? 'Choose a session' : 'Chọn buổi'}</legend>
          <div className={styles.chipRow}>
            {(
              [
                ['MORNING', Sunrise],
                ['AFTERNOON', Sunset],
                ['EVENING', Moon],
              ] as const
            ).map(([value, Icon]) => (
              <button
                type="button"
                key={value}
                className={styles.chip}
                aria-pressed={scope.session === value}
                onClick={() => onChange({ ...scope, session: value, activity_ids: [] })}
              >
                <Icon aria-hidden="true" />
                {copy.sessions[value]}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {scope.scope_type === 'ACTIVITY' && (
        <div className={styles.placePicker}>
          <Field label={english ? 'Choose an itinerary stop' : 'Chọn địa điểm trong lịch trình'}>
            {(control) => (
              <select
                {...control}
                className={styles.placeSelect}
                value={scope.target_id ?? ''}
                onChange={(event) => onChange({ ...scope, target_id: event.target.value })}
              >
                <option value="">{english ? 'Select a destination…' : 'Chọn một địa điểm…'}</option>
                {[
                  ...dates,
                  ...(state.activities.some(
                    (activity) => !activity.plan_date || !dates.includes(activity.plan_date),
                  )
                    ? ['']
                    : []),
                ].map((day) => (
                  <optgroup key={day} label={day ? formatDate(day) : copy.unscheduled}>
                    {state.activities
                      .filter((activity) =>
                        day
                          ? activity.plan_date === day
                          : !activity.plan_date || !dates.includes(activity.plan_date),
                      )
                      .map((activity) => (
                        <option key={activity.id} value={activity.id}>
                          {activity.title}
                          {activity.local_hour !== null
                            ? ` · ${String(activity.local_hour).padStart(2, '0')}:00`
                            : ''}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            )}
          </Field>
          <div className={styles.timeSync}>
            <Clock3 aria-hidden="true" />
            <div>
              <strong>
                {selectedActivity
                  ? selectedActivity.title
                  : english
                    ? 'Choose a destination to see its schedule'
                    : 'Chọn địa điểm để xem thời gian'}
              </strong>
              <small>
                {selectedActivity
                  ? [
                      selectedActivity.plan_date
                        ? formatDate(selectedActivity.plan_date)
                        : copy.unscheduled,
                      selectedActivity.local_hour !== null
                        ? `${String(selectedActivity.local_hour).padStart(2, '0')}:00`
                        : copy.noVisitTime,
                    ].join(' · ')
                  : english
                    ? 'The scope follows this stop in your itinerary.'
                    : 'Phạm vi được đồng bộ với lượt ghé trong lịch trình.'}
              </small>
            </div>
          </div>
          {!state.activities.length && <p className={styles.helper}>{copy.noActivities}</p>}
        </div>
      )}
      {scope.scope_type !== 'ACTIVITY' && (
        <div className={styles.coverageDetails}>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={scope.selection_mode === 'SELECTED'}
              onChange={(event) =>
                onChange({
                  ...scope,
                  selection_mode: event.target.checked ? 'SELECTED' : 'ALL',
                  activity_ids: event.target.checked ? scope.activity_ids : [],
                })
              }
            />
            {english ? 'Choose specific activities' : 'Tùy chọn hoạt động áp dụng'}
          </label>
          {scope.selection_mode === 'SELECTED' && (
            <fieldset className={styles.activitySubset}>
              <legend>{copy.affected}</legend>
              {activities.map((activity) => (
                <label key={activity.id} className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={scope.activity_ids.includes(activity.id)}
                    onChange={(event) =>
                      onChange({
                        ...scope,
                        activity_ids: event.target.checked
                          ? [...scope.activity_ids, activity.id]
                          : scope.activity_ids.filter((value) => value !== activity.id),
                      })
                    }
                  />
                  {activity.title}
                </label>
              ))}
              <p className={styles.helper}>
                {activities.length ? copy.selectedHelp : copy.noActivities}
              </p>
            </fieldset>
          )}
        </div>
      )}
    </>
  );
}
