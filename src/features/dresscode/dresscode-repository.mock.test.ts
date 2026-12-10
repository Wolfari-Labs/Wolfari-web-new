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
async function planWithLegacyRule(tripId: string) {
  const plans = createMockPlanRepository();
  const current = await plans.get(tripId);
  await plans.createDressCode(tripId, current.plan_version, {
    scopeType: 'TRIP',
    planDate: null,
    activityId: null,
    label: 'Áo nhóm đã lưu',
    description: null,
  });
  return plans.get(tripId);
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
    const plan = await planWithLegacyRule(trip.id);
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
    const seed = await planWithLegacyRule(test.trip.id);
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

  it('keeps a proposed edit to a directly confirmed rule pending until its poll is explicitly confirmed', async () => {
    const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const test = await setup();
    const official = await test.create();
    await test.run({
      kind: 'decide',
      proposal_id: official.id,
      direct: true,
      selections: { GARMENT: official.questions[0]!.options[0]!.id },
      expected_scope_version: 0,
    });
    const confirmed = await test.get();
    const base = confirmed.decisions.find((decision) => decision.active)!;
    const input = { ...draft(), title: 'Đề xuất chỉnh sửa', base_decision_id: base.id };
    await expect(
      test.repository.preview(test.trip.id, input, confirmed.plan_version),
    ).resolves.toMatchObject({ requires_revote_attributes: ['GARMENT'] });
    expect(await test.get()).toEqual(confirmed);
    const saved = await test.run({
      kind: 'save',
      input,
    });
    let state = await test.get();
    const replacement = state.proposals.find((proposal) => proposal.id === saved.proposal_id)!;
    expect(replacement).toMatchObject({
      status: 'DRAFT',
      base_decision_id: base.id,
      can_confirm: false,
      requires_revote_attributes: ['GARMENT'],
      cannot_confirm_reason: 'REQUIRES_REVOTE',
    });
    expect(state.decisions).toEqual(confirmed.decisions);
    await expect(
      test.run({
        kind: 'decide',
        proposal_id: replacement.id,
        direct: true,
        selections: { GARMENT: replacement.questions[0]!.options[1]!.id },
        expected_scope_version: base.scope_version,
      }),
    ).rejects.toMatchObject({
      code: 'REVOTE_REQUIRED',
      details: { reason: 'REQUIRES_REVOTE' },
    });
    expect(await test.get()).toEqual(state);
    await test.run({
      kind: 'open',
      proposal_id: replacement.id,
      attributes: ['GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    state = await test.get();
    await test.run({
      kind: 'vote',
      poll_id: state.proposals.find((proposal) => proposal.id === replacement.id)!.rounds[0]!.id,
      answers: [{ attribute: 'GARMENT', option_id: replacement.questions[0]!.options[1]!.id }],
    });
    state = await test.get();
    expect(state.decisions).toEqual(confirmed.decisions);
    expect(state.proposals.filter((proposal) => proposal.status === 'CONFIRMED')).toHaveLength(1);
    expect(state.proposals.find((proposal) => proposal.id === replacement.id)).toMatchObject({
      status: 'VOTING',
      can_confirm: false,
    });
    time.mockReturnValue(
      Date.parse(
        state.proposals.find((proposal) => proposal.id === replacement.id)!.rounds[0]!.closes_at,
      ),
    );
    await test.run({
      kind: 'decide',
      proposal_id: replacement.id,
      direct: false,
      selections: { GARMENT: replacement.questions[0]!.options[1]!.id },
      expected_scope_version: base.scope_version,
    });
    const applied = await test.get();
    expect(applied.proposals).toHaveLength(2);
    expect(applied.decisions.filter((decision) => decision.active)).toHaveLength(1);
    expect(applied.decisions.find((decision) => decision.id === base.id)?.active).toBe(false);
    expect(applied.decisions.find((decision) => decision.active)).toMatchObject({
      proposal_id: replacement.id,
      origins: { GARMENT: 'POLL' },
    });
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

  async function replacementSetup(
    memberCount: number,
    format: 'single' | 'paired' | 'separate' = 'paired',
    askedAttributes?: Attribute[],
  ) {
    const test = await setup();
    const owner = test.members[0]!;
    for (let index = 1; index < memberCount; index++)
      test.members.push({
        ...structuredClone(owner),
        id: `majority-member-${index}`,
        user_id: `majority-user-${index}`,
        role: 'MEMBER',
      });
    const input = format === 'paired' ? pairedDraft() : draft(format === 'separate');
    const first = await test.run({ kind: 'save', input });
    const original = (await test.get()).proposals.find(
      (proposal) => proposal.id === first.proposal_id,
    )!;
    await test.run({
      kind: 'decide',
      proposal_id: original.id,
      direct: true,
      selections: Object.fromEntries(
        original.questions.map((question) => [question.attribute, question.options[0]!.id]),
      ),
      expected_scope_version: 0,
    });
    const official = await test.get();
    const base = official.decisions.find((decision) => decision.active)!;
    const saved = await test.run({
      kind: 'save',
      input: { ...input, title: 'Đề xuất thay dresscode', base_decision_id: base.id },
    });
    await test.run({
      kind: 'open',
      proposal_id: saved.proposal_id!,
      attributes: askedAttributes ?? input.required_attributes,
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    const opened = await test.get();
    const proposal = opened.proposals.find((item) => item.id === saved.proposal_id)!;
    const round = proposal.rounds[0]!;
    const selections = (index: number) =>
      Object.fromEntries(
        proposal.questions.map((question) => [question.attribute, question.options[index]!.id]),
      );
    async function vote(member: Membership, indices: number | Partial<Record<Attribute, number>>) {
      test.actor(member);
      await test.run({
        kind: 'vote',
        poll_id: round.id,
        answers: proposal.required_attributes.map((attribute) => ({
          attribute,
          option_id: proposal.questions.find((question) => question.attribute === attribute)!
            .options[typeof indices === 'number' ? indices : indices[attribute]!]!.id,
        })),
      });
    }
    function decide(index = 1) {
      test.actor(owner);
      return test.run({
        kind: 'decide',
        proposal_id: proposal.id,
        direct: false,
        selections: selections(index),
        expected_scope_version: base.scope_version,
      });
    }
    return { ...test, original, official, base, proposal, round, vote, decide, owner };
  }

  it.each([3, 4])(
    'requires four of six members for a replacement and preserves the old decision with %s supporters',
    async (supporters) => {
      const now = Date.now();
      const time = vi.spyOn(Date, 'now').mockReturnValue(now);
      const test = await replacementSetup(6);
      expect(test.round.closes_at).toBe(new Date(now + 24 * 3_600_000).toISOString());
      for (const [index, member] of test.members.entries())
        await test.vote(member, index < supporters ? 1 : 0);
      test.actor(test.owner);
      const beforeDeadline = await test.get();
      const pending = beforeDeadline.proposals.find(
        (proposal) => proposal.id === test.proposal.id,
      )!;
      expect(pending).toMatchObject({
        can_confirm: false,
        cannot_confirm_reason: 'REPLACEMENT_VOTE_OPEN',
        replacement_vote: {
          eligible_voter_count: 6,
          required_votes: 4,
          deadline_reached: false,
          has_majority: supporters === 4,
          support_count: supporters,
        },
      });
      await expect(test.decide()).rejects.toMatchObject({
        details: { reason: 'REPLACEMENT_VOTE_OPEN' },
      });
      expect((await test.get()).decisions).toEqual(test.official.decisions);
      time.mockReturnValue(Date.parse(test.round.closes_at) - 1);
      await expect(test.decide()).rejects.toMatchObject({
        details: { reason: 'REPLACEMENT_VOTE_OPEN' },
      });
      time.mockReturnValue(Date.parse(test.round.closes_at));
      const atDeadline = await test.get();
      expect(
        atDeadline.proposals.find((proposal) => proposal.id === test.proposal.id),
      ).toMatchObject({
        replacement_vote: { deadline_reached: true, required_votes: 4 },
      });
      expect(atDeadline.decisions).toEqual(test.official.decisions);
      if (supporters === 3) {
        await expect(test.decide()).rejects.toMatchObject({
          details: { reason: 'REPLACEMENT_MAJORITY_REQUIRED' },
        });
        expect((await test.get()).decisions).toEqual(test.official.decisions);
      } else {
        await test.decide();
        const applied = await test.get();
        expect(applied.decisions.filter((decision) => decision.active)).toHaveLength(1);
        expect(applied.decisions.find((decision) => decision.active)?.proposal_id).toBe(
          test.proposal.id,
        );
        await expect(
          test.run({
            kind: 'decide',
            proposal_id: test.proposal.id,
            direct: false,
            selections: Object.fromEntries(
              test.proposal.questions.map((question) => [
                question.attribute,
                question.options[1]!.id,
              ]),
            ),
            expected_scope_version: test.base.scope_version + 1,
          }),
        ).rejects.toMatchObject({ code: 'STATE_CONFLICT' });
        expect((await test.get()).decisions).toEqual(applied.decisions);
      }
    },
  );

  it('keeps the old dresscode when only two of ten members vote for a new choice', async () => {
    const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const test = await replacementSetup(10, 'single');
    for (const member of test.members.slice(0, 2)) await test.vote(member, 1);
    time.mockReturnValue(Date.parse(test.round.closes_at));
    test.actor(test.owner);
    const closed = await test.get();
    expect(closed.proposals.find((proposal) => proposal.id === test.proposal.id)).toMatchObject({
      can_confirm: false,
      replacement_vote: {
        eligible_voter_count: 10,
        required_votes: 6,
        support_count: 2,
        has_majority: false,
      },
    });
    await expect(test.decide()).rejects.toMatchObject({
      details: { reason: 'REPLACEMENT_MAJORITY_REQUIRED' },
    });
    expect((await test.get()).decisions).toEqual(test.official.decisions);
  });

  it('requires the same members to support a complete replacement across independent questions', async () => {
    const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const test = await replacementSetup(5, 'separate');
    for (const [index, member] of test.members.entries())
      await test.vote(member, {
        COLOR: index < 3 ? 1 : 0,
        GARMENT: index < 2 ? 0 : 1,
      });
    time.mockReturnValue(Date.parse(test.round.closes_at));
    test.actor(test.owner);
    const closed = await test.get();
    const proposal = closed.proposals.find((candidate) => candidate.id === test.proposal.id)!;
    expect(proposal.rounds[0]!.tally.COLOR?.counts[proposal.questions[0]!.options[1]!.id]).toBe(3);
    expect(proposal.rounds[0]!.tally.GARMENT?.counts[proposal.questions[1]!.options[1]!.id]).toBe(
      3,
    );
    expect(proposal.replacement_vote).toMatchObject({
      required_votes: 3,
      support_count: 2,
      has_majority: false,
    });
    await expect(test.decide()).rejects.toMatchObject({
      details: { reason: 'REPLACEMENT_MAJORITY_REQUIRED' },
    });
    expect((await test.get()).decisions).toEqual(test.official.decisions);
  });

  it('asks every replacement attribute in a full new ballot even when a client requests a subset', async () => {
    const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const test = await replacementSetup(6, 'separate', ['GARMENT']);
    expect(test.round.attributes).toEqual(['COLOR', 'GARMENT']);
    for (const [index, member] of test.members.entries())
      await test.vote(member, index < 3 ? 1 : 0);
    time.mockReturnValue(Date.parse(test.round.closes_at));
    test.actor(test.owner);
    const closed = await test.get();
    const firstRound = closed.proposals.find((proposal) => proposal.id === test.proposal.id)!
      .rounds[0]!;
    await expect(test.decide()).rejects.toMatchObject({
      details: { reason: 'REPLACEMENT_MAJORITY_REQUIRED' },
    });
    await test.run({
      kind: 'open',
      proposal_id: test.proposal.id,
      attributes: ['COLOR'],
      closes_at: new Date(Date.now() - 1000).toISOString(),
    });
    const reopened = await test.get();
    const proposal = reopened.proposals.find((candidate) => candidate.id === test.proposal.id)!;
    expect(proposal.rounds[0]).toEqual(firstRound);
    expect(proposal.rounds[1]).toMatchObject({
      attributes: ['COLOR', 'GARMENT'],
      closes_at: new Date(Date.parse(test.round.closes_at) + 24 * 3_600_000).toISOString(),
      completed_member_count: 0,
    });
    expect(proposal.ready_results).toEqual({});
    expect(proposal.replacement_vote).toMatchObject({
      support_count: 0,
      has_majority: false,
    });
    expect(reopened.decisions).toEqual(test.official.decisions);
    for (const member of test.members.slice(0, 4)) {
      test.actor(member);
      await test.run({
        kind: 'vote',
        poll_id: proposal.rounds[1]!.id,
        answers: proposal.questions.map((question) => ({
          attribute: question.attribute,
          option_id: question.options[1]!.id,
        })),
      });
    }
    time.mockReturnValue(Date.parse(proposal.rounds[1]!.closes_at));
    await test.decide();
    expect((await test.get()).decisions.filter((decision) => decision.active)).toMatchObject([
      { proposal_id: proposal.id },
    ]);
  });

  it.each(['leave-before', 'join-at-cutoff', 'leave-after'] as const)(
    'uses membership at the replacement cutoff when members %s',
    async (change) => {
      const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
      const test = await replacementSetup(change === 'join-at-cutoff' ? 5 : 6);
      for (const member of test.members.slice(0, 3)) await test.vote(member, 1);
      const cutoff = Date.parse(test.round.closes_at);
      if (change === 'join-at-cutoff')
        test.members.push({
          ...structuredClone(test.owner),
          id: 'joins-at-cutoff',
          user_id: 'joins-at-cutoff-user',
          role: 'MEMBER',
          joined_at: test.round.closes_at,
        });
      else
        test.members.at(-1)!.left_at = new Date(
          cutoff + (change === 'leave-before' ? -1 : 1),
        ).toISOString();
      time.mockReturnValue(cutoff);
      test.actor(test.owner);
      const closed = await test.get();
      const eligible = change === 'leave-before' ? 5 : 6;
      expect(
        closed.proposals.find((proposal) => proposal.id === test.proposal.id)?.replacement_vote,
      ).toMatchObject({
        eligible_voter_count: eligible,
        required_votes: Math.floor(eligible / 2) + 1,
        support_count: 3,
        has_majority: change === 'leave-before',
      });
      expect(closed.decisions).toEqual(test.official.decisions);
      time.mockReturnValue(cutoff + 1000);
      const later = await test.get();
      expect(
        later.proposals.find((proposal) => proposal.id === test.proposal.id)?.replacement_vote,
      ).toEqual(
        closed.proposals.find((proposal) => proposal.id === test.proposal.id)?.replacement_vote,
      );
      if (change === 'leave-before') await test.decide();
      else {
        await expect(test.decide()).rejects.toMatchObject({
          details: { reason: 'REPLACEMENT_MAJORITY_REQUIRED' },
        });
        expect((await test.get()).decisions).toEqual(test.official.decisions);
      }
    },
  );

  it('retains the original decision when the majority chooses the existing dresscode', async () => {
    const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    const test = await replacementSetup(6);
    for (const member of test.members.slice(0, 4)) await test.vote(member, 0);
    time.mockReturnValue(Date.parse(test.round.closes_at));
    test.actor(test.owner);
    const closed = await test.get();
    expect(closed.proposals.find((proposal) => proposal.id === test.proposal.id)).toMatchObject({
      can_confirm: false,
      cannot_confirm_reason: 'DRESSCODE_UNCHANGED',
      replacement_vote: { has_majority: true, support_count: 4 },
    });
    await expect(test.decide(0)).rejects.toMatchObject({
      details: { reason: 'DRESSCODE_UNCHANGED' },
    });
    expect((await test.get()).decisions).toEqual(test.official.decisions);
  });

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

  it('adds complete pairs atomically after votes without changing existing options or ballots', async () => {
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
    const voted = await test.get();
    const votedRound = voted.proposals[0]!.rounds[0]!;
    const extra: Command = {
      ...command,
      color: {
        label: 'Đen',
        value: { mode: 'FIXED', primary_color: { name_vi: 'Đen', hex: '#000000' } },
      },
    };
    const appended = await test.repository.execute(
      test.trip.id,
      voted.plan_version,
      extra,
      'pair-after-vote',
    );
    await expect(
      test.repository.execute(test.trip.id, voted.plan_version, extra, 'pair-after-vote'),
    ).resolves.toEqual(appended);
    const after = await test.get();
    const afterProposal = after.proposals[0]!;
    const afterPairs = combinedOptions(afterProposal.questions);
    expect(afterPairs).toHaveLength(4);
    expect(afterPairs.slice(0, 3)).toEqual(pairs);
    expect(afterPairs[3]!.id).toBe(appended.combination_id);
    const afterRound = afterProposal.rounds[0]!;
    expect(afterRound.my_answers).toEqual(votedRound.my_answers);
    expect(afterRound.completed_member_count).toBe(votedRound.completed_member_count);
    expect(afterRound.questions).toEqual(afterProposal.questions);
    for (const attribute of ['COLOR', 'GARMENT'] as const) {
      expect(afterRound.tally[attribute]?.total_votes).toBe(
        votedRound.tally[attribute]?.total_votes,
      );
      expect(afterRound.tally[attribute]?.counts).toMatchObject(
        votedRound.tally[attribute]!.counts,
      );
      expect(
        afterRound.tally[attribute]?.counts[
          attribute === 'COLOR' ? afterPairs[3]!.color.id : afterPairs[3]!.garment.id
        ],
      ).toBe(0);
    }
  });

  it('locks editing and deleting published options before the first vote', async () => {
    const test = await setup();
    const proposal = await test.create();
    const editable = draft();
    editable.questions[0]!.options.splice(0, 1, {
      label: 'Áo nhóm',
      value: { mode: 'REQUIRED', name: 'Áo nhóm' },
    });
    await test.run({
      kind: 'save',
      proposalId: proposal.id,
      expected_version: proposal.version,
      input: editable,
    });
    await test.run({
      kind: 'open',
      proposal_id: proposal.id,
      attributes: ['GARMENT'],
      closes_at: new Date(Date.now() + 60_000).toISOString(),
    });
    const published = await test.get();
    const current = published.proposals[0]!;
    expect(current.content_locked).toBe(true);
    expect(current.rounds[0]!.tally.GARMENT?.total_votes).toBe(0);
    for (const change of ['edit', 'delete']) {
      const input = {
        ...editable,
        questions: structuredClone(current.questions),
      };
      if (change === 'edit') input.questions[0]!.options[0]!.label = 'Đổi sau công bố';
      else input.questions[0]!.options.splice(0, 1);
      await expect(
        test.run({
          kind: 'save',
          proposalId: current.id,
          expected_version: current.version,
          input,
        }),
      ).rejects.toMatchObject({
        code: 'STATE_CONFLICT',
        details: { reason: 'QUESTION_LOCKED' },
      });
      expect(await test.get()).toEqual(published);
    }
  });

  it.each(['single', 'paired'])(
    'rejects new %s options after the poll expires without changing votes or old options',
    async (format) => {
      const now = Date.now();
      const time = vi.spyOn(Date, 'now').mockReturnValue(now);
      const test = await setup();
      const saved = await test.run({
        kind: 'save',
        input: format === 'paired' ? pairedDraft() : draft(),
      });
      await test.run({
        kind: 'open',
        proposal_id: saved.proposal_id!,
        attributes: format === 'paired' ? ['COLOR', 'GARMENT'] : ['GARMENT'],
        closes_at: new Date(now + 1000).toISOString(),
      });
      time.mockReturnValue(now + 2000);
      const closed = await test.get();
      const command: Command =
        format === 'paired'
          ? {
              kind: 'add-combination',
              proposal_id: saved.proposal_id!,
              color: { label: 'Tự do', value: { mode: 'FREE' } },
              garment: { label: 'Tự do', value: { mode: 'FREE' } },
            }
          : {
              kind: 'add-option',
              proposal_id: saved.proposal_id!,
              attribute: 'GARMENT',
              label: 'Tự do',
              value: { mode: 'FREE' },
              media_ids: [],
            };
      await expect(test.run(command)).rejects.toMatchObject({
        code: 'STATE_CONFLICT',
        details: { reason: 'QUESTION_LOCKED' },
      });
      expect(await test.get()).toEqual(closed);
    },
  );

  it.each(['CONFIRMED', 'CANCELLED'] as const)(
    'keeps a published %s proposal immutable instead of reopening it',
    async (status) => {
      const test = await setup();
      const proposal = await test.create();
      const open: Command = {
        kind: 'open',
        proposal_id: proposal.id,
        attributes: ['GARMENT'],
        closes_at: new Date(Date.now() + 60_000).toISOString(),
      };
      await test.run(open);
      if (status === 'CONFIRMED') {
        const published = await test.get();
        const selection = proposal.questions[0]!.options[0]!.id;
        await test.run({
          kind: 'vote',
          poll_id: published.proposals[0]!.rounds[0]!.id,
          answers: [{ attribute: 'GARMENT', option_id: selection }],
        });
        await test.run({
          kind: 'decide',
          proposal_id: proposal.id,
          direct: false,
          selections: { GARMENT: selection },
          expected_scope_version: 0,
        });
      } else await test.run({ kind: 'cancel', proposal_id: proposal.id });
      const final = await test.get();
      expect(final.proposals[0]!.status).toBe(status);
      await expect(test.run(open)).rejects.toMatchObject({ code: 'STATE_CONFLICT' });
      expect(await test.get()).toEqual(final);
    },
  );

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

  it.each(['DRAFT', 'VOTING', 'CLOSED', 'CONFIRMED'] as const)(
    'rejects direct deletion of a %s Dresscode without changing it',
    async (status) => {
      const test = await setup();
      const proposal = await test.create();
      const now = Date.now();
      if (status === 'VOTING' || status === 'CLOSED') {
        vi.spyOn(Date, 'now').mockReturnValue(now);
        await test.run({
          kind: 'open',
          proposal_id: proposal.id,
          attributes: ['GARMENT'],
          closes_at: new Date(now + 60_000).toISOString(),
        });
        if (status === 'CLOSED') vi.mocked(Date.now).mockReturnValue(now + 60_001);
      } else if (status === 'CONFIRMED') {
        await test.run({
          kind: 'decide',
          proposal_id: proposal.id,
          direct: true,
          selections: { GARMENT: proposal.questions[0]!.options[0]!.id },
          expected_scope_version: 0,
        });
      }
      const before = await test.get();
      expect(before.proposals[0]!.status).toBe(status);
      await expect(test.run({ kind: 'delete', proposal_id: proposal.id })).rejects.toMatchObject({
        code: 'STATE_CONFLICT',
        status: 409,
        details: { reason: 'PROPOSAL_NOT_CANCELLED' },
      });
      expect(await test.get()).toEqual(before);
    },
  );

  it.each(['DIRECT', 'POLL'] as const)(
    'cancels a confirmed %s activity rule before deletion and restores the shared outfit',
    async (origin) => {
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
      const own = (await test.get()).proposals.find(
        (proposal) => proposal.id === saved.proposal_id,
      )!;
      if (origin === 'POLL') {
        await test.run({
          kind: 'open',
          proposal_id: own.id,
          attributes: ['GARMENT'],
          closes_at: new Date(Date.now() + 60_000).toISOString(),
        });
        const published = (await test.get()).proposals.find(
          (proposal) => proposal.id === own.id,
        )!;
        await test.run({
          kind: 'vote',
          poll_id: published.rounds[0]!.id,
          answers: [{ attribute: 'GARMENT', option_id: own.questions[0]!.options[1]!.id }],
        });
      }
      await test.run({
        kind: 'decide',
        proposal_id: own.id,
        direct: origin === 'DIRECT',
        selections: { GARMENT: own.questions[0]!.options[1]!.id },
        expected_scope_version: 0,
      });
      const before = await test.get();
      const confirmed = before.proposals.find((proposal) => proposal.id === own.id)!;
      const decision = before.decisions.find((item) => item.proposal_id === own.id)!;
      const sharedDecision = before.decisions.find((item) => item.proposal_id === shared.id)!;
      expect(before.effective_by_activity[activityId]?.garment?.source).toBe(decision.id);

      const command = { kind: 'cancel' as const, proposal_id: own.id };
      const requestId = `cancel-confirmed-${origin}`;
      const result = await test.repository.execute(
        test.trip.id,
        before.plan_version,
        command,
        requestId,
      );
      const after = await test.get();

      expect(result).toMatchObject({ cancelled: true, plan_version: before.plan_version + 1 });
      expect(result).not.toHaveProperty('deleted');
      expect(after.export_revision).toBe(before.export_revision + 1);
      expect(after.proposals.find((proposal) => proposal.id === own.id)).toMatchObject({
        status: 'CANCELLED',
        version: confirmed.version + 1,
        questions: confirmed.questions,
        rounds: confirmed.rounds,
      });
      expect(after.decisions.find((item) => item.id === decision.id)).toMatchObject({
        ...decision,
        active: false,
      });
      expect(after.effective_by_activity[activityId]?.garment?.source).toBe(sharedDecision.id);
      expect(after.decisions.find((item) => item.id === sharedDecision.id)?.active).toBe(true);
      await expect(
        test.repository.execute(test.trip.id, before.plan_version, command, requestId),
      ).resolves.toEqual(result);
      expect(await test.get()).toEqual(after);
      await expect(test.run(command)).rejects.toMatchObject({
        code: 'STATE_CONFLICT',
        status: 409,
      });
      expect(await test.get()).toEqual(after);

      await test.run({ kind: 'delete', proposal_id: own.id });
      const removed = await test.get();
      expect(removed.export_revision).toBe(after.export_revision);
      expect(removed.proposals.some((proposal) => proposal.id === own.id)).toBe(false);
      expect(removed.decisions).toEqual(after.decisions);
      expect(removed.proposals.find((proposal) => proposal.id === shared.id)).toEqual(
        after.proposals.find((proposal) => proposal.id === shared.id),
      );
      expect(removed.effective_by_activity).toEqual(after.effective_by_activity);
    },
  );

  it('cancels an open poll without losing votes and replays cancellation and deletion separately', async () => {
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
    const command = { kind: 'cancel' as const, proposal_id: proposal.id };
    const result = await test.repository.execute(
      test.trip.id,
      before.plan_version,
      command,
      'cancel-poll',
    );
    const after = await test.get();
    expect(result).toMatchObject({ cancelled: true, plan_version: before.plan_version + 1 });
    expect(after.export_revision).toBe(before.export_revision);
    expect(after.proposals[0]).toMatchObject({
      status: 'CANCELLED',
      version: before.proposals[0]!.version + 1,
      rounds: [
        {
          status: 'CANCELLED',
          tally: before.proposals[0]!.rounds[0]!.tally,
          my_answers: before.proposals[0]!.rounds[0]!.my_answers,
        },
      ],
    });
    await expect(
      test.repository.execute(test.trip.id, before.plan_version, command, 'cancel-poll'),
    ).resolves.toEqual(result);
    expect(await test.get()).toEqual(after);
    const deletion = { kind: 'delete' as const, proposal_id: proposal.id };
    const removed = await test.repository.execute(
      test.trip.id,
      after.plan_version,
      deletion,
      'remove-cancelled-poll',
    );
    const hidden = await test.get();
    expect(removed).toMatchObject({ deleted: true, plan_version: after.plan_version + 1 });
    expect(hidden.export_revision).toBe(after.export_revision);
    expect(hidden.proposals).toEqual([]);
    await expect(
      test.repository.execute(test.trip.id, after.plan_version, deletion, 'remove-cancelled-poll'),
    ).resolves.toEqual(removed);
    expect(await test.get()).toEqual(hidden);
    for (const next of [
      deletion,
      { kind: 'cancel' as const, proposal_id: proposal.id },
      { kind: 'save' as const, proposalId: proposal.id, input: draft() },
      {
        kind: 'vote' as const,
        poll_id: round.id,
        answers: [
          { attribute: 'GARMENT' as const, option_id: proposal.questions[0]!.options[0]!.id },
        ],
      },
    ])
      await expect(test.run(next)).rejects.toMatchObject({
        code: 'RESOURCE_NOT_FOUND',
        status: 404,
      });
    expect(await test.get()).toEqual(hidden);
  });

  it('keeps a cancelled proposal until an editor explicitly deletes it for the whole trip', async () => {
    const test = await setup();
    const proposal = await test.create();
    await test.run({ kind: 'cancel', proposal_id: proposal.id });
    const cancelled = await test.get();
    expect(cancelled.proposals[0]).toMatchObject({
      id: proposal.id,
      status: 'CANCELLED',
      questions: proposal.questions,
    });
    const command = { kind: 'delete' as const, proposal_id: proposal.id };
    const editor: Membership = {
      ...test.members[0]!,
      id: 'editor-2',
      user_id: 'editor-user-2',
      role: 'MEMBER',
    };
    test.members.push(editor);
    test.actor(editor, false);
    const readOnly = await test.get();
    await expect(test.run(command)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      status: 403,
    });
    expect(await test.get()).toEqual(readOnly);
    test.actor(editor, true);
    const editable = await test.get();
    await expect(
      test.repository.execute(
        test.trip.id,
        editable.plan_version - 1,
        command,
        'stale-cancelled-delete',
      ),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    expect((await test.get()).proposals[0]?.id).toBe(proposal.id);
    await test.run(command);
    expect((await test.get()).proposals).toEqual([]);
    test.actor(test.members[0]!);
    expect((await test.get()).proposals).toEqual([]);
  });

  it('requires current Plan editor permission and version before cancelling a proposal', async () => {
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
    const command = { kind: 'cancel' as const, proposal_id: proposal.id };
    await expect(test.run(command)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      status: 403,
    });
    expect(await test.get()).toEqual(before);
    test.actor(member, true);
    await expect(
      test.repository.execute(test.trip.id, before.plan_version - 1, command, 'stale-cancel'),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    expect((await test.get()).proposals[0]!.status).toBe('DRAFT');
    await expect(test.run(command)).resolves.toMatchObject({ cancelled: true });
    expect((await test.get()).proposals[0]).toMatchObject({
      status: 'CANCELLED',
      version: proposal.version + 1,
    });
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

  it('accepts new color contributions after voting while keeping previous options and answers', async () => {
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
    const voted = await test.get();
    const beforeOptions = voted.proposals[0]!.questions;
    const beforeRound = voted.proposals[0]!.rounds[0]!;
    await test.run({
      kind: 'add-option',
      proposal_id: proposal.id,
      attribute: 'COLOR',
      label: 'Xanh biển',
      value: { mode: 'FIXED', primary_color: { name_vi: 'Xanh biển', hex: '#0077BB' } },
      media_ids: [],
    });
    const after = await test.get();
    const afterProposal = after.proposals[0]!;
    const afterRound = afterProposal.rounds[0]!;
    expect(afterProposal.questions[0]!.options.slice(0, -1)).toEqual(beforeOptions[0]!.options);
    expect(afterProposal.questions[1]).toEqual(beforeOptions[1]);
    expect(afterRound.questions).toEqual(afterProposal.questions);
    expect(afterRound.my_answers).toEqual(beforeRound.my_answers);
    expect(afterRound.completed_member_count).toBe(beforeRound.completed_member_count);
    expect(afterRound.tally.COLOR?.counts).toMatchObject(beforeRound.tally.COLOR!.counts);
    expect(afterRound.tally.COLOR?.total_votes).toBe(1);
    expect(afterRound.tally.GARMENT).toEqual(beforeRound.tally.GARMENT);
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

  it('uses current roles for draft changes and allows new contributions after a voter leaves', async () => {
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
    const contribution: Command = {
      kind: 'add-option',
      proposal_id: proposal.id,
      attribute: 'GARMENT',
      label: 'Cách tân',
      value: { mode: 'REQUIRED', name: 'Cách tân', accepted_variants: [] },
      media_ids: [asset.media_id],
      description: 'Có ảnh tham khảo',
    };
    await expect(test.run(contribution)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    test.actor(owner);
    await test.run(contribution);
    expect((await test.get()).proposals[0]!.questions[0]!.options).toHaveLength(3);
    test.actor(member, false);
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
    await test.run({
      kind: 'add-option',
      proposal_id: proposal.id,
      attribute: 'GARMENT',
      label: 'Khác',
      value: { mode: 'FREE' },
      media_ids: [],
    });
    const afterAppend = await test.get();
    expect(afterAppend.proposals[0]!.content_locked).toBe(true);
    expect(afterAppend.proposals[0]!.questions[0]!.options.slice(0, -1)).toEqual(
      afterLeave.proposals[0]!.questions[0]!.options,
    );
    expect(afterAppend.proposals[0]!.rounds[0]!.my_answers).toEqual(
      afterLeave.proposals[0]!.rounds[0]!.my_answers,
    );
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
      expect(state.proposals[0]!.content_locked).toBe(true);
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
    const time = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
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
    time.mockReturnValue(Date.parse(round.closes_at));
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
