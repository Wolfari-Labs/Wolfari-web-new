import { ApiError } from '@/lib/api/client';
import { MOCK_USER } from '@/features/auth/auth-repository.mock';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { TRIP_TIMEZONE, type Trip } from '@/features/trips/trips-repository';
import { foldText } from '@/features/trips/dashboard-model';
import { detectConflicts } from './conflict-model';
import { tripDates } from './itinerary-model';
import type {
  Activity,
  Coordinate,
  Location,
  PackingItem,
  Plan,
  PlaceResult,
  PlanRepository,
  RouteLeg,
} from './plan-repository';

type Seed = [name: string, latitude: number, longitude: number, image: string];

/** A small catalogue of real places so search, the map and routes work offline. */
const CATALOGUE: Seed[] = [
  ['Biển Mỹ Khê', 16.0544, 108.2478, 'danang'],
  ['Bà Nà Hills', 15.9977, 107.988, 'danang'],
  ['Cầu Rồng', 16.0612, 108.2272, 'danang'],
  ['Chợ Hàn', 16.0678, 108.2244, 'danang'],
  ['Phố cổ Hội An', 15.877, 108.326, 'hoian-street'],
  ['Rừng dừa Bảy Mẫu', 15.8722, 108.3803, 'hoian'],
  // Not in any mock trip: what "Explore nearby" suggests around Đà Nẵng and Hội An.
  ['Ngũ Hành Sơn', 16.0036, 108.2635, 'danang'],
  ['Chùa Cầu', 15.8774, 108.3263, 'hoian-street'],
  ['Chợ Cồn', 16.0681, 108.2135, 'danang'],
  ['Cột cờ Lũng Cú', 23.3635, 105.3163, 'hagiang'],
  ['Đèo Mã Pí Lèng', 23.2386, 105.4136, 'hagiang'],
  ['Sông Nho Quế', 23.2283, 105.42, 'terraces'],
  ['Chợ phiên Đồng Văn', 23.278, 105.3618, 'hagiang'],
  ['Grand World', 10.3427, 103.853, 'phuquoc'],
  ['Bãi Sao', 10.0558, 104.0377, 'phuquoc'],
  ['Hòn Thơm', 9.9536, 104.0179, 'phuquoc'],
  ['Tràng An', 20.2546, 105.8946, 'ninhbinh-canoe'],
  ['Hang Múa', 20.2297, 105.9327, 'ninhbinh'],
  ['Tam Cốc', 20.2154, 105.9375, 'ninhbinh-canoe'],
  ['Chùa Bái Đính', 20.2742, 105.8653, 'ninhbinh'],
  ['Hồ Hoàn Kiếm', 21.0288, 105.8525, 'hanoi'],
  ['Phố cổ Hà Nội', 21.0341, 105.8501, 'hanoi-night'],
  ['Vịnh Hạ Long', 20.9101, 107.1839, 'halong-drone'],
  ['Đại Nội Huế', 16.4698, 107.5786, 'hue'],
  ['Chợ Đà Lạt', 11.9429, 108.4372, 'dalat-street'],
  ['Hồ Xuân Hương', 11.9416, 108.4419, 'dalat'],
  ['Thác Bản Giốc', 22.8547, 106.7234, 'caobang'],
  ['Chợ Bến Thành', 10.7725, 106.698, 'saigon'],
];

/** Which catalogue places each mock trip has picked, in route order, and its day-by-day plan. */
const TRIP_PLANS: Record<
  number,
  { stops: string[]; days: [day: number, time: string | null, title: string, stop?: string][] }
