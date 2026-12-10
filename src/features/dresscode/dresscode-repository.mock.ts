import { ApiError } from '@/lib/api/client';
import { activityDate, groupByDay, localTime, tripDates } from '@/features/plan/itinerary-model';
import type { PlanRepository } from '@/features/plan/plan-repository';
import type { Membership, TripsRepository } from '@/features/trips/trips-repository';
import { COLOR_HEX, type ColorId } from '@/features/plan/dress-ideas';
import { planToolsVi } from '@/locales/plan-tools.vi';
import {
  canEnd,
  combinedOptions,
  hasCombinedOptions,
  latestRound,
  leaders,
  matchedCombination,
  missingAttributes,
  scopeVersion,
} from './dresscode-model';
import {
  mockOutfitById,
  mockOutfitCatalog,
  mockOutfitReference,
  suggestMockOutfits,
} from './outfit-catalog.mock';
import { normalizeOutfitVisit } from './generated/concept-recommendation';
import { findDresscodeScopeConflict } from './dresscode-scope-conflict';
import {
  DRESSCODE_V13_PLACE_TYPE_LABELS_VI as PLACE_TYPE_LABELS_VI,
  v13Categories,
} from './generated/dresscode-v13-policy';
import type {
  Activity,
  Attribute,
  Command,
  DraftInput,
  DresscodeRepository,
  MutationResult,
  Option,
  Proposal,
  Question,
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
  if (attribute === 'COLOR' && rule.mode !== 'FIXED' && rule.mode !== 'FREE')
    fail('VALIDATION_FAILED', 400, { reason: 'POLL_COLOR_MUST_BE_FIXED_OR_FREE' });
  if (attribute === 'GARMENT' && rule.mode !== 'REQUIRED' && rule.mode !== 'FREE')
    fail('VALIDATION_FAILED', 400, { reason: 'POLL_GARMENT_MUST_BE_REQUIRED_OR_FREE' });
}
function assertCombinations(questions: Question[], attributes: Attribute[]) {
  if (!hasCombinedOptions(questions)) return;
  const pairs = combinedOptions(questions);
  if (
    !pairs.length ||
    pairs.length > 10 ||
    attributes.length !== 2 ||
    !attributes.includes('COLOR') ||
    !attributes.includes('GARMENT') ||
    pairs.some(
      (pair) => !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(pair.id),
    )
  )
    fail('VALIDATION_FAILED', 400, { reason: 'COMPLETE_COMBINATIONS_REQUIRED' });
  for (const question of questions)
    for (const option of question.options) assertPollRule(question.attribute, option.value);
}
function assertCombinationSelection(
  questions: Question[],
  selections: Partial<Record<Attribute, string>>,
) {
  if (hasCombinedOptions(questions) && !matchedCombination(questions, selections))
    fail('VALIDATION_FAILED', 400, { reason: 'COMBINATION_SELECTION_REQUIRED' });
}
const normalizedOutfitName = (name: string) =>
  name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
