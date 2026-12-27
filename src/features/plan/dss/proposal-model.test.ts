import { describe, expect, it } from 'vitest';
import { en } from '@/locales/en';
import { vi as vietnamese } from '@/locales/vi';
import { buildStops } from '../itinerary-model';
import {
  activity,
  at,
  DATES,
  day,
  location,
  move,
  planOf,
  proposal,
  uuid,
  visit,
  ZONE,
} from './planner.fixtures';
import type { Proposal, VisitReason } from './planner-types';
import { benefitsOf, leftOut, plannedDays, routeOf } from './proposal-model';
import { cautionOf, leftOutReason, reasonsOf } from './reasons';
import { regionOf } from './regions';

const places = [location(1, 'Cầu Rồng'), location(2, 'Chùa Linh Ứng'), location(3, 'Chợ Hàn')];
const lunchId = uuid(10);
const plan = planOf(places, [
  activity(10, 'Ăn trưa', {
    starts_at: at('12:00'),
    ends_at: at('13:00'),
    selected_location_id: uuid(3),
  }),
]);
const stops = buildStops(plan, ZONE);
const daysOf = (value: Proposal) => plannedDays(value, plan, stops, ZONE);

describe('a suggested day', () => {
  it('puts visits, breaks and what stays in one line, with the free time between them', () => {
    const [first] = daysOf(
      proposal([
        day(
          [
            visit(21, uuid(1), '20:30', '21:30', { travel_from_previous: { minutes: 10, km: 4 } }),
            visit(22, uuid(2), '08:00', '09:00'),
          ],
          {
            scope_of_check: { requested_ids: [], context_ids: [lunchId] },
            breaks: [{ kind: 'DINNER', starts_at: at('18:00'), ends_at: at('19:00') }],
          },
        ),
      ]),
    );
    expect(first?.rows.map((row) => (row.kind === 'visit' ? row.title : row.meal))).toEqual([
      'Chùa Linh Ứng',
      'Ăn trưa',
      'DINNER',
      'Cầu Rồng',
    ]);
    // 19:00 to 20:30, less the ten minutes on the road.
    expect(first?.visits.at(-1)).toMatchObject({ spare: 80, travel: { minutes: 10, km: 4 } });
    expect(first?.visits[1]?.reasons).toEqual(['FIXED']);
  });

  it('shows the plan as it is for a day that would not be saved', () => {
    const value = proposal([day([move(lunchId, '15:00', '16:00')])], {}, { apply_groups: [] });
    const [first] = daysOf(value);
    expect(first).toMatchObject({ changes: false, travelMinutes: 0 });
    expect(first?.visits).toMatchObject([{ title: 'Ăn trưa', start: at('12:00'), reasons: [] }]);
  });

  it('names a doubt once for all the places it is about, and keeps routine ones to itself', () => {
    const note = (reason: string, ...ids: number[]) => ({
      reason,
      occurrence_ids: ids.map(uuid),
      evidence_ids: [],
    });
    const [first] = daysOf(
      proposal([
        day([visit(21, uuid(1), '08:00', '09:00'), visit(22, uuid(2), '10:00', '11:00')], {
          unchecked_constraints: [
            note('OPENING_HOURS_UNVERIFIED', 21),
            note('STALE_OPENING_HOURS', 22),
            note('ENTRANCE_UNVERIFIED', 21),
          ],
          warnings: [note('INSUFFICIENT_TRAVEL_TIME', 21, 22)],
        }),
      ]),
    );
    expect(first?.cautions).toEqual([
      { kind: 'tight', names: ['Cầu Rồng', 'Chùa Linh Ứng'] },
      { kind: 'hours', names: ['Cầu Rồng', 'Chùa Linh Ứng'] },
    ]);
  });
});

