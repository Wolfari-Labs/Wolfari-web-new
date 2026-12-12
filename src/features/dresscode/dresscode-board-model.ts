import type { DresscodeCopy } from './dresscode-copy';
import {
  combinedOptions,
  hasCombinedOptions,
  outfitDisplayName,
  ruleName,
} from './dresscode-model';
import { normalizeLegacyDresscodes, type LegacyDresscode } from './legacy-dresscodes';
import type {
  Activity,
  Attribute,
  ColorRule,
  Decision,
  Option,
  Proposal,
  Rule,
  Scope,
  Workflow,
} from './dresscode-types';

export interface BoardItem extends Scope {
  key: string;
  title: string;
  status: Proposal['status'] | 'SAVED';
  proposal?: Proposal;
  legacy?: LegacyDresscode;
  decision?: Decision;
  garment?: Option;
  color?: ColorRule;
}

export type BoardSort = 'TIME' | 'SCOPE' | 'STATUS';
export type BoardDirection = 'ASC' | 'DESC';
export interface BoardFilters {
  status: string;
  scope: string;
  date: string;
  search: string;
}
export interface DresscodeTimeline {
  trip: BoardItem[];
  days: { date: string; items: BoardItem[]; activities: Activity[] }[];
  unassigned: BoardItem[];
}

const scopeOrder: Record<Scope['scope_type'], number> = {
  TRIP: 0,
  DAY: 1,
  SESSION: 2,
  ACTIVITY: 3,
};
const statusOrder: Record<BoardItem['status'], number> = {
  CONFIRMED: 0,
  SAVED: 0,
  VOTING: 1,
  CLOSED: 2,
  DRAFT: 3,
  CANCELLED: 4,
};
// These are ordering boundaries, never generated itinerary or outfit-change times.
const sessionOrder: Record<NonNullable<Scope['session']>, number> = {
  MORNING: 0,
  AFTERNOON: 12,
  EVENING: 18,
};

function calendarDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    ? value
    : null;
}

function activityHour(activity: Activity | undefined): number | null {
  const hour = activity?.local_hour;
  return typeof hour === 'number' && Number.isFinite(hour) && hour >= 0 && hour < 24 ? hour : null;
}

function activityStart(activity: Activity | undefined): number | null {
  const value = activity?.starts_at;
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ||
    !calendarDate(value.slice(0, 10))
  )
    return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function compareText(first: string, second: string): number {
  return first < second ? -1 : first > second ? 1 : 0;
}

function compareActivities(
  first: Activity | undefined,
  second: Activity | undefined,
  direction: BoardDirection = 'ASC',
): number {
  const sign = direction === 'ASC' ? 1 : -1;
  const firstHour = activityHour(first);
  const secondHour = activityHour(second);
  if (firstHour === null || secondHour === null) {
    if (firstHour !== secondHour) return firstHour === null ? 1 : -1;
  } else if (firstHour !== secondHour) return (firstHour - secondHour) * sign;
  const firstStart = activityStart(first);
  const secondStart = activityStart(second);
  // Precision is a separate sort key, so mixed records cannot form comparator cycles.
  if ((firstStart === null) !== (secondStart === null)) return firstStart === null ? 1 : -1;
  if (firstStart !== null && secondStart !== null && firstStart !== secondStart)
    return (firstStart - secondStart) * sign;
  return compareText(first?.id ?? '', second?.id ?? '');
}

function sameRule(first: Rule, second: Rule): boolean {
  if (first.mode !== second.mode) return false;
  if (first.mode === 'FIXED')
    return (
      second.mode === 'FIXED' &&
      first.primary_color.hex === second.primary_color.hex &&
      first.primary_color.name_vi === second.primary_color.name_vi
    );
  if (first.mode === 'REQUIRED' || first.mode === 'RECOMMENDED') {
    const variants = first.accepted_variants ?? [];
    return (
      (second.mode === 'REQUIRED' || second.mode === 'RECOMMENDED') &&
      first.name === second.name &&
      variants.length === (second.accepted_variants ?? []).length &&
      variants.every((variant, index) => variant === (second.accepted_variants ?? [])[index])
    );
  }
  return true;
}

