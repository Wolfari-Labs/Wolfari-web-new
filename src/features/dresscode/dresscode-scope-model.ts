import type { Scope, Workflow } from './dresscode-types';

export function dresscodeScopeNames(english: boolean): Record<Scope['scope_type'], string> {
  return {
    TRIP: english ? 'Whole trip' : 'Cả chuyến',
    DAY: english ? 'Whole day' : 'Cả ngày',
    SESSION: english ? 'A session' : 'Cả buổi',
    ACTIVITY: english ? 'At a destination' : 'Theo địa điểm',
  };
}

export function formatDresscodeScopeDate(value: string, english: boolean): string {
  return new Intl.DateTimeFormat(english ? 'en-GB' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

export function dresscodeScopeActivities(scope: Scope, state: Workflow) {
  return state.activities.filter(
    (activity) =>
      scope.scope_type === 'TRIP' ||
      (scope.scope_type === 'ACTIVITY'
        ? activity.id === scope.target_id
        : activity.plan_date === scope.plan_date &&
          (scope.scope_type !== 'SESSION' || activity.session === scope.session)),
  );
}

export function isDresscodeScopeValid(
  scope: Scope,
  state: Workflow,
  dates: readonly string[],
): boolean {
  const selectedActivity = state.activities.find((activity) => activity.id === scope.target_id);
  const activities = dresscodeScopeActivities(scope, state);
  return (
    (scope.scope_type === 'TRIP' ||
      (scope.scope_type === 'ACTIVITY'
        ? Boolean(selectedActivity)
        : Boolean(scope.plan_date && dates.includes(scope.plan_date)))) &&
    (scope.scope_type !== 'SESSION' || Boolean(scope.session)) &&
    (scope.scope_type === 'ACTIVITY' ||
      scope.selection_mode === 'ALL' ||
      scope.activity_ids.some((activityId) =>
        activities.some((activity) => activity.id === activityId),
      ))
  );
}
