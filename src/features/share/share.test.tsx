import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as ConfigModule from '@/lib/config';
import { App } from '@/app/app';
import type { Repositories } from '@/app/repositories';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createLocalShareRepository, shareSnapshot } from './share-repository';

// Public links only exist behind their flag; this build is the real-API one with the flag on.
vi.mock('@/lib/config', async (importOriginal) => {
  const actual = await importOriginal<typeof ConfigModule>();
  return {
    ...actual,
    config: { ...actual.config, features: { ...actual.config.features, share: true } },
  };
});

const trip = MOCK_TRIPS[0]!; // Đà Nẵng – Hội An, owned by the signed-in mock user

function sources() {
  const trips = createMockTripsRepository();
  const plan = createMockPlanRepository();
  return {
    auth: createMockAuthRepository(),
    trips,
    plan,
    fund: createMockFundRepository(),
    crew: createMockCrewRepository(trips),
    account: createMockAccountRepository(),
    weather: createMockWeatherRepository(),
    share: createLocalShareRepository({ trips, plan }),
  } satisfies Repositories;
}

let unmount: (() => void) | null = null;
function renderAt(url: string, repositories: Repositories) {
  unmount?.();
  window.history.pushState({}, '', url);
  unmount = render(<App repositories={repositories} />).unmount;
  return userEvent.setup();
}
afterEach(() => {
  unmount?.();
  unmount = null;
});

describe('share snapshot', () => {
  it('keeps public text only: no private descriptions, no member names, no money', async () => {
    const { trips, plan } = sources();
    const [current, members] = await Promise.all([trips.get(trip.id), trips.members(trip.id)]);
    const base = await plan.get(trip.id);
    const first = base.activities[0]!;
    const withNotes = {
      ...base,
      activities: [
        { ...first, description: 'Mã đặt chỗ 12345', public_description: 'Nhớ mang mũ' },
        ...base.activities.slice(1),
      ],
    };
    const snapshot = shareSnapshot(
      { ...current, description: 'Riêng tư', public_description: 'Chuyến gia đình' },
      withNotes,
      members.length,
    );
    const text = JSON.stringify(snapshot);
    expect(snapshot.description).toBe('Chuyến gia đình');
    expect(snapshot.member_count).toBe(members.length);
    expect(text).toContain('Nhớ mang mũ');
    for (const hidden of [
      'Riêng tư',
      'Mã đặt chỗ',
      'budget',
      ...members.map((m) => m.display_name),
    ])
      expect(text).not.toContain(hidden);
    expect(snapshot.days.map((day) => day.date)).toHaveLength(4);
    expect(snapshot.days.flatMap((day) => day.items)).toHaveLength(base.activities.length);
  });

  it('is the Owner’s to publish, and keeps one address per trip', async () => {
    const { trips, plan } = sources();
    const share = createLocalShareRepository({ trips, plan });
    // The same trip seen by a plain member.
    const asMember = createLocalShareRepository({
      trips: {
        members: trips.members,
        get: async (id) => {
          const current = await trips.get(id);
          return {
            ...current,
            current_membership: { ...current.current_membership, role: 'MEMBER' },
          };
        },
      },
      plan,
    });
    await expect(asMember.publish(trip.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const first = await share.publish(trip.id);
    const again = await share.publish(trip.id);
    expect(again.share_id).toBe(first.share_id);
    expect(first.share_id).toMatch(/^[\w-]{20,}$/);
    await share.revoke(trip.id);
    expect(await share.current(trip.id)).toBeNull();
    await expect(share.view(first.share_id)).rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
  });
});

describe('public link', () => {
  it('is made in the trip settings, opens read-only without money, and can be turned off', async () => {
    const repositories = sources();
    let user = renderAt(`/app/trips/${trip.id}/overview`, repositories);
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Thêm tuỳ chọn cho chuyến đi' },
        { timeout: 15_000 },
      ),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Chia sẻ công khai' }));
    const settings = within(await screen.findByRole('dialog', { name: 'Cài đặt chuyến đi' }));
    expect(settings.getByRole('tab', { name: 'Chia sẻ' })).toHaveAttribute('aria-selected', 'true');
    await user.click(await settings.findByRole('button', { name: 'Tạo liên kết công khai' }));
    const link = await settings.findByText(/\/share\/[\w-]+$/);
    const shareId = link.textContent!.split('/share/')[1]!;
    expect(settings.getByRole('link', { name: 'Mở trang chia sẻ' })).toHaveAttribute(
      'href',
      `${window.location.origin}/share/${shareId}`,
    );

    // A visitor's view: the days and places, nothing about the fund.
    user = renderAt(`/share/${shareId}`, repositories);
    expect(
      await screen.findByRole('heading', { level: 1, name: trip.name }, { timeout: 15_000 }),
    ).toBeVisible();
    expect(screen.getByText('Lịch trình được chia sẻ')).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 2, name: /^Ngày \d · / })).toHaveLength(4);
    expect(screen.queryByText(/₫/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lên chuyến trên Wolfari/ })).toHaveAttribute(
      'href',
      `/app?draft=${encodeURIComponent(trip.name)}`,
    );

    // Turned off: the same address says so.
    user = renderAt(`/app/trips/${trip.id}/overview`, repositories);
    await user.click(
      await screen.findByRole(
        'button',
        { name: 'Thêm tuỳ chọn cho chuyến đi' },
        { timeout: 15_000 },
      ),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Chia sẻ công khai' }));
    const again = within(await screen.findByRole('dialog', { name: 'Cài đặt chuyến đi' }));
    await user.click(await again.findByRole('button', { name: 'Tắt liên kết' }));
    expect(await again.findByRole('button', { name: 'Tạo liên kết công khai' })).toBeVisible();

    renderAt(`/share/${shareId}`, repositories);
    expect(
      await screen.findByText('Liên kết không còn hiệu lực', {}, { timeout: 15_000 }),
    ).toBeVisible();
  });
});