/** Resolve a selected reference without guessing between repeated or mismatched options. */
export function resolveDresscodeOption(
  proposal: Proposal,
  attribute: Attribute,
  decision: Decision | undefined,
): Option | undefined {
  if (
    decision &&
    (decision.proposal_id !== proposal.id || decision.scope_key !== proposal.scope_key)
  )
    return undefined;
  if (hasCombinedOptions(proposal.questions)) {
    const pairs = combinedOptions(proposal.questions);
    const selectedColor = decision?.values.COLOR;
    const selectedGarment = decision?.values.GARMENT;
    const matches = decision
      ? pairs.filter(
          (pair) =>
            selectedColor &&
            selectedGarment &&
            sameRule(pair.color.value, selectedColor) &&
            sameRule(pair.garment.value, selectedGarment),
        )
      : pairs;
    const pair = matches.length === 1 ? matches[0] : undefined;
    return attribute === 'COLOR' ? pair?.color : pair?.garment;
  }
  const options = proposal.questions.find((question) => question.attribute === attribute)?.options;
  if (!options) return undefined;
  const rule = decision?.values[attribute];
  if (rule) {
    const matches = options.filter((option) => sameRule(option.value, rule));
    // Identical values with different photos cannot identify one authoritative photo.
    return matches.length === 1 ? matches[0] : undefined;
  }
  return !decision && options.length === 1 ? options[0] : undefined;
}

/**
 * One row per current record; inherited effective rules never create additional rows.
 * Superseded confirmed proposals stay in stored history rather than appearing as current cards.
 */
export function buildDresscodeBoardItems(state: Workflow): BoardItem[] {
  const activities = new Map(state.activities.map((activity) => [activity.id, activity]));
  const activeDecisions = state.decisions.filter((decision) => decision.active);
  const confirmedProposals = new Map(
    state.proposals
      .filter((proposal) => proposal.status === 'CONFIRMED')
      .map((proposal) => [proposal.id, proposal]),
  );
  const activeConfirmedScopes = new Set(
    activeDecisions
      .filter(
        (decision) =>
          confirmedProposals.get(decision.proposal_id)?.scope_key === decision.scope_key,
      )
      .map((decision) => decision.scope_key),
  );
  const currentProposals = state.proposals.filter((proposal) => {
    if (proposal.status !== 'CONFIRMED') return true;
    const matches = (decision: Decision) =>
      decision.proposal_id === proposal.id && decision.scope_key === proposal.scope_key;
    if (activeDecisions.some(matches)) return true;
    const inactive = state.decisions.some((decision) => !decision.active && matches(decision));
    return !inactive && !activeConfirmedScopes.has(proposal.scope_key);
  });
  const items: BoardItem[] = currentProposals.map((proposal) => {
    const activity =
      proposal.scope_type === 'ACTIVITY' ? activities.get(proposal.target_id ?? '') : undefined;
    const decision = activeDecisions
      .filter(
        (candidate) =>
          candidate.proposal_id === proposal.id && candidate.scope_key === proposal.scope_key,
      )
      .sort(
        (first, second) =>
          second.scope_version - first.scope_version || compareText(first.id, second.id),
      )[0];
    const garment = resolveDresscodeOption(proposal, 'GARMENT', decision);
    const color = resolveDresscodeOption(proposal, 'COLOR', decision)?.value;
    return {
      key: `proposal:${proposal.id}`,
      title: proposal.title,
      scope_type: proposal.scope_type,
      target_id: proposal.target_id ?? null,
      plan_date: calendarDate(
        proposal.scope_type === 'ACTIVITY' ? activity?.plan_date : proposal.plan_date,
      ),
      session: proposal.scope_type === 'ACTIVITY' ? (activity?.session ?? null) : proposal.session,
      selection_mode: proposal.selection_mode,
      activity_ids: proposal.activity_ids,
      status: proposal.status,
      proposal,
      decision,
      garment: garment?.value.mode === 'FIXED' ? undefined : garment,
      color:
        color && ['FIXED', 'FREE', 'INHERIT'].includes(color.mode)
          ? (color as ColorRule)
          : undefined,
    };
  });
  for (const legacy of normalizeLegacyDresscodes(state.legacy)) {
    const activity =
      legacy.scope_type === 'ACTIVITY' ? activities.get(legacy.target_id ?? '') : undefined;
    items.push({
      key: `saved:${legacy.id}`,
      title: legacy.title,
      scope_type: legacy.scope_type,
      target_id: legacy.target_id,
      plan_date: calendarDate(
        legacy.scope_type === 'ACTIVITY' ? activity?.plan_date : legacy.plan_date,
      ),
      session: legacy.scope_type === 'ACTIVITY' ? (activity?.session ?? null) : legacy.session,
      selection_mode: 'ALL',
      activity_ids: [],
      status: 'SAVED',
      legacy,
    });
  }
  return items;
}

