import { ApiError } from '@/lib/api/client';
import { INVITE_CODE } from '@/lib/code-entry';
import { MOCK_USER } from '@/features/auth/auth-repository.mock';
import {
  createMockTripsRepository,
  MOCK_TRIPS,
  mockTrip,
  type MockTripsRepository,
} from '@/features/trips/trips-repository.mock';
import type { Membership, Trip } from '@/features/trips/trips-repository';
import type {
  CrewRepository,
  EditPolicy,
  Invitation,
  InvitationKey,
  PlanPolicy,
} from './crew-repository';

/** A trip you are invited to but have not joined, so accepting can be tried offline. */
export const MOCK_INVITE = { token: 'inv1_demo-ha-noi', code: 'HAN0-M2TH' } as const;
/** The same invitation as an EMAIL one, as listed in "my invitations". */
export const MOCK_EMAIL_INVITE_ID = '50000000-0000-4000-8000-000000000042';

let counter = 0;
const uuid = (prefix: string) =>
  `${prefix}-0000-4000-8000-${String(800_000 + ++counter).padStart(12, '0')}`;
const days = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();

function invitation(trip: Trip, change: Partial<Invitation>): Invitation {
  return {
    id: uuid('90000000'),
    trip_id: trip.id,
    invitation_type: 'EMAIL',
    email: null,
    code_hint: null,
    status: 'PENDING',
    expires_at: days(6),
    resolved_at: null,
    invited_by_user_id: MOCK_USER.id,
    max_uses: 1,
    use_count: 0,
    version: 1,
    ...change,
  };
}

const conflict = () => new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
const forbidden = () => new ApiError({ status: 403, code: 'PERMISSION_DENIED' });

/**
 * In-memory crew on top of the mock trips repository, so the trip header, fund and packing
 * pages see the same members after someone joins, leaves or is removed.
 */
