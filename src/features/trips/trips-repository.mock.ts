import { ApiError } from '@/lib/api/client';
import { MOCK_USER } from '@/features/auth/auth-repository.mock';
import {
  TRIP_TIMEZONE,
  tripRange,
  type DestinationDraft,
  type LifecycleResult,
  type Membership,
  type Place,
  type Reminder,
  type Trip,
  type TripsRepository,
} from './trips-repository';

export function mockTrip(
  index: number,
  name: string,
  startDate: string,
  endDate: string,
  lifecycle: Trip['lifecycle'],
  description: string | null,
  budget: string | null,
  timezone = TRIP_TIMEZONE,
): Trip {
  const range = tripRange(startDate, endDate, timezone);
  const id = `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
  return {
    id,
    name,
    description,
    public_description: null,
    start_at: range.start_at,
    end_at: range.end_at,
    timezone,
    lifecycle,
    archived_at: null,
    budget_amount: budget,
    cover_image_available: false,
    plan_edit_policy: 'ALL_MEMBERS',
    plan_version: 1,
    membership_revision: 1,
    export_revision: 1,
    current_membership: {
      id: `20000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      user_id: MOCK_USER.id,
      trip_id: id,
      role: 'OWNER',
      joined_at: '2026-11-01T00:00:00.000Z',
      left_at: null,
    },
    // Like the API: only the Owner of a trip that is not archived may change it.
    permissions: {
      can_read: true,
      can_update: lifecycle !== 'ARCHIVED',
      can_edit_plan: lifecycle !== 'ARCHIVED',
      can_invite: lifecycle !== 'ARCHIVED',
    },
  };
}

/** A calendar date in the trip time zone, `offset` days from today, so mock trips stay current. */
function fromToday(offset: number) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TRIP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + offset * 86_400_000));
}

export const MOCK_TRIPS: Trip[] = [
  mockTrip(
    1,
    'Đà Nẵng – Hội An cùng gia đình',
    '2026-12-20',
    '2026-12-23',
    'UPCOMING',
    'Biển Mỹ Khê, Bà Nà và đêm hoa đăng phố cổ.',
    '15000000',
  ),
  mockTrip(
    2,
    'Vòng cung Hà Giang mùa hoa tam giác mạch',
    '2027-01-08',
    '2027-01-11',
    'UPCOMING',
    'Đèo Mã Pí Lèng, sông Nho Quế, chợ phiên Đồng Văn.',
    null,
  ),
  mockTrip(3, 'Phú Quốc nghỉ dưỡng', '2026-10-02', '2026-10-05', 'COMPLETED', null, '20000000'),
  mockTrip(
    4,
    'Ninh Bình – Tràng An cuối tuần',
    fromToday(-1),
    fromToday(1),
    'ONGOING',
    'Chèo thuyền Tràng An, leo Hang Múa ngắm Tam Cốc.',
    '6000000',
  ),
  {
    ...mockTrip(5, 'Sài Gòn ăn sập phố', '2025-04-28', '2025-05-01', 'ARCHIVED', null, null),
    archived_at: '2025-06-01T00:00:00.000Z',
  },
];

const CREW: Record<number, string[]> = {
  1: ['Thu Hà', 'Minh Quân', 'Bảo An'],
  2: ['Đức Huy', 'Lan Chi', 'Tuấn Kiệt', 'Mai Phương', 'Hoàng Long'],
  4: ['Khánh Linh', 'Gia Bảo'],
};
const PLACES: Record<number, string[]> = {
  1: ['Biển Mỹ Khê', 'Bà Nà Hills', 'Cầu Rồng', 'Phố cổ Hội An', 'Rừng dừa Bảy Mẫu', 'Chợ Hàn'],
  2: ['Cột cờ Lũng Cú', 'Đèo Mã Pí Lèng', 'Sông Nho Quế', 'Chợ phiên Đồng Văn'],
  3: ['Grand World', 'Bãi Sao', 'Hòn Thơm'],
  4: ['Tràng An', 'Hang Múa', 'Tam Cốc', 'Chùa Bái Đính'],
};
const mockId = (prefix: string, trip: number, index: number) =>
  `${prefix}-0000-4000-8000-${String(trip * 100 + index).padStart(12, '0')}`;
const tripIndex = (tripId: string) => Number(tripId.slice(-12));

function mockMembers(trip: Trip): Membership[] {
  const index = tripIndex(trip.id);
  const owner: Membership = {
    ...trip.current_membership,
    display_name: MOCK_USER.full_name,
  };
  return [
    owner,
    ...(CREW[index] ?? []).map((name, member) => ({
      id: mockId('30000000', index, member),
      user_id: mockId('40000000', index, member),
      trip_id: trip.id,
      display_name: name,
      role: 'MEMBER' as const,
      joined_at: '2026-11-02T00:00:00.000Z',
      left_at: null,
    })),
  ];
}

