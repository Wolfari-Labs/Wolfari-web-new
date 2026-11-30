import { ApiError } from '@/lib/api/client';
import { MOCK_USER } from '@/features/auth/auth-repository.mock';
import { TRIP_TIMEZONE, tripRange, type Trip, type TripsRepository } from './trips-repository';

function mockTrip(
  index: number,
  name: string,
  startDate: string,
  endDate: string,
  lifecycle: Trip['lifecycle'],
  description: string | null,
  budget: string | null,
): Trip {
  const range = tripRange(startDate, endDate);
  const id = `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
  return {
    id,
    name,
    description,
    public_description: null,
    start_at: range.start_at,
    end_at: range.end_at,
    timezone: TRIP_TIMEZONE,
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
    permissions: { can_read: true, can_update: true, can_invite: true },
  };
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
];

/** In-memory trips: data lives only in this browser tab. */
export function createMockTripsRepository(seed: Trip[] = MOCK_TRIPS): TripsRepository {
  let trips = [...seed];
  return {
    async list() {
      return { items: [...trips], nextCursor: null };
    },
    async get(tripId) {
      const trip = trips.find((item) => item.id === tripId);
      if (!trip) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      return trip;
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
      );
      trips = [trip, ...trips];
      return trip;
    },
  };
}
