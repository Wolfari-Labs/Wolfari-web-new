import { ApiError, apiBlob, apiRequest } from '@/lib/api/client';
import type { components, operations } from '@/lib/api/generated/dresscode';
import { normalizeHex } from './dresscode-model';
import { DRESSCODE_V13_OUTFIT_IDS } from './generated/dresscode-v13-ids';
import type {
  ColorRecommendations,
  ColorSuggestion,
  Command,
  DresscodeRepository,
  DraftInput,
  MediaAsset,
  MutationResult,
  OutfitLibrary,
  Scope,
  Workflow,
} from './dresscode-types';

const path = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/dresscode`;

const OUTFIT_IDS = [
  'ao-dai',
  'ao-ngu-than',
  'ao-ba-ba',
  'ao-tu-than',
  'ao-nhat-binh',
  'thai-traditional',
  'red-dao-traditional',
  'trekking',
  'ao-tac',
  'tay-traditional',
  'ede-traditional',
  'co-ba-sai-gon',
  'european-debay',
  'breton-navy',
  'vintage',
  'linen',
  'boho',
  'tropical',
  'denim',
  'pastel-picnic',
  'linen_casual',
  'retro_vintage',
  'minimal_casual',
  'modern_preppy',
  'parisian_chic',
  'smart_casual',
  'korean_casual',
  'retro_street',
  'city_streetwear',
  'casual_denim',
  'normcore',
  'athleisure',
  'traditional_ao_dai',
  'modern_ao_dai',
  'heritage_modest',
  'cottagecore',
  'romantic_vintage',
  'soft_casual',
  'cozy_knit',
  'layered_autumn',
  'academia_vintage',
  'outdoor_gorpcore',
  'functional_trekking',
  'camping_utility',
  'rustic_outdoor',
  'coastal_chic',
  'mediterranean_linen',
  'resort_tropical',
  'boho_resort',
  'nautical_casual',
  'crochet_resort',
  'surf_casual',
  'resort_evening',
  'sand_dune_explorer',
  'elegant_evening',
  'festival_casual',
  'european_royalty',
  'ngu_than_hue',
  ...DRESSCODE_V13_OUTFIT_IDS,
] as const satisfies readonly NonNullable<
  components['schemas']['TypedDresscodeOption']['outfit_id']
>[];

function outfitId(value: string | null) {
  if (value === null) return null;
  const known = OUTFIT_IDS.find((id) => id === value);
  if (!known)
    throw new ApiError({
      status: 400,
      code: 'VALIDATION_FAILED',
      details: { reason: 'INVALID_OUTFIT_REFERENCE' },
    });
  return known;
}

function typedQuestions(questions: DraftInput['questions']) {
  return questions.map((question) => ({
    ...question,
    options: question.options.map(({ outfit_id, ...option }) => ({
      ...option,
      ...(outfit_id !== undefined ? { outfit_id: outfitId(outfit_id) } : {}),
    })),
  }));
}

function recommendationScope(scope: Scope): Scope {
  const selection = {
    selection_mode: scope.scope_type === 'ACTIVITY' ? ('ALL' as const) : scope.selection_mode,
    activity_ids:
      scope.scope_type !== 'ACTIVITY' && scope.selection_mode === 'SELECTED'
        ? scope.activity_ids
        : [],
  };
  if (scope.scope_type === 'TRIP') return { scope_type: 'TRIP', ...selection };
  if (scope.scope_type === 'ACTIVITY') {
    if (!scope.target_id) throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
    return { scope_type: 'ACTIVITY', target_id: scope.target_id, ...selection };
  }
  if (!scope.plan_date || (scope.scope_type === 'SESSION' && !scope.session))
    throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
  return {
    scope_type: scope.scope_type,
    plan_date: scope.plan_date,
    ...(scope.scope_type === 'SESSION' ? { session: scope.session } : {}),
    ...selection,
  };
}

function proposalInput(input: DraftInput): DraftInput {
  return {
    ...recommendationScope(input),
    title: input.title,
    instruction: input.instruction,
    required_attributes: input.required_attributes,
    questions: input.questions,
    ...(input.base_decision_id !== undefined
      ? { base_decision_id: input.base_decision_id }
      : {}),
  };
}

function readColorRecommendations(value: unknown, scope: Scope): ColorRecommendations {
  if (
    !value ||
    typeof value !== 'object' ||
    !('schema_version' in value) ||
    value.schema_version !== 2
  )
    throw new ApiError({ status: 503, code: 'DRESSCODE_V2_UNAVAILABLE' });
  const result = value as {
    status?: unknown;
    primary_color?: unknown;
    alternatives?: unknown;
    ranking?: unknown;
    context_label?: unknown;
  };
  if (result.status !== 'READY')
    return {
      colors: [],
      reason: typeof result.status === 'string' ? result.status : 'NO_COLOR_RECOMMENDATIONS',
    };
  const candidates = [
    result.primary_color,
    ...(Array.isArray(result.alternatives) ? result.alternatives : []),
    ...(Array.isArray(result.ranking) ? result.ranking : []),
  ];
  const context =
    typeof result.context_label === 'string' && result.context_label.trim()
      ? result.context_label.trim()
      : scope.scope_type === 'ACTIVITY'
        ? 'Gợi ý cho hoạt động đã chọn'
        : scope.scope_type === 'TRIP'
          ? 'Gợi ý cho phạm vi chuyến đi'
          : `Gợi ý cho ${scope.plan_date ?? ''}`;
  const colors: ColorSuggestion[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;
    const row = candidate as {
      id?: unknown;
      name_vi?: unknown;
      hex?: unknown;
      context_label?: unknown;
    };
    if (typeof row.name_vi !== 'string' || !row.name_vi.trim() || typeof row.hex !== 'string')
      continue;
    const hex = normalizeHex(row.hex);
    if (!hex || seen.has(hex)) continue;
    seen.add(hex);
    colors.push({
      id: typeof row.id === 'string' && row.id ? row.id : hex.slice(1).toLowerCase(),
      name_vi: row.name_vi.trim(),
      hex,
      context_label:
        typeof row.context_label === 'string' && row.context_label.trim()
          ? row.context_label.trim()
          : context,
      source: 'DSS',
    });
  }
  return colors.length ? { colors } : { colors: [], reason: 'NO_VALID_COLORS' };
}

/** Refuse old schemas rather than enabling new writes against a legacy backend. */
export function readWorkflow(value: unknown): Workflow {
  const item = value as Partial<Workflow> | null;
  if (
    !item ||
    item.schema_version !== 2 ||
    !item.permissions ||
    !Array.isArray(item.proposals) ||
    !Array.isArray(item.decisions) ||
    !Array.isArray(item.activities) ||
    !Number.isInteger(item.plan_version)
  )
    throw new ApiError({ status: 503, code: 'DRESSCODE_V2_UNAVAILABLE' });
  return {
    ...item,
    effective_by_activity: item.effective_by_activity ?? {},
    legacy: item.legacy ?? [],
    proposals: item.proposals.map((proposal) => ({
      ...proposal,
      rounds: proposal.rounds ?? [],
      ready_results: proposal.ready_results ?? {},
      requires_revote_attributes: proposal.requires_revote_attributes ?? [],
    })),
  } as Workflow;
}

export function commandRequest(tripId: string, version: number, command: Command) {
  const base = path(tripId);
  const context = { schema_version: 2 as const, expected_plan_version: version };
  switch (command.kind) {
    case 'save':
      return {
        path: command.proposalId
          ? `${base}/proposals/${encodeURIComponent(command.proposalId)}`
          : `${base}/proposals`,
        method: command.proposalId ? ('PATCH' as const) : ('POST' as const),
        body: {
          ...context,
          ...proposalInput(command.input),
          questions: typedQuestions(command.input.questions),
          ...(command.expected_version !== undefined
            ? { expected_version: command.expected_version }
            : {}),
        } satisfies components['schemas']['TypedDresscodeProposalInput'],
      };
    case 'open':
      return {
        path: `${base}/polls`,
        method: 'POST' as const,
        body: {
          ...context,
          proposal_id: command.proposal_id,
          attributes: command.attributes,
          closes_at: command.closes_at,
        } satisfies components['schemas']['TypedDresscodeOpenPoll'],
      };
    case 'vote':
      return {
        path: `${base}/polls/${encodeURIComponent(command.poll_id)}/vote`,
        method: 'PUT' as const,
        body: {
          ...context,
          answers: command.answers,
        } satisfies components['schemas']['TypedDresscodeVote'],
      };
    case 'decide':
      return {
        path: `${base}/decisions`,
        method: 'POST' as const,
        body: {
          ...context,
          proposal_id: command.proposal_id,
          selections: command.selections,
          direct: command.direct,
          expected_scope_version: command.expected_scope_version,
        } satisfies components['schemas']['TypedDresscodeDecision'],
      };
    case 'cancel':
      return {
        path: `${base}/proposals/${encodeURIComponent(command.proposal_id)}/cancel`,
        method: 'POST' as const,
        body: context satisfies components['schemas']['TypedDresscodeVersion'],
      };
    case 'delete':
      return {
        path: `${base}/proposals/${encodeURIComponent(command.proposal_id)}`,
        method: 'DELETE' as const,
        body: context satisfies components['schemas']['TypedDresscodeVersion'],
      };
    case 'add-option':
      return {
        path: `${base}/proposals/${encodeURIComponent(command.proposal_id)}/options`,
        method: 'POST' as const,
        body: {
          ...context,
          attribute: command.attribute,
          label: command.label,
          value: command.value,
          media_ids: command.media_ids,
          ...(command.description !== undefined ? { description: command.description } : {}),
          ...(command.outfit_id !== undefined ? { outfit_id: outfitId(command.outfit_id) } : {}),
        } satisfies components['schemas']['TypedDresscodeAddOption'],
      };
    case 'add-combination': {
      const optionInput = (option: typeof command.color) => ({
        label: option.label,
        value: option.value,
        ...(option.media_ids !== undefined ? { media_ids: option.media_ids } : {}),
        ...(option.description !== undefined ? { description: option.description } : {}),
        ...(option.outfit_id !== undefined ? { outfit_id: option.outfit_id } : {}),
      });
      const [colorQuestion, garmentQuestion] = typedQuestions([
        { attribute: 'COLOR', options: [optionInput(command.color)] },
        { attribute: 'GARMENT', options: [optionInput(command.garment)] },
      ]);
      const color = colorQuestion?.options[0];
      const garment = garmentQuestion?.options[0];
      if (!color || !garment) throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
      return {
        path: `${base}/proposals/${encodeURIComponent(command.proposal_id)}/combinations`,
        method: 'POST' as const,
        body: {
          ...context,
          color,
          garment,
        } satisfies components['schemas']['TypedDresscodeAddCombination'],
      };
    }
    case 'media-hide':
    case 'media-report':
      return {
        path: `${base}/media/${encodeURIComponent(command.media_id)}/${command.kind === 'media-hide' ? 'hide' : 'report'}`,
        method: 'POST' as const,
        body: { ...context, reason: command.reason },
      };
    case 'set-session':
      return {
        path: `${base}/activities/${encodeURIComponent(command.activity_id)}/session`,
        method: 'PUT' as const,
        body: {
          ...context,
          session: command.session,
        } satisfies operations['assignDresscodeActivitySession']['requestBody']['content']['application/json'],
      };
  }
}

export function createApiDresscodeRepository(): DresscodeRepository {
  return {
    async get(tripId, signal) {
      const result = await apiRequest<unknown>(path(tripId), {
        query: { schema_version: 2 },
        signal,
      });
      return readWorkflow(result.data);
    },
    async preview(tripId, input, expectedPlanVersion, signal) {
      const result = await apiRequest<{
        affected_activity_ids: string[];
        requires_revote_attributes: ('COLOR' | 'GARMENT')[];
        warnings: unknown[];
        plan_version: number;
      }>(`${path(tripId)}/preview`, {
        method: 'POST',
        body: {
          schema_version: 2,
          expected_plan_version: expectedPlanVersion,
          ...proposalInput(input),
          questions: typedQuestions(input.questions),
        } satisfies components['schemas']['TypedDresscodeProposalInput'],
        signal,
      });
      return result.data;
    },
    async execute(tripId, version, command, requestId) {
      const request = commandRequest(tripId, version, command);
      const result = await apiRequest<MutationResult>(request.path, {
        method: request.method,
        body: request.body,
        idempotencyKey: requestId,
      });
      return result.data;
    },
    async uploadMedia(tripId, file) {
      const body = new FormData();
      body.append('file', file, file.name);
      return (await apiRequest<MediaAsset>(`${path(tripId)}/media`, { method: 'POST', body })).data;
    },
    media(tripId, mediaId, signal) {
      return apiBlob(`${path(tripId)}/media/${encodeURIComponent(mediaId)}`, { signal });
    },
    async library(tripId, scope, signal, expectedPlanVersion, contexts) {
      const selected = recommendationScope(scope);
      if (contexts?.length && (!Number.isInteger(expectedPlanVersion) || !expectedPlanVersion))
        throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
      const result = await apiRequest<OutfitLibrary>(
        `${path(tripId)}/outfit-library`,
        contexts?.length
          ? {
              method: 'POST',
              body: {
                schema_version: 2,
                ...selected,
                expected_plan_version: expectedPlanVersion,
                per_visit_contexts: contexts.map((context) => ({
                  activity_id: context.activity_id,
                  ...(context.plan_date !== undefined ? { plan_date: context.plan_date } : {}),
                  ...(context.place_type_tags !== undefined
                    ? { place_type_tags: context.place_type_tags }
                    : {}),
                  ...(context.planned_duration_hours !== undefined
                    ? { planned_duration_hours: context.planned_duration_hours }
                    : {}),
                  ...(context.visit_time_band !== undefined
                    ? { visit_time_band: context.visit_time_band }
                    : {}),
                })),
              },
              signal,
            }
          : {
              query: {
                schema_version: 2,
                scope_type: selected.scope_type,
                target_id: selected.target_id ?? undefined,
                plan_date: selected.plan_date ?? undefined,
                session: selected.session ?? undefined,
                selection_mode: selected.selection_mode,
                activity_ids: selected.activity_ids.length
                  ? selected.activity_ids.join(',')
                  : undefined,
                expected_plan_version: expectedPlanVersion,
              },
              signal,
            },
      );
      if (
        result.data?.schema_version !== 2 ||
        !Number.isInteger(result.data.plan_version) ||
        !Array.isArray(result.data.outfits) ||
        !Array.isArray(result.data.catalog)
      )
        throw new ApiError({ status: 503, code: 'DRESSCODE_V2_UNAVAILABLE' });
      if (expectedPlanVersion !== undefined && result.data.plan_version !== expectedPlanVersion)
        throw new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
      return result.data;
    },
    async recommendations(tripId, scope, signal) {
      const body = {
        schema_version: 2,
        ...recommendationScope(scope),
      } satisfies components['schemas']['TypedColorSuggestionsInput'];
      const result = await apiRequest<unknown>(`${path(tripId)}/recommendations`, {
        method: 'POST',
        body,
        signal,
      });
      return readColorRecommendations(result.data, scope);
    },
    async notices(tripId, scope, signal) {
      const subset =
        scope.selection_mode === 'SELECTED' ? { activity_ids: scope.activity_ids } : {};
      let body: components['schemas']['ClothingNoticesPreviewInput'];
      switch (scope.scope_type) {
        case 'TRIP':
          body = { scope_type: 'TRIP', ...subset };
          break;
        case 'ACTIVITY':
          if (!scope.target_id) throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
          body = { scope_type: 'ACTIVITY', target_id: scope.target_id };
          break;
        case 'DAY':
          if (!scope.plan_date) throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
          body = { scope_type: 'DAY', plan_date: scope.plan_date, ...subset };
          break;
        case 'SESSION':
          if (!scope.plan_date || !scope.session)
            throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
          body = {
            scope_type: 'SESSION',
            plan_date: scope.plan_date,
            session: scope.session,
            ...subset,
          };
      }
      return (
        await apiRequest<unknown>(`${path(tripId)}/clothing-notices/preview`, {
          method: 'POST',
          body,
          signal,
        })
      ).data;
    },
  };
}
