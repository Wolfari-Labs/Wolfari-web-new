import type { components as LifecycleComponents } from '@/lib/api/generated/trip-member-lifecycle';
import type { components as InvitationComponents } from '@/lib/api/generated/trip-invitations';
import type { components as TripComponents } from '@/lib/api/generated/trip-core';
import { ApiError, apiRequest, newIdempotencyKey } from '@/lib/api/client';

type DeparturePreviewRow = LifecycleComponents['schemas']['DeparturePreview'];
export type DepartureBlockerKind =
  DeparturePreviewRow['blockers'][number]['kind'] | 'UNSETTLED_HOLDER_MONEY';
export type DeparturePreview = Omit<DeparturePreviewRow, 'blockers'> & {
  blockers: { kind: DepartureBlockerKind; count: number }[];
};
export type Invitation = InvitationComponents['schemas']['Invitation'];
export type InvitationPreview = InvitationComponents['schemas']['Preview'];
export type PlanPolicy = TripComponents['schemas']['PlanPolicy'];
export type EditPolicy = PlanPolicy['policy'];

export const GROUP_LINK_USES = 20;
export type LinkUses = 1 | typeof GROUP_LINK_USES;
export type InviteInput =
  | { type: 'EMAIL'; email: string }
  | { type: 'LINK'; maxUses: LinkUses; replaces?: Pick<Invitation, 'id' | 'version'> };

export interface CreatedInvitation {
  invitation: Invitation;
  /** Owner-only. The code and share link use the same invitation quota. */
  link: string | null;
  /** Short code for LINK invitations, to read out or type. */
  joinCode: string | null;
}

/**
 * An invitation is opened with its link token or its short join code; an EMAIL invitation listed
 * in "my invitations" is answered by its id. Exactly one of them.
 */
export type InvitationKey = { token: string } | { code: string } | { invitationId: string };

/**
 * Everything about who is on a trip. Membership writes carry the trip's
 * `membership_revision`; a 409 means someone else changed the crew first.
 */
export interface CrewRepository {
  /** Only the Owner can manage invitations. */
  invitations(tripId: string, signal?: AbortSignal): Promise<Invitation[]>;
  ticket(tripId: string, invitationId: string, signal?: AbortSignal): Promise<CreatedInvitation>;
  invite(tripId: string, revision: number, input: InviteInput): Promise<CreatedInvitation>;
  revoke(tripId: string, invitation: Invitation): Promise<void>;
  resend(tripId: string, invitation: Invitation): Promise<void>;
  /** Owner only. */
  policy(tripId: string, signal?: AbortSignal): Promise<PlanPolicy>;
  setPolicy(
    tripId: string,
    revision: number,
    policy: EditPolicy,
    editorMemberIds: string[],
  ): Promise<PlanPolicy>;
  previewDeparture(
    tripId: string,
    memberId: string | null,
    signal?: AbortSignal,
  ): Promise<DeparturePreview>;
  leave(tripId: string, revision: number, reason: string): Promise<void>;
  remove(tripId: string, memberId: string, revision: number, reason: string): Promise<void>;
  /**
   * EMAIL invitations waiting for my verified email: at most 20 pending ones, newest first. Empty
   * while the email is not verified, and without archived trips or trips I already belong to.
   */
  mine(signal?: AbortSignal): Promise<InvitationPreview[]>;
  preview(key: InvitationKey): Promise<InvitationPreview>;
  /** Resolves to the id of the trip just joined. */
  accept(key: InvitationKey): Promise<string>;
  decline(key: InvitationKey): Promise<void>;
}

