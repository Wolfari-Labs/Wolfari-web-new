import { describe, expect, it } from 'vitest';
import {
  buildDresscodeBoardItems,
  buildDresscodeTimeline,
  filterDresscodeBoardItems,
  sortDresscodeBoardItems,
  type BoardFilters,
} from './dresscode-board-model';
import type { DresscodeCopy } from './dresscode-copy';
import type { Activity, Decision, Option, Proposal, Workflow } from './dresscode-types';

const copy = {
  activity: 'Hoạt động',
  scopes: { TRIP: 'Cả chuyến', DAY: 'Một ngày', SESSION: 'Một buổi', ACTIVITY: 'Hoạt động' },
  sessions: { MORNING: 'Buổi sáng', AFTERNOON: 'Buổi chiều', EVENING: 'Buổi tối' },
} as DresscodeCopy;
const filters: BoardFilters = { status: 'ALL', scope: 'ALL', date: 'ALL', search: '' };
const garment = (id: string, name: string): Option => ({
  id,
  label: name,
  value: { mode: 'REQUIRED', name, accepted_variants: [] },
});
const color = (id: string, name: string, hex: string): Option => ({
  id,
  label: name,
  value: { mode: 'FIXED', primary_color: { name_vi: name, hex } },
});
function proposal(id: string, extra: Partial<Proposal> = {}): Proposal {
  return {
    id,
    title: `Dresscode ${id}`,
    scope_type: 'TRIP',
    scope_key: 'TRIP',
    selection_mode: 'ALL',
    activity_ids: [],
    required_attributes: ['GARMENT', 'COLOR'],
    version: 1,
    status: 'DRAFT',
    questions: [],
    rounds: [],
    ready_results: {},
    ...extra,
  };
}
function activity(id: string, extra: Partial<Activity> = {}): Activity {
  return {
    id,
    title: `Điểm đến ${id}`,
    plan_date: '2026-12-10',
    local_hour: 9,
    manual_session: null,
    session: 'MORNING',
    session_source: 'AUTO',
    ...extra,
  };
}
function workflow(extra: Partial<Workflow> = {}): Workflow {
  return {
    schema_version: 2,
    trip_id: 'trip',
    plan_version: 7,
    export_revision: 7,
    permissions: { can_edit: true, can_confirm: true, can_vote: true },
    activities: [],
    proposals: [],
    decisions: [],
    effective_by_activity: {},
    legacy: [],
    ...extra,
  };
}
function decision(id: string, extra: Partial<Decision> = {}): Decision {
  return {
    id,
    proposal_id: 'confirmed',
    scope_key: 'TRIP',
    scope_version: 1,
    active: true,
    values: {},
    origins: {},
    ...extra,
  };
}

