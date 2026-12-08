import { ApiError } from '@/lib/api/client';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import type { TasksRepository, TripTask } from './tasks-repository';

const STORAGE_KEY = 'wolfari.tasks.v1';

/** Membership ids as the mock trips (owner) and their crew lay them out. */
const memberId = (trip: number, index: number) =>
  `30000000-0000-4000-8000-${String(trip * 100 + index).padStart(12, '0')}`;
const ownerId = (trip: number) => `20000000-0000-4000-8000-${String(trip).padStart(12, '0')}`;

const SEED: Record<number, [string, number | null, number | null, boolean][]> = {
  // [title, assignee (0 = owner, n = crew member n), due (days before the trip), done]
  1: [
    ['Đặt phòng homestay ở Hội An', 0, 20, true],
    ['Mua vé cáp treo Bà Nà trước', 1, 7, false],
    ['Đổi tiền lẻ để đi chợ Hàn', 2, 1, false],
    ['Kiểm tra CCCD của cả nhà', null, 2, false],
  ],
  2: [
    ['Thuê xe máy ở Hà Giang', 0, 10, false],
    ['Hỏi giấy phép vào khu biên giới', 1, 14, false],
    ['Mang áo ấm và áo mưa', null, 1, false],
  ],
  4: [
    ['Đặt thuyền Tràng An', 0, 2, true],
    ['Mua nước và đồ ăn nhẹ', 1, 0, false],
  ],
};

function seed(): TripTask[] {
  return MOCK_TRIPS.flatMap((trip) => {
    const index = Number(trip.id.slice(-12));
    const start = Date.parse(trip.start_at);
    return (SEED[index] ?? []).map(([title, assignee, before, done], position) => {
      const created = new Date(start - 30 * 86_400_000).toISOString();
      return {
        id: `90000000-0000-4000-8000-${String(index * 100 + position).padStart(12, '0')}`,
        trip_id: trip.id,
        title,
        assignee_member_id:
          assignee === null
            ? null
            : assignee === 0
              ? ownerId(index)
              : memberId(index, assignee - 1),
        due_date:
          before === null
            ? null
            : new Date(start - before * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10),
        done,
        created_at: created,
        updated_at: created,
      };
    });
  });
}

/**
 * Tasks held in memory, seeded for the mock trips. With `storage` (the real-API build with the
 * flag on) they are kept in that browser instead, starting empty.
 */
export function createMockTasksRepository(options: { storage?: Storage } = {}): TasksRepository {
  const { storage } = options;
  let tasks: TripTask[] = (() => {
    if (!storage) return seed();
    try {
      const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]') as unknown;
      return Array.isArray(saved) ? (saved as TripTask[]) : [];
    } catch {
      return [];
    }
  })();
  let counter = 0;
  const save = () => {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // A full or blocked storage keeps the change for this visit only.
    }
  };
  const find = (tripId: string, taskId: string) => {
    const task = tasks.find((item) => item.id === taskId && item.trip_id === tripId);
    if (!task) throw new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    return task;
  };
  const clean = (title: string) => {
    const text = title.trim();
    if (!text || text.length > 200) throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
    return text;
  };

  return {
    async list(tripId) {
      return structuredClone(tasks.filter((task) => task.trip_id === tripId));
    },
    async create(tripId, input) {
      const now = new Date().toISOString();
      const task: TripTask = {
        id: `91000000-0000-4000-8000-${String(Date.now() % 1e9).padStart(9, '0')}${String(++counter).padStart(3, '0')}`,
        trip_id: tripId,
        title: clean(input.title),
        assignee_member_id: input.assigneeMemberId,
        due_date: input.dueDate,
        done: false,
        created_at: now,
        updated_at: now,
      };
      tasks = [...tasks, task];
      save();
      return structuredClone(task);
    },
    async update(tripId, taskId, change) {
      const current = find(tripId, taskId);
      const next: TripTask = {
        ...current,
        ...change,
        ...(change.title !== undefined ? { title: clean(change.title) } : {}),
        updated_at: new Date().toISOString(),
      };
      tasks = tasks.map((task) => (task.id === taskId ? next : task));
      save();
      return structuredClone(next);
    },
    async remove(tripId, taskId) {
      find(tripId, taskId);
      tasks = tasks.filter((task) => task.id !== taskId);
      save();
    },
  };
}
