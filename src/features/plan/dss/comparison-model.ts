import { activityDate, byPosition, dayJourney, type Stop } from '../itinerary-model';
import type { Activity, Plan, RouteLeg } from '../plan-repository';
import type { Preview } from './api';
import type { Comparison } from './types';

type Visit = Pick<
  Activity,
  'id' | 'starts_at' | 'ends_at' | 'scheduled_date' | 'selected_location_id'
>;
type Group = Preview['apply_groups'][number];
type Scope = Preview['scope']['days'][number];

// Apply fills the original slots of each group, inserting extra visits at the last slot.
// Other groups, unselected dates and activities outside the request keep their relative order.
function projectGroup(order: string[], rows: Map<string, Visit>, group: Group) {
  const before = new Set(group.before_order);
  const saved = order.filter((id) => before.has(id));
  if (saved.length !== before.size || saved.some((id, i) => group.before_order[i] !== id))
    return null;
  for (const op of group.operations) {
    if (op.type !== 'CREATE_ACTIVITY') continue;
    if (rows.has(op.candidate_visit_id)) return null;
    rows.set(op.candidate_visit_id, {
      id: op.candidate_visit_id,
      selected_location_id: op.selected_location_id,
      scheduled_date: op.scheduled_date,
      starts_at: null,
      ends_at: null,
    });
  }
  for (const op of group.operations) {
    if (op.type !== 'SET_TIME') continue;
    const visit = rows.get(op.activity_id);
    if (!visit) return null;
    rows.set(op.activity_id, {
      ...visit,
      scheduled_date: null,
      starts_at: op.starts_at,
      ends_at: op.ends_at,
    });
  }
  if (group.resulting_order.some((id) => !rows.has(id))) return null;
  if (!before.size) return [...order, ...group.resulting_order];
  let cursor = 0;
  return order.flatMap((id) => {
    if (!before.has(id)) return [id];
    if (id === saved.at(-1)) return group.resulting_order.slice(cursor);
    const next = group.resulting_order[cursor++];
    return next ? [next] : [];
  });
}

function routeForDay(rows: Visit[], stops: Stop[], scope: Scope) {
  const { markers, visits } = dayJourney([rows], stops, { numberVisits: true });
  const anchors: string[] = [];
  function anchor(label: 'A' | 'B', locationId?: string) {
    if (!locationId) return;
    const start = label === 'A';
    const stop = stops.find((s) => s.location.id === locationId) ?? null;
    anchors.push(label + ' · ' + (stop?.location.name ?? '—'));
    if (stop) {
      const existing = markers.find((s) => s.location.id === locationId);
      if (existing) {
        if (start) existing.visitNumbers?.unshift(label);
        else existing.visitNumbers?.push(label);
      } else markers.push({ ...stop, visitNumbers: [label] });
    }
    if ((start ? visits.at(0) : visits.at(-1))?.location.id === locationId) return;
    if (start) visits.unshift(stop);
    else visits.push(stop);
  }
  anchor('A', scope.start_anchor?.selected_location_id);
  anchor('B', scope.end_anchor?.selected_location_id);
  return { markers, visits, anchors, rows };
}

export function comparisonJourneys(
  comparison: Comparison,
  plan: Plan,
  stops: Stop[],
  timeZone: string,
) {
  const { date, itemIds, preview } = comparison;
  const scope = preview.scope.days.find((day) => day.scheduled_date === date);
  if (
    !scope ||
    plan.trip_id !== preview.trip_id ||
    plan.plan_version !== preview.input_plan_version ||
    preview.status !== 'PREVIEWED'
  )
    return null;
  const groups = preview.apply_groups.filter((g) => itemIds.includes(g.item_id));
  if (groups.length !== itemIds.length) return null;
  const saved = [...plan.activities].sort(byPosition);
  const rows = new Map<string, Visit>(saved.map((activity) => [activity.id, activity]));
  let order = saved.map((item) => item.id);
  for (const group of groups) {
    const next = projectGroup(order, rows, group);
    if (!next) return null;
    order = next;
  }
  const onDay = (row: Visit) => activityDate(row, timeZone) === date;
  const current = saved.filter(onDay);
  const proposed = order.flatMap((id) => {
    const row = rows.get(id);
    return row && onDay(row) ? [row] : [];
  });
  const before = new Set(current.map((row) => row.id));
  const sameVisits =
    current.length === proposed.length && proposed.every((row) => before.has(row.id));
  const orderChanged = sameVisits && current.some((row, i) => row.id !== proposed[i]?.id);
  return {
    current: routeForDay(current, stops, scope),
    proposed: routeForDay(proposed, stops, scope),
    sameVisits,
    orderChanged,
    timeChanges: current.filter((row) => {
      const next = rows.get(row.id);
      const millis = (value: string | null | undefined) => (value ? Date.parse(value) : null);
      return (
        millis(row.starts_at) !== millis(next?.starts_at) ||
        millis(row.ends_at) !== millis(next?.ends_at)
      );
    }).length,
  };
}

export function usableRoad(leg: RouteLeg) {
  return (
    Array.isArray(leg.geometry) &&
    leg.geometry.length >= 2 &&
    leg.geometry.every(
      (point) =>
        point &&
        Number.isFinite(point.longitude) &&
        Math.abs(point.longitude) <= 180 &&
        Number.isFinite(point.latitude) &&
        Math.abs(point.latitude) <= 90,
    ) &&
    Number.isFinite(leg.duration_seconds) &&
    leg.duration_seconds >= 0 &&
    Number.isFinite(leg.distance_m) &&
    leg.distance_m >= 0
  );
}
