import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createApiAccountRepository,
  type AppNotification,
} from '@/features/account/account-repository';
import { notificationLink } from '@/features/account/notification-model';
import { createApiCrewRepository } from '@/features/crew/crew-repository';
import { crewError } from '@/features/crew/crew-model';
import { createApiPlanRepository } from '@/features/plan/plan-repository';
import { ApiError } from '@/lib/api/client';
import { createApiTripsRepository } from './trips-repository';

const http = vi.fn<typeof fetch>();
const trips = createApiTripsRepository();
const plan = createApiPlanRepository();
const crew = createApiCrewRepository();
const ok = (data: unknown, meta: Record<string, unknown> = {}) => Response.json({ data, meta });
const request = (index = 0) => {
  const [path, init] = http.mock.calls[index]!;
  return {
    path: String(path),
    method: init?.method,
    body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null,
  };
};
beforeEach(() => {
  http.mockReset();
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Gateway workflows', () => {
  it('requests the selected travel mode and retrieves the saved place by ID', async () => {
    http
      .mockResolvedValueOnce(ok({ items: [], plan_version: 3 }))
      .mockResolvedValueOnce(ok({ id: 'vn-1' }));
    await plan.conflicts('abc', undefined, 'WALKING');
    expect(request().path).toBe('/api/v1/trips/abc/plan/conflicts?travel_mode=WALKING');
    await expect(plan.getPlace('abc', 'vn-1')).resolves.toEqual({ id: 'vn-1' });
    expect(request(1).path).toBe('/api/v1/trips/abc/places/vn-1');
  });
  it('checks conflicts by car where the Gateway does not know travel modes yet', async () => {
    const refused = () =>
      Response.json({ error: { code: 'VALIDATION_FAILED', message: 'x' } }, { status: 400 });
    http
      .mockResolvedValueOnce(refused())
      .mockResolvedValueOnce(ok({ items: [], plan_version: 3 }))
      .mockResolvedValueOnce(ok({ items: [], plan_version: 4 }));
    await expect(plan.conflicts('abc', undefined, 'CYCLING')).resolves.toMatchObject({
      plan_version: 3,
    });
    expect(request().path).toBe('/api/v1/trips/abc/plan/conflicts?travel_mode=CYCLING');
    expect(request(1).path).toBe('/api/v1/trips/abc/plan/conflicts');
    // By car the parameter is left out, so nothing is refused in the first place.
    await plan.conflicts('abc', undefined, 'DRIVING');
    expect(request(2).path).toBe('/api/v1/trips/abc/plan/conflicts');
  });
  it('partitions map results by saved IDs, cursor and category without silently switching scope', async () => {
    http.mockResolvedValueOnce(
      ok([], {
        status: 'NO_RESULT',
        scope: 'viewport',
        next_cursor: 'p2',
        search_area: { widened: true },
        suggestions: [{ reason: 'OTHER_GROUP', category_group: 'cafe' }],
      }),
    );
    const result = await plan.explorePlaces('t', {
      bbox: [108, 16, 109, 17],
      q: 'sky',
      category: 'tourism',
      cursor: 'p1',
      exclude: ['a', 'b'],
    });
    const params = new URL(request().path, 'http://localhost').searchParams;
    expect(params.get('cursor')).toBe('p1');
    expect(params.get('scope')).toBe('viewport');
    expect(params.get('exclude')).toBe('a,b');
    expect(result.meta).toMatchObject({
      nextCursor: 'p2',
      widened: true,
      suggestions: [{ category_group: 'cafe' }],
    });
  });
  it('writes every packing template in one command with a single Plan revision', async () => {
    http.mockResolvedValueOnce(ok({ plan_version: 6 }));
    const items = ['Shoes', 'Socks'].map((name) => ({
      name,
      quantity: '1',
      category: 'Trek',
      assignedMemberId: null,
    }));
    await expect(plan.createPackingBatch('t', 5, items)).resolves.toBe(6);
    expect(http).toHaveBeenCalledOnce();
    expect(request()).toEqual({
      method: 'POST',
      path: '/api/v1/trips/t/packing-items/batch',
      body: {
        expected_plan_version: 5,
        items: items.map(({ name }) => ({
          name,
          category: 'Trek',
          quantity: '1',
          assigned_member_id: null,
        })),
      },
    });
  });
  it('saves private pending names at creation and sends the draft version when dismissing one', async () => {
    http
      .mockResolvedValueOnce(ok({ id: 't' }))
      .mockResolvedValueOnce(ok({ names: [], version: 4 }));
    await trips.create({
      name: 'New trip',
      startDate: '2027-01-01',
      endDate: '2027-01-03',
      pendingDestinations: ['Đà Lạt'],
    });
    expect(request().body).toMatchObject({ pending_destinations: ['Đà Lạt'] });
    await trips.saveDestinationDraft('t', 3, []);
    expect(request(1)).toEqual({
      method: 'PUT',
      path: '/api/v1/trips/t/destination-draft',
      body: { expected_version: 3, names: [] },
    });
  });
  it('uses separate self and owner previews without turning Finance downtime into an empty result', async () => {
    http
      .mockResolvedValueOnce(ok({ can_leave: false }))
      .mockResolvedValueOnce(
        Response.json({ error: { code: 'SERVICE_UNAVAILABLE' } }, { status: 503 }),
      );
    await expect(crew.previewDeparture('t', null)).resolves.toMatchObject({ can_leave: false });
    expect(request().path).toBe('/api/v1/trips/t/leave/preview');
    await expect(crew.previewDeparture('t', 'm')).rejects.toMatchObject({ status: 503 });
    expect(request(1).path).toBe('/api/v1/trips/t/members/m/removal-preview');
  });
  it('uses invitation conflict reasons and keeps other state conflicts generic', () => {
    const error = (reason: string) =>
      new ApiError({ status: 409, code: 'STATE_CONFLICT', details: { reason } });
    expect(crewError(error('INVITATION_USED_UP'))).toBe('invitation.closed.ACCEPTED');
    expect(crewError(error('ALREADY_MEMBER'))).toBe('invitation.alreadyMember');
    expect(crewError(error('OTHER'))).toBe('crew.errors.state');
  });
  it('reads the exact unread count and marks only through the newest visible notification', async () => {
    const account = createApiAccountRepository();
    http
      .mockResolvedValueOnce(ok([], { unread_count: 125, next_cursor: 'more' }))
      .mockResolvedValueOnce(ok({ updated_count: 125, unread_count: 0 }));
    await expect(account.notifications({ limit: 10 })).resolves.toMatchObject({ unreadCount: 125 });
    await account.markAllRead('n1');
    expect(request(1)).toEqual({
      method: 'POST',
      path: '/api/v1/me/notifications/read-all',
      body: { up_to_notification_id: 'n1' },
    });
  });
  it('honours explicit null targets and directs actionable reminders to the supplied screen', () => {
    const reminder: AppNotification = {
      id: 'n',
      source_id: null,
      title: '',
      body: '',
      type: 'REMINDER',
      trip_id: 't',
      created_at: '',
      read_at: null,
    };
    expect(notificationLink({ ...reminder, target: null })).toBeNull();
    expect(
      notificationLink({
        ...reminder,
        target: { screen: 'PACKING', resource_id: null, resource_type: null, trip_id: 't' },
      }),
    ).toBe('/app/trips/t/packing');
    expect(
      notificationLink({
        ...reminder,
        target: { screen: 'MY_INVITATIONS', resource_id: null, resource_type: null, trip_id: null },
      }),
    ).toBe('/app#pending-invitations');
    expect(
      notificationLink({
        ...reminder,
        target: {
          screen: 'FUND_CLOSURE',
          resource_type: 'CLOSURE',
          resource_id: 'c',
          trip_id: 't',
        },
      }),
    ).toBe('/app/trips/t/budget?tab=manage');
    expect(notificationLink(reminder)).toBe('/app/trips/t/itinerary');
  });
  it('preserves a disabled reminder worker signal even when no reminders exist', async () => {
    http.mockResolvedValueOnce(ok([], { delivery_enabled: false }));
    await expect(trips.reminders('t')).resolves.toEqual({ items: [], deliveryEnabled: false });
  });
});
