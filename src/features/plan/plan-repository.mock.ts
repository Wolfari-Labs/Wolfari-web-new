import { ApiError } from '@/lib/api/client';
import { MOCK_USER } from '@/features/auth/auth-repository.mock';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { TRIP_TIMEZONE, type Trip } from '@/features/trips/trips-repository';
import { foldText } from '@/features/trips/dashboard-model';
import { planToolsVi } from '@/locales/plan-tools.vi';
import { detectConflicts } from './conflict-model';
import { dressIdeas, dressRegion, dressWeather, type DressIdea } from './dress-ideas';
import { activityDate, tripDates } from './itinerary-model';
import { inVietnam } from './pin-model';
import { clearedTimes } from './reorder-model';
import { haversineKm, pathKm } from './route-order-model';
import { readSuggestions, type SuggestionKind, type SuggestionStatus } from './suggestions-model';
import { EXPLORE_LIMIT, isSelectedPlace, type PlacePage } from './plan-repository';
import type {
  Activity,
  Coordinate,
  DressCode,
  DressCodeInput,
  Location,
  PackingItem,
  NewPin,
  Plan,
  PlaceResult,
  PlanRepository,
  RouteMode,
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
  ['Dinh thự họ Vương', 23.2838, 105.2683, 'hagiang'],
  ['Cổng trời Quản Bạ', 23.0662, 104.995, 'hagiang'],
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
    // The last two are picked but not planned yet, for "Tự xếp lịch" to place.
    stops: [
      'Cột cờ Lũng Cú',
      'Chợ phiên Đồng Văn',
      'Đèo Mã Pí Lèng',
      'Sông Nho Quế',
      'Dinh thự họ Vương',
      'Cổng trời Quản Bạ',
    ],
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

/**
 * Seed dress codes: [scope, trip day or activity index, label, description, sample image colours].
 * The day is an index into the trip's days; the activity an index into its plan above.
 */
const DRESS: Record<
  number,
  [DressCode['scope_type'], number | null, string, string, string[] | null][]
> = {};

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
    // The Đà Nẵng stock photo is the Golden Bridge, not Marble Mountains.
    hero_image:
      seed[0] === 'Ngũ Hành Sơn'
        ? undefined
        : {
            attribution: 'Wolfari',
            license: 'internal',
            is_placeholder: false,
            source_url: '',
            url: `/media/img/${seed[3]}-1280.webp`,
            small_url: `/media/img/${seed[3]}-640.webp`,
            thumbnail_url: `/media/img/${seed[3]}-640.webp`,
          },
  };
}

function catalogPage(
  tripId: string,
  all: Seed[],
  limit: number,
  scope?: string,
  cursor?: string,
  near?: Coordinate,
): PlacePage {
  if (near) {
    const distance = (seed: Seed) => haversineKm(near, { latitude: seed[1], longitude: seed[2] });
    all.sort((a, b) => distance(a) - distance(b));
  }
  const widened = Boolean(
    near &&
    all.length &&
    all.some((seed) => haversineKm(near, { latitude: seed[1], longitude: seed[2] }) > 50),
  );
  const offset = Number(cursor ?? 0);
  const seeds = all.slice(offset);
  return {
    items: seeds.slice(0, limit).map((seed) => placeResult(tripId, seed)),
    meta: {
      status: seeds.length ? 'SUCCESS' : 'NO_RESULT',
      stale: false,
      warnings: [],
      bbox_truncated: seeds.length > limit,
      ...(seeds.length > limit ? { nextCursor: String(offset + limit) } : {}),
      ...(scope ? { scope } : {}),
      ...(near ? { area: widened ? 'NATIONWIDE' : 'AROUND', widened } : {}),
    },
  };
}

function matchingPlaces(q: string) {
  const terms = foldText(q).split(/\s+/).filter(Boolean);
  return CATALOGUE.filter(([name]) => terms.every((term) => foldText(name).includes(term)));
}

const placeId = (seed: Seed) => `wolfari:${foldText(seed[0]).replaceAll(' ', '-')}`;

