import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiPlanRepository } from './plan-repository';

const plan = createApiPlanRepository();
const http = vi.fn<typeof fetch>();
const body = (index: number) => JSON.parse(String(http.mock.calls[index]?.[1]?.body)) as unknown;

beforeEach(() => {
  http.mockReset().mockImplementation(async () => Response.json({ data: { plan_version: 5 } }));
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('activity and packing HTTP writes', () => {
  it('patches type and instants without sending client-only duration or clearing unrelated fields', async () => {
    await plan.updateActivity('trip', 4, 'activity', {
      activityType: 'SWIMMING',
      startsAt: '2026-12-20T08:00:00.000Z',
      endsAt: '2026-12-20T09:30:00.000Z',
    });
    expect(body(0)).toEqual({
      expected_plan_version: 4,
      activity_type: 'SWIMMING',
      starts_at: '2026-12-20T08:00:00.000Z',
      ends_at: '2026-12-20T09:30:00.000Z',
    });
    await plan.updateActivity('trip', 5, 'activity', { activityType: 'WALKING' });
    expect(body(1)).toEqual({ expected_plan_version: 5, activity_type: 'WALKING' });
  });

  it('serializes a due date on create, keeping omitted and cleared due dates distinct', async () => {
    const dueAt = '2026-12-19T13:00:00.000Z';
    const item = {
      name: 'Kính bơi',
      quantity: '1',
      category: 'Đi biển',
      assignedMemberId: 'me',
      dueAt,
    };
    await plan.createPacking('trip', 4, item);
    expect(body(0)).toMatchObject({ due_at: dueAt, assigned_member_id: 'me' });
    await plan.createPackingBatch('trip', 5, [item]);
    expect(body(1)).toMatchObject({ items: [{ due_at: dueAt, assigned_member_id: 'me' }] });
    await plan.updatePacking('trip', 6, 'item', { quantity: '2' });
    expect(body(2)).toEqual({ expected_plan_version: 6, quantity: '2' });
    await plan.updatePacking('trip', 7, 'item', { dueAt: null });
    expect(body(3)).toEqual({ expected_plan_version: 7, due_at: null });
  });
});
