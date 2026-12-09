import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import type { Membership, Trip } from '@/features/trips/trips-repository';
import { createMockDresscodeRepository } from './dresscode-repository.mock';
import type { Attribute, Command, DraftInput, Rule, Workflow } from './dresscode-types';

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
  return { trip, members, repository, get, run, create, actor };
}
const firstOptions = (state: Workflow) =>
  Object.fromEntries(
    state.proposals[0]!.questions.map((question) => [question.attribute, question.options[0]!.id]),
  );

describe('demo dresscode semantics', () => {
  it.each<{ attribute: Attribute; value: Rule; reason: string }>([
    { attribute: 'COLOR', value: { mode: 'FREE' }, reason: 'POLL_COLOR_MUST_BE_FIXED' },
    { attribute: 'COLOR', value: { mode: 'INHERIT' }, reason: 'POLL_COLOR_MUST_BE_FIXED' },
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

  it('requires both answers, keeps separate tallies and applies a free outfit with the winning colour', async () => {
    const now = Date.now();
    const time = vi.spyOn(Date, 'now').mockReturnValue(now);
    const test = await setup();
    const input = draft(true);
    input.questions[1]!.options[1] = { label: 'Tự do', value: { mode: 'FREE' } };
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
    selections.GARMENT = proposal.questions[1]!.options[1]!.id;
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
      COLOR: proposal.questions[0]!.options[0]!.value,
      GARMENT: { mode: 'FREE' },
    });
    expect(
      Object.values(confirmed.effective_by_activity).every(
        (effective) => effective.garment?.rule?.mode === 'FREE',
      ),
    ).toBe(true);
  });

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

  it('rejects a direct narrow override of a poll-approved attribute and keeps the previous official rule', async () => {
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
    const input = draft();
    input.scope_type = 'ACTIVITY';
    input.target_id = (await test.get()).activities[0]!.id;
    input.questions[0]!.options = [{ label: 'Tự do', value: { mode: 'FREE' } }];
    const result = await test.run({ kind: 'save', input });
    state = await test.get();
    const replacement = state.proposals.find((item) => item.id === result.proposal_id)!;
    await expect(
      test.run({
        kind: 'decide',
        proposal_id: replacement.id,
        direct: true,
        selections: { GARMENT: replacement.questions[0]!.options[0]!.id },
        expected_scope_version: 0,
      }),
    ).rejects.toMatchObject({ code: 'REVOTE_REQUIRED' });
    expect((await test.get()).decisions.filter((item) => item.active)).toHaveLength(1);
  });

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