/** Preserve the existing filters, including saved records under Confirmed and trip-wide dates. */
export function filterDresscodeBoardItems(
  items: readonly BoardItem[],
  state: Workflow,
  filters: BoardFilters,
  copy: DresscodeCopy,
): BoardItem[] {
  const activities = new Map(state.activities.map((activity) => [activity.id, activity]));
  const search = filters.search.toLocaleLowerCase();
  return items.filter((item) => {
    if (
      filters.status !== 'ALL' &&
      item.status !== filters.status &&
      !(item.status === 'SAVED' && filters.status === 'CONFIRMED')
    )
      return false;
    if (filters.scope !== 'ALL' && item.scope_type !== filters.scope) return false;
    const original = item.proposal ?? item.legacy;
    const activity =
      item.scope_type === 'ACTIVITY' ? activities.get(item.target_id ?? '') : undefined;
    if (
      filters.date !== 'ALL' &&
      item.scope_type !== 'TRIP' &&
      item.plan_date !== filters.date &&
      original?.plan_date !== filters.date &&
      activity?.plan_date !== filters.date
    )
      return false;
    const scopeLabel =
      item.scope_type === 'ACTIVITY'
        ? (activity?.title ?? copy.activity)
        : [
            copy.scopes[item.scope_type],
            original?.plan_date ?? item.plan_date,
            item.session ? copy.sessions[item.session] : null,
          ]
            .filter(Boolean)
            .join(' · ');
    const options = item.proposal?.questions.flatMap((question) => question.options) ?? [];
    const text = [
      item.title,
      scopeLabel,
      item.legacy?.description,
      item.legacy?.public_description,
      ...options.flatMap((option) => [
        option.label,
        outfitDisplayName(option.label),
        'name' in option.value ? option.value.name : '',
        ruleName(option.value),
      ]),
      ruleName(item.decision?.values.GARMENT),
      ruleName(item.decision?.values.COLOR),
    ]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase();
    return text.includes(search);
  });
}