function mockPlaces(tripId: string): Place[] {
  const index = tripIndex(tripId);
  return (PLACES[index] ?? []).map((name, place) => ({
    id: mockId('50000000', index, place),
    name,
    address: null,
  }));
}

/**
 * Trips whose shared fund is still open in the fund mock (trips 1 and 4): like the server, they
 * cannot be archived or deleted until the fund is closed.
 */
const OPEN_FUNDS = new Set([1, 4]);

/** Where a trip stands by its dates once it is not archived. */
function datedLifecycle(trip: Trip, now = Date.now()): Trip['lifecycle'] {
  if (Date.parse(trip.end_at) <= now) return 'COMPLETED';
  return Date.parse(trip.start_at) <= now ? 'ONGOING' : 'UPCOMING';
}

const tripId = (index: number) => `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
/** A wall-clock time on a calendar day, as mock trips (all on +07:00) store it. */
const at = (date: string, time: string) => `${date}T${time}:00+07:00`;

/**
 * Seed reminders that match the plan mock: Ninh Bình (trip 4, yesterday to tomorrow) has one
 * waiting for tomorrow's cycling and one already sent; Đà Nẵng has one the server cancelled after
 * its activity moved.
 */
function seedReminders(): Map<string, Reminder[]> {
  const reminder = (
    trip: number,
    position: number,
    sourceAt: string,
    remindAt: string,
    status: Reminder['status'],
    lastError: string | null = null,
  ): Reminder => ({
    id: mockId('90000000', trip, position),
    trip_id: tripId(trip),
    source_type: 'ACTIVITY',
    source_id: mockId('60000000', trip, position),
    remind_at: new Date(remindAt).toISOString(),
    source_at: new Date(sourceAt).toISOString(),
    status,
    last_error: lastError,
    created_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  });
  const [yesterday, tomorrow] = [fromToday(-1), fromToday(1)];
  const ninhbinh = [
    reminder(4, 3, at(tomorrow, '08:00'), at(tomorrow, '07:00'), 'PENDING'),
    reminder(4, 0, at(yesterday, '15:00'), at(yesterday, '14:30'), 'SENT'),
  ];
  const danang = [
    reminder(
      1,
      2,
      at('2026-12-21', '06:00'),
      at('2026-12-21', '05:30'),
      'CANCELLED',
      'SOURCE_CHANGED_OR_UNAVAILABLE',
    ),
  ];
  return new Map([
    [tripId(4), ninhbinh],
    [tripId(1), danang],
  ]);
}

/** A one-page PDF naming the trip, standing in offline for the server's plan export. */
function mockPlanPdf(trip: Trip): Blob {
  // The built-in PDF font only covers ASCII: drop accents, like a file name would.
  const name = trip.name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^\x20-\x7e]|[()\\]/g, '');
  const text = `BT /F1 22 Tf 56 770 Td (${name}) Tj /F1 12 Tf 0 -30 Td (Wolfari - offline sample plan) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body +=
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([body], { type: 'application/pdf' });
}

/** Mock-only extras so other mock repositories can change who is on a trip, like the server. */
export interface MockTripsRepository extends TripsRepository {
  /** Replaces a trip's current members and bumps its membership revision. */
  changeMembers(tripId: string, change: (members: Membership[]) => Membership[]): Trip;
  /** Adds a trip the user just joined (accepting an invitation). */
  join(trip: Trip, members: Membership[]): void;
}