function location(trip: Trip, seed: Seed, id: string, version: number): Location {
  const place = placeResult(trip.id, seed);
  return {
    id,
    trip_id: trip.id,
    name: seed[0],
    address: null,
    category: ['Biển Mỹ Khê', 'Bãi Sao'].includes(seed[0]) ? 'beach' : place.category,
    latitude: String(seed[1]),
    longitude: String(seed[2]),
    metadata: {
      category: place.category,
      ...(place.categories ? { categories: [...place.categories] } : {}),
      category_group: place.category_group,
    } as unknown as Location['metadata'],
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
  const dressCodes: DressCode[] = (DRESS[index] ?? []).map(
    ([scope, target, label, description, image], at) => ({
      id: mockId('90000000', index, at),
      trip_id: trip.id,
      scope_type: scope,
      plan_date: scope === 'DAY' ? (dates[target ?? 0] ?? null) : null,
      activity_id: scope === 'ACTIVITY' ? (activities[target ?? 0]?.id ?? null) : null,
      label,
      description,
      public_description: null,
      plan_version: 1,
      source: 'MANUAL',
      reference_image_available: Boolean(image),
    }),
  );
  return {
    trip_id: trip.id,
    plan_version: 1,
    export_revision: 1,
    activities,
    selected_locations: locations,
    packing_items: packing,
    dress_codes: dressCodes,
    capabilities: {
      dress_codes_write: true,
      dress_code_images_write: true,
      locations_write: true,
      locations_reorder: true,
      packing_write: true,
    },
    permissions: { can_read: true, can_edit: trip.lifecycle !== 'ARCHIVED', can_complete: true },
  };
}

/** A small drawing that stands in for a reference photo offline: a shirt in three colours. */
function sampleImage(colors: string[]) {
  const [main = '#E8DCC4', second = '#FFFFFF', third = '#1F3A5F'] = colors;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320" width="480" height="320"><rect width="480" height="320" fill="${second}"/><rect y="250" width="480" height="70" fill="${third}"/><path d="M180 70l-70 40 30 50 30-15v125h140V145l30 15 30-50-70-40c-10 25-35 40-60 40s-50-15-60-40z" fill="${main}" stroke="${third}" stroke-width="6" stroke-linejoin="round"/></svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

/** Road distance ≈ 1.35 × straight line, at 42 km/h. */
const driveSeconds = (from: Coordinate, to: Coordinate) =>
  Math.round(((haversineKm(from, to) * 1.35) / 42) * 3600);

/** Offline route estimates per mode: a detour factor over the straight line, and a speed. */
const PACE: Record<RouteMode, { detour: number; kmh: number }> = {
  DRIVING: { detour: 1.35, kmh: 42 },
  WALKING: { detour: 1.25, kmh: 4.5 },
  CYCLING: { detour: 1.3, kmh: 14 },
};

/** Mock packing rules: words in an activity or its place → an item to bring, and why. */
const PACKING_RULES: [keywords: string[], name: string, quantity: string, category: string][] = [
  [['bien', 'tam bien', 'bai sao', 'my khe'], 'Đồ bơi', '1', 'Quần áo'],
  [['bien', 'tam bien', 'bai sao', 'my khe'], 'Kem chống nắng', '1', 'Vệ sinh cá nhân'],
  [['ba na', 'deo', 'leo', 'hang mua', 'nui'], 'Giày đi bộ đế bám', '1', 'Quần áo'],
  [['cap treo', 'deo', 'nui'], 'Áo khoác gió', '1', 'Quần áo'],
  [['thuyen', 'thung chai', 'cheo', 'song'], 'Túi chống nước', '1', 'Đồ điện tử'],
  [['chua', 'den', 'vieng'], 'Áo có tay, quần dài', '1', 'Quần áo'],
];

/** Mock dress code text for an idea, from the Vietnamese copy (the server writes Vietnamese). */
function mockIdeaText(idea: DressIdea) {
  const copy = planToolsVi.ideas;
  const colors = idea.colors.map((color) => copy.colors[color.id]).join(', ');
  return {
    label: copy.presets[idea.id].label,
    description: `Tông màu: ${colors}. ${copy.presets[idea.id].advice}`,
  };
}

const plainWords = (value: string) => ` ${foldText(value).replace(/[^a-z0-9]+/g, ' ')} `;

function firstTrip(): Trip {
  const trip = MOCK_TRIPS[0];
  if (!trip) throw new Error('Mock trips are empty');
  return trip;
}
const fallbackTrip = firstTrip();

const invalid = () => new ApiError({ status: 400, code: 'VALIDATION_FAILED', retryable: false });
const notFound = () => new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND', retryable: false });
const LATITUDE = /^-?\d{1,2}(?:\.\d{1,6})?$/;
const LONGITUDE = /^-?\d{1,3}(?:\.\d{1,6})?$/;

/** A stored preview, shaped like the server's `Recommendation`. */
interface StoredItem {
  id: string;
  kind: SuggestionKind;
  packing_item?: { name: string; quantity: string; unit: null; category: string };
  dress_code?: { label: string; description: string; activity_id: string };
  reason: string;
  date: string | null;
  warnings: string[];
}
interface StoredRecord {
  id: string;
  trip_id: string;
  type: SuggestionKind;
  status: SuggestionStatus;
  rule_version: string;
  base_plan_version: number;
  applied_plan_version: number | null;
  created_at: string;
  expires_at: string;
  can_apply: boolean;
  items: StoredItem[];
  warnings: string[];
  sources: {
    provider: string;
    stale: boolean;
    is_mock: boolean;
    attribution: { text: string; url: string }[];
  }[];
  applied: {
    item_ids: string[];
    created: { item_id: string; id: string; entity_type: string }[];
    skipped: { item_id: string; reason: string }[];
  } | null;
}
interface StoredSuggestions {
  tripId: string;
  record: StoredRecord;
}

/** In-memory plans, seeded from the mock trips; changes live only in this browser tab. */
export function createMockPlanRepository(trips: Trip[] = MOCK_TRIPS): PlanRepository {
  const plans = new Map<string, Plan>();
  /** Reference images by dress code id, and staged uploads by image id. */
  const images = new Map<string, Blob>();
  const staged = new Map<string, Blob>();
  const suggestions = new Map<string, StoredSuggestions>();
  let counter = 0;
  const nextId = (prefix: string) =>
    `${prefix}-0000-4000-8000-${String(900_000 + ++counter).padStart(12, '0')}`;

  const tripOf = (tripId: string) =>
    trips.find((item) => item.id === tripId) ?? { ...fallbackTrip, id: tripId };
  const zoneOf = (tripId: string) =>
    trips.find((trip) => trip.id === tripId)?.timezone ?? TRIP_TIMEZONE;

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
            dress_codes: [],
          };
      const seeds = DRESS[tripIndex(tripId)] ?? [];
      plan.dress_codes.forEach((dress, index) => {
        const colors = seeds[index]?.[4];
        if (trip && colors) images.set(dress.id, sampleImage(colors));
      });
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

  /** Structural edits need a Plan Editor. */
  function requireEditor(tripId: string) {
    if (!current(tripId).permissions.can_edit)
      throw new ApiError({ status: 403, code: 'PERMISSION_DENIED', retryable: false });
  }

  /** The dress code a create or edit would store, checked like the server (FR-PL03). */
  function dressCode(tripId: string, base: DressCode, change: Partial<DressCodeInput>) {
    const plan = current(tripId);
    const merged: DressCode = {
      ...base,
      ...(change.scopeType !== undefined ? { scope_type: change.scopeType } : {}),
      ...(change.planDate !== undefined ? { plan_date: change.planDate } : {}),
      ...(change.activityId !== undefined ? { activity_id: change.activityId } : {}),
      ...(change.label !== undefined ? { label: change.label.trim() } : {}),
      ...(change.description !== undefined
        ? { description: change.description?.trim() || null }
        : {}),
    };
    const scopeOk =
      merged.scope_type === 'TRIP'
        ? !merged.plan_date && !merged.activity_id
        : merged.scope_type === 'DAY'
          ? Boolean(
              merged.plan_date &&
              !merged.activity_id &&
              tripDates(tripOf(tripId)).includes(merged.plan_date),
            )
          : Boolean(
              !merged.plan_date &&
              plan.activities.some((activity) => activity.id === merged.activity_id),
            );
    if (!scopeOk || !merged.label || merged.label.length > 100) throw invalid();
    if (change.referenceImageId) {
      const image = staged.get(change.referenceImageId);
      if (!image) throw invalid();
      images.set(merged.id, image);
      staged.delete(change.referenceImageId);
      merged.reference_image_available = true;
    } else if (change.referenceImageId === null) {
      images.delete(merged.id);
      merged.reference_image_available = false;
    }
    return merged;
  }

  function newPacking(
    tripId: string,
    next: number,
    fields: {
      name: string;
      quantity: string;
      unit?: string | null;
      note?: string | null;
      category: string | null;
      dueAt?: string | null;
    },
    source: PackingItem['source'],
    assignedMemberId: string | null = null,
  ): PackingItem {
    return {
      id: nextId('80000000'),
      trip_id: tripId,
      name: fields.name.trim(),
      quantity: fields.quantity,
      unit: fields.unit ?? null,
      note: fields.note ?? null,
      category: fields.category,
      due_at: fields.dueAt ?? null,
      assigned_member_id: assignedMemberId,
      status: 'TODO',
      completed_at: null,
      completed_by_user_id: null,
      plan_version: next,
      source,
    };
  }

  function preview(tripId: string, kind: SuggestionKind, date: string | null) {
    const plan = current(tripId);
    const trip = tripOf(tripId);
    const zone = zoneOf(tripId);
    const places = new Map(plan.selected_locations.map((place) => [place.id, place]));
    const inScope = plan.activities.filter((activity) => {
      const day = activityDate(activity, zone);
      return day !== null && (!date || day === date);
    });
    const textOf = (activity: Activity) =>
      [activity.title, places.get(activity.selected_location_id ?? '')?.name ?? ''].join(' ');
    const itemId = () => (++counter).toString(16).padStart(24, '0');
    const items: StoredItem[] = [];
    if (kind === 'PACKING') {
      const have = new Set(plan.packing_items.map((item) => foldText(item.name)));
      const seen = new Set<string>();
      for (const [keywords, name, quantity, category] of PACKING_RULES) {
        const match = inScope.find((activity) => {
          if (name === 'Đồ bơi') {
            if (['SWIMMING', 'BEACH'].includes(activity.activity_type)) return true;
            if (
              !['OTHER', 'SIGHTSEEING', 'OUTDOOR', 'ENTERTAINMENT'].includes(activity.activity_type)
            )
              return false;
          }
          return keywords.some((keyword) => plainWords(textOf(activity)).includes(` ${keyword} `));
        });
        if (!match || seen.has(name)) continue;
        seen.add(name);
        items.push({
          id: itemId(),
          kind,
          packing_item: { name, quantity, unit: null, category },
          reason: `Cho hoạt động “${match.title}”.`,
          date: activityDate(match, zone),
          warnings: have.has(foldText(name)) ? ['ALREADY_IN_PLAN'] : [],
        });
      }
      const latitudes = plan.selected_locations.map((place) => Number(place.latitude));
      const region = dressRegion(
        [trip.name, ...plan.selected_locations.map((place) => place.name)],
        latitudes.length
          ? latitudes.reduce((sum, value) => sum + value, 0) / latitudes.length
          : null,
      );
      const day = date ?? tripDates(trip)[0] ?? '';
      if (dressWeather(region, Number(day.slice(5, 7))) === 'rainy')
        items.push({
          id: itemId(),
          kind,
          packing_item: { name: 'Áo mưa mỏng', quantity: '1', unit: null, category: 'Quần áo' },
          reason: 'Nơi đến thường có mưa vào tháng này.',
          date: null,
          warnings: have.has(foldText('Áo mưa mỏng')) ? ['ALREADY_IN_PLAN'] : [],
        });
    } else {
      for (const activity of inScope) {
        const [, idea] = dressIdeas('hot', [textOf(activity)]);
        if (!idea) continue;
        const manual = plan.dress_codes.some(
          (dress) => dress.activity_id === activity.id && dress.source === 'MANUAL',
        );
        items.push({
          id: itemId(),
          kind,
          dress_code: { ...mockIdeaText(idea), activity_id: activity.id },
          reason: `Hợp với “${activity.title}”.`,
          date: activityDate(activity, zone),
          warnings: manual ? ['MANUAL_DRESS_CODE'] : [],
        });
      }
    }
    const start = Date.parse(trip.start_at);
    const record: StoredRecord = {
      id: crypto.randomUUID(),
      trip_id: tripId,
      type: kind,
      status: 'PREVIEWED',
      rule_version: 'mock-1',
      base_plan_version: plan.plan_version,
      applied_plan_version: null,
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
      can_apply: plan.permissions.can_edit,
      items: items.slice(0, 50),
      warnings: start - Date.now() > 16 * 86_400_000 ? ['FORECAST_OUT_OF_RANGE'] : [],
      sources: [
        {
          provider: 'OPEN_METEO',
          stale: false,
          is_mock: true,
          attribution: [{ text: 'Open-Meteo', url: 'https://open-meteo.com/' }],
        },
      ],
      applied: null,
    };
    suggestions.set(record.id, { tripId, record });
    return structuredClone(record);
  }

  return {
    async get(tripId) {
      return structuredClone(current(tripId));
    },
    async conflicts(tripId) {
      const plan = current(tripId);
      return {
        plan_version: plan.plan_version,
        travel_checked: true,
        items: detectConflicts(
          plan.activities,
          plan.selected_locations,
          zoneOf(tripId),
          driveSeconds,
        ),
      };
    },
    async createActivity(tripId, version, input) {
      // As on the server: a timed activity takes its day from its start.
      if (input.startsAt && input.scheduledDate) throw invalid();
      const created: Activity = {
        id: nextId('60000000'),
        trip_id: tripId,
        title: input.title.trim(),
        description: input.description?.trim() || null,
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
    async updateActivity(tripId, version, activityId, change) {
      requireEditor(tripId);
      const item = current(tripId).activities.find((activity) => activity.id === activityId);
      if (!item) throw notFound();
      if (change.scheduledDate && change.startsAt) throw invalid();
      const updated: Activity = {
        ...item,
        ...(change.activityType !== undefined ? { activity_type: change.activityType } : {}),
        ...(change.title !== undefined ? { title: change.title.trim() } : {}),
        ...(change.description !== undefined
          ? { description: change.description?.trim() || null }
          : {}),
        ...(change.selectedLocationId !== undefined
          ? { selected_location_id: change.selectedLocationId }
          : {}),
        ...(change.startsAt !== undefined ? { starts_at: change.startsAt } : {}),
        ...(change.endsAt !== undefined ? { ends_at: change.endsAt } : {}),
        ...(change.scheduledDate !== undefined ? { scheduled_date: change.scheduledDate } : {}),
      };
      // A timed change clears the calendar date; both times or neither.
      if (change.startsAt) updated.scheduled_date = null;
      if (
        !updated.title ||
        Boolean(updated.starts_at) !== Boolean(updated.ends_at) ||
        (updated.starts_at &&
          updated.ends_at &&
          Date.parse(updated.ends_at) < Date.parse(updated.starts_at))
      )
        throw invalid();
      let saved = updated;
      write(tripId, version, (plan, next) => {
        const activities = plan.activities.map((activity) =>
          activity.id === activityId ? (saved = { ...updated, plan_version: next }) : activity,
        );
        if (change.position === undefined) return { ...plan, activities };
        if (
          !Number.isInteger(change.position) ||
          change.position < 0 ||
          change.position >= activities.length
        ) {
          throw invalid();
        }
        const rest = activities
          .filter((activity) => activity.id !== activityId)
          .sort((a, b) => a.position - b.position);
        rest.splice(change.position, 0, saved);
        return {
          ...plan,
          activities: rest.map((activity, position) => {
            const entry = { ...activity, position };
            if (entry.id === activityId) saved = entry;
            return entry;
          }),
        };
      });
      return saved;
    },
    async reorderActivities(tripId, version, activityIds) {
      requireEditor(tripId);
      const plan = current(tripId);
      const known = new Set(plan.activities.map((activity) => activity.id));
      if (
        activityIds.length !== known.size ||
        new Set(activityIds).size !== activityIds.length ||
        activityIds.some((id) => !known.has(id))
      )
        throw invalid();
      const zone = zoneOf(tripId);
      const cleared = new Set(
        clearedTimes(plan.activities, activityIds, zone).map((activity) => activity.id),
      );
      return write(tripId, version, (draft, next) => ({
        ...draft,
        activities: draft.activities.map((activity) => {
          const moved = { ...activity, position: activityIds.indexOf(activity.id) };
          if (!cleared.has(activity.id)) return moved;
          return {
            ...moved,
            scheduled_date: activityDate(activity, zone),
            starts_at: null,
            ends_at: null,
            plan_version: next,
          };
        }),
      }));
    },
    async deleteActivity(tripId, version, activityId) {
      write(tripId, version, (plan) => ({
        ...plan,
        activities: plan.activities.filter((item) => item.id !== activityId),
        // Deleting an activity deletes its activity dress codes.
        dress_codes: plan.dress_codes.filter((dress) => dress.activity_id !== activityId),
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
      if (!updated) throw notFound();
      return updated;
    },
    async searchPlaces(tripId, { q }) {
      return catalogPage(tripId, matchingPlaces(q), 8).items;
    },
    async searchPlacePage(tripId, { q, nationwide, cursor, near }) {
      return catalogPage(
        tripId,
        matchingPlaces(q),
        8,
        nationwide ? 'nationwide' : undefined,
        cursor,
        nationwide ? undefined : near,
      );
    },
    async getPlace(tripId, id) {
      const seed = CATALOGUE.find((candidate) => placeId(candidate) === id);
      if (!seed) throw notFound();
      return placeResult(tripId, seed);
    },
    async explorePlaces(tripId, { bbox, category, q, exclude, near, cursor }) {
      const visible = matchingPlaces(q ?? '').filter(
        (seed) =>
          !exclude?.includes(placeId(seed)) &&
          (category === 'all' || seedCategory(seed) === category) &&
          (!bbox ||
            (seed[2] >= bbox[0] && seed[2] <= bbox[2] && seed[1] >= bbox[1] && seed[1] <= bbox[3])),
      );
      return catalogPage(
        tripId,
        visible,
        EXPLORE_LIMIT,
        bbox ? (q ? 'viewport' : undefined) : near ? undefined : 'nationwide',
        cursor,
        near,
      );
    },
    async selectPlace(tripId, version, selectionToken) {
      const seed = CATALOGUE.find(([name]) => selectionToken === `${tripId}|${name}`);
      if (!seed) throw invalid();
      requireEditor(tripId);
      if (isSelectedPlace(current(tripId).selected_locations, placeResult(tripId, seed))) return;
      const trip = tripOf(tripId);
      write(tripId, version, (plan, next) => ({
        ...plan,
        selected_locations: [
          ...plan.selected_locations,
          location(trip, seed, nextId('50000000'), next),
        ],
      }));
    },
    async createPin(tripId, version, input: NewPin) {
      requireEditor(tripId);
      const located = input.latitude !== null || input.longitude !== null;
      if (
        !input.name.trim() ||
        (located &&
          (!LATITUDE.test(input.latitude ?? '') || !LONGITUDE.test(input.longitude ?? '')))
      )
        throw invalid();
      let created: Location | undefined;
      write(tripId, version, (plan, next) => {
        created = {
          id: nextId('50000000'),
          trip_id: tripId,
          name: input.name.trim(),
          address: input.address?.trim() || null,
          latitude: input.latitude,
          longitude: input.longitude,
          metadata: {},
          opening_hours: null,
          fetched_at: null,
          plan_version: next,
          provider: null,
          provider_place_id: null,
          source: 'MANUAL',
        };
        return { ...plan, selected_locations: [...plan.selected_locations, created] };
      });
      if (!created) throw invalid();
      return created;
    },
    async updatePin(tripId, version, locationId, change) {
      requireEditor(tripId);
      const item = current(tripId).selected_locations.find((place) => place.id === locationId);
      if (!item) throw notFound();
      if (
        (change.name !== undefined && !change.name.trim()) ||
        (change.latitude !== undefined && !LATITUDE.test(change.latitude)) ||
        (change.longitude !== undefined && !LONGITUDE.test(change.longitude))
      )
        throw invalid();
      let saved = item;
      write(tripId, version, (plan, next) => ({
        ...plan,
        selected_locations: plan.selected_locations.map((place) =>
          place.id === locationId
            ? (saved = {
                ...place,
                ...(change.name !== undefined ? { name: change.name.trim() } : {}),
                ...(change.address !== undefined
                  ? { address: change.address?.trim() || null }
                  : {}),
                ...(change.latitude !== undefined ? { latitude: change.latitude } : {}),
                ...(change.longitude !== undefined ? { longitude: change.longitude } : {}),
                plan_version: next,
              })
            : place,
        ),
      }));
      return saved;
    },
    async removeLocation(tripId, version, locationId) {
      requireEditor(tripId);
      write(tripId, version, (plan) => {
        if (!plan.selected_locations.some((item) => item.id === locationId)) throw notFound();
        if (plan.activities.some((item) => item.selected_location_id === locationId))
          throw new ApiError({ status: 409, code: 'STATE_CONFLICT' });
        return {
          ...plan,
          selected_locations: plan.selected_locations.filter((item) => item.id !== locationId),
        };
      });
    },
    async reorderLocations(tripId, version, locationIds) {
      requireEditor(tripId);
      const currentPlan = current(tripId);
      if (currentPlan.plan_version !== version)
        throw new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
      const places = currentPlan.selected_locations;
      const byId = new Map(places.map((place) => [place.id, place]));
      // Like the server: every location exactly once.
      if (
        !locationIds.length ||
        locationIds.length !== places.length ||
        new Set(locationIds).size !== locationIds.length ||
        locationIds.some((id) => !byId.has(id))
      )
        throw new ApiError({ status: 400, code: 'VALIDATION_FAILED', retryable: false });
      if (locationIds.every((id, index) => places[index]?.id === id)) return version;
      return write(tripId, version, (plan) => ({
        ...plan,
        selected_locations: locationIds.flatMap((id) => byId.get(id) ?? []),
      }));
    },
    async createPackingBatch(tripId, version, items) {
      return write(tripId, version, (plan, next) => ({
        ...plan,
        packing_items: [
          ...plan.packing_items,
          ...items.map((input) =>
            newPacking(tripId, next, input, 'MANUAL', input.assignedMemberId),
          ),
        ],
      }));
    },
    async createPacking(tripId, version, input) {
      return write(tripId, version, (plan, next) => ({
        ...plan,
        packing_items: [
          ...plan.packing_items,
          ...[input.assignedMemberId, ...(input.additionalMemberIds ?? [])].map((member) =>
            newPacking(tripId, next, input, 'MANUAL', member),
          ),
        ],
      }));
    },
    async updatePacking(tripId, version, itemId, change) {
      return write(tripId, version, (plan, next) => ({
        ...plan,
        packing_items: plan.packing_items.flatMap((item) => {
          if (item.id !== itemId) return [item];
          const updated = {
            ...item,
            ...(change.name !== undefined ? { name: change.name.trim() } : {}),
            ...(change.quantity !== undefined ? { quantity: change.quantity } : {}),
            ...((change.assignedMemberId !== undefined &&
              change.assignedMemberId !== item.assigned_member_id) ||
            (change.quantity !== undefined && Number(change.quantity) > Number(item.quantity))
              ? { status: 'TODO' as const, completed_at: null, completed_by_user_id: null }
              : {}),
            ...(change.category !== undefined ? { category: change.category } : {}),
            ...(change.dueAt !== undefined ? { due_at: change.dueAt } : {}),
            ...(change.assignedMemberId !== undefined
              ? { assigned_member_id: change.assignedMemberId }
              : {}),
            plan_version: next,
          };
          return [
            updated,
            ...(change.additionalMemberIds ?? []).map((member) =>
              newPacking(tripId, next, { ...updated, dueAt: updated.due_at }, 'MANUAL', member),
            ),
          ];
        }),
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
    async route(points, mode) {
      if (points.length < 2 || points.length > 25 || !points.every(inVietnam)) throw invalid();
      const { detour, kmh } = PACE[mode];
      const km = pathKm(points) * detour;
      return {
        leg: {
          distance_m: Math.round(km * 1000),
          duration_seconds: Math.round((km / kmh) * 3600),
          geometry: points,
        },
        credits: [
          {
            text: 'OpenStreetMap (dữ liệu mô phỏng)',
            url: 'https://www.openstreetmap.org/copyright',
          },
          { text: 'Góp ý sửa bản đồ', url: 'https://www.openstreetmap.org/fixthemap' },
        ],
        stale: false,
        carEstimate: mode === 'DRIVING',
      };
    },
    async createDressCode(tripId, version, input) {
      requireEditor(tripId);
      const created = dressCode(
        tripId,
        {
          id: nextId('90000000'),
          trip_id: tripId,
          scope_type: input.scopeType,
          plan_date: null,
          activity_id: null,
          label: '',
          description: null,
          public_description: null,
          plan_version: 0,
          source: 'MANUAL',
          reference_image_available: false,
        },
        input,
      );
      const next = write(tripId, version, (plan, after) => ({
        ...plan,
        dress_codes: [...plan.dress_codes, { ...created, plan_version: after }],
      }));
      return { ...created, plan_version: next };
    },
    async updateDressCode(tripId, version, dressCodeId, change) {
      requireEditor(tripId);
      const item = current(tripId).dress_codes.find((dress) => dress.id === dressCodeId);
      if (!item) throw notFound();
      const updated = dressCode(tripId, item, change);
      const next = write(tripId, version, (plan, after) => ({
        ...plan,
        dress_codes: plan.dress_codes.map((dress) =>
          dress.id === dressCodeId ? { ...updated, plan_version: after } : dress,
        ),
      }));
      return { ...updated, plan_version: next };
    },
    async deleteDressCode(tripId, version, dressCodeId) {
      requireEditor(tripId);
      const next = write(tripId, version, (plan) => ({
        ...plan,
        dress_codes: plan.dress_codes.filter((dress) => dress.id !== dressCodeId),
      }));
      images.delete(dressCodeId);
      return next;
    },
    async uploadDressCodeImage(tripId, file) {
      requireEditor(tripId);
      if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 2 * 1024 * 1024)
        throw invalid();
      const id = crypto.randomUUID();
      staged.set(id, file);
      return id;
    },
    async dressCodeImage(tripId, dressCodeId) {
      current(tripId);
      const image = images.get(dressCodeId);
      if (!image) throw notFound();
      return image;
    },
    async suggest(tripId, { kind, date }) {
      return readSuggestions(preview(tripId, kind, date));
    },
    async applySuggestions(tripId, version, suggestionsId, itemIds) {
      const stored = suggestions.get(suggestionsId);
      if (!stored || stored.tripId !== tripId) throw notFound();
      const { record } = stored;
      requireEditor(tripId);
      if (record.status !== 'PREVIEWED' || Date.parse(record.expires_at) <= Date.now())
        throw new ApiError({
          status: 409,
          code: 'STATE_CONFLICT',
          details: { reason: 'EXPIRED' },
          retryable: false,
        });
      if (record.base_plan_version !== version)
        throw new ApiError({ status: 409, code: 'VERSION_CONFLICT', retryable: false });
      const chosen = record.items.filter((item) => itemIds.includes(item.id));
      if (!chosen.length || chosen.length !== itemIds.length) throw invalid();
      const created: { item_id: string; id: string; entity_type: string }[] = [];
      const skipped: { item_id: string; reason: string }[] = [];
      const next = write(tripId, version, (plan, after) => {
        const have = new Set(plan.packing_items.map((item) => foldText(item.name)));
        const packing = [...plan.packing_items];
        const dress = [...plan.dress_codes];
        for (const item of chosen) {
          if (item.packing_item) {
            if (have.has(foldText(item.packing_item.name))) {
              skipped.push({ item_id: item.id, reason: 'ALREADY_IN_PLAN' });
              continue;
            }
            const row = newPacking(tripId, after, item.packing_item, 'DSS');
            packing.push(row);
            have.add(foldText(row.name));
            created.push({ item_id: item.id, id: row.id, entity_type: 'PACKING_ITEM' });
          } else if (item.dress_code) {
            const fields = item.dress_code;
            if (!plan.activities.some((activity) => activity.id === fields.activity_id)) {
              skipped.push({ item_id: item.id, reason: 'ACTIVITY_REMOVED' });
              continue;
            }
            const row: DressCode = {
              id: nextId('90000000'),
              trip_id: tripId,
              scope_type: 'ACTIVITY',
              plan_date: null,
              activity_id: fields.activity_id,
              label: fields.label,
              description: fields.description,
              public_description: null,
              plan_version: after,
              source: 'DSS',
              reference_image_available: false,
            };
            dress.push(row);
            created.push({ item_id: item.id, id: row.id, entity_type: 'DRESS_CODE' });
          }
        }
        return { ...plan, packing_items: packing, dress_codes: dress };
      });
      record.status = 'APPLIED';
      record.applied_plan_version = next;
      record.applied = { item_ids: itemIds, created, skipped };
      return readSuggestions(structuredClone(record));
    },
    async ignoreSuggestions(tripId, suggestionsId) {
      const stored = suggestions.get(suggestionsId);
      if (!stored || stored.tripId !== tripId) throw notFound();
      if (stored.record.status === 'PREVIEWED') stored.record.status = 'REJECTED';
      return readSuggestions(structuredClone(stored.record));
    },
  };
}