> = {
  1: {
    stops: [
      'Chợ Hàn',
      'Cầu Rồng',
      'Biển Mỹ Khê',
      'Bà Nà Hills',
      'Phố cổ Hội An',
      'Rừng dừa Bảy Mẫu',
    ],
    days: [
      [0, '07:30', 'Ăn sáng mì Quảng gần chợ', 'Chợ Hàn'],
      [0, '21:00', 'Xem cầu Rồng phun lửa', 'Cầu Rồng'],
      [1, '06:00', 'Tắm biển sớm', 'Biển Mỹ Khê'],
      // Two clashes to show the conflict checks: 20 minutes to drive Mỹ Khê → Bà Nà, and lunch
      // on the beach while the cable car is still running.
      [1, '08:20', 'Ăn sáng trên đỉnh Bà Nà', 'Bà Nà Hills'],
      [1, '13:00', 'Cáp treo lên Bà Nà', 'Bà Nà Hills'],
      [1, '14:00', 'Ăn trưa hải sản', 'Biển Mỹ Khê'],
      [2, '09:00', 'Thúng chai rừng dừa', 'Rừng dừa Bảy Mẫu'],
      [2, '18:30', 'Thả hoa đăng sông Hoài', 'Phố cổ Hội An'],
      [3, null, 'Mua quà và ra sân bay'],
    ],
  },
  2: {
    stops: ['Cột cờ Lũng Cú', 'Chợ phiên Đồng Văn', 'Đèo Mã Pí Lèng', 'Sông Nho Quế'],
    days: [
      [0, '08:00', 'Lên cột cờ Lũng Cú', 'Cột cờ Lũng Cú'],
      [1, '06:30', 'Chợ phiên sáng Chủ nhật', 'Chợ phiên Đồng Văn'],
      [2, '09:00', 'Chạy xe qua Mã Pí Lèng', 'Đèo Mã Pí Lèng'],
      [2, '14:00', 'Đi thuyền sông Nho Quế', 'Sông Nho Quế'],
    ],
  },
  3: {
    stops: ['Grand World', 'Bãi Sao', 'Hòn Thơm'],
    days: [
      [0, '19:00', 'Dạo Grand World buổi tối', 'Grand World'],
      [1, null, 'Nằm biển Bãi Sao', 'Bãi Sao'],
      [2, '10:00', 'Cáp treo Hòn Thơm', 'Hòn Thơm'],
    ],
  },
  4: {
    stops: ['Chùa Bái Đính', 'Tràng An', 'Hang Múa', 'Tam Cốc'],
    days: [
      [0, '15:00', 'Viếng chùa Bái Đính', 'Chùa Bái Đính'],
      [1, '07:30', 'Chèo thuyền Tràng An', 'Tràng An'],
      [1, '16:30', 'Leo Hang Múa ngắm hoàng hôn', 'Hang Múa'],
      [2, '08:00', 'Đạp xe quanh Tam Cốc', 'Tam Cốc'],
    ],
  },
};

/** Seed packing lists: [category, name, quantity, packed, assigned crew index or -1 for you]. */
const PACKING: Record<number, [string, string, string, boolean, number | null][]> = {
  1: [
    ['Quần áo', 'Áo thun', '4', true, null],
    ['Quần áo', 'Quần short', '2', true, null],
    ['Quần áo', 'Đồ bơi', '1', false, -1],
    ['Quần áo', 'Áo khoác mỏng', '1', false, null],
    ['Giấy tờ & tiền', 'CCCD', '1', true, -1],
    ['Giấy tờ & tiền', 'Vé máy bay (bản in)', '4', false, 0],
    ['Giấy tờ & tiền', 'Tiền mặt lẻ', '1', false, null],
    ['Vệ sinh cá nhân', 'Kem chống nắng', '2', false, 1],
    ['Vệ sinh cá nhân', 'Bàn chải, kem đánh răng', '1', true, null],
    ['Đồ điện tử', 'Sạc dự phòng', '2', false, 2],
    ['Đồ điện tử', 'Ổ cắm kéo dài', '1', false, null],
  ],
  4: [
    ['Đi bộ đường dài', 'Giày leo núi', '1', true, -1],
    ['Đi bộ đường dài', 'Nước uống', '3', false, 0],
    ['Đi bộ đường dài', 'Nón rộng vành', '1', false, null],
    ['Giấy tờ & tiền', 'CCCD', '1', true, -1],
  ],
};

const tripIndex = (tripId: string) => Number(tripId.slice(-12));
const mockId = (prefix: string, trip: number, index: number) =>
  `${prefix}-0000-4000-8000-${String(trip * 100 + index).padStart(12, '0')}`;