describe('Dresscode board records and chosen rules', () => {
  it.each(['DRAFT', 'VOTING', 'CLOSED'] as const)(
    'omits superseded confirmed cards while keeping the active rule and its %s replacement',
    (status) => {
      const old = proposal('old', { status: 'CONFIRMED' });
      const current = proposal('current', {
        status: 'CONFIRMED',
        base_decision_id: 'old-decision',
      });
      const pending = proposal('pending', {
        status,
        base_decision_id: 'current-decision',
      });
      const state = workflow({
        proposals: [old, current, pending],
        decisions: [
          decision('old-decision', { proposal_id: old.id, active: false }),
          decision('current-decision', { proposal_id: current.id, scope_version: 2 }),
        ],
      });
      const before = structuredClone(state);

      expect(buildDresscodeBoardItems(state).map((item) => item.key)).toEqual([
        'proposal:current',
        'proposal:pending',
      ]);
      expect(state).toEqual(before);
    },
  );

  it('uses a present active confirmed replacement when historical decisions are omitted', () => {
    const state = workflow({
      proposals: [
        proposal('old', { status: 'CONFIRMED' }),
        proposal('current', { status: 'CONFIRMED' }),
      ],
      decisions: [decision('current-decision', { proposal_id: 'current', scope_version: 2 })],
    });

    expect(buildDresscodeBoardItems(state).map((item) => item.key)).toEqual(['proposal:current']);
    expect(state.proposals.map((item) => item.id)).toEqual(['old', 'current']);
  });

  it('does not restore a confirmed record explicitly marked inactive when no replacement is available', () => {
    const state = workflow({
      proposals: [proposal('old', { status: 'CONFIRMED' })],
      decisions: [decision('old-decision', { proposal_id: 'old', active: false })],
    });

    expect(buildDresscodeBoardItems(state)).toEqual([]);
    expect(state.proposals[0]?.status).toBe('CONFIRMED');
    expect(state.decisions).toHaveLength(1);
  });

  it('preserves confirmed cards when decision metadata is missing, orphaned or for another scope', () => {
    const unknown = proposal('unknown', { status: 'CONFIRMED' });
    const pending = proposal('pending');
    const cases: Decision[][] = [
      [],
      [decision('orphan', { proposal_id: 'missing-proposal' })],
      [decision('pending-decision', { proposal_id: pending.id })],
      [
        decision('wrong-scope', {
          proposal_id: unknown.id,
          scope_key: 'DAY:2026-12-10',
          active: false,
        }),
      ],
    ];

    for (const decisions of cases) {
      expect(
        buildDresscodeBoardItems(workflow({ proposals: [unknown, pending], decisions })).map(
          (item) => item.key,
        ),
      ).toEqual(['proposal:unknown', 'proposal:pending']);
    }
  });

  it('keeps exact active decisions and independent scopes despite inactive history', () => {
    const state = workflow({
      proposals: [
        proposal('trip', { status: 'CONFIRMED' }),
        proposal('day', {
          status: 'CONFIRMED',
          scope_type: 'DAY',
          scope_key: 'DAY:2026-12-10',
          plan_date: '2026-12-10',
        }),
        proposal('activity', {
          status: 'CONFIRMED',
          scope_type: 'ACTIVITY',
          scope_key: 'ACTIVITY:visit',
          target_id: 'visit',
        }),
      ],
      decisions: [
        decision('old-trip', { proposal_id: 'trip', active: false }),
        decision('current-trip', { proposal_id: 'trip', scope_version: 2 }),
        decision('current-day', { proposal_id: 'day', scope_key: 'DAY:2026-12-10' }),
        decision('current-activity', { proposal_id: 'activity', scope_key: 'ACTIVITY:visit' }),
      ],
    });

    expect(buildDresscodeBoardItems(state).map((item) => item.key)).toEqual([
      'proposal:trip',
      'proposal:day',
      'proposal:activity',
    ]);
  });

  it.each(['GARMENT', 'COLOR'] as const)(
    'identifies the confirmed complete pair when multiple options share the same %s rule',
    (repeated) => {
      const firstGarment = {
        ...garment('garment-first', 'Linen'),
        combination_id: 'first',
        media_ids: ['first-photo'],
      };
      const secondGarment = {
        ...garment('garment-second', repeated === 'GARMENT' ? 'Linen' : 'Áo dài'),
        combination_id: 'second',
        media_ids: ['chosen-photo'],
      };
      const firstColor = { ...color('color-first', 'Kem', '#FAEBD7'), combination_id: 'first' };
      const secondColor = {
        ...color(
          'color-second',
          repeated === 'COLOR' ? 'Kem' : 'Tím',
          repeated === 'COLOR' ? '#FAEBD7' : '#6F4BA3',
        ),
        combination_id: 'second',
      };
      const state = workflow({
        proposals: [
          proposal('confirmed', {
            status: 'CONFIRMED',
            questions: [
              { attribute: 'COLOR', options: [firstColor, secondColor] },
              { attribute: 'GARMENT', options: [firstGarment, secondGarment] },
            ],
          }),
        ],
        decisions: [
          decision('official', {
            values: { COLOR: secondColor.value, GARMENT: secondGarment.value },
          }),
        ],
      });
      const [item] = buildDresscodeBoardItems(state);
      expect(item?.garment).toBe(secondGarment);
      expect(item?.garment?.media_ids).toEqual(['chosen-photo']);
      expect(item?.color).toBe(secondColor.value);
    },
  );

  it('never fabricates a chosen pair from mismatched, malformed or ambiguous paired options', () => {
    const firstGarment = { ...garment('garment-first', 'Linen'), combination_id: 'first' };
    const secondGarment = { ...garment('garment-second', 'Áo dài'), combination_id: 'second' };
    const firstColor = { ...color('color-first', 'Kem', '#FAEBD7'), combination_id: 'first' };
    const secondColor = { ...color('color-second', 'Tím', '#6F4BA3'), combination_id: 'second' };
    const state = workflow({
      proposals: [
        proposal('confirmed', {
          status: 'CONFIRMED',
          questions: [
            { attribute: 'COLOR', options: [firstColor, secondColor] },
            { attribute: 'GARMENT', options: [firstGarment, secondGarment] },
          ],
        }),
      ],
      decisions: [
        decision('official', {
          values: { COLOR: firstColor.value, GARMENT: secondGarment.value },
        }),
      ],
    });
    const expectUnchosen = () => {
      const [item] = buildDresscodeBoardItems(state);
      expect(item?.garment).toBeUndefined();
      expect(item?.color).toBeUndefined();
    };
    expectUnchosen();
    state.decisions[0]!.values = { COLOR: secondColor.value, GARMENT: secondGarment.value };
    secondGarment.combination_id = 'missing-color';
    expectUnchosen();
    secondGarment.combination_id = 'second';
    firstColor.value = structuredClone(secondColor.value);
    firstGarment.value = structuredClone(secondGarment.value);
    expectUnchosen();
    state.decisions = [];
    state.proposals[0]!.questions[0]!.options = [firstColor];
    state.proposals[0]!.questions[1]!.options = [secondGarment];
    expectUnchosen();
  });

  it('merges saved and typed records without expanding inherited rules or colliding IDs', () => {
    const state = workflow({
      activities: [activity('first'), activity('second', { plan_date: '2026-12-11' })],
      proposals: [
        proposal('same'),
        proposal('visit', {
          scope_type: 'ACTIVITY',
          target_id: 'second',
          plan_date: '2026-12-10',
        }),
      ],
      effective_by_activity: {
        first: { garment: { rule: { mode: 'REQUIRED', name: 'Linen' } } },
        second: { garment: { rule: { mode: 'REQUIRED', name: 'Linen' } } },
      },
      legacy: [
        { id: 'same', label: 'Đồ đã lưu', scope_type: 'TRIP' },
        { id: 'ignored', label: 'Đồ đã ẩn', scope_type: 'TRIP', active: false },
      ],
    });
    const items = buildDresscodeBoardItems(state);
    expect(items.map((item) => item.key)).toEqual([
      'proposal:same',
      'proposal:visit',
      'saved:same',
    ]);
    expect(items[1]).toMatchObject({
      plan_date: '2026-12-11',
      session: 'MORNING',
      target_id: 'second',
    });
    expect(items[2]).toMatchObject({
      status: 'SAVED',
      selection_mode: 'ALL',
      activity_ids: [],
    });
    expect(items.every((item) => !item.garment && !item.color && !item.decision)).toBe(true);
  });

  it('matches the active proposal decision to exact options instead of the first option', () => {
    const linen = garment('linen', 'Linen');
    const aodai = garment('aodai', 'Áo dài');
    const cream = color('cream', 'Kem', '#FAEBD7');
    const purple = color('purple', 'Tím', '#6F4BA3');
    const state = workflow({
      proposals: [
        proposal('confirmed', {
          status: 'CONFIRMED',
          questions: [
            { attribute: 'GARMENT', options: [linen, aodai] },
            { attribute: 'COLOR', options: [cream, purple] },
          ],
        }),
      ],
      decisions: [
        decision('inactive', { active: false, values: { GARMENT: linen.value } }),
        decision('wrong-proposal', {
          proposal_id: 'other',
          values: { GARMENT: linen.value, COLOR: cream.value },
        }),
        decision('wrong-scope', {
          scope_key: 'DAY:2026-12-10',
          values: { GARMENT: linen.value, COLOR: cream.value },
        }),
        decision('official', { values: { GARMENT: aodai.value, COLOR: purple.value } }),
      ],
    });
    const [item] = buildDresscodeBoardItems(state);
    expect(item?.decision?.id).toBe('official');
    expect(item?.garment).toBe(aodai);
    expect(item?.color).toBe(purple.value);
  });

  it('does not promote an open poll leader or another proposal’s decision into a chosen concept', () => {
    const first = garment('first', 'Linen');
    const second = garment('second', 'Áo dài');
    const state = workflow({
      proposals: [
        proposal('poll', {
          status: 'VOTING',
          questions: [{ attribute: 'GARMENT', options: [first, second] }],
          ready_results: {
            GARMENT: {
              counts: { first: 1, second: 5 },
              total_votes: 6,
              winning_option_ids: ['second'],
            },
          },
        }),
      ],
      decisions: [decision('old', { values: { GARMENT: first.value } })],
    });
    const [item] = buildDresscodeBoardItems(state);
    expect(item?.decision).toBeUndefined();
    expect(item?.garment).toBeUndefined();
    expect(item?.color).toBeUndefined();
    expect(item?.status).toBe('VOTING');
  });

  it('matches reordered rule properties but keeps mode and accepted variants meaningful', () => {
    const exact = {
      ...garment('exact', 'Áo dài'),
      value: { mode: 'REQUIRED' as const, name: 'Áo dài', accepted_variants: ['Áo dài cách tân'] },
    };
    const state = workflow({
      proposals: [
        proposal('confirmed', {
          questions: [
            {
              attribute: 'GARMENT',
              options: [
                {
                  ...exact,
                  id: 'other-mode',
                  value: { ...exact.value, mode: 'RECOMMENDED' },
                },
                {
                  ...exact,
                  id: 'other-variants',
                  value: { ...exact.value, accepted_variants: [] },
                },
                exact,
              ],
            },
          ],
        }),
      ],
      decisions: [
        decision('official', {
          values: {
            GARMENT: { name: 'Áo dài', accepted_variants: ['Áo dài cách tân'], mode: 'REQUIRED' },
          },
        }),
      ],
    });
    expect(buildDresscodeBoardItems(state)[0]?.garment).toBe(exact);
  });

  it('allows a single candidate while refusing ambiguous photos and mismatched active rules', () => {
    const outfit = garment('one', 'Linen');
    const purple = color('purple', 'Tím', '#6F4BA3');
    const items = buildDresscodeBoardItems(
      workflow({
        proposals: [
          proposal('draft', {
            questions: [
              { attribute: 'GARMENT', options: [outfit] },
              { attribute: 'COLOR', options: [purple] },
            ],
          }),
          proposal('confirmed', {
            status: 'CONFIRMED',
            questions: [
              {
                attribute: 'GARMENT',
                options: [outfit, { ...outfit, id: 'other-photo', media_ids: ['private'] }],
              },
              { attribute: 'COLOR', options: [purple] },
            ],
          }),
        ],
        decisions: [
          decision('official', {
            values: {
              GARMENT: outfit.value,
              COLOR: { mode: 'FIXED', primary_color: { name_vi: 'Khác tên', hex: '#6F4BA3' } },
            },
          }),
        ],
      }),
    );
    expect(items).toHaveLength(2);
    expect(items[0]?.garment).toBe(outfit);
    expect(items[0]?.color).toBe(purple.value);
    expect(items[0]?.decision).toBeUndefined();
    expect(items[1]?.garment).toBeUndefined();
    expect(items[1]?.color).toBeUndefined();
  });
});