/** In-memory trips: data lives only in this browser tab. */
export function createMockTripsRepository(seed: Trip[] = MOCK_TRIPS): MockTripsRepository {
  let trips = [...seed];
  const crews = new Map<string, Membership[]>();
  const covers = new Map<string, Blob>();
  const receipts = new Map<string, LifecycleResult>();
  const drafts = new Map<string, DestinationDraft>();
  const reminders = seedReminders();
  const reminderRequests = new Map<string, { intent: string; reminder: Reminder }>();
  let reminderCount = 0;
  const member = (tripId: string) => {
    const trip = trips.find((item) => item.id === tripId);
    if (!trip) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    return trip;
  };
  /** Like the server's worker: a waiting reminder whose time has come is sent. */
  const deliver = (tripId: string) => {
    const list = (reminders.get(tripId) ?? []).map((item) =>
      item.status === 'PENDING' && Date.parse(item.remind_at) <= Date.now()
        ? { ...item, status: 'SENT' as const }
        : item,
    );
    reminders.set(tripId, list);
    return list;
  };
  const crewOf = (trip: Trip) => crews.get(trip.id) ?? mockMembers(trip);
  return {
    async list({ lifecycle, overlaps } = {}) {
      // Like the API: without a lifecycle filter, archived trips are left out.
      const from = overlaps ? Date.parse(overlaps.from) : -Infinity,
        to = overlaps ? Date.parse(overlaps.to) : Infinity;
      return {
        items: trips.filter(
          (trip) =>
            (lifecycle ? trip.lifecycle === lifecycle : trip.lifecycle !== 'ARCHIVED') &&
            Date.parse(trip.start_at) < to &&
            Date.parse(trip.end_at) > from,
        ),
        nextCursor: null,
      };
    },
    async cover(tripId) {
      return covers.get(tripId) ?? null;
    },
    async memberAvatar() {
      return null;
    },
    async members(tripId) {
      const trip = trips.find((item) => item.id === tripId);
      return trip ? crewOf(trip) : [];
    },
    async places(tripId) {
      return mockPlaces(tripId);
    },
    async get(tripId) {
      const trip = trips.find((item) => item.id === tripId);
      if (!trip) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      return trip;
    },
    async destinationDraft(tripId) {
      member(tripId);
      return structuredClone(drafts.get(tripId) ?? { names: [], version: 0, updated_at: null });
    },
    async saveDestinationDraft(tripId, version, names) {
      member(tripId);
      const previous = drafts.get(tripId);
      if (version !== (previous?.version ?? 0))
        throw new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
      const draft = { names, version: version + 1, updated_at: new Date().toISOString() };
      drafts.set(tripId, draft);
      return structuredClone(draft);
    },
    async create(input) {
      const trip = mockTrip(
        trips.length + 100,
        input.name.trim(),
        input.startDate,
        input.endDate,
        'UPCOMING',
        input.description?.trim() || null,
        input.budgetAmount ?? null,
        input.timezone,
      );
      if (input.pendingDestinations?.length)
        drafts.set(trip.id, {
          names: input.pendingDestinations,
          version: 1,
          updated_at: new Date().toISOString(),
        });
      trips = [trip, ...trips];
      return trip;
    },
    async update(trip, change) {
      const current = trips.find((item) => item.id === trip.id);
      if (!current) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (
        current.plan_version !== trip.plan_version ||
        current.export_revision !== trip.export_revision
      )
        throw new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
      const range =
        change.startDate && change.endDate
          ? tripRange(change.startDate, change.endDate, current.timezone)
          : {};
      const next: Trip = {
        ...current,
        ...(change.name !== undefined ? { name: change.name.trim() } : {}),
        ...(change.description !== undefined
          ? { description: change.description?.trim() || null }
          : {}),
        ...(change.budgetAmount !== undefined ? { budget_amount: change.budgetAmount } : {}),
        ...range,
        export_revision: current.export_revision + 1,
      };
      trips = trips.map((item) => (item.id === trip.id ? next : item));
      return next;
    },
    async uploadCover(tripId, file) {
      const current = await this.get(tripId);
      covers.set(tripId, file);
      const next = { ...current, cover_image_available: true };
      trips = trips.map((item) => (item.id === tripId ? next : item));
      return next;
    },
    async removeCover(tripId) {
      const current = await this.get(tripId);
      covers.delete(tripId);
      const next = { ...current, cover_image_available: false };
      trips = trips.map((item) => (item.id === tripId ? next : item));
      return next;
    },
    async planPdf(tripId) {
      const trip = trips.find((item) => item.id === tripId);
      // Like the server: only a current member gets the file.
      if (!trip) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      return mockPlanPdf(trip);
    },
    async reminders(tripId) {
      member(tripId);
      return {
        items: structuredClone(deliver(tripId))
          .sort((first, second) => Date.parse(second.created_at) - Date.parse(first.created_at))
          .slice(0, 100),
        deliveryEnabled: true,
      };
    },
    async createReminder(tripId, input, requestId) {
      const trip = member(tripId);
      const intent = JSON.stringify([tripId, input.sourceType, input.sourceId, input.remindAt]);
      const replay = reminderRequests.get(requestId);
      if (replay) {
        if (replay.intent !== intent) throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
        return structuredClone(replay.reminder);
      }
      if (trip.archived_at) throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      const now = Date.now(),
        when = Date.parse(input.remindAt),
        source = input.sourceAt ? Date.parse(input.sourceAt) : NaN;
      if (
        !Number.isFinite(source) ||
        !(when > now) ||
        when > source ||
        when > now + 366 * 86_400_000
      )
        throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
      const list = deliver(tripId);
      if (list.filter((item) => item.status === 'PENDING').length >= 50)
        throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      const reminder: Reminder = {
        id: `91000000-0000-4000-8000-${String(++reminderCount).padStart(12, '0')}`,
        trip_id: tripId,
        source_type: input.sourceType,
        source_id: input.sourceId,
        remind_at: new Date(when).toISOString(),
        source_at: new Date(source).toISOString(),
        status: 'PENDING',
        last_error: null,
        created_at: new Date(now).toISOString(),
      };
      reminders.set(tripId, [reminder, ...list]);
      reminderRequests.set(requestId, { intent, reminder });
      return structuredClone(reminder);
    },
    async cancelReminder(tripId, reminderId) {
      member(tripId);
      const found = deliver(tripId).find((item) => item.id === reminderId);
      if (!found || found.status === 'SENT' || found.status === 'FAILED')
        throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      const cancelled: Reminder = { ...found, status: 'CANCELLED' };
      reminders.set(
        tripId,
        (reminders.get(tripId) ?? []).map((item) => (item.id === reminderId ? cancelled : item)),
      );
      return structuredClone(cancelled);
    },
    async manage(trip, change, requestId) {
      const replay = receipts.get(requestId);
      if (replay) return replay;
      const current = trips.find((item) => item.id === trip.id);
      if (!current) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      if (current.current_membership.role !== 'OWNER')
        throw new ApiError({ status: 403, code: 'PERMISSION_DENIED' });
      if (
        current.plan_version !== trip.plan_version ||
        current.membership_revision !== trip.membership_revision ||
        current.export_revision !== trip.export_revision
      )
        throw new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
      const archived = current.archived_at !== null;
      if (
        (change.action === 'ARCHIVE' && archived) ||
        (change.action === 'REOPEN' && !archived) ||
        (change.action === 'TRANSFER' && archived)
      )
        throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
      const crew = crewOf(current);
      const target =
        change.action === 'TRANSFER'
          ? crew.find(
              (member) =>
                member.id === change.newOwnerMemberId &&
                !member.left_at &&
                member.id !== current.current_membership.id,
            )
          : undefined;
      if (change.action === 'TRANSFER' && !target)
        throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
      if (
        (change.action === 'ARCHIVE' || change.action === 'DELETE') &&
        OPEN_FUNDS.has(tripIndex(current.id))
      )
        throw new ApiError({ status: 409, code: 'FINANCE_OBLIGATION_BLOCKED' });

      const bumped: Trip = {
        ...current,
        plan_version: current.plan_version + 1,
        membership_revision: current.membership_revision + 1,
        export_revision: current.export_revision + 1,
      };
      let next: Trip | null = bumped;
      if (change.action === 'ARCHIVE')
        next = {
          ...bumped,
          lifecycle: 'ARCHIVED',
          archived_at: new Date().toISOString(),
          permissions: {
            ...bumped.permissions,
            can_update: false,
            can_invite: false,
            can_edit_plan: false,
          },
        };
      else if (change.action === 'REOPEN')
        next = {
          ...bumped,
          lifecycle: datedLifecycle(bumped),
          archived_at: null,
          permissions: {
            ...bumped.permissions,
            can_update: true,
            can_invite: true,
            can_edit_plan: true,
          },
        };
      else if (change.action === 'DELETE') next = null;
      else if (target) {
        crews.set(
          current.id,
          crew.map((member) =>
            member.id === target.id
              ? { ...member, role: 'OWNER' }
              : member.id === current.current_membership.id
                ? { ...member, role: 'MEMBER' }
                : member,
          ),
        );
        next = {
          ...bumped,
          current_membership: { ...bumped.current_membership, role: 'MEMBER' },
          permissions: {
            can_read: true,
            can_update: false,
            can_invite: false,
            can_edit_plan: bumped.plan_edit_policy === 'ALL_MEMBERS',
          },
        };
      }
      trips = next
        ? trips.map((item) => (item.id === current.id ? (next ?? item) : item))
        : trips.filter((item) => item.id !== current.id);
      const result: LifecycleResult = {
        id: current.id,
        action: change.action,
        plan_version: bumped.plan_version,
        membership_revision: bumped.membership_revision,
        export_revision: bumped.export_revision,
        ...(target ? { new_owner_user_id: target.user_id } : {}),
        ...(change.action === 'DELETE' ? { deleted: true } : {}),
      };
      receipts.set(requestId, result);
      return result;
    },
    changeMembers(tripId, change) {
      const trip = trips.find((item) => item.id === tripId);
      if (!trip) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      const next = change(crewOf(trip));
      const updated = { ...trip, membership_revision: trip.membership_revision + 1 };
      crews.set(tripId, next);
      // Someone who left no longer sees the trip at all.
      trips = next.some((member) => member.user_id === MOCK_USER.id)
        ? trips.map((item) => (item.id === tripId ? updated : item))
        : trips.filter((item) => item.id !== tripId);
      return updated;
    },
    join(trip, members) {
      crews.set(trip.id, members);
      trips = [trip, ...trips.filter((item) => item.id !== trip.id)];
    },
  };
}