interface Operation {
  operation_id: string;
  state: 'PROCESSING' | 'PENDING_RECOVERY' | 'SUCCEEDED' | 'FAILED' | 'NEEDS_REVIEW';
  error_code?: string;
  outcome?: { error_code?: string };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Leave and remove may answer 202 while Finance checks what the member still owes.
 * Poll the operation (as the same person) until it ends; never send a new intent meanwhile.
 */
async function lifecycle(path: string, method: 'POST' | 'DELETE', body: unknown) {
  const result = await apiRequest<Operation | unknown>(path, {
    method,
    body,
    idempotencyKey: newIdempotencyKey(),
  });
  if (result.status !== 202) return;
  const { operation_id: id } = result.data as Operation;
  for (let poll = 0; poll < 20; poll++) {
    await wait(Math.min(500 * 2 ** poll, 4000));
    const { data } = await apiRequest<Operation>(`/operations/${encodeURIComponent(id)}`);
    if (data.state === 'SUCCEEDED') return;
    if (data.state === 'FAILED' || data.state === 'NEEDS_REVIEW')
      throw new ApiError({
        status: 409,
        code: data.outcome?.error_code ?? data.error_code ?? 'STATE_CONFLICT',
        correlationId: result.correlationId,
      });
  }
  throw new ApiError({ status: 503, code: 'OPERATION_PENDING', retryable: true });
}

const trip = (tripId: string) => `/trips/${encodeURIComponent(tripId)}`;
const keyBody = (key: InvitationKey) =>
  'token' in key
    ? { token: key.token }
    : 'code' in key
      ? { code: key.code }
      : { invitation_id: key.invitationId };

export function createApiCrewRepository(): CrewRepository {
  return {
    async invitations(tripId, signal) {
      const items: Invitation[] = [];
      let cursor: string | null = null;
      do {
        const { data }: { data: { items: Invitation[]; next_cursor: string | null } } =
          await apiRequest(`${trip(tripId)}/invitations`, { query: { limit: 50, cursor }, signal });
        items.push(...data.items);
        cursor = data.next_cursor;
      } while (cursor && items.length < 500);
      return items;
    },
    async ticket(tripId, invitationId, signal) {
      const { data } = await apiRequest<InvitationComponents['schemas']['Ticket']>(
        `${trip(tripId)}/invitations/${encodeURIComponent(invitationId)}/ticket`,
        { signal },
      );
      if (
        !data.join_code ||
        !data.share_link ||
        data.invitation.trip_id !== tripId ||
        data.invitation.id !== invitationId ||
        data.invitation.invitation_type !== 'LINK'
      )
        throw new Error('Invalid invitation ticket');
      return { invitation: data.invitation, joinCode: data.join_code, link: data.share_link };
    },
    async invite(tripId, revision, input) {
      const { data } = await apiRequest<{
        invitation: Invitation;
        one_time_link?: string;
        share_link?: string;
        join_code?: string;
      }>(`${trip(tripId)}/invitations`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: {
          expected_membership_revision: revision,
          invitation_type: input.type,
          ...(input.type === 'LINK' && input.replaces
            ? {
                replaces_invitation_id: input.replaces.id,
                expected_invitation_version: input.replaces.version,
              }
            : {}),
          ...(input.type === 'EMAIL' ? { email: input.email.trim() } : { max_uses: input.maxUses }),
        },
      });
      return {
        invitation: data.invitation,
        link: data.share_link ?? data.one_time_link ?? null,
        joinCode: data.join_code ?? null,
      };
    },
    async revoke(tripId, invitation) {
      await apiRequest(`${trip(tripId)}/invitations/${encodeURIComponent(invitation.id)}/revoke`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: { expected_version: invitation.version },
      });
    },
    async resend(tripId, invitation) {
      await apiRequest(`${trip(tripId)}/invitations/${encodeURIComponent(invitation.id)}/resend`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: { expected_version: invitation.version },
      });
    },
    async policy(tripId, signal) {
      return (await apiRequest<PlanPolicy>(`${trip(tripId)}/plan-policy`, { signal })).data;
    },
    async setPolicy(tripId, revision, policy, editorMemberIds) {
      const { data } = await apiRequest<PlanPolicy>(`${trip(tripId)}/plan-policy`, {
        method: 'PUT',
        idempotencyKey: newIdempotencyKey(),
        body: {
          policy,
          editor_member_ids: policy === 'SELECTED_MEMBERS' ? editorMemberIds : [],
          expected_membership_revision: revision,
        },
      });
      return data;
    },
    async previewDeparture(tripId, memberId, signal) {
      const path =
        memberId === null
          ? '/leave/preview'
          : `/members/${encodeURIComponent(memberId)}/removal-preview`;
      return (await apiRequest<DeparturePreview>(trip(tripId) + path, { signal })).data;
    },
    leave: (tripId, revision, reason) =>
      lifecycle(`${trip(tripId)}/leave`, 'POST', {
        expected_membership_revision: revision,
        reason,
      }),
    remove: (tripId, memberId, revision, reason) =>
      lifecycle(`${trip(tripId)}/members/${encodeURIComponent(memberId)}`, 'DELETE', {
        expected_membership_revision: revision,
        reason,
      }),
    async mine(signal) {
      const { data } = await apiRequest<{ items: InvitationPreview[] }>('/me/invitations', {
        signal,
      });
      return data.items;
    },
    async preview(key) {
      return (
        await apiRequest<InvitationPreview>('/invitations/preview', {
          method: 'POST',
          body: keyBody(key),
        })
      ).data;
    },
    async accept(key) {
      const { data } = await apiRequest<{ membership: { trip_id: string } }>(
        '/invitations/accept',
        { method: 'POST', idempotencyKey: newIdempotencyKey(), body: keyBody(key) },
      );
      return data.membership.trip_id;
    },
    async decline(key) {
      await apiRequest('/invitations/decline', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: keyBody(key),
      });
    },
  };
}
