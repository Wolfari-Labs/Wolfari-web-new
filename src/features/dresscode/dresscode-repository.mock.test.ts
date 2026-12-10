import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { tripDates } from '@/features/plan/itinerary-model';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import type { Membership, Trip } from '@/features/trips/trips-repository';
import { createMockDresscodeRepository } from './dresscode-repository.mock';
import { combinedOptions } from './dresscode-model';
import { mockOutfitReference } from './outfit-catalog.mock';
import { DRESSCODE_V13_MODEL_VERSION } from './generated/dresscode-v13-recommendation';
import type {
  Attribute,
  Command,
  DraftInput,
  OutfitVisitContext,
  Rule,
  Scope,
  Workflow,
} from './dresscode-types';

afterEach(() => vi.restoreAllMocks());
const draft = (both = false): DraftInput => ({
  title: 'Đại Nội',
  instruction: null,
  scope_type: 'TRIP',
  selection_mode: 'ALL',
  activity_ids: [],
  required_attributes: both ? ['COLOR', 'GARMENT'] : ['GARMENT'],
  questions: [
    ...(both
      ? [
          {
            attribute: 'COLOR' as const,
            options: [
              {
                label: 'Tím',
                value: {
                  mode: 'FIXED' as const,
                  primary_color: { name_vi: 'Tím', hex: '#6F4BA3' },
                },
              },
              {
                label: 'Trắng',
                value: {
                  mode: 'FIXED' as const,
                  primary_color: { name_vi: 'Trắng', hex: '#FFFFFF' },
                },
              },
            ],
          },
        ]
      : []),
    {
      attribute: 'GARMENT',
      options: [
        {
          label: 'Áo dài',
          value: { mode: 'REQUIRED', name: 'Áo dài', accepted_variants: ['Cách tân'] },
        },
        { label: 'Sơ mi', value: { mode: 'REQUIRED', name: 'Sơ mi', accepted_variants: [] } },
      ],
    },
  ],
});
async function setup() {
  const trip: Trip = structuredClone(MOCK_TRIPS[0]!);
  const members: Membership[] = [
    { ...structuredClone(trip.current_membership), display_name: 'Chủ chuyến' },
  ];
  const plan = await createMockPlanRepository().get(trip.id);
  // Typed workflow tests start with an available scope; saved legacy occupancy is tested below.
  plan.dress_codes = [];
  const repository = createMockDresscodeRepository(
    { get: async () => trip, members: async () => members },
    { get: async () => plan },
  );
  let serial = 0;
  const get = () => repository.get(trip.id);
  async function run(command: Command) {
    const current = await get();
    return repository.execute(trip.id, current.plan_version, command, `intent-${++serial}`);
  }
  async function create(both = false) {
    const result = await run({ kind: 'save', input: draft(both) });
    return (await get()).proposals.find((proposal) => proposal.id === result.proposal_id)!;
  }
  function actor(member: Membership, editor = true) {
    trip.current_membership = { ...member, left_at: null };
    plan.permissions.can_edit = editor;
  }
  return { trip, members, plan, repository, get, run, create, actor };
}
const firstOptions = (state: Workflow) =>
  Object.fromEntries(
    state.proposals[0]!.questions.map((question) => [question.attribute, question.options[0]!.id]),
  );
const tripScope: Scope = { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] };
async function setupOutfits() {
  const test = await setup();
  const activity = test.plan.activities[0]!;
  const location = test.plan.selected_locations[0]!;
  test.plan.selected_locations = [
    {
      ...location,
      id: 'hoi-an-location',
      name: 'Tên hiển thị có thể được đổi',
      provider: 'WOLFARI',
      provider_place_id: 'dn-pho-co-hoi-an',
      metadata: {
        place_type_tags: ['old_town'],
        walking_level: 1,
      } as unknown as typeof location.metadata,
    },
    {
      ...location,
      id: 'generic-location',
      name: 'Đại Nội Huế, Bản Lác, Tả Phìn và miệt vườn',
      provider: 'WOLFARI',
      provider_place_id: 'unknown-cultural-place',
      metadata: { category: 'museum', walking_level: 2 } as unknown as typeof location.metadata,
    },
  ];
  test.plan.activities = [
    {
      ...activity,
      id: 'trek-morning',
      activity_type: '  tReKkInG  ',
      starts_at: '2026-12-09T02:00:00.000Z',
      ends_at: '2026-12-09T04:00:00.000Z',
      scheduled_date: null,
      selected_location_id: 'generic-location',
    },
    {
      ...activity,
      id: 'culture-evening',
      activity_type: ' culture ',
      starts_at: '2026-12-09T12:00:00.000Z',
      ends_at: '2026-12-09T13:00:00.000Z',
      scheduled_date: null,
      selected_location_id: 'hoi-an-location',
    },
    {
      ...activity,
      id: 'hiking-next-day',
      activity_type: ' hiKinG ',
      starts_at: '2026-12-10T02:00:00.000Z',
      ends_at: '2026-12-10T04:00:00.000Z',
      scheduled_date: null,
      selected_location_id: null,
    },
    {
      ...activity,
      id: 'generic-culture',
      activity_type: 'CULTURE',
      starts_at: '2026-12-10T07:00:00.000Z',
      ends_at: '2026-12-10T08:00:00.000Z',
      scheduled_date: null,
      selected_location_id: 'generic-location',
    },
  ];
  return test;
}