describe('Dresscode board filters', () => {
  const state = workflow({
    activities: [activity('visit', { title: 'Đại Nội', plan_date: '2026-12-11' })],
    proposals: [
      proposal('trip', { status: 'CONFIRMED' }),
      proposal('visit', {
        scope_type: 'ACTIVITY',
        target_id: 'visit',
        plan_date: null,
        questions: [{ attribute: 'GARMENT', options: [garment('linen', 'Linen trắng–be')] }],
      }),
      proposal('session', {
        scope_type: 'SESSION',
        plan_date: '2026-12-10',
        session: 'MORNING',
      }),
    ],
    legacy: [
      {
        id: 'saved',
        label: 'Quy ước cũ',
        scope_type: 'DAY',
        plan_date: '2026-12-10',
        description: 'Mang áo khoác',
        public_description: 'Có thể thuê tại chỗ',
      },
    ],
  });
  const items = buildDresscodeBoardItems(state);
  const filter = (extra: Partial<BoardFilters>) =>
    filterDresscodeBoardItems(items, state, { ...filters, ...extra }, copy).map((item) => item.key);

  it('keeps legacy records under Confirmed and TRIP records under every date', () => {
    expect(filter({ status: 'CONFIRMED' })).toEqual(['proposal:trip', 'saved:saved']);
    expect(filter({ date: '2026-12-11' })).toEqual(['proposal:trip', 'proposal:visit']);
    expect(filter({ scope: 'ACTIVITY', date: '2026-12-11' })).toEqual(['proposal:visit']);
    expect(filter({ status: 'VOTING' })).toEqual([]);
  });

  it('searches activity, scope, legacy descriptions and normalized outfit names', () => {
    expect(filter({ search: 'đại nội' })).toEqual(['proposal:visit']);
    expect(filter({ search: 'BUỔI SÁNG' })).toEqual(['proposal:session']);
    expect(filter({ search: 'áo khoác' })).toEqual(['saved:saved']);
    expect(filter({ search: 'thuê tại chỗ' })).toEqual(['saved:saved']);
    expect(filter({ search: 'linen' })).toEqual(['proposal:visit']);
    expect(filter({ search: 'Cả chuyến' })).toEqual(['proposal:trip']);
  });
});