export function createMockCrewRepository(
  trips: MockTripsRepository = createMockTripsRepository(),
): CrewRepository {
  const invitations = new Map<string, Invitation[]>();
  const codes = new Map<string, string>();
  const shareLink = (code: string) => `${window.location.origin}/invitations#code=${code}`;
  const policies = new Map<string, Omit<PlanPolicy, 'membership_revision'>>();
  const first = MOCK_TRIPS[0];
  if (first)
    invitations.set(first.id, [
      invitation(first, { email: 'lan.chi@example.com' }),
      invitation(first, {
        invitation_type: 'LINK',
        code_hint: 'Q7KM',
        max_uses: 20,
        use_count: 1,
      }),
      invitation(first, {
        email: 'tuan.kiet@example.com',
        status: 'DECLINED',
        resolved_at: days(-2),
      }),
    ]);
  const invitedTrip = mockTrip(
    42,
    'Hà Nội mùa thu',
    '2027-10-12',
    '2027-10-15',
    'UPCOMING',
    'Phố cổ, hồ Tây và cốm làng Vòng.',
    null,
  );
  const ownerName = 'Ngọc Anh';

  async function current(tripId: string) {
    const trip = await trips.get(tripId);
    return { trip, members: await trips.members(tripId) };
  }
  function check(trip: Trip, revision: number) {
    if (trip.membership_revision !== revision) throw conflict();
  }
  function isOwner(members: Membership[]) {
    return members.some((member) => member.user_id === MOCK_USER.id && member.role === 'OWNER');
  }
  function matches(key: InvitationKey) {
    if ('invitationId' in key) return key.invitationId === MOCK_EMAIL_INVITE_ID;
    return 'token' in key
      ? key.token === MOCK_INVITE.token
      : INVITE_CODE.clean(key.code) === INVITE_CODE.clean(MOCK_INVITE.code);
  }
  let demoStatus: Invitation['status'] = 'PENDING';

  return {
    async invitations(tripId) {
      const { members } = await current(tripId);
      if (!isOwner(members)) throw forbidden();
      return structuredClone(invitations.get(tripId) ?? []);
    },
    async ticket(tripId, invitationId) {
      const found = (await this.invitations(tripId)).find((row) => row.id === invitationId);
      const code = codes.get(invitationId);
      if (
        !code ||
        !found ||
        found.status !== 'PENDING' ||
        found.use_count >= found.max_uses ||
        Date.parse(found.expires_at) <= Date.now()
      )
        throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      return { invitation: found, joinCode: code, link: shareLink(code) };
    },
    async invite(tripId, revision, input) {
      const { trip, members } = await current(tripId);
      check(trip, revision);
      if (!isOwner(members)) throw forbidden();
      if (input.type === 'LINK' && input.replaces) {
        const previous = invitations.get(tripId)?.find((entry) => entry.id === input.replaces?.id);
        if (
          !previous ||
          previous.version !== input.replaces.version ||
          previous.invitation_type !== 'LINK'
        )
          throw conflict();
        await this.revoke(tripId, previous);
      }
      const code = input.type === 'LINK' ? (input.replaces ? 'Q82B-M9TV' : 'K4PX-R2VD') : null;
      const created = invitation(
        trip,
        input.type === 'EMAIL'
          ? { email: input.email.trim().toLowerCase() }
          : {
              invitation_type: 'LINK',
              code_hint: code?.slice(-4),
              max_uses: input.maxUses,
              can_view_ticket: true,
            },
      );
      if (code) codes.set(created.id, code);
      invitations.set(tripId, [created, ...(invitations.get(tripId) ?? [])]);
      const token = `inv1_${created.id.slice(-8)}`;
      return {
        invitation: created,
        link: code ? shareLink(code) : `${window.location.origin}/invitations/local#token=${token}`,
        joinCode: code,
      };
    },
    async revoke(tripId, target) {
      const list = invitations.get(tripId) ?? [];
      const found = list.find((item) => item.id === target.id);
      if (!found) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (found.version !== target.version) throw conflict();
      if (found.status !== 'PENDING') throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      invitations.set(
        tripId,
        list.map((item) =>
          item.id === found.id
            ? { ...item, status: 'REVOKED', resolved_at: days(0), version: item.version + 1 }
            : item,
        ),
      );
    },
    async resend(tripId, target) {
      const list = invitations.get(tripId) ?? [];
      const found = list.find((item) => item.id === target.id);
      if (!found) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (found.version !== target.version) throw conflict();
      invitations.set(
        tripId,
        list.map((item) => (item.id === found.id ? { ...item, version: item.version + 1 } : item)),
      );
    },
    async policy(tripId) {
      const { trip, members } = await current(tripId);
      if (!isOwner(members)) throw forbidden();
      return {
        ...(policies.get(tripId) ?? {
          policy: trip.plan_edit_policy as EditPolicy,
          editor_member_ids: [],
        }),
        membership_revision: trip.membership_revision,
      };
    },
    async setPolicy(tripId, revision, policy, editorMemberIds) {
      const { trip, members } = await current(tripId);
      check(trip, revision);
      if (!isOwner(members)) throw forbidden();
      const saved = {
        policy,
        editor_member_ids:
          policy === 'SELECTED_MEMBERS'
            ? editorMemberIds
            : (policies.get(tripId)?.editor_member_ids ?? []),
      };
      policies.set(tripId, saved);
      const updated = trips.changeMembers(tripId, (list) => list);
      return { ...saved, membership_revision: updated.membership_revision };
    },
    async previewDeparture(tripId, memberId) {
      const { trip, members } = await current(tripId);
      const member = members.find((row) =>
        memberId ? row.id === memberId : row.user_id === MOCK_USER.id,
      );
      if (!member) throw forbidden();
      return {
        member_id: member.id,
        user_id: member.user_id,
        membership_revision: trip.membership_revision,
        can_leave: member.role !== 'OWNER',
        blockers: member.role === 'OWNER' ? [{ kind: 'OWNER_MUST_TRANSFER', count: 1 }] : [],
        packing_items: { count: 0, titles: [] },
        waived_contributions: null,
      };
    },
    async leave(tripId, revision) {
      const { trip, members } = await current(tripId);
      check(trip, revision);
      if (isOwner(members)) throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      trips.changeMembers(tripId, (list) => list.filter((item) => item.user_id !== MOCK_USER.id));
    },
    async remove(tripId, memberId, revision) {
      const { trip, members } = await current(tripId);
      check(trip, revision);
      if (!isOwner(members)) throw forbidden();
      const target = members.find((item) => item.id === memberId);
      if (!target || target.role === 'OWNER')
        throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      trips.changeMembers(tripId, (list) => list.filter((item) => item.id !== memberId));
    },
    async mine() {
      if (demoStatus !== 'PENDING') return [];
      return [
        {
          id: MOCK_EMAIL_INVITE_ID,
          invitation_type: 'EMAIL',
          inviter_display_name: ownerName,
          status: demoStatus,
          expires_at: days(5),
          trip_name: invitedTrip.name,
          trip_start_at: invitedTrip.start_at,
          trip_end_at: invitedTrip.end_at,
          trip_timezone: invitedTrip.timezone,
        },
      ];
    },
    async preview(key) {
      if (!matches(key)) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      return {
        id: 'demo',
        invitation_type: 'LINK',
        inviter_display_name: ownerName,
        status: demoStatus,
        expires_at: days(5),
        trip_name: invitedTrip.name,
        trip_start_at: invitedTrip.start_at,
        trip_end_at: invitedTrip.end_at,
        trip_timezone: invitedTrip.timezone,
      };
    },
    async accept(key) {
      if (!matches(key)) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (demoStatus !== 'PENDING') throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      demoStatus = 'ACCEPTED';
      const owner: Membership = {
        id: uuid('30000000'),
        user_id: uuid('40000000'),
        trip_id: invitedTrip.id,
        display_name: ownerName,
        role: 'OWNER',
        joined_at: days(-10),
        left_at: null,
      };
      const me: Membership = {
        id: uuid('30000000'),
        user_id: MOCK_USER.id,
        trip_id: invitedTrip.id,
        display_name: MOCK_USER.full_name,
        role: 'MEMBER',
        joined_at: days(0),
        left_at: null,
      };
      trips.join(
        {
          ...invitedTrip,
          current_membership: {
            id: me.id,
            user_id: me.user_id,
            trip_id: me.trip_id,
            role: me.role,
            joined_at: me.joined_at,
            left_at: null,
          },
          permissions: {
            can_read: true,
            can_update: false,
            can_invite: false,
            can_edit_plan: invitedTrip.plan_edit_policy === 'ALL_MEMBERS',
          },
        },
        [owner, me],
      );
      return invitedTrip.id;
    },
    async decline(key) {
      if (!matches(key)) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (demoStatus !== 'PENDING') throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      demoStatus = 'DECLINED';
    },
  };
}