describe('demo dresscode semantics', () => {
  it('reserves saved legacy scopes even when callers bypass editor validation', async () => {
    const trip = structuredClone(MOCK_TRIPS[0]!);
    const plan = await createMockPlanRepository().get(trip.id);
    const saved = plan.dress_codes.find((item) => item.scope_type === 'TRIP')!;
    const repository = createMockDresscodeRepository(
      {
        get: async () => trip,
        members: async () => [{ ...trip.current_membership, display_name: null }],
      },
      { get: async () => plan },
    );
    const before = await repository.get(trip.id);
    await expect(
      repository.execute(
        trip.id,
        before.plan_version,
        { kind: 'save', input: draft() },
        'occupied-legacy',
      ),
    ).rejects.toMatchObject({
      code: 'DRESSCODE_SCOPE_OCCUPIED',
      details: { existing_id: saved.id, existing_status: 'CONFIRMED' },
    });
    expect(await repository.get(trip.id)).toEqual(before);
  });

  it('rejects a duplicate created from stale client state without changing the first draft', async () => {
    const test = await setup();
    const before = await test.get();
    const saved = await test.run({ kind: 'save', input: draft() });
    await expect(
      test.repository.execute(
        test.trip.id,
        before.plan_version,
        { kind: 'save', input: { ...draft(), title: 'Thêm từ màn hình cũ' } },
        'stale-client',
      ),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    const current = await test.get();
    await expect(test.run({ kind: 'save', input: draft() })).rejects.toMatchObject({
      code: 'DRESSCODE_SCOPE_OCCUPIED',
      details: { reason: 'DRESSCODE_SCOPE_OCCUPIED', existing_id: saved.proposal_id },
    });
    expect(await test.get()).toEqual(current);
  });

  it('rechecks saved legacy dresscodes added after the editor loaded', async () => {
    const test = await setup();
    await test.get();
    const seed = await createMockPlanRepository().get(test.trip.id);
    const saved = seed.dress_codes.find((item) => item.scope_type === 'TRIP')!;
    test.plan.dress_codes.push(saved);
    await expect(test.run({ kind: 'save', input: draft() })).rejects.toMatchObject({
      code: 'DRESSCODE_SCOPE_OCCUPIED',
      details: { existing_id: saved.id },
    });
    expect((await test.get()).proposals).toEqual([]);
  });

  it('blocks a second rule after confirmation while allowing an explicit replacement and its edits', async () => {
    const test = await setup();
    const first = await test.create();
    await test.run({
      kind: 'decide',
      proposal_id: first.id,
      direct: true,
      selections: { GARMENT: first.questions[0]!.options[0]!.id },
      expected_scope_version: 0,
    });
    const confirmed = await test.get();
    const base = confirmed.decisions.find((item) => item.active)!;
    await expect(test.run({ kind: 'save', input: draft() })).rejects.toMatchObject({
      code: 'DRESSCODE_SCOPE_OCCUPIED',
      details: { existing_id: base.id, existing_status: 'CONFIRMED' },
    });
    expect(await test.get()).toEqual(confirmed);

    const saved = await test.run({
      kind: 'save',
      input: { ...draft(), base_decision_id: base.id },
    });
    const replacement = (await test.get()).proposals.find((item) => item.id === saved.proposal_id)!;
    await expect(
      test.run({
        kind: 'save',
        proposalId: replacement.id,
        expected_version: replacement.version,
        input: { ...draft(), title: 'Sửa bản thay thế' },
      }),
    ).resolves.toMatchObject({ proposal_id: replacement.id });
    expect((await test.get()).decisions.find((item) => item.active)).toEqual(base);
    await expect(
      test.run({ kind: 'save', input: { ...draft(), base_decision_id: base.id } }),
    ).rejects.toMatchObject({ code: 'DRESSCODE_SCOPE_OCCUPIED' });
  });

  const pairedDraft = (): DraftInput => {
    const input = draft(true);
    const ids = ['10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002'];
    for (const question of input.questions)
      question.options.forEach((option, index) => {
        option.combination_id = ids[index];
      });
    return input;
  };

  it('rejects incomplete pairs and one-question rounds without changing the mock state', async () => {
    const test = await setup();
    const malformed = pairedDraft();
    delete malformed.questions[1]!.options[1]!.combination_id;
    const before = await test.get();
    await expect(test.run({ kind: 'save', input: malformed })).rejects.toMatchObject({
      details: { reason: 'COMPLETE_COMBINATIONS_REQUIRED' },
    });
    await expect(
      test.repository.preview(test.trip.id, malformed, before.plan_version),
    ).rejects.toMatchObject({
      details: { reason: 'COMPLETE_COMBINATIONS_REQUIRED' },
    });
    expect(await test.get()).toEqual(before);
    const saved = await test.run({ kind: 'save', input: pairedDraft() });
    const draftState = await test.get();
    await expect(
      test.run({
        kind: 'open',
        proposal_id: saved.proposal_id!,
        attributes: ['GARMENT'],
        closes_at: new Date(Date.now() + 60_000).toISOString(),
      }),
    ).rejects.toMatchObject({ details: { reason: 'COMPLETE_COMBINATIONS_REQUIRED' } });
    expect(await test.get()).toEqual(draftState);
  });

  it('keeps repeated colour rules separate and rejects votes assembled from different pairs', async () => {
    const test = await setup();
    const input = pairedDraft();
    input.questions[0]!.options[1]!.value = structuredClone(input.questions[0]!.options[0]!.value);
    input.questions[0]!.options[1]!.label = input.questions[0]!.options[0]!.label;
    const saved = await test.run({ kind: 'save', input });
    await test.run({
      kind: 'open',
      proposal_id: saved.proposal_id!,
      attributes: ['COLOR', 'GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    const state = await test.get();
    const proposal = state.proposals[0]!;
    const pairs = combinedOptions(proposal.questions);
    expect(pairs).toHaveLength(2);
    expect(proposal.rounds[0]!.questions).toEqual(proposal.questions);
    await expect(
      test.run({
        kind: 'vote',
        poll_id: proposal.rounds[0]!.id,
        answers: [
          { attribute: 'COLOR', option_id: pairs[0]!.color.id },
          { attribute: 'GARMENT', option_id: pairs[1]!.garment.id },
        ],
      }),
    ).rejects.toMatchObject({ details: { reason: 'COMBINATION_SELECTION_REQUIRED' } });
    expect(await test.get()).toEqual(state);
    await test.run({
      kind: 'vote',
      poll_id: proposal.rounds[0]!.id,
      answers: [
        { attribute: 'COLOR', option_id: pairs[1]!.color.id },
        { attribute: 'GARMENT', option_id: pairs[1]!.garment.id },
      ],
    });
    const voted = (await test.get()).proposals[0]!.rounds[0]!;
    expect(voted.tally.COLOR?.counts).toEqual({
      [pairs[0]!.color.id]: 0,
      [pairs[1]!.color.id]: 1,
    });
    expect(voted.tally.GARMENT?.counts[pairs[1]!.garment.id]).toBe(1);
  });

  it('adds complete pairs atomically and locks contributions after the first vote', async () => {
    const test = await setup();
    const saved = await test.run({ kind: 'save', input: pairedDraft() });
    await test.run({
      kind: 'open',
      proposal_id: saved.proposal_id!,
      attributes: ['COLOR', 'GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    const command: Command = {
      kind: 'add-combination',
      proposal_id: saved.proposal_id!,
      color: { label: 'Tự do', value: { mode: 'FREE' } },
      garment: { label: 'Kiểu tự do', value: { mode: 'FREE' } },
    };
    const opened = await test.get();
    const existingPair = combinedOptions(opened.proposals[0]!.questions)[0]!;
    await expect(
      test.run({
        ...command,
        color: existingPair.color,
        garment: existingPair.garment,
      }),
    ).rejects.toMatchObject({ details: { reason: 'DUPLICATE_COMBINATION' } });
    expect(await test.get()).toEqual(opened);
    await expect(
      test.run({
        ...command,
        garment: { label: 'Sai', value: { mode: 'INHERIT' } },
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await test.get()).toEqual(opened);
    const result = await test.repository.execute(
      test.trip.id,
      opened.plan_version,
      command,
      'pair-once',
    );
    const replayed = await test.repository.execute(
      test.trip.id,
      opened.plan_version,
      command,
      'pair-once',
    );
    expect(replayed).toEqual(result);
    expect(result.combination_id).toMatch(/^[a-f\d-]{36}$/i);
    const updated = (await test.get()).proposals[0]!;
    const pairs = combinedOptions(updated.questions);
    expect(pairs).toHaveLength(3);
    expect(pairs[2]!.id).toBe(result.combination_id);
    expect(updated.rounds[0]!.questions).toEqual(updated.questions);
    expect(pairs[2]!.color.value.mode).toBe('FREE');
    expect(pairs[2]!.garment.value.mode).toBe('FREE');
    await expect(
      test.run({
        kind: 'add-option',
        proposal_id: saved.proposal_id!,
        attribute: 'GARMENT',
        label: 'Lẻ',
        value: { mode: 'FREE' },
        media_ids: [],
      }),
    ).rejects.toMatchObject({ details: { reason: 'COMPLETE_COMBINATIONS_REQUIRED' } });
    await test.run({
      kind: 'vote',
      poll_id: updated.rounds[0]!.id,
      answers: [
        { attribute: 'COLOR', option_id: pairs[2]!.color.id },
        { attribute: 'GARMENT', option_id: pairs[2]!.garment.id },
      ],
    });
    await expect(test.run(command)).rejects.toMatchObject({
      code: 'STATE_CONFLICT',
      details: { reason: 'QUESTION_LOCKED' },
    });
  });

  it('allows members to contribute a whole pair to a poll but reserves draft changes for editors', async () => {
    const test = await setup();
    const owner = test.members[0]!;
    const member: Membership = {
      ...structuredClone(owner),
      id: crypto.randomUUID(),
      role: 'MEMBER',
      display_name: 'Bạn',
    };
    test.members.push(member);
    const saved = await test.run({ kind: 'save', input: pairedDraft() });
    const command: Command = {
      kind: 'add-combination',
      proposal_id: saved.proposal_id!,
      color: { label: 'Tự do', value: { mode: 'FREE' } },
      garment: { label: 'Kiểu tự do', value: { mode: 'FREE' } },
    };
    test.actor(member, false);
    await expect(test.run(command)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    test.actor(owner);
    await test.run({
      kind: 'open',
      proposal_id: saved.proposal_id!,
      attributes: ['COLOR', 'GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    test.actor(member, false);
    await test.run(command);
    expect(combinedOptions((await test.get()).proposals[0]!.questions)).toHaveLength(3);
  });

  it('only confirms one whole pair when two pairs tie', async () => {
    const test = await setup();
    const owner = test.members[0]!;
    const second = { ...structuredClone(owner), id: crypto.randomUUID(), display_name: 'Bạn' };
    test.members.push(second);
    const saved = await test.run({ kind: 'save', input: pairedDraft() });
    await test.run({
      kind: 'open',
      proposal_id: saved.proposal_id!,
      attributes: ['COLOR', 'GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    const proposal = (await test.get()).proposals[0]!;
    const pairs = combinedOptions(proposal.questions);
    for (const [index, member] of [owner, second].entries()) {
      test.actor(member);
      await test.run({
        kind: 'vote',
        poll_id: proposal.rounds[0]!.id,
        answers: [
          { attribute: 'COLOR', option_id: pairs[index]!.color.id },
          { attribute: 'GARMENT', option_id: pairs[index]!.garment.id },
        ],
      });
    }
    test.actor(owner);
    await expect(
      test.run({
        kind: 'decide',
        proposal_id: proposal.id,
        selections: { COLOR: pairs[0]!.color.id, GARMENT: pairs[1]!.garment.id },
        direct: false,
        expected_scope_version: 0,
      }),
    ).rejects.toMatchObject({ details: { reason: 'COMBINATION_SELECTION_REQUIRED' } });
    await test.run({
      kind: 'decide',
      proposal_id: proposal.id,
      selections: { COLOR: pairs[1]!.color.id, GARMENT: pairs[1]!.garment.id },
      direct: false,
      expected_scope_version: 0,
    });
    expect((await test.get()).decisions[0]!.values).toEqual({
      COLOR: pairs[1]!.color.value,
      GARMENT: pairs[1]!.garment.value,
    });
  });

  it('deletes a confirmed activity rule, preserves its history and restores the shared outfit', async () => {
    const test = await setup();
    const shared = await test.create();
    await test.run({
      kind: 'decide',
      proposal_id: shared.id,
      direct: true,
      selections: { GARMENT: shared.questions[0]!.options[0]!.id },
      expected_scope_version: 0,
    });
    const activityId = (await test.get()).activities[0]!.id;
    const input = { ...draft(), scope_type: 'ACTIVITY' as const, target_id: activityId };
    const saved = await test.run({ kind: 'save', input });
    const own = (await test.get()).proposals.find((proposal) => proposal.id === saved.proposal_id)!;
    await test.run({
      kind: 'decide',
      proposal_id: own.id,
      direct: true,
      selections: { GARMENT: own.questions[0]!.options[1]!.id },
      expected_scope_version: 0,
    });
    const before = await test.get();
    const decision = before.decisions.find((item) => item.proposal_id === own.id)!;
    const sharedDecision = before.decisions.find((item) => item.proposal_id === shared.id)!;
    expect(before.effective_by_activity[activityId]?.garment?.source).toBe(decision.id);

    const result = await test.run({ kind: 'delete', proposal_id: own.id });
    const after = await test.get();

    expect(result).toMatchObject({ deleted: true, plan_version: before.plan_version + 1 });
    expect(after.proposals.find((proposal) => proposal.id === own.id)).toMatchObject({
      status: 'CANCELLED',
      version: own.version + 1,
      questions: own.questions,
    });
    expect(after.decisions.find((item) => item.id === decision.id)).toMatchObject({
      ...decision,
      active: false,
    });
    expect(after.effective_by_activity[activityId]?.garment?.source).toBe(sharedDecision.id);
    expect(after.decisions.find((item) => item.id === sharedDecision.id)?.active).toBe(true);
  });

  it('deletes an open poll without losing votes and replays only the same deletion receipt', async () => {
    const test = await setup();
    const proposal = await test.create();
    await test.run({
      kind: 'open',
      proposal_id: proposal.id,
      attributes: ['GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    const round = (await test.get()).proposals[0]!.rounds[0]!;
    await test.run({
      kind: 'vote',
      poll_id: round.id,
      answers: [{ attribute: 'GARMENT', option_id: proposal.questions[0]!.options[0]!.id }],
    });
    const before = await test.get();
    const command = { kind: 'delete' as const, proposal_id: proposal.id };
    const result = await test.repository.execute(
      test.trip.id,
      before.plan_version,
      command,
      'delete-poll',
    );
    const after = await test.get();
    expect(after.proposals[0]).toMatchObject({
      status: 'CANCELLED',
      rounds: [
        {
          status: 'CANCELLED',
          tally: before.proposals[0]!.rounds[0]!.tally,
          my_answers: before.proposals[0]!.rounds[0]!.my_answers,
        },
      ],
    });
    await expect(
      test.repository.execute(test.trip.id, before.plan_version, command, 'delete-poll'),
    ).resolves.toEqual(result);
    expect(await test.get()).toEqual(after);
    await expect(test.run(command)).rejects.toMatchObject({
      code: 'STATE_CONFLICT',
      details: { reason: 'PROPOSAL_CANCELLED' },
    });
  });

  it('requires current Plan editor permission and version before deleting a proposal', async () => {
    const test = await setup();
    const proposal = await test.create();
    const member: Membership = {
      ...test.members[0]!,
      id: 'member-2',
      user_id: 'user-2',
      role: 'MEMBER',
    };
    test.members.push(member);
    test.actor(member, false);
    const before = await test.get();
    const command = { kind: 'delete' as const, proposal_id: proposal.id };
    await expect(test.run(command)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      status: 403,
    });
    expect(await test.get()).toEqual(before);
    test.actor(member, true);
    await expect(
      test.repository.execute(test.trip.id, before.plan_version - 1, command, 'stale-delete'),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    expect((await test.get()).proposals[0]!.status).toBe('DRAFT');
    await expect(test.run(command)).resolves.toMatchObject({ deleted: true });
  });

  it('only accepts supplemental dates inside the trip and does not schedule the saved visit', async () => {
    const test = await setupOutfits();
    const visit = test.plan.activities[0]!;
    test.plan.activities = [{ ...visit, starts_at: null, ends_at: null, scheduled_date: null }];
    const before = await test.get();
    for (const plan_date of ['2050-01-01', '2026-13-01']) {
      await expect(
        test.repository.library!(test.trip.id, tripScope, undefined, before.plan_version, [
          {
            activity_id: visit.id,
            plan_date,
          },
        ]),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    }
    await test.repository.library!(test.trip.id, tripScope, undefined, before.plan_version, [
      {
        activity_id: visit.id,
        plan_date: tripDates(test.trip)[0]!,
      },
    ]);
    expect(test.plan.activities[0]).toMatchObject({
      starts_at: null,
      ends_at: null,
      scheduled_date: null,
    });
    expect(await test.get()).toEqual(before);
  });

  it('retains provider place categories for suggestions without inferring types for broad or manual places', async () => {
    const trip = structuredClone(MOCK_TRIPS[0]!);
    const plans = createMockPlanRepository([trip]);
    const repository = createMockDresscodeRepository(
      {
        get: async () => trip,
        members: async () => [{ ...trip.current_membership, display_name: null }],
      },
      plans,
    );
    async function missingFor(locationId: string) {
      const before = await plans.get(trip.id);
      const activity = await plans.createActivity(trip.id, before.plan_version, {
        title: 'Tham quan điểm đã chọn',
        activityType: 'SIGHTSEEING',
        scheduledDate: null,
        startsAt: `${tripDates(trip)[0]}T09:00:00+07:00`,
        endsAt: `${tripDates(trip)[0]}T10:00:00+07:00`,
        selectedLocationId: locationId,
        position: before.activities.length,
      });
      const state = await repository.get(trip.id);
      const result = await repository.library!(
        trip.id,
        { ...tripScope, scope_type: 'ACTIVITY', target_id: activity.id },
        undefined,
        state.plan_version,
      );
      const missing = result.missing_context?.find((item) => item.activity_id === activity.id);
      expect(missing?.fields ?? []).not.toContain('walking_level');
      return missing?.fields ?? [];
    }
    for (const [query, hasSpecificType] of [
      ['Chợ Cồn', true],
      ['Ngũ Hành Sơn', false],
    ] as const) {
      const [place] = await plans.searchPlaces(trip.id, { q: query });
      expect(place).toBeDefined();
      const before = await plans.get(trip.id);
      await plans.selectPlace(trip.id, before.plan_version, place!.selection_token);
      const saved = (await plans.get(trip.id)).selected_locations.find(
        (item) => item.provider_place_id === place!.id,
      )!;
      expect(saved.metadata).toMatchObject({
        category: place!.category,
        category_group: place!.category_group,
      });
      const missing = await missingFor(saved.id);
      if (hasSpecificType) expect(missing).not.toContain('place_type_tags');
      else expect(missing).toContain('place_type_tags');
    }
    const beforePin = await plans.get(trip.id);
    const manual = await plans.createPin(trip.id, beforePin.plan_version, {
      name: 'Chợ Cồn',
      address: null,
      latitude: '16.0681',
      longitude: '108.2135',
    });
    expect(manual.metadata).toEqual({});
    expect(await missingFor(manual.id)).toContain('place_type_tags');
  });

  it('previews only missing facts with the shared v13 engine and never writes them to the Plan', async () => {
    const test = await setupOutfits();
    const before = await test.get();
    const planBefore = structuredClone(test.plan);
    const scope: Scope = { ...tripScope, scope_type: 'ACTIVITY', target_id: 'hiking-next-day' };
    const result = await test.repository.library!(
      test.trip.id,
      scope,
      undefined,
      before.plan_version,
      [
        {
          activity_id: 'hiking-next-day',
          place_type_tags: ['mountain_trail'],
        },
      ],
    );
    expect(result.outfits.length).toBeGreaterThan(0);
    expect(result.outfits.length).toBeLessThanOrEqual(3);
    expect(result.discovery_outfits).toEqual([]);
    expect(result.model_version).toBe(DRESSCODE_V13_MODEL_VERSION);
    expect(test.plan).toEqual(planBefore);
    expect(await test.get()).toEqual(before);
    expect((await test.repository.library!(test.trip.id, scope)).reason).toBe('NEED_CONTEXT');
    for (const contexts of [
      [{ activity_id: 'culture-evening', place_type_tags: ['old_town'] }],
      [{ activity_id: 'hiking-next-day', planned_duration_hours: 100 }],
      [
        { activity_id: 'hiking-next-day', place_type_tags: ['mountain_trail'] },
        { activity_id: 'hiking-next-day', place_type_tags: ['forest'] },
      ],
      [{ activity_id: 'hiking-next-day', verified_weather_band: 'hot' }],
    ] as OutfitVisitContext[][]) {
      await expect(
        test.repository.library!(test.trip.id, scope, undefined, before.plan_version, contexts),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    }
  });

  it('uses a saved visit duration for day-only activities without inventing missing place facts', async () => {
    const test = await setupOutfits();
    const visit = test.plan.activities.find((activity) => activity.id === 'culture-evening')!;
    const dayOnlyVisit = {
      ...visit,
      starts_at: null,
      ends_at: null,
      scheduled_date: tripDates(test.trip)[0]!,
      duration_minutes: 60,
    };
    test.plan.activities = [dayOnlyVisit];
    const planBefore = structuredClone(test.plan);
    const before = await test.get();

    const result = await test.repository.library!(
      test.trip.id,
      tripScope,
      undefined,
      before.plan_version,
    );

    expect(result.reason).toBe('READY');
    expect(result.outfits.map((outfit) => outfit.id)).toEqual(['casual_nang_dong', 'retro_70s']);
    expect(result.discovery_outfits).toContainEqual(
      expect.objectContaining({ id: 'ao_dai', coverage: 1 }),
    );
    expect(result.outfits.length + (result.discovery_outfits?.length ?? 0)).toBe(3);
    expect(result.outfits.every((outfit) => outfit.matched_activity_ids?.includes(visit.id))).toBe(
      true,
    );
    expect(result.missing_context).not.toContainEqual(
      expect.objectContaining({
        activity_id: visit.id,
        fields: expect.arrayContaining(['planned_duration_hours']),
      }),
    );
    expect(test.plan).toEqual(planBefore);
    expect(await test.get()).toEqual(before);

    const location = test.plan.selected_locations.find((item) => item.id === 'hoi-an-location')!;
    location.metadata = {} as typeof location.metadata;
    const exact = await test.repository.library!(test.trip.id, tripScope);
    expect(exact.reason).toBe('READY');
    expect(exact.outfits.map((outfit) => outfit.id)).toEqual(
      result.outfits.map((outfit) => outfit.id),
    );
    expect(exact.missing_context).not.toContainEqual(
      expect.objectContaining({
        activity_id: visit.id,
        fields: expect.arrayContaining(['place_type_tags']),
      }),
    );
    expect(test.plan.activities).toEqual([dayOnlyVisit]);
  });

  it('accepts v13 category supplements only when the saved category is unknown', async () => {
    const test = await setupOutfits();
    const before = await test.get();
    const planBefore = structuredClone(test.plan);
    const scope: Scope = { ...tripScope, scope_type: 'ACTIVITY', target_id: 'hiking-next-day' };
    const result = await test.repository.library!(
      test.trip.id,
      scope,
      undefined,
      before.plan_version,
      [{ activity_id: 'hiking-next-day', place_type_tags: ['wellness'] }],
    );
    expect(result.place_type_labels_vi).toHaveProperty('wellness');
    expect(result.missing_context).not.toContainEqual(
      expect.objectContaining({
        activity_id: 'hiking-next-day',
        fields: expect.arrayContaining(['place_type_tags']),
      }),
    );
    expect(test.plan).toEqual(planBefore);
    test.plan.selected_locations.find((location) => location.id === 'generic-location')!.metadata =
      {
        category: 'wellness',
      } as unknown as (typeof test.plan.selected_locations)[number]['metadata'];
    await expect(
      test.repository.library!(
        test.trip.id,
        { ...scope, target_id: 'generic-culture' },
        undefined,
        before.plan_version,
        [{ activity_id: 'generic-culture', place_type_tags: ['beach'] }],
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await test.get()).toEqual(before);
  });

  it('reads the curated 62-style v13 library without changing image provenance or the workflow', async () => {
    const test = await setupOutfits();
    const before = await test.get();
    const result = await test.repository.library!(
      test.trip.id,
      tripScope,
      undefined,
      before.plan_version,
    );
    expect(result).toMatchObject({
      schema_version: 2,
      plan_version: before.plan_version,
      scope: tripScope,
      reason: 'NEED_CONTEXT',
    });
    expect(result.outfits).toEqual([]);
    expect(result.missing_context).toContainEqual(
      expect.objectContaining({
        activity_id: 'hiking-next-day',
        fields: expect.arrayContaining(['place_type_tags']),
      }),
    );
    expect(result.outfits.length).toBeLessThanOrEqual(3);
    expect(new Set(result.outfits.map((outfit) => outfit.id)).size).toBe(result.outfits.length);
    expect(result.catalog).toHaveLength(62);
    expect(result.catalog).toContainEqual(expect.objectContaining({ id: 'ao_ngu_than' }));
    expect(result.catalog).not.toContainEqual(
      expect.objectContaining({ id: 'retro_tracksuit_90s' }),
    );
    expect(result.catalog).not.toContainEqual(expect.objectContaining({ id: 'clean_fit' }));
    expect(
      result.catalog?.filter((outfit) => /casual/i.test(outfit.name)).map((outfit) => outfit.id),
    ).toEqual(['casual_nang_dong']);
    expect(mockOutfitReference('retro_tracksuit_90s')).toMatchObject({
      usage_status: 'REFERENCE_ONLY',
    });
    expect(result.catalog?.every((outfit) => outfit.recommended_colors?.length === 0)).toBe(true);
    expect(
      result.catalog?.every((outfit) => outfit.reference_image?.usage_status === 'REFERENCE_ONLY'),
    ).toBe(true);
    expect(result.assets).toEqual([]);
    expect(await test.get()).toEqual(before);
    result.catalog![0]!.name = 'Tên sửa riêng ở client';
    expect((await test.repository.library!(test.trip.id, tripScope)).catalog![0]!.name).not.toBe(
      'Tên sửa riêng ở client',
    );
  });

  it('keeps outfit matching inside the selected day, session and activity scope', async () => {
    const test = await setupOutfits();
    const day: Scope = {
      scope_type: 'DAY',
      plan_date: '2026-12-09',
      selection_mode: 'ALL',
      activity_ids: [],
    };
    const dayResult = await test.repository.library!(test.trip.id, day);
    expect(dayResult.outfits.length).toBeGreaterThan(0);
    expect(
      dayResult.outfits.length + (dayResult.discovery_outfits?.length ?? 0),
    ).toBeLessThanOrEqual(3);
    expect(
      dayResult.outfits.every((outfit) =>
        outfit.matched_activity_ids?.every((id) =>
          ['trek-morning', 'culture-evening'].includes(id),
        ),
      ),
    ).toBe(true);
    const session: Scope = { ...day, scope_type: 'SESSION', session: 'EVENING' };
    expect(
      (await test.repository.library!(test.trip.id, session)).outfits.every(
        (outfit) =>
          JSON.stringify(outfit.matched_activity_ids) === JSON.stringify(['culture-evening']),
      ),
    ).toBe(true);
    expect(
      (
        await test.repository.library!(test.trip.id, {
          ...tripScope,
          selection_mode: 'SELECTED',
          activity_ids: ['trek-morning'],
        })
      ).outfits,
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ matched_activity_ids: ['trek-morning'] })]),
    );
    expect(
      (
        await test.repository.library!(test.trip.id, {
          ...tripScope,
          scope_type: 'ACTIVITY',
          target_id: 'culture-evening',
        })
      ).outfits,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ matched_activity_ids: ['culture-evening'] }),
      ]),
    );
    for (const scope of [
      { ...session, selection_mode: 'SELECTED' as const, activity_ids: ['trek-morning'] },
      { ...day, selection_mode: 'SELECTED' as const, activity_ids: ['hiking-next-day'] },
      { ...tripScope, selection_mode: 'SELECTED' as const, activity_ids: [] },
      {
        ...tripScope,
        selection_mode: 'SELECTED' as const,
        activity_ids: ['trek-morning', 'trek-morning'],
      },
    ])
      await expect(test.repository.library!(test.trip.id, scope)).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
    await expect(
      test.repository.library!(test.trip.id, {
        ...tripScope,
        scope_type: 'ACTIVITY',
        target_id: 'missing-activity',
      }),
    ).rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND', status: 404 });
  });

  it('keeps the curated catalog when facts are missing and checks the current version', async () => {
    const test = await setupOutfits();
    test.plan.selected_locations.find((location) => location.id === 'generic-location')!.metadata =
      {} as (typeof test.plan.selected_locations)[number]['metadata'];
    const before = await test.get();
    const noMatch = await test.repository.library!(test.trip.id, {
      ...tripScope,
      scope_type: 'ACTIVITY',
      target_id: 'generic-culture',
    });
    expect(noMatch).toMatchObject({ outfits: [], reason: 'NEED_CONTEXT' });
    expect(noMatch.catalog).toHaveLength(62);
    const empty = await test.repository.library!(test.trip.id, {
      ...tripScope,
      scope_type: 'DAY',
      plan_date: '2026-12-11',
    });
    expect(empty).toMatchObject({ outfits: [], reason: 'NEED_ACTIVITIES' });
    expect(empty.catalog).toHaveLength(62);
    await expect(
      test.repository.library!(test.trip.id, tripScope, undefined, before.plan_version - 1),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    expect(await test.get()).toEqual(before);
    test.members[0]!.left_at = new Date().toISOString();
    await expect(test.repository.library!(test.trip.id, tripScope)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      status: 403,
    });
  });

  it('exposes exact-destination cultural clothing with its sourced reference image', async () => {
    const test = await setupOutfits();
    const result = await test.repository.library!(test.trip.id, {
      ...tripScope,
      scope_type: 'ACTIVITY',
      target_id: 'culture-evening',
    });
    expect(result.discovery_outfits).toContainEqual(
      expect.objectContaining({
        id: 'ao_dai',
        kind: 'special',
        reference_image: expect.objectContaining({ usage_status: 'REFERENCE_ONLY' }),
        matched_activity_ids: ['culture-evening'],
      }),
    );
    expect(result.outfits.some((outfit) => outfit.id === 'ao_dai')).toBe(false);
    expect(result.outfits.length + (result.discovery_outfits?.length ?? 0)).toBeLessThanOrEqual(3);
  });

  it('matches exact provider identities without guessing from names or activity types', async () => {
    const test = await setupOutfits();
    test.plan.activities = [
      test.plan.activities.find((activity) => activity.id === 'culture-evening')!,
    ];
    const location = test.plan.selected_locations.find((item) => item.id === 'hoi-an-location')!;
    location.metadata = {} as typeof location.metadata;
    for (const change of [
      { provider: null, provider_place_id: 'dn-pho-co-hoi-an', type: 'CULTURE' },
      { provider: 'GEOAPIFY', provider_place_id: 'dn-pho-co-hoi-an', type: 'SHOW' },
      { provider: 'WOLFARI', provider_place_id: 'unknown-hoi-an', type: 'SIGHTSEEING' },
    ]) {
      location.provider = change.provider;
      location.provider_place_id = change.provider_place_id;
      test.plan.activities[0]!.activity_type = change.type;
      expect((await test.repository.library!(test.trip.id, tripScope)).outfits).toEqual([]);
    }
    location.provider = 'WOLFARI';
    location.provider_place_id = 'dn-pho-co-hoi-an';
    location.metadata = {
      place_type_tags: ['old_town'],
      walking_level: 1,
    } as unknown as typeof location.metadata;
    const ids = (await test.repository.library!(test.trip.id, tripScope)).outfits.map(
      (outfit) => outfit.id,
    );
    expect(ids).toEqual(['casual_nang_dong', 'retro_70s']);
    for (const type of ['WALKING', 'SIGHTSEEING', 'FOOD', ' culture ', ' sHoW ']) {
      test.plan.activities[0]!.activity_type = type;
      expect(
        (await test.repository.library!(test.trip.id, tripScope)).outfits.map(
          (outfit) => outfit.id,
        ),
      ).toEqual(ids);
    }
  });

  it('preserves a v13 catalog reference through voting and refuses private image overrides', async () => {
    const test = await setupOutfits();
    const library = await test.repository.library!(test.trip.id, tripScope);
    const outfit = library.catalog!.find((item) => item.id === 'ao_ngu_than')!;
    expect(library.outfits.some((item) => item.id === outfit.id)).toBe(false);
    const uploaded = await test.repository.uploadMedia!(
      test.trip.id,
      new File(['image'], 'reference.png', { type: 'image/png' }),
    );
    const input = draft();
    const requested = {
      label: outfit.name,
      outfit_id: outfit.id,
      value: { mode: 'REQUIRED' as const, name: outfit.name },
      media_ids: [uploaded.media_id],
      reference_image: { ...outfit.reference_image!, url: 'https://invalid.example/injected.jpg' },
    };
    input.questions[0]!.options[0] = requested;
    await expect(test.run({ kind: 'save', input })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { reason: 'CATALOG_OUTFIT_MEDIA_NOT_ALLOWED' },
    });
    requested.media_ids = [];
    const saved = await test.run({ kind: 'save', input });
    let state = await test.get();
    const proposal = state.proposals.find((item) => item.id === saved.proposal_id)!;
    const expected = {
      outfit_id: outfit.id,
      reference_image: outfit.reference_image,
      media_ids: [],
    };
    expect(proposal.questions[0]!.options[0]).toMatchObject(expected);
    expect(await test.repository.media!(test.trip.id, uploaded.media_id)).toBeInstanceOf(Blob);
    await test.run({
      kind: 'open',
      proposal_id: proposal.id,
      attributes: ['GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    state = await test.get();
    const round = state.proposals[0]!.rounds[0]!;
    expect(round.questions?.[0]?.options[0]).toMatchObject(expected);
    await test.run({
      kind: 'vote',
      poll_id: round.id,
      answers: [{ attribute: 'GARMENT', option_id: proposal.questions[0]!.options[0]!.id }],
    });
    state = await test.get();
    expect(state.proposals[0]!.questions[0]!.options[0]).toMatchObject(expected);
    expect(state.proposals[0]!.rounds[0]!.questions?.[0]?.options[0]).toMatchObject(expected);
    expect(state.proposals[0]!.rounds[0]!.tally.GARMENT?.total_votes).toBe(1);
  });

  it('rejects stale or invalid outfit links and detaches images when a garment becomes manual', async () => {
    const test = await setup();
    const input = draft();
    for (const option of [
      { outfit_id: 'not-in-catalog', value: { mode: 'REQUIRED' as const, name: 'Áo dài' } },
      { outfit_id: 'ao-dai', value: { mode: 'REQUIRED' as const, name: 'Áo nhóm riêng' } },
      { outfit_id: 'ao-dai', value: { mode: 'FREE' as const } },
    ]) {
      input.questions[0]!.options[0] = {
        label: 'Trang phục',
        ...option,
      } as DraftInput['questions'][number]['options'][number];
      const before = await test.get();
      await expect(test.run({ kind: 'save', input })).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
      expect(await test.get()).toEqual(before);
    }
    input.questions[0]!.options[0] = {
      label: 'Áo dài',
      outfit_id: 'ao-dai',
      value: { mode: 'REQUIRED', name: ' ÁO   DÀI ' },
    };
    const saved = await test.run({ kind: 'save', input });
    let proposal = (await test.get()).proposals.find((item) => item.id === saved.proposal_id)!;
    expect(proposal.questions[0]!.options[0]!.reference_image).toBeTruthy();
    input.questions[0]!.options[0] = {
      label: 'Áo nhóm riêng',
      outfit_id: null,
      value: { mode: 'REQUIRED', name: 'Áo nhóm riêng' },
    };
    await test.run({
      kind: 'save',
      proposalId: proposal.id,
      expected_version: proposal.version,
      input,
    });
    proposal = (await test.get()).proposals.find((item) => item.id === saved.proposal_id)!;
    expect(proposal.questions[0]!.options[0]).toMatchObject({
      outfit_id: null,
      reference_image: null,
      value: { name: 'Áo nhóm riêng' },
    });
    await test.run({
      kind: 'add-option',
      proposal_id: proposal.id,
      attribute: 'GARMENT',
      label: 'Áo bà ba',
      value: { mode: 'REQUIRED', name: 'Áo bà ba' },
      outfit_id: 'ao-ba-ba',
      media_ids: [],
    });
    expect((await test.get()).proposals[0]!.questions[0]!.options.at(-1)).toMatchObject({
      outfit_id: 'ao-ba-ba',
      reference_image: { usage_status: 'REFERENCE_ONLY' },
    });
  });

  it.each<{ attribute: Attribute; value: Rule; reason: string }>([
    { attribute: 'COLOR', value: { mode: 'INHERIT' }, reason: 'POLL_COLOR_MUST_BE_FIXED_OR_FREE' },
    {
      attribute: 'GARMENT',
      value: { mode: 'RECOMMENDED', name: 'Áo nhóm', accepted_variants: [] },
      reason: 'POLL_GARMENT_MUST_BE_REQUIRED_OR_FREE',
    },
    {
      attribute: 'GARMENT',
      value: { mode: 'INHERIT' },
      reason: 'POLL_GARMENT_MUST_BE_REQUIRED_OR_FREE',
    },
  ])(
    'rejects $attribute $value.mode when publishing or adding a new poll option',
    async ({ attribute, value, reason }) => {
      const test = await setup();
      const input = draft(true);
      input.questions.find((question) => question.attribute === attribute)!.options[0]!.value =
        value;
      const saved = await test.run({ kind: 'save', input });
      const before = await test.get();
      const error = { code: 'VALIDATION_FAILED', status: 400, details: { reason } };
      await expect(
        test.run({
          kind: 'open',
          proposal_id: saved.proposal_id!,
          attributes: ['COLOR', 'GARMENT'],
          closes_at: new Date(Date.now() + 60_000).toISOString(),
        }),
      ).rejects.toMatchObject(error);
      expect(await test.get()).toEqual(before);
      const proposal = before.proposals[0]!;
      await test.run({
        kind: 'save',
        proposalId: proposal.id,
        expected_version: proposal.version,
        input: draft(true),
      });
      await test.run({
        kind: 'open',
        proposal_id: proposal.id,
        attributes: ['COLOR', 'GARMENT'],
        closes_at: new Date(Date.now() + 60_000).toISOString(),
      });
      const opened = await test.get();
      await expect(
        test.run({
          kind: 'add-option',
          proposal_id: proposal.id,
          attribute,
          label: 'Phương án mới',
          value,
          media_ids: [],
        }),
      ).rejects.toMatchObject(error);
      expect(await test.get()).toEqual(opened);
    },
  );

  it.each<Rule>([
    { mode: 'FREE' },
    { mode: 'INHERIT' },
    { mode: 'RECOMMENDED', name: 'Áo nhóm', accepted_variants: ['Áo polo'] },
  ])('keeps direct $mode garments available and unchanged by poll restrictions', async (value) => {
    const test = await setup();
    const input = draft();
    input.questions[0]!.options = [{ label: 'Quy ước trực tiếp', value }];
    const saved = await test.run({ kind: 'save', input });
    const state = await test.get();
    const proposal = state.proposals[0]!;
    await test.run({
      kind: 'decide',
      proposal_id: saved.proposal_id!,
      direct: true,
      selections: { GARMENT: proposal.questions[0]!.options[0]!.id },
      expected_scope_version: 0,
    });
    const confirmed = await test.get();
    expect(confirmed.decisions[0]).toMatchObject({
      values: { GARMENT: value },
      origins: { GARMENT: 'DIRECT' },
    });
    expect(confirmed.proposals[0]!.questions[0]!.options[0]!.value).toEqual(value);
  });

  it('accepts a FREE color contribution before the first vote and locks it after voting', async () => {
    const test = await setup();
    const proposal = await test.create(true);
    await test.run({
      kind: 'open',
      proposal_id: proposal.id,
      attributes: ['COLOR', 'GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    await test.run({
      kind: 'add-option',
      proposal_id: proposal.id,
      attribute: 'COLOR',
      label: 'Tự do',
      value: { mode: 'FREE' },
      media_ids: [],
    });
    const current = await test.get();
    const round = current.proposals[0]!.rounds[0]!;
    const color = round
      .questions!.find((question) => question.attribute === 'COLOR')!
      .options.at(-1)!;
    expect(color.value).toEqual({ mode: 'FREE' });
    await test.run({
      kind: 'vote',
      poll_id: round.id,
      answers: [
        { attribute: 'COLOR', option_id: color.id },
        { attribute: 'GARMENT', option_id: firstOptions(current).GARMENT! },
      ],
    });
    await expect(
      test.run({
        kind: 'add-option',
        proposal_id: proposal.id,
        attribute: 'COLOR',
        label: 'Một lựa chọn mới',
        value: { mode: 'FREE' },
        media_ids: [],
      }),
    ).rejects.toMatchObject({ code: 'DRESSCODE_CONTENT_LOCKED' });
  });

  it('publishes named required garments without variants and accepts the same member contribution', async () => {
    const test = await setup();
    const input = draft();
    input.questions[0]!.options = [
      { label: 'Áo dài', value: { mode: 'REQUIRED', name: 'Áo dài' } },
      { label: 'Sơ mi', value: { mode: 'REQUIRED', name: 'Sơ mi' } },
    ];
    const saved = await test.run({ kind: 'save', input });
    await test.run({
      kind: 'open',
      proposal_id: saved.proposal_id!,
      attributes: ['GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    const member: Membership = {
      ...test.members[0]!,
      id: 'member-2',
      user_id: 'user-2',
      role: 'MEMBER',
    };
    test.members.push(member);
    test.actor(member, false);
    await test.run({
      kind: 'add-option',
      proposal_id: saved.proposal_id!,
      attribute: 'GARMENT',
      label: 'Áo nhóm',
      value: { mode: 'REQUIRED', name: 'Áo nhóm' },
      media_ids: [],
    });
    const current = await test.get();
    const proposal = current.proposals[0]!;
    const garment = { mode: 'REQUIRED', name: 'Áo nhóm', accepted_variants: [] };
    expect(proposal.questions[0]!.options[2]!.value).toEqual(garment);
    expect(proposal.rounds[0]!.questions?.[0]!.options[2]!.value).toEqual(garment);
    expect(input.questions[0]!.options[0]!.value).toEqual({
      mode: 'REQUIRED',
      name: 'Áo dài',
    });
  });

  it('uses current roles, lets a member propose before voting, and never unlocks after a voter leaves', async () => {
    const test = await setup();
    const proposal = await test.create();
    const owner = test.members[0]!;
    const member: Membership = { ...owner, id: 'member-2', user_id: 'user-2', role: 'MEMBER' };
    test.members.push(member);
    test.actor(member, false);
    const asset = await test.repository.uploadMedia!(
      test.trip.id,
      new File(['image'], 'ao-dai.png', { type: 'image/png' }),
    );
    await test.run({
      kind: 'add-option',
      proposal_id: proposal.id,
      attribute: 'GARMENT',
      label: 'Cách tân',
      value: { mode: 'REQUIRED', name: 'Cách tân', accepted_variants: [] },
      media_ids: [asset.media_id],
      description: 'Có ảnh tham khảo',
    });
    expect((await test.get()).proposals[0]!.questions[0]!.options).toHaveLength(3);
    await expect(
      test.run({
        kind: 'decide',
        proposal_id: proposal.id,
        direct: true,
        selections: { GARMENT: proposal.questions[0]!.options[0]!.id },
        expected_scope_version: 0,
      }),
    ).rejects.toMatchObject({ code: 'OWNER_REQUIRED' });
    test.actor(owner);
    await test.run({
      kind: 'open',
      proposal_id: proposal.id,
      attributes: ['GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    test.actor(member, false);
    const current = await test.get();
    await test.run({
      kind: 'vote',
      poll_id: current.proposals[0]!.rounds[0]!.id,
      answers: [{ attribute: 'GARMENT', option_id: proposal.questions[0]!.options[0]!.id }],
    });
    member.left_at = new Date().toISOString();
    test.actor(owner);
    const afterLeave = await test.get();
    expect(afterLeave.proposals[0]!.rounds[0]!.tally.GARMENT?.total_votes).toBe(0);
    expect(afterLeave.proposals[0]!.content_locked).toBe(true);
    await expect(
      test.run({
        kind: 'add-option',
        proposal_id: proposal.id,
        attribute: 'GARMENT',
        label: 'Khác',
        value: { mode: 'FREE' },
        media_ids: [],
      }),
    ).rejects.toMatchObject({ code: 'DRESSCODE_CONTENT_LOCKED' });
    await test.run({ kind: 'media-hide', media_id: asset.media_id, reason: 'Không phù hợp' });
    await expect(test.repository.media!(test.trip.id, asset.media_id)).rejects.toMatchObject({
      status: 404,
    });
    expect((await test.get()).proposals[0]!.questions[0]!.options[2]!.media_ids).toEqual([
      asset.media_id,
    ]);
  });

  it.each(['COLOR', 'GARMENT'] as const)(
    'requires both answers, keeps separate tallies and applies a free %s with the other winning choice',
    async (attribute) => {
      const now = Date.now();
      const time = vi.spyOn(Date, 'now').mockReturnValue(now);
      const test = await setup();
      const input = draft(true);
      input.questions.find((question) => question.attribute === attribute)!.options[1] = {
        label: 'Tự do',
        value: { mode: 'FREE' },
      };
      const saved = await test.run({ kind: 'save', input });
      const proposal = (await test.get()).proposals[0]!;
      await test.run({
        kind: 'open',
        proposal_id: proposal.id,
        attributes: ['COLOR', 'GARMENT'],
        closes_at: new Date(now + 1000).toISOString(),
      });
      let state = await test.get();
      const selections = firstOptions(state);
      selections[attribute] = proposal.questions.find(
        (question) => question.attribute === attribute,
      )!.options[1]!.id;
      await expect(
        test.run({
          kind: 'vote',
          poll_id: state.proposals[0]!.rounds[0]!.id,
          answers: [{ attribute: 'COLOR', option_id: selections.COLOR! }],
        }),
      ).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
        details: { reason: 'ALL_ROUND_ANSWERS_REQUIRED' },
      });
      expect(await test.get()).toEqual(state);
      expect(state.proposals[0]!.content_locked).toBe(false);
      await test.run({
        kind: 'vote',
        poll_id: state.proposals[0]!.rounds[0]!.id,
        answers: [
          { attribute: 'COLOR', option_id: selections.COLOR! },
          { attribute: 'GARMENT', option_id: selections.GARMENT! },
        ],
      });
      state = await test.get();
      expect(state.proposals[0]!.rounds[0]!.tally.COLOR).toMatchObject({
        counts: { [selections.COLOR!]: 1 },
        total_votes: 1,
      });
      expect(state.proposals[0]!.rounds[0]!.tally.GARMENT).toMatchObject({
        counts: { [selections.GARMENT!]: 1 },
        total_votes: 1,
      });
      expect(state.proposals[0]!.rounds[0]!.completed_member_count).toBe(1);
      expect(state.proposals[0]!.rounds[0]!.status).toBe('OPEN');
      expect(state.decisions).toHaveLength(0);
      time.mockReturnValue(now + 2000);
      await test.run({
        kind: 'decide',
        proposal_id: saved.proposal_id!,
        direct: false,
        selections,
        expected_scope_version: 0,
      });
      const confirmed = await test.get();
      expect(confirmed.decisions[0]!.origins).toEqual({ COLOR: 'POLL', GARMENT: 'POLL' });
      expect(confirmed.decisions[0]!.values).toEqual({
        COLOR: attribute === 'COLOR' ? { mode: 'FREE' } : proposal.questions[0]!.options[0]!.value,
        GARMENT:
          attribute === 'GARMENT' ? { mode: 'FREE' } : proposal.questions[1]!.options[0]!.value,
      });
      expect(
        Object.values(confirmed.effective_by_activity).every(
          (effective) =>
            effective[attribute === 'COLOR' ? 'color' : 'garment']?.rule?.mode === 'FREE',
        ),
      ).toBe(true);
    },
  );

  it('rejects empty, duplicate and invalid answers without changing any votes', async () => {
    const test = await setup();
    const proposal = await test.create(true);
    await test.run({
      kind: 'open',
      proposal_id: proposal.id,
      attributes: ['COLOR', 'GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    const before = await test.get();
    const selections = firstOptions(before);
    const color = { attribute: 'COLOR' as const, option_id: selections.COLOR! };
    for (const answers of [
      [],
      [color, color],
      [color, { attribute: 'GARMENT' as const, option_id: 'does-not-exist' }],
    ]) {
      await expect(
        test.run({
          kind: 'vote',
          poll_id: before.proposals[0]!.rounds[0]!.id,
          answers,
        }),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
      expect(await test.get()).toEqual(before);
    }
  });

  it.each(['TRIP', 'ACTIVITY'] as const)(
    'preserves voted provenance when a direct choice targets %s scope',
    async (scopeType) => {
      const test = await setup();
      const proposal = await test.create();
      await test.run({
        kind: 'open',
        proposal_id: proposal.id,
        attributes: ['GARMENT'],
        closes_at: new Date(Date.now() + 60_000).toISOString(),
      });
      let state = await test.get();
      const selections = firstOptions(state);
      await test.run({
        kind: 'vote',
        poll_id: state.proposals[0]!.rounds[0]!.id,
        answers: [{ attribute: 'GARMENT', option_id: selections.GARMENT! }],
      });
      await test.run({
        kind: 'decide',
        proposal_id: proposal.id,
        direct: false,
        selections,
        expected_scope_version: 0,
      });
      state = await test.get();
      const official = state.decisions.find((decision) => decision.active)!;
      const target = state.activities[0]!;
      const input = draft();
      input.scope_type = scopeType;
      if (scopeType === 'ACTIVITY') input.target_id = target.id;
      else input.base_decision_id = official.id;
      input.questions[0]!.options = [{ label: 'Tự do', value: { mode: 'FREE' } }];
      const result = await test.run({ kind: 'save', input });
      state = await test.get();
      const replacement = state.proposals.find((item) => item.id === result.proposal_id)!;
      const command: Command = {
        kind: 'decide',
        proposal_id: replacement.id,
        direct: true,
        selections: { GARMENT: replacement.questions[0]!.options[0]!.id },
        expected_scope_version: scopeType === 'TRIP' ? official.scope_version : 0,
      };
      if (scopeType === 'TRIP') {
        expect(replacement.requires_revote_attributes).toEqual(['GARMENT']);
        await expect(test.run(command)).rejects.toMatchObject({ code: 'REVOTE_REQUIRED' });
        expect(await test.get()).toEqual(state);
        return;
      }
      expect(replacement.requires_revote_attributes).toEqual([]);
      await test.run(command);
      const confirmed = await test.get();
      expect(confirmed.decisions.find((decision) => decision.id === official.id)).toEqual(official);
      expect(confirmed.decisions.filter((decision) => decision.active)).toHaveLength(2);
      expect(confirmed.effective_by_activity[target.id]?.garment?.rule).toEqual({
        mode: 'FREE',
      });
      expect(confirmed.activities.length).toBeGreaterThan(1);
      for (const activity of confirmed.activities.filter((activity) => activity.id !== target.id))
        expect(confirmed.effective_by_activity[activity.id]?.garment).toMatchObject({
          source: official.id,
          rule: official.values.GARMENT,
        });
    },
  );

  it('recomputes session coverage after an override and restores automatic timing when cleared', async () => {
    const test = await setup();
    const activity = (await test.get()).activities.find(
      (item) => item.local_hour !== null && item.plan_date !== null,
    )!;
    const input = draft();
    input.scope_type = 'SESSION';
    input.plan_date = activity.plan_date;
    input.session = activity.session;
    input.questions[0]!.options = [input.questions[0]!.options[0]!];
    const saved = await test.run({ kind: 'save', input });
    let current = await test.get();
    const proposal = current.proposals.find((item) => item.id === saved.proposal_id)!;
    await test.run({
      kind: 'decide',
      proposal_id: proposal.id,
      direct: true,
      selections: { GARMENT: proposal.questions[0]!.options[0]!.id },
      expected_scope_version: 0,
    });
    expect((await test.get()).effective_by_activity[activity.id]?.garment?.rule).toMatchObject({
      name: 'Áo dài',
    });
    const assigned = activity.session === 'EVENING' ? 'MORNING' : 'EVENING';
    await test.run({ kind: 'set-session', activity_id: activity.id, session: assigned });
    current = await test.get();
    expect(current.activities.find((item) => item.id === activity.id)).toMatchObject({
      session: assigned,
      manual_session: assigned,
      session_source: 'MANUAL',
    });
    expect(current.effective_by_activity[activity.id]?.garment).toBeUndefined();
    await test.run({ kind: 'set-session', activity_id: activity.id, session: null });
    current = await test.get();
    expect(current.activities.find((item) => item.id === activity.id)).toMatchObject({
      session: activity.session,
      manual_session: null,
      session_source: 'AUTO',
    });
    expect(current.effective_by_activity[activity.id]?.garment?.rule).toMatchObject({
      name: 'Áo dài',
    });
    const member: Membership = {
      ...test.members[0]!,
      id: 'member-2',
      user_id: 'user-2',
      role: 'MEMBER',
    };
    test.members.push(member);
    test.actor(member, false);
    await expect(
      test.run({ kind: 'set-session', activity_id: activity.id, session: 'AFTERNOON' }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });

  it('rejects a garment-only selection change that would silently alter the official colour coverage', async () => {
    const test = await setup();
    const proposal = await test.create(true);
    await test.run({
      kind: 'open',
      proposal_id: proposal.id,
      attributes: ['COLOR', 'GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    let state = await test.get();
    const selections = firstOptions(state);
    await test.run({
      kind: 'vote',
      poll_id: state.proposals[0]!.rounds[0]!.id,
      answers: [
        { attribute: 'COLOR', option_id: selections.COLOR! },
        { attribute: 'GARMENT', option_id: selections.GARMENT! },
      ],
    });
    await test.run({
      kind: 'decide',
      proposal_id: proposal.id,
      direct: false,
      selections,
      expected_scope_version: 0,
    });
    state = await test.get();
    const input = draft();
    input.selection_mode = 'SELECTED';
    input.activity_ids = [state.activities[0]!.id];
    const conflict = {
      code: 'STATE_CONFLICT',
      details: { reason: 'SCOPE_CHANGE_REQUIRES_ATTRIBUTES', missing_attributes: ['COLOR'] },
    };
    await expect(
      test.repository.preview(test.trip.id, input, state.plan_version),
    ).rejects.toMatchObject(conflict);
    await expect(test.run({ kind: 'save', input })).rejects.toMatchObject(conflict);
    input.selection_mode = 'ALL';
    input.activity_ids = [];
    input.base_decision_id = state.decisions.find((decision) => decision.active)!.id;
    await expect(test.run({ kind: 'save', input })).resolves.toMatchObject({
      proposal_id: expect.any(String),
    });
    expect((await test.get()).decisions.filter((decision) => decision.active)).toHaveLength(1);
  });

  it('offers advisory swatches without writes and uses one chosen colour in direct and poll flows', async () => {
    const test = await setup();
    const before = await test.get();
    const recommended = await test.repository.recommendations!(test.trip.id, {
      scope_type: 'TRIP',
      selection_mode: 'ALL',
      activity_ids: [],
    });
    expect(recommended.colors.length).toBeGreaterThan(2);
    expect(
      recommended.colors.every(
        (color) => color.source === 'MOCK' && color.context_label === 'Bảng màu tham khảo',
      ),
    ).toBe(true);
    expect((await test.get()).plan_version).toBe(before.plan_version);
    const first = recommended.colors[0]!;
    const second = recommended.colors[1]!;
    const input: DraftInput = {
      scope_type: 'TRIP',
      selection_mode: 'ALL',
      activity_ids: [],
      title: 'Màu trực tiếp',
      instruction: 'Một ghi chú chung.',
      required_attributes: ['COLOR'],
      questions: [
        {
          attribute: 'COLOR',
          options: [
            {
              label: first.name_vi,
              value: { mode: 'FIXED', primary_color: { name_vi: first.name_vi, hex: first.hex } },
            },
          ],
        },
      ],
    };
    let saved = await test.run({ kind: 'save', input });
    let state = await test.get();
    let proposal = state.proposals.find((item) => item.id === saved.proposal_id)!;
    await test.run({
      kind: 'decide',
      proposal_id: proposal.id,
      direct: true,
      selections: { COLOR: proposal.questions[0]!.options[0]!.id },
      expected_scope_version: 0,
    });
    state = await test.get();
    expect(state.decisions.find((decision) => decision.active)).toMatchObject({
      values: {
        COLOR: { mode: 'FIXED', primary_color: { name_vi: first.name_vi, hex: first.hex } },
      },
      origins: { COLOR: 'DIRECT' },
    });
    input.title = 'Màu bình chọn';
    input.questions[0]!.options.push({
      label: second.name_vi,
      value: { mode: 'FIXED', primary_color: { name_vi: second.name_vi, hex: second.hex } },
    });
    input.base_decision_id = state.decisions.find((decision) => decision.active)!.id;
    saved = await test.run({ kind: 'save', input });
    state = await test.get();
    proposal = state.proposals.find((item) => item.id === saved.proposal_id)!;
    await test.run({
      kind: 'open',
      proposal_id: proposal.id,
      attributes: ['COLOR'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    state = await test.get();
    const round = state.proposals.find((item) => item.id === proposal.id)!.rounds[0]!;
    const chosen = proposal.questions[0]!.options[1]!.id;
    await test.run({
      kind: 'vote',
      poll_id: round.id,
      answers: [{ attribute: 'COLOR', option_id: chosen }],
    });
    expect(
      (await test.get()).decisions.find((decision) => decision.active)?.values.COLOR,
    ).toMatchObject({ primary_color: { hex: first.hex } });
    await test.run({
      kind: 'decide',
      proposal_id: proposal.id,
      direct: false,
      selections: { COLOR: chosen },
      expected_scope_version: 1,
    });
    expect((await test.get()).decisions.find((decision) => decision.active)).toMatchObject({
      values: {
        COLOR: { mode: 'FIXED', primary_color: { name_vi: second.name_vi, hex: second.hex } },
      },
      origins: { COLOR: 'POLL' },
    });
  });

  it('rejects a recommendation subset outside the chosen session', async () => {
    const test = await setup();
    const activity = (await test.get()).activities.find(
      (item) => item.local_hour !== null && item.plan_date !== null,
    )!;
    await expect(
      test.repository.recommendations!(test.trip.id, {
        scope_type: 'SESSION',
        plan_date: activity.plan_date,
        session: activity.session === 'EVENING' ? 'MORNING' : 'EVENING',
        selection_mode: 'SELECTED',
        activity_ids: [activity.id],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});