describe('Dresscode board ordering', () => {
  it('sorts all sources jointly by scope and keeps deterministic keys in equal scopes', () => {
    const state = workflow({
      activities: [activity('visit')],
      proposals: [
        proposal('activity', { scope_type: 'ACTIVITY', target_id: 'visit' }),
        proposal('session', {
          scope_type: 'SESSION',
          plan_date: '2026-12-10',
          session: 'MORNING',
        }),
        proposal('trip'),
      ],
      legacy: [{ id: 'day', label: 'Ngày đã lưu', scope_type: 'DAY', plan_date: '2026-12-10' }],
    });
    const items = buildDresscodeBoardItems(state);
    const keys = (direction: 'ASC' | 'DESC') =>
      sortDresscodeBoardItems(items, state, 'SCOPE', direction).map((item) => item.key);
    expect(keys('ASC')).toEqual([
      'proposal:trip',
      'saved:day',
      'proposal:session',
      'proposal:activity',
    ]);
    expect(keys('DESC')).toEqual([
      'proposal:activity',
      'proposal:session',
      'saved:day',
      'proposal:trip',
    ]);
    expect(items.map((item) => item.key)).toEqual([
      'proposal:activity',
      'proposal:session',
      'proposal:trip',
      'saved:day',
    ]);
  });

  it('puts confirmed and saved before voting, closed, draft and cancelled', () => {
    const state = workflow({
      proposals: (
        ['CANCELLED', 'DRAFT', 'CLOSED', 'VOTING', 'CONFIRMED'] as Proposal['status'][]
      ).map((status) => proposal(status.toLowerCase(), { status })),
      legacy: [{ id: 'saved', label: 'Đã lưu', scope_type: 'TRIP' }],
    });
    const items = buildDresscodeBoardItems(state);
    expect(
      sortDresscodeBoardItems(items, state, 'STATUS', 'ASC').map((item) => item.status),
    ).toEqual(['CONFIRMED', 'SAVED', 'VOTING', 'CLOSED', 'DRAFT', 'CANCELLED']);
    expect(
      sortDresscodeBoardItems([...items].reverse(), state, 'STATUS', 'ASC').map((item) => item.key),
    ).toEqual(sortDresscodeBoardItems(items, state, 'STATUS', 'ASC').map((item) => item.key));
    expect(
      sortDresscodeBoardItems(items, state, 'STATUS', 'DESC').map((item) => item.status),
    ).toEqual(['CANCELLED', 'DRAFT', 'CLOSED', 'VOTING', 'CONFIRMED', 'SAVED']);
  });

  it('orders occurrences by date, real local hour, then occurrence ID, with unknowns last', () => {
    const activities = [
      activity('z', { local_hour: 10, session: 'MORNING' }),
      activity('a', { local_hour: 10, session: 'EVENING', manual_session: 'EVENING' }),
      activity('early', { local_hour: 8 }),
      activity('unknown-hour', { local_hour: null }),
      activity('unknown-date', { plan_date: null }),
      activity('next', { plan_date: '2026-12-11', local_hour: 1 }),
    ];
    const state = workflow({
      activities,
      proposals: activities.map((entry) =>
        proposal(entry.id, { scope_type: 'ACTIVITY', target_id: entry.id }),
      ),
    });
    const items = buildDresscodeBoardItems(state);
    expect(
      sortDresscodeBoardItems(items, state, 'TIME', 'ASC').map((item) => item.target_id),
    ).toEqual(['early', 'a', 'z', 'unknown-hour', 'next', 'unknown-date']);
    expect(
      sortDresscodeBoardItems(items, state, 'TIME', 'DESC').map((item) => item.target_id),
    ).toEqual(['next', 'a', 'z', 'early', 'unknown-hour', 'unknown-date']);
  });

  it('keeps missing dates last when reversing time, including after the trip-wide anchor', () => {
    const state = workflow({
      proposals: [
        proposal('unknown', { scope_type: 'DAY', plan_date: null }),
        proposal('trip'),
        proposal('known', { scope_type: 'DAY', plan_date: '2026-12-10' }),
      ],
    });
    const items = buildDresscodeBoardItems(state);
    expect(sortDresscodeBoardItems(items, state, 'TIME', 'ASC').map((item) => item.key)).toEqual([
      'proposal:trip',
      'proposal:known',
      'proposal:unknown',
    ]);
    expect(sortDresscodeBoardItems(items, state, 'TIME', 'DESC').map((item) => item.key)).toEqual([
      'proposal:known',
      'proposal:trip',
      'proposal:unknown',
    ]);
  });

  it('uses exact timestamp minutes and offsets before IDs in both list and timeline ordering', () => {
    const activities = [
      activity('a-later', { starts_at: '2026-12-10T09:50:00+07:00' }),
      activity('b-earlier', { starts_at: '2026-12-10T02:10:00Z' }),
      activity('c-middle', { starts_at: '2026-12-10T09:30:00+07:00' }),
      activity('fallback-early', { local_hour: 8, starts_at: 'not-a-time' }),
      activity('unknown', { local_hour: null, starts_at: null }),
    ];
    const state = workflow({
      activities,
      proposals: activities.map((entry) =>
        proposal(entry.id, { scope_type: 'ACTIVITY', target_id: entry.id }),
      ),
    });
    const items = buildDresscodeBoardItems(state);
    const expected = ['fallback-early', 'b-earlier', 'c-middle', 'a-later', 'unknown'];
    expect(
      sortDresscodeBoardItems(items, state, 'TIME', 'ASC').map((item) => item.target_id),
    ).toEqual(expected);
    expect(
      buildDresscodeTimeline(items, state, []).days[0]?.activities.map((entry) => entry.id),
    ).toEqual(expected);
    expect(
      sortDresscodeBoardItems(items, state, 'TIME', 'DESC').map((item) => item.target_id),
    ).toEqual(['a-later', 'c-middle', 'b-earlier', 'fallback-early', 'unknown']);
  });

  it('does not derive exact minutes from naive timestamps and keeps equal instants stable', () => {
    const state = workflow({
      activities: [
        activity('z', { starts_at: '2026-12-10T09:30:00+07:00' }),
        activity('a', { starts_at: '2026-12-10T02:30:00Z' }),
        activity('early', { local_hour: 8, starts_at: '2026-12-10T23:59:00' }),
      ],
    });
    expect(
      buildDresscodeTimeline([], state, []).days[0]?.activities.map((entry) => entry.id),
    ).toEqual(['early', 'a', 'z']);
  });

  it.each(['ASC', 'DESC'] as const)(
    'keeps mixed timestamp/hour records in a total %s order for every input permutation',
    (direction) => {
      for (const local_hour of [9, null]) {
        const later = activity('a', {
          local_hour,
          starts_at: '2026-12-10T09:50:00+07:00',
        });
        const hourOnly = activity('b', { local_hour, starts_at: null });
        const earlier = activity('c', {
          local_hour,
          starts_at: '2026-12-10T09:10:00+07:00',
        });
        const permutations = [
          [later, hourOnly, earlier],
          [later, earlier, hourOnly],
          [hourOnly, later, earlier],
          [hourOnly, earlier, later],
          [earlier, later, hourOnly],
          [earlier, hourOnly, later],
        ];
        for (const activities of permutations) {
          const state = workflow({
            activities,
            proposals: activities.map((entry) =>
              proposal(entry.id, { scope_type: 'ACTIVITY', target_id: entry.id }),
            ),
          });
          const items = buildDresscodeBoardItems(state);
          expect(
            sortDresscodeBoardItems(items, state, 'TIME', direction).map((item) => item.target_id),
          ).toEqual(direction === 'ASC' ? ['c', 'a', 'b'] : ['a', 'c', 'b']);
          expect(
            buildDresscodeTimeline(items, state, []).days[0]?.activities.map((entry) => entry.id),
          ).toEqual(['c', 'a', 'b']);
        }
      }
    },
  );
});

