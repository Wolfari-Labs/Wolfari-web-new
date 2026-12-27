import type { VisitExplanation, VisitReason } from './planner-types';

/** Why a place is missing, in the traveller's words (`planner.leftOut`). */
export type LeftOutText =
  | 'full'
  | 'closed'
  | 'season'
  | 'hours'
  | 'road'
  | 'region'
  | 'far'
  | 'place'
  | 'travel'
  | 'clash'
  | 'duration'
  | 'route'
  | 'other';
/** The one thing that helps (`planner.fix`). */
export type Fix = 'packed' | 'whole' | 'pin' | 'place' | 'schedule' | 'skip';

const LEFT_OUT: Record<string, [LeftOutText, Fix]> = {
  DAYS_FULL: ['full', 'packed'],
  NOT_SELECTED_WITHIN_SEARCH_BUDGET: ['full', 'packed'],
  NO_AVAILABLE_WINDOW: ['full', 'packed'],
  NO_FEASIBLE_INSERTION_FOUND: ['full', 'packed'],
  END_ANCHOR_UNREACHABLE: ['full', 'packed'],
  CLOSED_ON_THESE_DAYS: ['closed', 'whole'],
  CLOSED_FOR_DATE: ['closed', 'whole'],
  OUT_OF_SEASON: ['season', 'skip'],
  NO_OPEN_INTERVAL_LONG_ENOUGH: ['hours', 'whole'],
  LAST_ADMISSION_PASSED: ['hours', 'whole'],
  NO_ROAD_ACCESS: ['road', 'pin'],
  SNAP_TOO_FAR: ['road', 'pin'],
  SUSPECT_COORDINATE: ['road', 'pin'],
  NEEDS_LOCATION: ['place', 'place'],
  MISSING_COORDINATE: ['place', 'place'],
  MISSING_COORDINATES: ['place', 'place'],
  OUTSIDE_SUPPORTED_REGION: ['region', 'schedule'],
  ADMIN_SCOPE_UNVERIFIED: ['region', 'schedule'],
  TOO_FAR: ['far', 'schedule'],
  NEEDS_DURATION: ['duration', 'schedule'],
  INSUFFICIENT_TRAVEL_TIME: ['travel', 'schedule'],
  FIXED_INTERVAL_CONFLICT: ['clash', 'schedule'],
  CONFLICTS_WITH_PLAN: ['clash', 'schedule'],
  ORDER_TIME_MISMATCH: ['clash', 'schedule'],
  UNTIMED_CONTEXT_BARRIER: ['clash', 'schedule'],
  ROUTE_UNAVAILABLE: ['route', 'schedule'],
  TRAVEL_UNAVAILABLE: ['route', 'schedule'],
  PROVIDER_NOT_CONFIGURED: ['route', 'schedule'],
  PROVIDER_UNAVAILABLE: ['route', 'schedule'],
  PROVIDER_RESPONSE_INVALID: ['route', 'schedule'],
  DEADLINE_EXCEEDED: ['route', 'schedule'],
  CANCELLED: ['route', 'schedule'],
};
export const leftOutReason = (code: string): [LeftOutText, Fix] =>
  Object.hasOwn(LEFT_OUT, code) ? (LEFT_OUT[code] ?? ['other', 'schedule']) : ['other', 'schedule'];

/** What is worth a second look before leaving (`planner.caution`), most urgent first. */
export const CAUTIONS = [
  'clash',
  'tight',
  'estimated',
  'meal',
  'route',
  'hours',
  'last',
  'other',
] as const;
export type Caution = (typeof CAUTIONS)[number];

const CAUTION: Record<string, Caution> = {
  FIXED_INTERVAL_CONFLICT: 'clash',
  OVERLAP: 'clash',
  ORDER_TIME_MISMATCH: 'clash',
  INSUFFICIENT_TRAVEL_TIME: 'tight',
  END_ANCHOR_UNREACHABLE: 'tight',
  OUTSIDE_ESTIMATED_HOURS: 'estimated',
  OUTSIDE_MEAL_TIME: 'meal',
  CLOSED_FOR_DATE: 'estimated',
  NO_OPEN_INTERVAL_LONG_ENOUGH: 'estimated',
  LAST_ADMISSION_PASSED: 'estimated',
  OPENING_HOURS_UNVERIFIED: 'hours',
  STALE_OPENING_HOURS: 'hours',
  LAST_ADMISSION_UNVERIFIED: 'last',
  ROUTE_UNAVAILABLE: 'route',
  TRAVEL_UNAVAILABLE: 'route',
  STALE_ROUTE_EVIDENCE: 'route',
  MOCK_ROUTE_EVIDENCE: 'route',
  SNAP_TOO_FAR: 'route',
  SUSPECT_COORDINATE: 'route',
  MISSING_COORDINATE: 'route',
  PROVIDER_NOT_CONFIGURED: 'route',
  PROVIDER_UNAVAILABLE: 'route',
  PROVIDER_RESPONSE_INVALID: 'route',
  DEADLINE_EXCEEDED: 'route',
  START_ANCHOR_UNCHECKED: 'route',
  END_ANCHOR_UNCHECKED: 'route',
};
/** True of almost every plan, so saying it helps nobody. */
const SILENT = new Set([
  'ENTRANCE_UNVERIFIED',
  'START_ORIGIN_NOT_PROVIDED',
  'END_DESTINATION_NOT_PROVIDED',
  'POLICY_ESTIMATE',
  'PROFILE_ESTIMATE',
  'UNTIMED_CONTEXT_BARRIER',
]);
export function cautionOf(code: string): Caution | null {
  const reason = code.replace(/^RESULTING_PLAN_/, '');
  if (SILENT.has(reason)) return null;
  return Object.hasOwn(CAUTION, reason) ? (CAUTION[reason] ?? 'other') : 'other';
}

const WHY: VisitReason[] = [
  'FIXED',
  'OPENS_LATE',
  'CLOSES_EARLY',
  'BEST_TIME',
  'MEAL_TIME',
  'WHOLE_DAY',
  'SAME_AREA',
  'NEAR_PREVIOUS',
];
/** Said only when there is nothing better: the way from the last stop is on show already. */
const NEAR: VisitReason[] = ['SAME_AREA', 'NEAR_PREVIOUS'];
/** At most two reasons for a visit, and none that another one already covers. */
export function reasonsOf(explanation: VisitExplanation | null | undefined): VisitReason[] {
  const known = (explanation?.reasons ?? []).filter((reason) => WHY.includes(reason));
  const telling = known.filter(
    (reason) => !NEAR.includes(reason) && (reason !== 'BEST_TIME' || !known.includes('MEAL_TIME')),
  );
  return telling.length ? telling.slice(0, 2) : known.slice(0, 1);
}
