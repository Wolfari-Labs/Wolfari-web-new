import { ApiError } from '@/lib/api/client';
import { activityDate, localTime } from '@/features/plan/itinerary-model';
import type { PlanRepository } from '@/features/plan/plan-repository';
import type { TripsRepository } from '@/features/trips/trips-repository';
import { COLOR_HEX, type ColorId } from '@/features/plan/dress-ideas';
import { planToolsVi } from '@/locales/plan-tools.vi';
import { canEnd, latestRound, leaders, missingAttributes, scopeVersion } from './dresscode-model';
import type {
  Activity,
  Attribute,
  Command,
  DraftInput,
  DresscodeRepository,
  MutationResult,
  Proposal,
  Round,
  Rule,
  Scope,
  Tally,
  Workflow,
} from './dresscode-types';

function fail(code: string, status = 409, details?: unknown): never {
  throw new ApiError({ status, code, details });
}
const clone = <T>(value: T): T => structuredClone(value);
function storedRule(rule: Rule): Rule {
  return rule.mode === 'REQUIRED' || rule.mode === 'RECOMMENDED'
    ? { ...clone(rule), accepted_variants: [...(rule.accepted_variants ?? [])] }
    : clone(rule);
}
function assertPollRule(attribute: Attribute, rule: Rule) {
  if (attribute === 'COLOR' && rule.mode !== 'FIXED')
    fail('VALIDATION_FAILED', 400, { reason: 'POLL_COLOR_MUST_BE_FIXED' });
  if (attribute === 'GARMENT' && rule.mode !== 'REQUIRED' && rule.mode !== 'FREE')
    fail('VALIDATION_FAILED', 400, { reason: 'POLL_GARMENT_MUST_BE_REQUIRED_OR_FREE' });
}
function key(scope: Scope) {
  return scope.scope_type === 'TRIP'
    ? 'TRIP'
    : scope.scope_type === 'ACTIVITY'
      ? `ACTIVITY:${scope.target_id}`
      : scope.scope_type === 'DAY'
        ? `DAY:${scope.plan_date}`
        : `SESSION:${scope.plan_date}:${scope.session}`;
}
function covers(scope: Scope, activity: Activity) {
  if (scope.scope_type === 'ACTIVITY') return scope.target_id === activity.id;
  if (scope.selection_mode === 'SELECTED' && !scope.activity_ids.includes(activity.id))
    return false;
  if (scope.scope_type === 'TRIP') return true;
  return (
    scope.plan_date === activity.plan_date &&
    (scope.scope_type !== 'SESSION' || scope.session === activity.session)
  );
}
function protectedAttributes(state: Workflow, input: Scope & { required_attributes: Attribute[] }) {
  const affected = state.activities.filter((activity) => covers(input, activity));
  return input.required_attributes.filter((attribute) =>
    state.decisions.some((decision) => {
      if (!decision.active || decision.origins[attribute] !== 'POLL') return false;
      if (decision.scope_key === key(input)) return true;
      const proposal = state.proposals.find((item) => item.id === decision.proposal_id);
      return proposal && affected.some((activity) => covers(proposal, activity));
    }),
  );
}
function assertReplacementSelection(
  state: Workflow,
  input: Scope & { required_attributes: Attribute[] },
) {
  const active = state.decisions.find(
    (decision) => decision.active && decision.scope_key === key(input),
  );
  const prior = state.proposals.find((proposal) => proposal.id === active?.proposal_id);
  if (!active || !prior) return;
  const selection = (scope: Scope) =>
    JSON.stringify({ mode: scope.selection_mode, ids: [...scope.activity_ids].sort() });
  if (selection(prior) === selection(input)) return;
  const missing = (['COLOR', 'GARMENT'] as const).filter(
    (attribute) => active.values[attribute] && !input.required_attributes.includes(attribute),
  );
  if (missing.length)
    fail('STATE_CONFLICT', 409, {
      reason: 'SCOPE_CHANGE_REQUIRES_ATTRIBUTES',
      missing_attributes: missing,
    });
}

