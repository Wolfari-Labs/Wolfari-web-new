import { ApiError, apiBlob, apiRequest } from '@/lib/api/client';
import type { components, operations } from '@/lib/api/generated/dresscode';
import { normalizeHex } from './dresscode-model';
import type {
  ColorRecommendations,
  ColorSuggestion,
  Command,
  DresscodeRepository,
  MediaAsset,
  MutationResult,
  OutfitLibrary,
  Scope,
  Workflow,
} from './dresscode-types';

const path = (tripId: string) => `/trips/${encodeURIComponent(tripId)}/dresscode`;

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
          ...command.input,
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
        } satisfies components['schemas']['TypedDresscodeAddOption'],
      };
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
          ...input,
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
    async library(tripId, signal) {
      return (
        await apiRequest<OutfitLibrary>(`${path(tripId)}/outfit-library`, {
          query: { schema_version: 2 },
          signal,
        })
      ).data;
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