function seedByName(name: string): Seed {
  const seed = CATALOGUE.find(([place]) => place === name);
  if (!seed) throw new Error(`Unknown mock place ${name}`);
  return seed;
}
/** Markets count as food stops so the "eat" filter has something to show offline. */
const seedCategory = (seed: Seed) => (seed[0].startsWith('Chợ') ? 'restaurant' : 'tourism');

function placeResult(tripId: string, seed: Seed): PlaceResult {
  const food = seedCategory(seed) === 'restaurant';
  return {
    id: placeId(seed),
    name: seed[0],
    activity_type: food ? 'FOOD' : 'SIGHTSEEING',
    attribution: 'Wolfari',
    category: food ? 'restaurant' : 'tourism',
    category_group: food ? 'restaurant' : 'tourism',
    category_label: food ? 'Ăn uống' : 'Tham quan',
    coord_verified: true,
    coordinates: { latitude: seed[1], longitude: seed[2] },
    dress_code_hint: '',
    provider: 'WOLFARI',
    selection_token: `${tripId}|${seed[0]}`,
    tier: 1,
    typical_duration_min: food ? 60 : 120,
    hero_image: {
      attribution: 'Ảnh: Wolfari',
      license: 'internal',
      is_placeholder: false,
      source_url: '',
      url: `/media/img/${seed[3]}-1280.webp`,
      small_url: `/media/img/${seed[3]}-640.webp`,
      thumbnail_url: `/media/img/${seed[3]}-640.webp`,
    },
  };
}

const placeId = (seed: Seed) => `wolfari:${foldText(seed[0]).replaceAll(' ', '-')}`;

function location(trip: Trip, seed: Seed, id: string, version: number): Location {
  return {
    id,
    trip_id: trip.id,
    name: seed[0],
    address: null,
    latitude: String(seed[1]),
    longitude: String(seed[2]),
    metadata: {},
    opening_hours: null,
    fetched_at: null,
    plan_version: version,
    provider: 'WOLFARI',
    provider_place_id: placeId(seed),
    source: 'PROVIDER',
  };
}

/** A wall-clock time on a trip day, as an instant (mock trips all run on +07:00). */
const at = (date: string, time: string) => `${date}T${time}:00+07:00`;

function seedPlan(trip: Trip): Plan {
  const index = tripIndex(trip.id);
  const seed = TRIP_PLANS[index] ?? { stops: [], days: [] };
  const dates = tripDates(trip);
  const locations = seed.stops.map((name, stop) =>
    location(trip, seedByName(name), mockId('50000000', index, stop), 1),
  );
  const activities: Activity[] = seed.days
    .flatMap(([day, time, title, stop]) => {
      const date = dates[day];
      return date ? [{ date, time, title, stop }] : [];
    })
    .map(({ date, time, title, stop }, position) => {
      const done = trip.lifecycle === 'COMPLETED' || trip.lifecycle === 'ARCHIVED';
      return {
        id: mockId('60000000', index, position),
        trip_id: trip.id,
        title,
        description: null,
        public_description: null,
        activity_type: 'SIGHTSEEING',
        scheduled_date: time ? null : date,
        starts_at: time ? at(date, time) : null,
        ends_at: time
          ? at(date, `${String(Number(time.slice(0, 2)) + 2).padStart(2, '0')}${time.slice(2)}`)
          : null,
        selected_location_id: locations.find((item) => item.name === stop)?.id ?? null,
        position,
        plan_version: 1,
        source: 'MANUAL',
        status: done ? 'COMPLETED' : 'TODO',
        completed_at: done ? trip.end_at : null,
        completed_by_user_id: done ? MOCK_USER.id : null,
        created_by_user_id: MOCK_USER.id,
      };
    });
  const packing: PackingItem[] = (PACKING[index] ?? []).map(
    ([category, name, quantity, packed, who], at) => ({
      id: mockId('80000000', index, at),
      trip_id: trip.id,
      name,
      quantity,
      unit: null,
      note: null,
      category,
      due_at: null,
      assigned_member_id:
        who === null
          ? null
          : who === -1
            ? trip.current_membership.id
            : mockId('30000000', index, who),
      status: packed ? 'COMPLETED' : 'TODO',
      completed_at: packed ? '2026-11-28T10:00:00.000Z' : null,
      completed_by_user_id: packed ? MOCK_USER.id : null,
      plan_version: 1,
      source: 'MANUAL',
    }),
  );
  return {
    trip_id: trip.id,
    plan_version: 1,
    export_revision: 1,
    activities,
    selected_locations: locations,
    packing_items: packing,
    dress_codes: [],
    capabilities: { dress_codes_write: false, locations_write: true, packing_write: true },
    permissions: { can_read: true, can_edit: trip.lifecycle !== 'ARCHIVED', can_complete: true },
  };
}