describe('what the plan is worth', () => {
  const before = { travel_minutes: 95, overlaps: 1, tight_transfers: 2, closed_visits: 1 };
  const suggested = [
    day([visit(21, uuid(1), '08:00', '09:00')], {
      breaks: [{ kind: 'LUNCH', starts_at: at('11:30'), ends_at: at('12:30') }],
    }),
    day([visit(22, uuid(2), '11:30', '12:30', { reasons: ['MEAL_TIME'] }, DATES[1])], {}, DATES[1]),
    day([visit(23, uuid(3), '18:00', '19:00', { reasons: ['MEAL_TIME'] }, DATES[2])], {}, DATES[2]),
  ];

  it('counts only what gets better, and a lunch only at noon', () => {
    const value = proposal(suggested, { before, after: { travel_minutes: 50, closed_visits: 2 } });
    expect(benefitsOf(value, daysOf(value), ZONE)).toEqual({
      travel: 45,
      clashes: 3,
      closed: 0,
      lunches: 2,
    });
  });

  it('claims no shorter drive when the two sides do not visit the same places', () => {
    const value = proposal(suggested, { before, comparable: false });
    expect(benefitsOf(value, daysOf(value), ZONE)).toMatchObject({
      travel: 0,
      clashes: 3,
      closed: 1,
    });
  });
});

describe('the map', () => {
  const value = proposal([
    day([visit(21, uuid(3), '08:00', '09:00'), visit(22, uuid(1), '10:00', '11:00')]),
  ]);
  const route = (side: 'before' | 'after', from = value) =>
    routeOf(daysOf(from)[0]!, side, from, plan, ZONE).map((item) => item.selected_location_id);

  it('compares with the order the places were saved in, or with the day as it is', () => {
    expect(route('after')).toEqual([uuid(3), uuid(1)]);
    expect(route('before')).toEqual([uuid(1), uuid(3)]);
    const current = { ...value, summary: { ...value.summary, baseline: 'CURRENT_PLAN' as const } };
    expect(route('before', current)).toEqual([uuid(3)]);
  });
});

describe('places without a time', () => {
  it('lists each once, whoever left it out, with what one tap can fix first', () => {
    const value = proposal(
      [
        day([
          {
            candidate_visit_id: uuid(21),
            occurrence_key: 'auto:1',
            selected_location_id: uuid(1),
            status: 'UNPLACED',
            reason: 'DAYS_FULL',
          },
          { activity_id: lunchId, status: 'UNPLACED', reason: 'CONFLICTS_WITH_PLAN' },
        ]),
      ],
      {
        unassigned: [
          { selected_location_id: uuid(2), reason: 'TOO_FAR' },
          { selected_location_id: uuid(1), reason: 'DAYS_FULL' },
          { selected_location_id: uuid(99), reason: 'DAYS_FULL' },
        ],
      },
    );
    expect(leftOut(value, plan, stops).map(({ title, reason }) => [title, reason])).toEqual([
      ['Cầu Rồng', 'DAYS_FULL'],
      ['Chùa Linh Ứng', 'TOO_FAR'],
      ['Ăn trưa', 'CONFLICTS_WITH_PLAN'],
    ]);
  });
});

