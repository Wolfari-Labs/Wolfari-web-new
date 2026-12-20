import type { Trip } from '@/features/trips/trips-repository';
import {
  activityDate,
  byPosition,
  hasLocalTime,
  localDate,
  zonedInstant,
} from '../itinerary-model';
import type { Plan, RouteMode } from '../plan-repository';
import type { PreviewRequest } from './api';

type Day = PreviewRequest['days'][number];
type Occurrence = Day['requested'][number];
type Bounds = Pick<Trip, 'start_at' | 'end_at' | 'timezone'>;
export type RegionCode = NonNullable<PreviewRequest['region_codes']>[number];
export const regions: [RegionCode, string][] = [
  ['01', 'Hà Nội'],
  ['22', 'Quảng Ninh'],
  ['31', 'Hải Phòng'],
  ['46', 'Huế'],
  ['48', 'Đà Nẵng'],
  ['79', 'TP. Hồ Chí Minh'],
];
export type Visit = { ref: Occurrence; movable: boolean; minutes: string };
export type WindowInput = { from: string; to: string };
export type EditDay = {
  date: string;
  windows: WindowInput[];
  visits: Visit[];
  start: string;
  end: string;
};
export type Options = {
  mode: RouteMode | undefined;
  applyMode: PreviewRequest['apply_mode'];
  days: EditDay[];
  regions: RegionCode[];
};
export const visitKey = (v: Visit) =>
  'activity_id' in v.ref ? v.ref.activity_id : v.ref.occurrence_key;
export const newVisit = (ref: Occurrence): Visit => ({ ref, movable: false, minutes: '' });
export function makeDay(date: string, plan: Plan, zone: string): EditDay {
  return {
    date,
    windows: [{ from: '', to: '' }],
    start: '',
    end: '',
    visits: plan.activities
      .filter((a) => a.status !== 'COMPLETED' && activityDate(a, zone) === date)
      .sort(byPosition)
      .map((a) => newVisit({ activity_id: a.id })),
  };
}
type Issue =
  | 'mode'
  | 'region'
  | 'noDays'
  | 'empty'
  | 'capacity'
  | 'window'
  | 'overlap'
  | 'outside'
  | 'duration'
  | 'changed'
  | 'unscheduled'
  | 'total';
type Result = { issue: Issue; date?: string } | { request: PreviewRequest };
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
function resolveWindows(day: EditDay, trip: Bounds) {
  const times: Day['available_windows'] = [];
  const next = new Date(Date.parse(day.date) + 86400000).toISOString().slice(0, 10);
  for (const interval of day.windows) {
    const { from, to } = interval;
    if (!clock.test(from) || !clock.test(to)) return 'window';
    const until = to === '00:00' ? next : day.date;
    const starts_at = zonedInstant(day.date, from, trip.timezone);
    const ends_at = zonedInstant(until, to, trip.timezone);
    if (
      !hasLocalTime(starts_at, day.date, from, trip.timezone) ||
      !hasLocalTime(ends_at, until, to, trip.timezone) ||
      Date.parse(starts_at) >= Date.parse(ends_at) ||
      localDate(new Date(Date.parse(ends_at) - 1), trip.timezone) !== day.date
    )
      return 'window';
    if (
      Date.parse(starts_at) < Date.parse(trip.start_at) ||
      Date.parse(ends_at) > Date.parse(trip.end_at)
    )
      return 'outside';
    times.push({ starts_at, ends_at });
  }
  times.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  if (!times.length) return 'window';
  if (times.some((w, i) => i > 0 && (times[i - 1]?.ends_at ?? '') > w.starts_at)) return 'overlap';
  return times;
}

/** One occurrence per requested visit. Never infer a new activity from a saved location. */
export function optimizeRequest(form: Options, plan: Plan, trip: Bounds): Result {
  if (!form.mode) return { issue: 'mode' };
  if (!form.regions.length) return { issue: 'region' };
  if (!form.days.length) return { issue: 'noDays' };
  const activities = new Map(plan.activities.map((a) => [a.id, a]));
  const locations = new Set(plan.selected_locations.map((l) => l.id));
  const days: Day[] = [];
  const seen = new Set<string>();
  for (const day of [...form.days].sort((a, b) => a.date.localeCompare(b.date))) {
    const { date } = day;
    if (!day.visits.length) return { issue: 'empty', date };
    if (day.visits.length > 50) return { issue: 'capacity', date };
    const windows = resolveWindows(day, trip);
    if (typeof windows === 'string') return { issue: windows, date };
    const target: Day = {
      scheduled_date: date,
      requested: [],
      available_windows: windows,
      movable_activity_ids: [],
    };
    for (const id of [day.start, day.end])
      if (id && !locations.has(id)) return { issue: 'changed', date };
    if (day.start) target.start_anchor = { selected_location_id: day.start };
    if (day.end) target.end_anchor = { selected_location_id: day.end };
    for (const visit of day.visits) {
      const occurrence = visit.ref;
      const key = visitKey(visit);
      if (seen.has(key)) return { issue: 'changed', date };
      seen.add(key);
      if (seen.size > 100) return { issue: 'total' };
      let fixed = false;
      if ('activity_id' in occurrence) {
        const a = activities.get(occurrence.activity_id);
        if (!a || a.status === 'COMPLETED') return { issue: 'changed', date };
        const assigned = activityDate(a, trip.timezone);
        if (assigned && assigned !== date) return { issue: 'changed', date };
        if (!assigned && form.applyMode === 'ORDER_ONLY') return { issue: 'unscheduled', date };
        fixed = !!a.starts_at && (!visit.movable || form.applyMode === 'ORDER_ONLY');
        if (a.starts_at && !fixed) target.movable_activity_ids.push(a.id);
      } else if (!locations.has(occurrence.selected_location_id)) return { issue: 'changed', date };
      if (!fixed && visit.minutes.trim()) {
        const minutes = Number(visit.minutes);
        if (
          !Number.isFinite(minutes) ||
          minutes <= 0 ||
          !Number.isSafeInteger(Math.round(minutes * 60000)) ||
          Math.round(minutes * 60000) < 1
        )
          return { issue: 'duration', date };
        (target.duration_overrides ??= []).push({ occurrence, minutes });
      }
      target.requested.push(occurrence);
    }
    days.push(target);
  }
  return {
    request: {
      expected_plan_version: plan.plan_version,
      travel_mode: form.mode,
      apply_mode: form.applyMode,
      days,
      ...(form.regions.length === regions.length ? {} : { region_codes: form.regions }),
    },
  };
}
export type FormIssue = Issue;