/**
 * An in-memory demo source reading the same trip members and Plan as the rest of the app.
 * Database cutoff/locking is verified against the real backend, not this demo implementation.
 */
export function createMockDresscodeRepository(
  trips: Pick<TripsRepository, 'get' | 'members'>,
  plans: Pick<PlanRepository, 'get'>,
): DresscodeRepository {
  const states = new Map<string, Workflow>();
  const votes = new Map<string, Map<string, Partial<Record<Attribute, string>>>>();
  const receipts = new Map<string, { intent: string; result: MutationResult }>();
  const lastPlanVersions = new Map<string, number>();
  const manualSessions = new Map<string, Activity['manual_session']>();
  const media = new Map<string, { tripId: string; file: File; hidden: boolean }>();
  const moderation: {
    tripId: string;
    mediaId: string;
    memberId: string;
    action: string;
    reason: string;
  }[] = [];
  async function load(tripId: string) {
    const [trip, plan, members] = await Promise.all([
      trips.get(tripId),
      plans.get(tripId),
      trips.members(tripId),
    ]);
    let state = states.get(tripId);
    if (!state) {
      state = {
        schema_version: 2,
        trip_id: tripId,
        plan_version: plan.plan_version,
        export_revision: 1,
        permissions: { can_edit: false, can_confirm: false, can_vote: false },
        activities: [],
        proposals: [],
        decisions: [],
        effective_by_activity: {},
        legacy: plan.dress_codes,
      };
      states.set(tripId, state);
    }
    if (lastPlanVersions.has(tripId) && lastPlanVersions.get(tripId) !== plan.plan_version)
      state.plan_version += 1;
    lastPlanVersions.set(tripId, plan.plan_version);
    const eligible = members.filter((member) => !member.left_at).map((member) => member.id);
    const memberId = trip.current_membership.id;
    const active = !trip.archived_at && eligible.includes(memberId);
    state.permissions = {
      can_edit: active && plan.permissions.can_edit,
      can_confirm: active && trip.current_membership.role === 'OWNER',
      can_vote: active,
    };
    state.activities = plan.activities.map((activity) => {
      const hour = activity.starts_at
        ? Number(localTime(activity.starts_at, trip.timezone).slice(0, 2))
        : null;
      const manual = manualSessions.get(`${tripId}:${activity.id}`) ?? null;
      return {
        id: activity.id,
        title: activity.title,
        plan_date: activityDate(activity, trip.timezone),
        local_hour: hour,
        session:
          manual ??
          (hour === null ? null : hour < 12 ? 'MORNING' : hour < 18 ? 'AFTERNOON' : 'EVENING'),
        manual_session: manual,
        session_source: manual === null ? 'AUTO' : 'MANUAL',
      };
    });
    for (const proposal of state.proposals) {
      for (const round of proposal.rounds) {
        const ledger = votes.get(round.id) ?? new Map();
        round.my_answers = clone(ledger.get(memberId) ?? {});
        round.eligible = eligible.includes(memberId);
        if (round.status !== 'OPEN') continue;
        round.eligible_voter_count = eligible.length;
        round.completed_member_count = eligible.filter((id) =>
          round.attributes.every((a) => Boolean(ledger.get(id)?.[a])),
        ).length;
        round.tally = Object.fromEntries(
          round.attributes.map((attribute) => {
            const question = round.questions?.find((q) => q.attribute === attribute);
            const counts = Object.fromEntries((question?.options ?? []).map((o) => [o.id, 0]));
            for (const id of eligible) {
              const option = ledger.get(id)?.[attribute];
              if (option && option in counts) counts[option] = (counts[option] ?? 0) + 1;
            }
            const result: Tally = {
              counts,
              total_votes: Object.values(counts).reduce((sum, n) => sum + n, 0),
              winning_option_ids: [],
            };
            result.winning_option_ids = leaders(result);
            result.tied = result.winning_option_ids.length > 1;
            return [attribute, result];
          }),
        );
        if (Date.parse(round.closes_at) <= Date.now()) freeze(proposal, round, round.closes_at);
      }
    }
    state.effective_by_activity = {};
    const currentState = state;
    for (const activity of state.activities) {
      const rank = { TRIP: 0, DAY: 1, SESSION: 2, ACTIVITY: 3 };
      const matching = state.decisions
        .filter((d) => d.active)
        .flatMap((decision) => {
          const proposal = currentState.proposals.find((p) => p.id === decision.proposal_id);
          return proposal && covers(proposal, activity) ? [{ decision, proposal }] : [];
        })
        .sort((a, b) => rank[a.proposal.scope_type] - rank[b.proposal.scope_type]);
      const effective: Workflow['effective_by_activity'][string] = {};
      for (const { decision } of matching) {
        for (const attribute of ['COLOR', 'GARMENT'] as const) {
          const value = decision.values[attribute];
          if (value && value.mode !== 'INHERIT')
            effective[attribute === 'COLOR' ? 'color' : 'garment'] = {
              mode: value.mode,
              rule: value,
              source: decision.id,
            };
        }
      }
      state.effective_by_activity[activity.id] = effective;
    }
    for (const proposal of state.proposals) {
      proposal.requires_revote_attributes = protectedAttributes(state, proposal);
      proposal.content_locked = Boolean(proposal.content_locked);
      const round = latestRound(proposal);
      proposal.can_confirm =
        state.permissions.can_confirm &&
        !['CONFIRMED', 'CANCELLED'].includes(proposal.status) &&
        (round
          ? canEnd(round) && missingAttributes(proposal).length === 0
          : proposal.requires_revote_attributes.length === 0);
    }
    return { state, memberId };
  }
  function freeze(proposal: Proposal, round: Round, cutoff: string) {
    round.status = 'CLOSED';
    proposal.status = 'CLOSED';
    for (const attribute of round.attributes) {
      const tally = round.tally[attribute];
      if (tally && leaders(tally).length)
        proposal.ready_results[attribute] = {
          ...clone(tally),
          poll_id: round.id,
          cutoff_at: cutoff,
        };
    }
  }
  async function preview(tripId: string, input: DraftInput) {
    const { state } = await load(tripId);
    assertReplacementSelection(state, input);
    const affected = state.activities.filter((a) => covers(input, a));
    return {
      affected_activity_ids: affected.map((a) => a.id),
      requires_revote_attributes: protectedAttributes(state, input),
      warnings: [],
      plan_version: state.plan_version,
    };
  }
  return {
    async get(tripId) {
      return clone((await load(tripId)).state);
    },
    preview,
    async uploadMedia(tripId, file) {
      const { state } = await load(tripId);
      if (!state.permissions.can_vote) fail('PERMISSION_DENIED', 403);
      if (
        !['image/jpeg', 'image/png'].includes(file.type) ||
        !file.size ||
        file.size > 2 * 1024 * 1024
      )
        fail('VALIDATION_FAILED', 400);
      const id = crypto.randomUUID();
      media.set(id, { tripId, file, hidden: false });
      return { image_id: id, media_id: id, mime_type: file.type, size_bytes: file.size };
    },
    async media(tripId, mediaId) {
      const { state } = await load(tripId);
      if (!state.permissions.can_vote) fail('PERMISSION_DENIED', 403);
      const asset = media.get(mediaId);
      if (!asset || asset.tripId !== tripId || asset.hidden) fail('RESOURCE_NOT_FOUND', 404);
      return asset.file.slice(0, asset.file.size, asset.file.type);
    },
    async library() {
      return { outfits: [], assets: [], reason: 'CATALOG_EMPTY' };
    },
    async recommendations(tripId, scope) {
      const { state } = await load(tripId);
      if (
        scope.scope_type === 'ACTIVITY' &&
        !state.activities.some((activity) => activity.id === scope.target_id)
      )
        fail('RESOURCE_NOT_FOUND', 404);
      if (
        scope.selection_mode === 'SELECTED' &&
        scope.scope_type !== 'ACTIVITY' &&
        (!scope.activity_ids.length ||
          new Set(scope.activity_ids).size !== scope.activity_ids.length ||
          scope.activity_ids.some(
            (id) =>
              !state.activities.some(
                (activity) =>
                  activity.id === id &&
                  covers({ ...scope, selection_mode: 'ALL', activity_ids: [] }, activity),
              ),
          ))
      )
        fail('VALIDATION_FAILED', 400);
      if (!state.activities.some((activity) => covers(scope, activity)))
        return { colors: [], reason: 'NEED_ACTIVITIES' };
      const palette: ColorId[] = [
        'white',
        'beige',
        'sky',
        'navy',
        'black',
        'purple',
        'yellow',
        'pastel',
      ];
      return {
        colors: palette.map((id) => ({
          id,
          name_vi: planToolsVi.ideas.colors[id],
          hex: COLOR_HEX[id],
          context_label: 'Bảng màu tham khảo',
          source: 'MOCK' as const,
        })),
      };
    },
    async notices() {
      return { by_activity: [] };
    },
    async execute(tripId, version, command: Command, requestId) {
      const intent = JSON.stringify({ tripId, version, command });
      const receipt = receipts.get(requestId);
      if (receipt) {
        if (receipt.intent !== intent) fail('STATE_CONFLICT');
        return clone(receipt.result);
      }
      const loaded = await load(tripId);
      const state = clone(loaded.state);
      const memberId = loaded.memberId;
      if (version !== state.plan_version) fail('VERSION_CONFLICT');
      if (command.kind === 'decide' || command.kind === 'media-hide') {
        if (!state.permissions.can_confirm) fail('OWNER_REQUIRED', 403);
      } else if (
        command.kind === 'vote' ||
        command.kind === 'add-option' ||
        command.kind === 'media-report'
      ) {
        if (!state.permissions.can_vote) fail('PERMISSION_DENIED', 403);
      } else if (!state.permissions.can_edit) fail('PERMISSION_DENIED', 403);
      let proposalId: string | undefined;
      if (command.kind === 'save') {
        const existing = command.proposalId
          ? state.proposals.find((p) => p.id === command.proposalId)
          : undefined;
        if (
          existing &&
          (existing.status !== 'DRAFT' || existing.version !== command.expected_version)
        )
          fail('VERSION_CONFLICT');
        const input = command.input;
        assertReplacementSelection(state, input);
        const scopeKey = key(input);
        if (
          state.proposals.some(
            (p) =>
              p.id !== existing?.id &&
              p.scope_key === scopeKey &&
              ['DRAFT', 'VOTING', 'CLOSED'].includes(p.status),
          )
        )
          fail('DRESSCODE_SCOPE_OCCUPIED');
        if (!input.title.trim() || !input.required_attributes.length)
          fail('VALIDATION_FAILED', 400);
        const questions = input.questions.map((q) => ({
          attribute: q.attribute,
          options: q.options.map((o) => ({
            ...clone(o),
            id: o.id ?? crypto.randomUUID(),
            value: storedRule(o.value),
          })),
        }));
        if (questions.some((q) => !q.options.length || q.options.length > 10))
          fail('VALIDATION_FAILED', 400);
        const proposal: Proposal = {
          ...clone(input),
          id: existing?.id ?? crypto.randomUUID(),
          scope_key: scopeKey,
          status: 'DRAFT',
          questions,
          version: (existing?.version ?? 0) + 1,
          rounds: [],
          ready_results: {},
        };
        state.proposals = [...state.proposals.filter((p) => p.id !== proposal.id), proposal];
        proposalId = proposal.id;
      } else if (command.kind === 'vote') {
        const proposal = state.proposals.find((p) =>
          p.rounds.some((r) => r.id === command.poll_id),
        );
        const round = proposal?.rounds.find((r) => r.id === command.poll_id);
        if (
          !proposal ||
          !round ||
          round.status !== 'OPEN' ||
          Date.parse(round.closes_at) <= Date.now()
        )
          fail('POLL_CLOSED');
        if (
          command.answers.length !== round.attributes.length ||
          new Set(command.answers.map((answer) => answer.attribute)).size !==
            round.attributes.length ||
          round.attributes.some(
            (attribute) => !command.answers.some((answer) => answer.attribute === attribute),
          )
        )
          fail('VALIDATION_FAILED', 400, { reason: 'ALL_ROUND_ANSWERS_REQUIRED' });
        for (const answer of command.answers) {
          if (
            !round.questions
              ?.find((q) => q.attribute === answer.attribute)
              ?.options.some((o) => o.id === answer.option_id)
          )
            fail('VALIDATION_FAILED', 400);
        }
        const ledger = votes.get(round.id) ?? new Map<string, Partial<Record<Attribute, string>>>();
        ledger.set(memberId, {
          ...ledger.get(memberId),
          ...Object.fromEntries(command.answers.map((a) => [a.attribute, a.option_id])),
        });
        votes.set(round.id, ledger);
        proposalId = proposal.id;
        proposal.content_locked = true;
      } else if (command.kind === 'set-session') {
        if (!state.activities.some((activity) => activity.id === command.activity_id))
          fail('RESOURCE_NOT_FOUND', 404);
        if (
          command.session !== null &&
          !['MORNING', 'AFTERNOON', 'EVENING'].includes(command.session)
        )
          fail('VALIDATION_FAILED', 400);
        if (command.session === null) manualSessions.delete(`${tripId}:${command.activity_id}`);
        else manualSessions.set(`${tripId}:${command.activity_id}`, command.session);
      } else if (command.kind === 'media-hide' || command.kind === 'media-report') {
        const asset = media.get(command.media_id);
        if (!asset || asset.tripId !== tripId) fail('RESOURCE_NOT_FOUND', 404);
        if (!command.reason.trim()) fail('VALIDATION_FAILED', 400);
        if (command.kind === 'media-hide') asset.hidden = true;
        moderation.push({
          tripId,
          mediaId: command.media_id,
          memberId,
          action: command.kind,
          reason: command.reason,
        });
      } else {
        const proposal = state.proposals.find((p) => p.id === command.proposal_id);
        if (!proposal) fail('RESOURCE_NOT_FOUND', 404);
        proposalId = proposal.id;
        if (command.kind === 'add-option') {
          if (proposal.content_locked || !['DRAFT', 'VOTING'].includes(proposal.status))
            fail('DRESSCODE_CONTENT_LOCKED');
          const current = proposal.rounds.find((item) => item.status === 'OPEN');
          if (current) assertPollRule(command.attribute, command.value);
          const question = proposal.questions.find((item) => item.attribute === command.attribute);
          if (
            !question ||
            question.options.length >= 10 ||
            command.media_ids.length > 6 ||
            (command.description?.length ?? 0) > 1000
          )
            fail('VALIDATION_FAILED', 400);
          for (const id of command.media_ids) {
            if (media.get(id)?.tripId !== tripId || media.get(id)?.hidden)
              fail('VALIDATION_FAILED', 400);
          }
          const option = {
            id: crypto.randomUUID(),
            label: command.label,
            value: storedRule(command.value),
            media_ids: [...command.media_ids],
            description: command.description ?? null,
          };
          question.options.push(option);
          current?.questions
            ?.find((item) => item.attribute === command.attribute)
            ?.options.push(clone(option));
          proposal.version += 1;
        } else if (command.kind === 'cancel') {
          if (proposal.status === 'CONFIRMED') fail('REVOTE_REQUIRED');
          proposal.status = 'CANCELLED';
          proposal.rounds
            .filter((r) => r.status === 'OPEN')
            .forEach((r) => {
              r.status = 'CANCELLED';
            });
        } else if (command.kind === 'open') {
          if (proposal.rounds.some((r) => r.status === 'OPEN')) fail('POLL_OPEN');
          if (!command.attributes.length || Date.parse(command.closes_at) <= Date.now())
            fail('VALIDATION_FAILED', 400);
          const missing = missingAttributes(proposal);
          if (
            proposal.rounds.length &&
            missing.length &&
            (missing.length !== command.attributes.length ||
              missing.some((a) => !command.attributes.includes(a)))
          )
            fail('MISSING_QUESTION_REQUIRED');
          const questions = proposal.questions.filter((q) =>
            command.attributes.includes(q.attribute),
          );
          if (questions.some((q) => q.options.length < 2)) fail('VALIDATION_FAILED', 400);
          for (const question of questions)
            for (const option of question.options) assertPollRule(question.attribute, option.value);
          command.attributes.forEach((a) => {
            if (a === 'COLOR') delete proposal.ready_results.COLOR;
            else delete proposal.ready_results.GARMENT;
          });
          const round: Round = {
            id: crypto.randomUUID(),
            status: 'OPEN',
            attributes: command.attributes,
            closes_at: command.closes_at,
            eligible_voter_count: 0,
            completed_member_count: 0,
            my_answers: {},
            tally: {},
            questions: clone(questions),
          };
          proposal.rounds.push(round);
          votes.set(round.id, new Map());
          proposal.status = 'VOTING';
        } else if (command.kind === 'decide') {
          assertReplacementSelection(state, proposal);
          if (command.expected_scope_version !== scopeVersion(state, proposal.scope_key))
            fail('VERSION_CONFLICT');
          if (command.direct) {
            if (proposal.status !== 'DRAFT' || proposal.rounds.length) fail('REVOTE_REQUIRED');
            if (
              (await preview(tripId, { ...proposal, instruction: proposal.instruction ?? null }))
                .requires_revote_attributes.length
            )
              fail('REVOTE_REQUIRED');
          } else {
            const latest = proposal.rounds.at(-1);
            if (!latest || !canEnd(latest)) fail('POLL_NOT_READY');
            if (latest.status === 'OPEN') freeze(proposal, latest, new Date().toISOString());
            if (missingAttributes(proposal).length) fail('MISSING_RESULTS');
          }
          for (const attribute of proposal.required_attributes) {
            const selected = command.selections[attribute];
            if (
              !proposal.questions
                .find((q) => q.attribute === attribute)
                ?.options.some((o) => o.id === selected)
            )
              fail('VALIDATION_FAILED', 400);
            if (
              !command.direct &&
              !leaders(proposal.ready_results[attribute]).includes(selected ?? '')
            )
              fail('WINNER_REQUIRED');
          }
          const previous = [...state.decisions]
            .reverse()
            .find((d) => d.active && d.scope_key === proposal.scope_key);
          const values = clone(previous?.values ?? {});
          const origins = clone(previous?.origins ?? {});
          proposal.required_attributes.forEach((attribute) => {
            const option = proposal.questions
              .find((q) => q.attribute === attribute)
              ?.options.find((o) => o.id === command.selections[attribute]);
            if (!option) fail('VALIDATION_FAILED', 400);
            values[attribute] = clone(option.value);
            origins[attribute] = command.direct ? 'DIRECT' : 'POLL';
          });
          if (previous) previous.active = false;
          state.decisions.push({
            id: crypto.randomUUID(),
            proposal_id: proposal.id,
            scope_key: proposal.scope_key,
            scope_version: command.expected_scope_version + 1,
            active: true,
            values,
            origins,
          });
          proposal.status = 'CONFIRMED';
        }
      }
      state.plan_version += 1;
      states.set(tripId, state);
      const result: MutationResult = { plan_version: state.plan_version, proposal_id: proposalId };
      receipts.set(requestId, { intent, result: clone(result) });
      return result;
    },
  };
}