function compareChronology(
  first: BoardItem,
  second: BoardItem,
  activities: Map<string, Activity>,
  direction: BoardDirection = 'ASC',
): number {
  const sign = direction === 'ASC' ? 1 : -1;
  const firstDate = calendarDate(first.plan_date);
  const secondDate = calendarDate(second.plan_date);
  if (first.scope_type === 'TRIP' || second.scope_type === 'TRIP') {
    if (first.scope_type !== 'TRIP' && !firstDate) return 1;
    if (second.scope_type !== 'TRIP' && !secondDate) return -1;
    return ((first.scope_type === 'TRIP' ? 0 : 1) - (second.scope_type === 'TRIP' ? 0 : 1)) * sign;
  }
  if (!firstDate || !secondDate) {
    if (firstDate !== secondDate) return firstDate ? -1 : 1;
  } else if (firstDate !== secondDate) return compareText(firstDate, secondDate) * sign;
  if (first.scope_type === 'DAY' || second.scope_type === 'DAY')
    return ((first.scope_type === 'DAY' ? 0 : 1) - (second.scope_type === 'DAY' ? 0 : 1)) * sign;
  if (first.scope_type === 'ACTIVITY' && second.scope_type === 'ACTIVITY')
    return compareActivities(
      activities.get(first.target_id ?? ''),
      activities.get(second.target_id ?? ''),
      direction,
    );
  const hour = (item: BoardItem) =>
    item.scope_type === 'SESSION'
      ? item.session
        ? sessionOrder[item.session]
        : null
      : activityHour(activities.get(item.target_id ?? ''));
  const firstHour = hour(first);
  const secondHour = hour(second);
  if (firstHour === null || secondHour === null) {
    if (firstHour !== secondHour) return firstHour === null ? 1 : -1;
  } else if (firstHour !== secondHour) return (firstHour - secondHour) * sign;
  return 0;
}

/** Returns a new array; unknown dates/times stay last and keys make ties deterministic. */
export function sortDresscodeBoardItems(
  items: readonly BoardItem[],
  state: Workflow,
  sort: BoardSort,
  direction: BoardDirection,
): BoardItem[] {
  const activities = new Map(state.activities.map((activity) => [activity.id, activity]));
  const sign = direction === 'ASC' ? 1 : -1;
  return [...items].sort((first, second) => {
    const scope = scopeOrder[first.scope_type] - scopeOrder[second.scope_type];
    const status = statusOrder[first.status] - statusOrder[second.status];
    const primary =
      sort === 'SCOPE'
        ? scope * sign
        : sort === 'STATUS'
          ? status * sign
          : compareChronology(first, second, activities, direction);
    return (
      primary ||
      (sort === 'TIME' ? 0 : compareChronology(first, second, activities)) ||
      scope ||
      status ||
      compareText(first.key, second.key)
    );
  });
}

/** Group each record once at its own scope and keep unresolved records visible separately. */
export function buildDresscodeTimeline(
  items: readonly BoardItem[],
  state: Workflow,
  dates: readonly string[],
): DresscodeTimeline {
  const activities = new Map(state.activities.map((activity) => [activity.id, activity]));
  const byDate = new Map<string, DresscodeTimeline['days'][number]>();
  function day(date: string) {
    let group = byDate.get(date);
    if (!group) {
      group = { date, items: [], activities: [] };
      byDate.set(date, group);
    }
    return group;
  }
  for (const date of dates) {
    const valid = calendarDate(date);
    if (valid) day(valid);
  }
  for (const activity of state.activities) {
    const date = calendarDate(activity.plan_date);
    if (date) day(date).activities.push(activity);
  }
  const trip: BoardItem[] = [];
  const unassigned: BoardItem[] = [];
  for (const item of items) {
    if (item.scope_type === 'TRIP') {
      trip.push(item);
      continue;
    }
    const activity =
      item.scope_type === 'ACTIVITY' ? activities.get(item.target_id ?? '') : undefined;
    const date = calendarDate(
      item.scope_type === 'ACTIVITY' ? activity?.plan_date : item.plan_date,
    );
    if (
      !date ||
      (item.scope_type === 'ACTIVITY' && !activity) ||
      (item.scope_type === 'SESSION' && !item.session)
    )
      unassigned.push(item);
    else day(date).items.push(item);
  }
  const days = [...byDate.values()].sort((first, second) => compareText(first.date, second.date));
  for (const group of days)
    group.activities.sort((first, second) => compareActivities(first, second));
  return { trip, days, unassigned };
}