function outfitReference(attribute: Attribute, rule: Rule, outfitId?: string | null) {
  if (outfitId === undefined || outfitId === null)
    return { outfit_id: null, reference_image: null };
  const outfit = typeof outfitId === 'string' ? mockOutfitById(outfitId) : undefined;
  if (
    !outfit ||
    attribute !== 'GARMENT' ||
    (rule.mode !== 'REQUIRED' && rule.mode !== 'RECOMMENDED') ||
    normalizedOutfitName(rule.name) !== normalizedOutfitName(outfit.name)
  )
    fail('VALIDATION_FAILED', 400, { reason: 'INVALID_OUTFIT_REFERENCE' });
  return { outfit_id: outfit.id, reference_image: clone(mockOutfitReference(outfit.id)) };
}
type MediaOption = Pick<Option, 'label' | 'value' | 'media_ids' | 'description' | 'outfit_id'>;
function ruleContent(rule: Rule, pollModeConversion = false) {
  if (rule.mode === 'FIXED')
    return [rule.mode, rule.primary_color.name_vi.trim(), rule.primary_color.hex.toUpperCase()];
  if (rule.mode === 'REQUIRED' || rule.mode === 'RECOMMENDED')
    return [
      pollModeConversion ? 'RECOMMENDED' : rule.mode,
      rule.name.trim(),
      (rule.accepted_variants ?? []).map((variant) => variant.trim()),
    ];
  return [rule.mode];
}
function assertOptionMedia(attribute: Attribute, option: MediaOption, previous?: Option) {
  const images = option.media_ids ?? [];
  const sameImages = JSON.stringify(images) === JSON.stringify(previous?.media_ids ?? []);
  const previousPreset = previous?.outfit_id ? mockOutfitById(previous.outfit_id) : undefined;
  const pollModeConversion = Boolean(
    previousPreset && previous?.value.mode === 'RECOMMENDED' && option.value.mode === 'REQUIRED',
  );
  const unchanged =
    previous &&
    previous.label.trim() === option.label.trim() &&
    (previous.outfit_id ?? null) === (option.outfit_id ?? null) &&
    (previous.description?.trim() || null) === (option.description?.trim() || null) &&
    JSON.stringify(ruleContent(previous.value, pollModeConversion)) ===
      JSON.stringify(ruleContent(option.value, pollModeConversion)) &&
    sameImages;
  if (previousPreset && !unchanged)
    fail('VALIDATION_FAILED', 400, { reason: 'CATALOG_OUTFIT_READ_ONLY' });
  if (unchanged) return;
  if (option.outfit_id != null && images.length)
    fail('VALIDATION_FAILED', 400, { reason: 'CATALOG_OUTFIT_MEDIA_NOT_ALLOWED' });
  const incomingPreset = option.outfit_id ? mockOutfitById(option.outfit_id) : undefined;
  if (
    incomingPreset &&
    (normalizedOutfitName(option.label) !== normalizedOutfitName(incomingPreset.name) ||
      Boolean(option.description?.trim()))
  )
    fail('VALIDATION_FAILED', 400, { reason: 'CATALOG_OUTFIT_READ_ONLY' });
  if (attribute === 'GARMENT' && images.length > 1)
    fail('VALIDATION_FAILED', 400, { reason: 'CUSTOM_OUTFIT_SINGLE_IMAGE' });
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
function assertSuggestionScope(state: Workflow, scope: Scope) {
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
}
function protectedAttributes(state: Workflow, input: Scope & { required_attributes: Attribute[] }) {
  return state.decisions.some((decision) => decision.active && decision.scope_key === key(input))
    ? [...input.required_attributes]
    : [];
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

function contributionRound(proposal: Proposal): Round | undefined {
  if (proposal.status === 'DRAFT' && !proposal.rounds.length) return undefined;
  const round = latestRound(proposal);
  if (
    proposal.status !== 'VOTING' ||
    !round ||
    round.status !== 'OPEN' ||
    Date.parse(round.closes_at) <= Date.now()
  )
    fail('STATE_CONFLICT', 409, { reason: 'QUESTION_LOCKED' });
  return round;
}

const replacementDuration = 24 * 3_600_000;
function isReplacement(state: Workflow, proposal: Proposal) {
  return Boolean(
    proposal.base_decision_id ||
    state.decisions.some(
      (decision) =>
        decision.active &&
        decision.scope_key === proposal.scope_key &&
        decision.proposal_id !== proposal.id,
    ),
  );
}
function replacementFullBallot(proposal: Proposal) {
  const round = latestRound(proposal);
  return Boolean(
    round &&
    proposal.required_attributes.every((attribute) => round.attributes.includes(attribute)),
  );
}
function eligibleMembersAt(members: Membership[], at: number) {
  return members
    .filter(
      (member) =>
        Date.parse(member.joined_at) <= at &&
        (member.left_at === null || Date.parse(member.left_at) > at),
    )
    .map((member) => member.id);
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
  const deletedProposals = new Map<string, Set<string>>();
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
  function replacementVote(state: Workflow, proposal: Proposal, members: Membership[]) {
    if (!isReplacement(state, proposal)) return undefined;
    const latest = latestRound(proposal);
    const deadline = latest ? Date.parse(latest.closes_at) : null;
    const eligible = eligibleMembersAt(members, Math.min(Date.now(), deadline ?? Date.now()));
    const requiredVotes = Math.floor(eligible.length / 2) + 1;
    const sources = proposal.required_attributes.map((attribute) => ({
      attribute,
      round: replacementFullBallot(proposal) ? latest : undefined,
    }));
    const choices = new Map<
      string,
      { count: number; selections: Partial<Record<Attribute, string>> }
    >();
    for (const memberId of eligible) {
      const selections: Partial<Record<Attribute, string>> = {};
      for (const { attribute, round } of sources) {
        const optionId = round && votes.get(round.id)?.get(memberId)?.[attribute];
        if (
          optionId &&
          round?.questions
            ?.find((question) => question.attribute === attribute)
            ?.options.some((option) => option.id === optionId)
        )
          selections[attribute] = optionId;
      }
      if (Object.keys(selections).length !== proposal.required_attributes.length) continue;
      if (
        hasCombinedOptions(proposal.questions) &&
        !matchedCombination(proposal.questions, selections)
      )
        continue;
      const signature = JSON.stringify(
        proposal.required_attributes.map((attribute) => selections[attribute]),
      );
      const choice = choices.get(signature) ?? { count: 0, selections };
      choice.count += 1;
      choices.set(signature, choice);
    }
    const supportCount = Math.max(0, ...[...choices.values()].map((choice) => choice.count));
    const majority = [...choices.values()].find(
      (choice) => eligible.length > 0 && choice.count >= requiredVotes,
    );
    return {
      eligible_voter_count: eligible.length,
      required_votes: requiredVotes,
      deadline_at: latest?.closes_at ?? null,
      deadline_reached: deadline !== null && Date.now() >= deadline,
      majority_option_ids: majority
        ? Object.fromEntries(
            proposal.required_attributes.map((attribute) => {
              const optionId = majority.selections[attribute];
              return [attribute, optionId ? [optionId] : []];
            }),
          )
        : {},
      has_majority: Boolean(majority),
      support_count: supportCount,
    };
  }
  function replacementUnchanged(
    state: Workflow,
    proposal: Proposal,
    selections: Partial<Record<Attribute, string>>,
  ) {
    const active = state.decisions.find(
      (decision) =>
        decision.active &&
        decision.scope_key === proposal.scope_key &&
        decision.proposal_id !== proposal.id,
    );
    const prior = state.proposals.find((candidate) => candidate.id === active?.proposal_id);
    return Boolean(
      active &&
      prior &&
      prior.selection_mode === proposal.selection_mode &&
      JSON.stringify([...prior.activity_ids].sort()) ===
        JSON.stringify([...proposal.activity_ids].sort()) &&
      proposal.required_attributes.every((attribute) => {
        const option = proposal.questions
          .find((question) => question.attribute === attribute)
          ?.options.find((option) => option.id === selections[attribute]);
        const before = active.values[attribute];
        return (
          option &&
          before &&
          JSON.stringify(ruleContent(option.value)) === JSON.stringify(ruleContent(before))
        );
      }),
    );
  }
  async function load(tripId: string, signal?: AbortSignal) {
    const [trip, plan, members] = await Promise.all([
      trips.get(tripId, signal),
      plans.get(tripId, signal),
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
    state.legacy = clone(plan.dress_codes);
    const eligible = eligibleMembersAt(members, Date.now());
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
        const roundEligible = isReplacement(state, proposal)
          ? eligibleMembersAt(members, Math.min(Date.now(), Date.parse(round.closes_at)))
          : eligible;
        round.eligible = roundEligible.includes(memberId);
        if (round.status !== 'OPEN') continue;
        round.eligible_voter_count = roundEligible.length;
        round.completed_member_count = roundEligible.filter((id) =>
          round.attributes.every((a) => Boolean(ledger.get(id)?.[a])),
        ).length;
        round.tally = Object.fromEntries(
          round.attributes.map((attribute) => {
            const question = round.questions?.find((q) => q.attribute === attribute);
            const counts = Object.fromEntries((question?.options ?? []).map((o) => [o.id, 0]));
            for (const id of roundEligible) {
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
      proposal.content_locked = proposal.rounds.length > 0;
      const round = latestRound(proposal);
      const replacementNeedsPoll = Boolean(proposal.base_decision_id && !round);
      const replacement = replacementVote(state, proposal, members);
      if (replacement) proposal.replacement_vote = replacement;
      const unchanged =
        replacement?.has_majority &&
        replacementUnchanged(
          state,
          proposal,
          Object.fromEntries(
            Object.entries(replacement.majority_option_ids).map(([attribute, ids]) => [
              attribute,
              ids[0],
            ]),
          ),
        );
      proposal.cannot_confirm_reason =
        !round && (replacementNeedsPoll || proposal.requires_revote_attributes.length)
          ? 'REQUIRES_REVOTE'
          : replacement && !replacementFullBallot(proposal)
            ? 'REPLACEMENT_FULL_BALLOT_REQUIRED'
            : replacement && !replacement.deadline_reached
              ? 'REPLACEMENT_VOTE_OPEN'
              : replacement && !replacement.has_majority
                ? 'REPLACEMENT_MAJORITY_REQUIRED'
                : unchanged
                  ? 'DRESSCODE_UNCHANGED'
                  : null;
      proposal.can_confirm =
        state.permissions.can_confirm &&
        !['CONFIRMED', 'CANCELLED'].includes(proposal.status) &&
        !replacementNeedsPoll &&
        (!replacement ||
          (replacementFullBallot(proposal) &&
            replacement.deadline_reached &&
            replacement.has_majority &&
            !unchanged)) &&
        (round
          ? canEnd(round) && missingAttributes(proposal).length === 0
          : proposal.requires_revote_attributes.length === 0);
    }
    return { state, memberId, plan, trip, members };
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
    assertCombinations(
      input.questions.map((question) => ({
        attribute: question.attribute,
        options: question.options.map((option) => ({
          ...option,
          id: option.id ?? crypto.randomUUID(),
        })),
      })),
      input.required_attributes,
    );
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
      const snapshot = clone((await load(tripId)).state);
      const deleted = deletedProposals.get(tripId);
      snapshot.proposals = snapshot.proposals.filter((proposal) => !deleted?.has(proposal.id));
      return snapshot;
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
    async library(tripId, scope, signal, expectedPlanVersion, contexts) {
      signal?.throwIfAborted();
      const { state, plan, trip } = await load(tripId, signal);
      signal?.throwIfAborted();
      if (!state.permissions.can_vote) fail('PERMISSION_DENIED', 403);
      if (expectedPlanVersion !== undefined && expectedPlanVersion !== state.plan_version)
        fail('VERSION_CONFLICT');
      assertSuggestionScope(state, scope);
      const affected = new Set(
        state.activities
          .filter((activity) => covers(scope, activity))
          .map((activity) => activity.id),
      );
      const locations = new Map(plan.selected_locations.map((location) => [location.id, location]));
      const itinerary = groupByDay(plan, tripDates(trip), trip.timezone);
      const orderedActivities = [...itinerary.days.values()].flat().concat(itinerary.unscheduled);
      const context: Parameters<typeof suggestMockOutfits>[0][number][] = orderedActivities
        .filter((activity) => affected.has(activity.id))
        .map((activity) => {
          const location = activity.selected_location_id
            ? locations.get(activity.selected_location_id)
            : undefined;
          const workflowActivity = state.activities.find((item) => item.id === activity.id);
          return {
            id: activity.id,
            activity_type: activity.activity_type,
            provider: location?.provider ?? null,
            provider_place_id: location?.provider_place_id ?? null,
            name: location?.name ?? null,
            address: location?.address ?? null,
            metadata: location?.metadata ?? null,
            planning_facts: location?.planning_facts ?? null,
            plan_date: workflowActivity?.plan_date ?? null,
            local_hour: workflowActivity?.local_hour ?? null,
            visit_time_band: workflowActivity?.session?.toLowerCase() ?? null,
            starts_at: activity.starts_at,
            ends_at: activity.ends_at,
            duration_minutes:
              'duration_minutes' in activity && typeof activity.duration_minutes === 'number'
                ? activity.duration_minutes
                : null,
          };
        });
      if (contexts?.length) {
        if (!Number.isInteger(expectedPlanVersion) || !expectedPlanVersion)
          fail('VALIDATION_FAILED', 400);
        const seen = new Set<string>();
        for (const supplement of contexts) {
          const target = context.find((item) => item.id === supplement.activity_id);
          if (!target || seen.has(supplement.activity_id))
            fail('VALIDATION_FAILED', 400, { reason: 'INVALID_VISIT_CONTEXT' });
          seen.add(supplement.activity_id);
          const known = normalizeOutfitVisit(target);
          for (const field of Object.keys(supplement)) {
            if (field === 'activity_id') continue;
            if (
              ![
                'plan_date',
                'place_type_tags',
                'planned_duration_hours',
                'visit_time_band',
              ].includes(field)
            )
              fail('VALIDATION_FAILED', 400, { reason: 'INVALID_VISIT_CONTEXT' });
            if (field === 'plan_date') {
              if (
                known.plan_date ||
                !supplement.plan_date ||
                !/^\d{4}-\d{2}-\d{2}$/.test(supplement.plan_date) ||
                !Number.isFinite(Date.parse(`${supplement.plan_date}T00:00:00Z`)) ||
                new Date(`${supplement.plan_date}T00:00:00Z`).toISOString().slice(0, 10) !==
                  supplement.plan_date ||
                !tripDates(trip).includes(supplement.plan_date)
              )
                fail('VALIDATION_FAILED', 400, { reason: 'INVALID_VISIT_CONTEXT' });
              target.plan_date = supplement.plan_date;
            }
            if (field === 'place_type_tags') {
              if (
                known.place_type_tags.length ||
                v13Categories(target).length ||
                !supplement.place_type_tags?.length ||
                new Set(supplement.place_type_tags).size !== supplement.place_type_tags.length ||
                supplement.place_type_tags.some((tag) => !(tag in PLACE_TYPE_LABELS_VI))
              )
                fail('VALIDATION_FAILED', 400, { reason: 'INVALID_VISIT_CONTEXT' });
              target.place_type_tags = supplement.place_type_tags;
            }
            if (field === 'planned_duration_hours') {
              if (
                known.planned_duration_hours !== null ||
                !Number.isFinite(supplement.planned_duration_hours) ||
                !Number.isFinite((supplement.planned_duration_hours ?? 0) * 3_600_000) ||
                (supplement.planned_duration_hours ?? 0) <= 0
              )
                fail('VALIDATION_FAILED', 400, { reason: 'INVALID_VISIT_CONTEXT' });
              target.planned_duration_hours = supplement.planned_duration_hours;
            }
            if (field === 'visit_time_band') {
              if (
                known.visit_time_band !== null ||
                !['morning', 'afternoon', 'evening'].includes(supplement.visit_time_band ?? '')
              )
                fail('VALIDATION_FAILED', 400, { reason: 'INVALID_VISIT_CONTEXT' });
              target.visit_time_band = supplement.visit_time_band;
            }
          }
        }
      }
      const suggestions = suggestMockOutfits(context, scope.scope_type);
      return clone({
        schema_version: 2 as const,
        plan_version: state.plan_version,
        scope: clone(scope),
        ...suggestions,
        catalog: mockOutfitCatalog(),
        assets: [],
        place_type_labels_vi: PLACE_TYPE_LABELS_VI,
      });
    },
    async recommendations(tripId, scope) {
      const { state } = await load(tripId);
      assertSuggestionScope(state, scope);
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
        command.kind === 'add-combination' ||
        command.kind === 'media-report'
      ) {
        if (!state.permissions.can_vote) fail('PERMISSION_DENIED', 403);
      } else if (!state.permissions.can_edit) fail('PERMISSION_DENIED', 403);
      let proposalId: string | undefined;
      let addedCombinationId: string | undefined;
      let deletedProposalId: string | undefined;
      let effectiveChanged = false;
      const deleted = deletedProposals.get(tripId);
      if (command.kind === 'save') {
        if (command.proposalId && deleted?.has(command.proposalId)) fail('RESOURCE_NOT_FOUND', 404);
        const existing = command.proposalId
          ? state.proposals.find((p) => p.id === command.proposalId)
          : undefined;
        if (existing && (existing.status !== 'DRAFT' || existing.rounds.length))
          fail('STATE_CONFLICT', 409, { reason: 'QUESTION_LOCKED' });
        if (existing && existing.version !== command.expected_version) fail('VERSION_CONFLICT');
        const input = command.input;
        assertReplacementSelection(state, input);
        const scopeKey = key(input);
        const baseDecisionId = Object.hasOwn(input, 'base_decision_id')
          ? input.base_decision_id
          : existing?.scope_key === scopeKey
            ? existing.base_decision_id
            : undefined;
        const conflict = findDresscodeScopeConflict(input, state, {
          excludeProposalId: existing?.id,
          baseDecisionId,
        });
        if (conflict)
          fail('DRESSCODE_SCOPE_OCCUPIED', 409, {
            reason: 'DRESSCODE_SCOPE_OCCUPIED',
            scope_key: scopeKey,
            existing_id: conflict.id,
            existing_status: conflict.status,
          });
        if (Object.hasOwn(input, 'base_decision_id')) {
          const active = state.decisions.find(
            (decision) => decision.active && decision.scope_key === scopeKey,
          );
          if ((input.base_decision_id ?? null) !== (active?.id ?? null))
            fail('VERSION_CONFLICT', 409, { reason: 'BASE_DECISION_CHANGED' });
        }
        if (!input.title.trim() || !input.required_attributes.length)
          fail('VALIDATION_FAILED', 400);
        const questions = input.questions.map((q) => ({
          attribute: q.attribute,
          options: q.options.map((o) => {
            const previous = o.id
              ? existing?.questions
                  .find((question) => question.attribute === q.attribute)
                  ?.options.find((option) => option.id === o.id)
              : undefined;
            assertOptionMedia(q.attribute, o, previous);
            return {
              id: o.id ?? crypto.randomUUID(),
              ...(o.combination_id != null ? { combination_id: o.combination_id } : {}),
              label: o.label,
              value: storedRule(o.value),
              media_ids: o.media_ids ? [...o.media_ids] : undefined,
              description: o.description ?? null,
              ...outfitReference(q.attribute, o.value, o.outfit_id),
            };
          }),
        }));
        if (questions.some((q) => !q.options.length || q.options.length > 10))
          fail('VALIDATION_FAILED', 400);
        assertCombinations(questions, input.required_attributes);
        const proposal: Proposal = {
          ...clone(input),
          ...(baseDecisionId !== undefined ? { base_decision_id: baseDecisionId } : {}),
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
        if (proposal && deleted?.has(proposal.id)) fail('RESOURCE_NOT_FOUND', 404);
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
        assertCombinationSelection(
          round.questions ?? [],
          Object.fromEntries(command.answers.map((answer) => [answer.attribute, answer.option_id])),
        );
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
        const proposal = state.proposals.find(
          (p) => p.id === command.proposal_id && !deleted?.has(p.id),
        );
        if (!proposal) fail('RESOURCE_NOT_FOUND', 404);
        proposalId = proposal.id;
        if (command.kind === 'add-option') {
          if (hasCombinedOptions(proposal.questions))
            fail('VALIDATION_FAILED', 400, { reason: 'COMPLETE_COMBINATIONS_REQUIRED' });
          if (proposal.status === 'DRAFT' && !state.permissions.can_edit)
            fail('PERMISSION_DENIED', 403);
          const current = contributionRound(proposal);
          if (current && !current.attributes.includes(command.attribute))
            fail('VALIDATION_FAILED', 400);
          if (current) assertPollRule(command.attribute, command.value);
          assertOptionMedia(command.attribute, command);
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
            ...outfitReference(command.attribute, command.value, command.outfit_id),
          };
          question.options.push(option);
          current?.questions
            ?.find((item) => item.attribute === command.attribute)
            ?.options.push(clone(option));
          proposal.version += 1;
        } else if (command.kind === 'add-combination') {
          if (proposal.status === 'DRAFT' && !state.permissions.can_edit)
            fail('PERMISSION_DENIED', 403);
          const current = contributionRound(proposal);
          assertCombinations(proposal.questions, proposal.required_attributes);
          if (!hasCombinedOptions(proposal.questions))
            fail('VALIDATION_FAILED', 400, { reason: 'PAIRED_POLL_REQUIRED' });
          const combinationId = crypto.randomUUID();
          addedCombinationId = combinationId;
          const additions = (['COLOR', 'GARMENT'] as const).map((attribute) => {
            const incoming = attribute === 'COLOR' ? command.color : command.garment;
            const question = proposal.questions.find((item) => item.attribute === attribute);
            if (!question)
              fail('VALIDATION_FAILED', 400, { reason: 'COMPLETE_COMBINATIONS_REQUIRED' });
            if (
              question.options.length >= 10 ||
              !incoming.label.trim() ||
              (incoming.description?.length ?? 0) > 1000
            )
              fail('VALIDATION_FAILED', 400);
            assertPollRule(attribute, incoming.value);
            assertOptionMedia(attribute, incoming);
            for (const id of incoming.media_ids ?? []) {
              if (media.get(id)?.tripId !== tripId || media.get(id)?.hidden)
                fail('VALIDATION_FAILED', 400);
            }
            return {
              attribute,
              question,
              option: {
                id: crypto.randomUUID(),
                combination_id: combinationId,
                label: incoming.label,
                value: storedRule(incoming.value),
                media_ids: [...(incoming.media_ids ?? [])],
                description: incoming.description ?? null,
                ...outfitReference(attribute, incoming.value, incoming.outfit_id),
              },
            };
          });
          const color = additions.find((addition) => addition.attribute === 'COLOR')?.option;
          const garment = additions.find((addition) => addition.attribute === 'GARMENT')?.option;
          if (!color || !garment)
            fail('VALIDATION_FAILED', 400, { reason: 'COMPLETE_COMBINATIONS_REQUIRED' });
          if (
            combinedOptions(proposal.questions).some(
              (pair) =>
                JSON.stringify(storedRule(pair.color.value)) ===
                  JSON.stringify(storedRule(color.value)) &&
                JSON.stringify(storedRule(pair.garment.value)) ===
                  JSON.stringify(storedRule(garment.value)),
            )
          )
            fail('VALIDATION_FAILED', 400, { reason: 'DUPLICATE_COMBINATION' });
          for (const { attribute, question, option } of additions) {
            question.options.push(option);
            current?.questions
              ?.find((question) => question.attribute === attribute)
              ?.options.push(clone(option));
          }
          proposal.version += 1;
        } else if (command.kind === 'cancel' || command.kind === 'delete') {
          if (command.kind === 'delete') {
            if (proposal.status !== 'CANCELLED')
              fail('STATE_CONFLICT', 409, { reason: 'PROPOSAL_NOT_CANCELLED' });
            if (
              state.decisions.some(
                (decision) => decision.proposal_id === proposal.id && decision.active,
              ) ||
              proposal.rounds.some((round) => round.status === 'OPEN')
            )
              fail('STATE_CONFLICT', 409, { reason: 'PROPOSAL_STILL_ACTIVE' });
            deletedProposalId = proposal.id;
          } else {
            if (proposal.status === 'CANCELLED') fail('STATE_CONFLICT');
            proposal.status = 'CANCELLED';
            state.decisions
              .filter((decision) => decision.proposal_id === proposal.id && decision.active)
              .forEach((decision) => {
                decision.active = false;
                effectiveChanged = true;
              });
            proposal.rounds
              .filter((r) => r.status === 'OPEN')
              .forEach((r) => {
                r.status = 'CANCELLED';
              });
          }
          proposal.version += 1;
        } else if (command.kind === 'open') {
          if (!['DRAFT', 'CLOSED'].includes(proposal.status)) fail('STATE_CONFLICT');
          if (proposal.rounds.some((r) => r.status === 'OPEN')) fail('POLL_OPEN');
          const replacement = isReplacement(state, proposal);
          const attributes = replacement ? [...proposal.required_attributes] : command.attributes;
          if (!attributes.length || (!replacement && Date.parse(command.closes_at) <= Date.now()))
            fail('VALIDATION_FAILED', 400);
          const missing = missingAttributes(proposal);
          if (
            !replacement &&
            proposal.rounds.length &&
            missing.length &&
            (missing.length !== attributes.length || missing.some((a) => !attributes.includes(a)))
          )
            fail('MISSING_QUESTION_REQUIRED');
          const questions = proposal.questions.filter((q) => attributes.includes(q.attribute));
          if (hasCombinedOptions(proposal.questions)) {
            assertCombinations(proposal.questions, attributes);
            assertCombinations(questions, attributes);
          }
          if (questions.some((q) => q.options.length < 2)) fail('VALIDATION_FAILED', 400);
          for (const question of questions)
            for (const option of question.options) assertPollRule(question.attribute, option.value);
          attributes.forEach((a) => {
            if (a === 'COLOR') delete proposal.ready_results.COLOR;
            else delete proposal.ready_results.GARMENT;
          });
          const round: Round = {
            id: crypto.randomUUID(),
            status: 'OPEN',
            attributes,
            closes_at: replacement
              ? new Date(Date.now() + replacementDuration).toISOString()
              : command.closes_at,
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
          if (['CONFIRMED', 'CANCELLED'].includes(proposal.status)) fail('STATE_CONFLICT');
          assertCombinationSelection(proposal.questions, command.selections);
          assertReplacementSelection(state, proposal);
          if (command.expected_scope_version !== scopeVersion(state, proposal.scope_key))
            fail('VERSION_CONFLICT');
          if (command.direct) {
            if (proposal.base_decision_id)
              fail('REVOTE_REQUIRED', 409, { reason: 'REQUIRES_REVOTE' });
            if (proposal.status !== 'DRAFT' || proposal.rounds.length) fail('REVOTE_REQUIRED');
            if (
              (await preview(tripId, { ...proposal, instruction: proposal.instruction ?? null }))
                .requires_revote_attributes.length
            )
              fail('REVOTE_REQUIRED');
          } else {
            const latest = proposal.rounds.at(-1);
            const replacement = replacementVote(state, proposal, loaded.members);
            if (replacement) {
              if (!replacementFullBallot(proposal))
                fail('STATE_CONFLICT', 409, { reason: 'REPLACEMENT_FULL_BALLOT_REQUIRED' });
              if (!replacement.deadline_reached)
                fail('STATE_CONFLICT', 409, { reason: 'REPLACEMENT_VOTE_OPEN' });
              if (
                !replacement.has_majority ||
                proposal.required_attributes.some(
                  (attribute) =>
                    !replacement.majority_option_ids[attribute]?.includes(
                      command.selections[attribute] ?? '',
                    ),
                )
              )
                fail('STATE_CONFLICT', 409, { reason: 'REPLACEMENT_MAJORITY_REQUIRED' });
              if (replacementUnchanged(state, proposal, command.selections))
                fail('STATE_CONFLICT', 409, { reason: 'DRESSCODE_UNCHANGED' });
            }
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
      if (effectiveChanged) state.export_revision += 1;
      states.set(tripId, state);
      if (deletedProposalId) {
        const removed = new Set(deleted);
        removed.add(deletedProposalId);
        deletedProposals.set(tripId, removed);
      }
      const result: MutationResult = {
        plan_version: state.plan_version,
        proposal_id: proposalId,
        ...(addedCombinationId ? { combination_id: addedCombinationId } : {}),
        ...(command.kind === 'cancel' ? { cancelled: true } : {}),
        ...(command.kind === 'delete' ? { deleted: true } : {}),
      };
      receipts.set(requestId, { intent, result: clone(result) });
      return result;
    },
  };
}