describe('Dresscode timeline grouping', () => {
  it('places each record once at its own scope and keeps dates outside the supplied range', () => {
    const sameConcept = garment('linen', 'Linen');
    const state = workflow({
      activities: [
        activity('first', { title: 'Cùng địa điểm', local_hour: 10 }),
        activity('second', { title: 'Cùng địa điểm', local_hour: 15 }),
        activity('outside', { plan_date: '2026-12-12', local_hour: 8 }),
      ],
      proposals: [
        proposal('trip'),
        proposal('day', {
          scope_type: 'DAY',
          plan_date: '2026-12-10',
          selection_mode: 'SELECTED',
          activity_ids: ['first', 'second'],
        }),
        proposal('session', {
          scope_type: 'SESSION',
          plan_date: '2026-12-10',
          session: 'MORNING',
        }),
        ...['first', 'second', 'outside'].map((id) =>
          proposal(id, {
            scope_type: 'ACTIVITY',
            target_id: id,
            questions: [{ attribute: 'GARMENT', options: [sameConcept] }],
          }),
        ),
      ],
      effective_by_activity: {
        first: { garment: { rule: sameConcept.value } },
        second: { garment: { rule: sameConcept.value } },
      },
      legacy: [
        {
          id: 'outside-day',
          label: 'Ngày ngoài danh sách',
          scope_type: 'DAY',
          plan_date: '2026-12-13',
        },
      ],
    });
    const before = structuredClone(state);
    const items = buildDresscodeBoardItems(state);
    const timeline = buildDresscodeTimeline(items, state, ['2026-12-10', '2026-12-11']);
    expect(timeline.trip.map((item) => item.key)).toEqual(['proposal:trip']);
    expect(timeline.days.map((day) => day.date)).toEqual([
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
    expect(timeline.days[0]?.items.map((item) => item.key)).toEqual([
      'proposal:day',
      'proposal:session',
      'proposal:first',
      'proposal:second',
    ]);
    expect(timeline.days[0]?.activities.map((entry) => entry.id)).toEqual(['first', 'second']);
    expect(timeline.days[1]).toMatchObject({ items: [], activities: [] });
    const placed = [
      ...timeline.trip,
      ...timeline.days.flatMap((day) => day.items),
      ...timeline.unassigned,
    ];
    expect(placed).toHaveLength(items.length);
    expect(new Set(placed.map((item) => item.key)).size).toBe(items.length);
    expect(state).toEqual(before);
  });

  it('keeps missing/deleted targets, unknown dates and unassigned sessions visible separately', () => {
    const state = workflow({
      activities: [
        activity('no-date', { plan_date: null }),
        activity('invalid-date', { plan_date: '2026-02-30' }),
      ],
      proposals: [
        proposal('deleted', {
          scope_type: 'ACTIVITY',
          target_id: 'deleted',
          plan_date: '2026-12-10',
        }),
        proposal('no-date', { scope_type: 'ACTIVITY', target_id: 'no-date' }),
        proposal('invalid-date', { scope_type: 'ACTIVITY', target_id: 'invalid-date' }),
        proposal('day', { scope_type: 'DAY', plan_date: null }),
        proposal('session', { scope_type: 'SESSION', plan_date: '2026-12-10', session: null }),
      ],
    });
    const items = buildDresscodeBoardItems(state);
    const timeline = buildDresscodeTimeline(items, state, ['invalid']);
    expect(timeline.days).toEqual([]);
    expect(timeline.unassigned.map((item) => item.key)).toEqual(items.map((item) => item.key));
    expect(items.every((item) => !item.garment && !item.color)).toBe(true);
  });

  it('uses real visit times and deterministic IDs without fabricating preparation stops', () => {
    const state = workflow({
      activities: [
        activity('z', { local_hour: 15 }),
        activity('unknown', { local_hour: null }),
        activity('a', { local_hour: 15 }),
        activity('early', { local_hour: 8 }),
      ],
    });
    const timeline = buildDresscodeTimeline([], state, []);
    expect(timeline.days[0]?.activities.map((entry) => entry.id)).toEqual([
      'early',
      'a',
      'z',
      'unknown',
    ]);
    expect(timeline.days[0]?.activities).toHaveLength(state.activities.length);
    expect(timeline.days[0]?.activities[0]?.local_hour).toBe(8);
    expect(timeline.days[0]?.items).toEqual([]);
  });
});