describe('reasons in plain words', () => {
  /** Every code of the planner and the engine that can reach a traveller. */
  const LEFT_OUT =
    'DAYS_FULL CLOSED_ON_THESE_DAYS OUT_OF_SEASON NO_ROAD_ACCESS OUTSIDE_SUPPORTED_REGION TOO_FAR NEEDS_LOCATION CONFLICTS_WITH_PLAN ADMIN_SCOPE_UNVERIFIED SUSPECT_COORDINATE MISSING_COORDINATE MISSING_COORDINATES NEEDS_DURATION NOT_SELECTED_WITHIN_SEARCH_BUDGET NO_FEASIBLE_INSERTION_FOUND NO_AVAILABLE_WINDOW CLOSED_FOR_DATE NO_OPEN_INTERVAL_LONG_ENOUGH LAST_ADMISSION_PASSED FIXED_INTERVAL_CONFLICT ORDER_TIME_MISMATCH INSUFFICIENT_TRAVEL_TIME END_ANCHOR_UNREACHABLE UNTIMED_CONTEXT_BARRIER ROUTE_UNAVAILABLE SNAP_TOO_FAR PROVIDER_NOT_CONFIGURED PROVIDER_RESPONSE_INVALID PROVIDER_UNAVAILABLE DEADLINE_EXCEEDED CANCELLED'.split(
      ' ',
    );
  const NOTES =
    'OPENING_HOURS_UNVERIFIED STALE_OPENING_HOURS LAST_ADMISSION_UNVERIFIED OUTSIDE_ESTIMATED_HOURS OUTSIDE_MEAL_TIME STALE_ROUTE_EVIDENCE MOCK_ROUTE_EVIDENCE START_ANCHOR_UNCHECKED END_ANCHOR_UNCHECKED'.split(
      ' ',
    );

  it('has its own words for every known code, in both languages', () => {
    for (const code of LEFT_OUT) {
      const [text] = leftOutReason(code);
      expect(text, code).not.toBe('other');
      expect(vietnamese.planner.leftOut[text], code).toBeTruthy();
      expect(en.planner.leftOut[text], code).toBeTruthy();
    }
    for (const code of NOTES) {
      const kind = cautionOf(code);
      expect(kind, code).not.toBe('other');
      expect(kind && vietnamese.planner.caution[kind], code).toBeTruthy();
    }
  });

  it('answers a code nobody has seen yet with a neutral sentence', () => {
    expect(leftOutReason('SOMETHING_NEW')).toEqual(['other', 'schedule']);
    expect(leftOutReason('constructor')).toEqual(['other', 'schedule']);
    expect(cautionOf('RESULTING_PLAN_SOMETHING_NEW')).toBe('other');
  });

  it('gives at most two reasons for a visit, the telling ones first', () => {
    const shown = (...reasons: string[]) =>
      reasonsOf({ reasons: reasons as VisitReason[], travel_from_previous: null, open: null });
    expect(shown('OPENS_LATE', 'BEST_TIME', 'WHOLE_DAY')).toEqual(['OPENS_LATE', 'BEST_TIME']);
    expect(shown('BEST_TIME', 'MEAL_TIME', 'NEAR_PREVIOUS')).toEqual(['MEAL_TIME']);
    expect(shown('BEST_TIME', 'SAME_AREA')).toEqual(['BEST_TIME']);
    expect(shown('SAME_AREA', 'NEAR_PREVIOUS')).toEqual(['SAME_AREA']);
    expect(shown('NEW', 'FIXED')).toEqual(['FIXED']);
    expect(reasonsOf(undefined)).toEqual([]);
  });

  it('never uses the words of the machine', () => {
    const texts = (value: unknown): string[] =>
      typeof value === 'string' ? [value] : Object.values(value ?? {}).flatMap(texts);
    for (const text of texts(vietnamese.planner))
      expect(text).not.toMatch(
        /nhóm áp dụng|mô phỏng|lượt|xác minh|phiên bản|DSS|Asia\/|[A-Z]{3,}_/i,
      );
  });
});

describe('where the trip goes', () => {
  it('follows the saved places, then the name of the trip, and never guesses', () => {
    expect(regionOf([{ latitude: 15.88, longitude: 108.33 }], 'Hà Nội')).toBe('48');
    expect(regionOf([], 'Đà Nẵng 3 ngày', null)).toBe('48');
    expect(regionOf([], 'HỘI AN cuối tuần')).toBe('48');
    expect(regionOf([], 'Sài Gòn ăn sập phố')).toBe('79');
    expect(regionOf([], 'Đi Huế')).toBe('46');
    expect(regionOf([{ latitude: 22.8, longitude: 104.98 }], 'Hà Giang')).toBeNull();
    expect(regionOf([], 'Họp lớp')).toBeNull();
  });
});