function haversineKm(from: Coordinate, to: Coordinate) {
  const rad = (value: number) => (value * Math.PI) / 180;
  const dLat = rad(to.latitude - from.latitude);
  const dLon = rad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/** Road distance ≈ 1.35 × straight line, at 42 km/h. */
const driveSeconds = (from: Coordinate, to: Coordinate) =>
  Math.round(((haversineKm(from, to) * 1.35) / 42) * 3600);

function firstTrip(): Trip {
  const trip = MOCK_TRIPS[0];
  if (!trip) throw new Error('Mock trips are empty');
  return trip;
}
const fallbackTrip = firstTrip();

/** In-memory plans, seeded from the mock trips; changes live only in this browser tab. */
export function createMockPlanRepository(trips: Trip[] = MOCK_TRIPS): PlanRepository {
  const plans = new Map<string, Plan>();
  let counter = 0;
  const nextId = (prefix: string) =>
    `${prefix}-0000-4000-8000-${String(900_000 + ++counter).padStart(12, '0')}`;

  function current(tripId: string) {
    let plan = plans.get(tripId);
    if (!plan) {
      const trip = trips.find((item) => item.id === tripId);
      plan = trip
        ? seedPlan(trip)
        : {
            ...seedPlan({ ...fallbackTrip, id: tripId }),
            activities: [],
            selected_locations: [],
          };
      plans.set(tripId, plan);
    }
    return plan;
  }

  /** Applies a write if `version` is current, bumping the plan version like the server. */
  function write(tripId: string, version: number, change: (plan: Plan, next: number) => Plan) {
    const plan = current(tripId);
    if (version !== plan.plan_version)
      throw new ApiError({ status: 409, code: 'VERSION_CONFLICT', retryable: false });
    const next = plan.plan_version + 1;
    plans.set(tripId, { ...change(plan, next), plan_version: next, export_revision: next });
    return next;
  }

  return {
    async get(tripId) {
      return structuredClone(current(tripId));
    },
    async conflicts(tripId) {
      const plan = current(tripId);
      const timeZone = trips.find((trip) => trip.id === tripId)?.timezone ?? TRIP_TIMEZONE;
      return {
        plan_version: plan.plan_version,
        travel_checked: true,
        items: detectConflicts(plan.activities, plan.selected_locations, timeZone, driveSeconds),
      };
    },
    async createActivity(tripId, version, input) {
      const created: Activity = {
        id: nextId('60000000'),
        trip_id: tripId,
        title: input.title.trim(),
        description: null,
        public_description: null,
        activity_type: input.activityType,
        scheduled_date: input.scheduledDate,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        selected_location_id: input.selectedLocationId,
        position: input.position,
        plan_version: current(tripId).plan_version + 1,
        source: 'MANUAL',
        status: 'TODO',
        completed_at: null,
        completed_by_user_id: null,
        created_by_user_id: MOCK_USER.id,
      };
      write(tripId, version, (plan) => ({ ...plan, activities: [...plan.activities, created] }));
      return created;
    },
    async deleteActivity(tripId, version, activityId) {
      write(tripId, version, (plan) => ({
        ...plan,
        activities: plan.activities.filter((item) => item.id !== activityId),
      }));
    },
    async setCompletion(tripId, version, activityId, status) {
      let updated: Activity | undefined;
      write(tripId, version, (plan, next) => ({
        ...plan,
        activities: plan.activities.map((item) =>
          item.id === activityId
            ? (updated = {
                ...item,
                status,
                plan_version: next,
                completed_at: status === 'COMPLETED' ? new Date().toISOString() : null,
                completed_by_user_id: status === 'COMPLETED' ? MOCK_USER.id : null,
              })
            : item,
        ),
      }));
      if (!updated) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
      return updated;
    },
    async searchPlaces(tripId, { q }) {
      const terms = foldText(q).split(/\s+/).filter(Boolean);
      return CATALOGUE.filter(([name]) => terms.every((term) => foldText(name).includes(term)))
        .slice(0, 8)
        .map((seed) => placeResult(tripId, seed));
    },
    async explorePlaces(tripId, { bbox: [west, south, east, north], category }) {
      return CATALOGUE.filter(
        (seed) =>
          seedCategory(seed) === category &&
          seed[2] >= west &&
          seed[2] <= east &&
          seed[1] >= south &&
          seed[1] <= north,
      ).map((seed) => placeResult(tripId, seed));
    },
    async selectPlace(tripId, version, selectionToken) {
      const seed = CATALOGUE.find(([name]) => selectionToken === `${tripId}|${name}`);
      if (!seed) throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
      const trip = trips.find((item) => item.id === tripId) ?? { ...fallbackTrip, id: tripId };
      write(tripId, version, (plan, next) => ({
        ...plan,
        selected_locations: [
          ...plan.selected_locations,
          location(trip, seed, nextId('50000000'), next),
        ],
      }));
    },
    async removeLocation(tripId, version, locationId) {
      write(tripId, version, (plan) => ({
        ...plan,
        selected_locations: plan.selected_locations.filter((item) => item.id !== locationId),
        activities: plan.activities.map((item) =>
          item.selected_location_id === locationId ? { ...item, selected_location_id: null } : item,
        ),
      }));
    },
    async createPacking(tripId, version, input) {
      return write(tripId, version, (plan, next) => ({
        ...plan,
        packing_items: [
          ...plan.packing_items,
          {
            id: nextId('80000000'),
            trip_id: tripId,
            name: input.name.trim(),
            quantity: input.quantity,
            unit: null,
            note: null,
            category: input.category,
            due_at: null,
            assigned_member_id: input.assignedMemberId,
            status: 'TODO',
            completed_at: null,
            completed_by_user_id: null,
            plan_version: next,
            source: 'MANUAL',
          },
        ],
      }));
    },
    async updatePacking(tripId, version, itemId, change) {
      return write(tripId, version, (plan, next) => ({
        ...plan,
        packing_items: plan.packing_items.map((item) =>
          item.id === itemId
            ? {
                ...item,
                ...(change.name !== undefined ? { name: change.name.trim() } : {}),
                ...(change.quantity !== undefined ? { quantity: change.quantity } : {}),
                ...(change.category !== undefined ? { category: change.category } : {}),
                ...(change.assignedMemberId !== undefined
                  ? { assigned_member_id: change.assignedMemberId }
                  : {}),
                plan_version: next,
              }
            : item,
        ),
      }));
    },
    async deletePacking(tripId, version, itemId) {
      return write(tripId, version, (plan) => ({
        ...plan,
        packing_items: plan.packing_items.filter((item) => item.id !== itemId),
      }));
    },
    async setPacked(tripId, version, itemId, packed) {
      return write(tripId, version, (plan, next) => ({
        ...plan,
        packing_items: plan.packing_items.map((item) =>
          item.id === itemId
            ? {
                ...item,
                status: packed ? 'COMPLETED' : 'TODO',
                completed_at: packed ? new Date().toISOString() : null,
                completed_by_user_id: packed ? MOCK_USER.id : null,
                plan_version: next,
              }
            : item,
        ),
      }));
    },
    async route(from, to): Promise<RouteLeg | null> {
      const km = haversineKm(from, to) * 1.35;
      return {
        distance_m: Math.round(km * 1000),
        duration_seconds: driveSeconds(from, to),
        geometry: [from, to],
      };
    },
  };
}
