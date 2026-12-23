import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockPlanRepository } from './plan-repository.mock';
import type { PlanRepository } from './plan-repository';

const trip = MOCK_TRIPS[0]!; // Đà Nẵng – Hội An, 20–23 Dec 2026

function renderAt(path: string, plan: PlanRepository = createMockPlanRepository()) {
  window.history.pushState({}, '', `/app/trips/${trip.id}/${path}`);
  const trips = createMockTripsRepository();
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan,
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(trips),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

/** The same plan, seen by a member who may not edit it. */
function readOnly(plan: PlanRepository): PlanRepository {
  return {
    ...plan,
    async get(tripId, signal) {
      const current = await plan.get(tripId, signal);
      return { ...current, permissions: { ...current.permissions, can_edit: false } };
    },
  };
}

describe('packing suggestions', () => {
  it('shows conditional suggestions but omits them from the bulk action', async () => {
    const plan = createMockPlanRepository();
    const suggest = plan.suggest;
    let conditionalId = '';
    vi.spyOn(plan, 'suggest').mockImplementation(async (...args) => {
      const preview = await suggest(...args);
      const item = preview.items.find((entry) => entry.title === 'Giày đi bộ đế bám');
      if (item) {
        item.condition = 'Chỉ khi đi bộ đường dài';
        conditionalId = item.id;
      }
      return preview;
    });
    const apply = vi.spyOn(plan, 'applySuggestions');
    const user = renderAt('packing', plan);
    await user.click(await screen.findByRole('button', { name: 'Gợi ý hành lý' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Gợi ý hành lý' }));
    expect(await dialog.findByText('Chỉ khi đi bộ đường dài')).toBeVisible();
    expect(dialog.getByRole('button', { name: 'Thêm Giày đi bộ đế bám' })).toBeEnabled();
    const before = conditionalId;
    await user.click(dialog.getByRole('button', { name: /^Thêm tất cả/ }));
    await waitFor(() => expect(apply).toHaveBeenCalledOnce());
    expect(apply.mock.calls[0]?.[3]).not.toContain(before);
    // The toast store survives App unmount. Dismiss this exact receipt before the next test
    // adds the same number of items and checks its own confirmation.
    const receipt = await screen.findByText(/^Đã thêm 3 mục\./);
    await user.click(dialog.getByRole('button', { name: 'Xong' }));
    const notice = receipt.closest('li') as HTMLElement;
    await user.click(within(notice).getByRole('button', { name: 'Đóng' }));
    await waitFor(() => expect(receipt).not.toBeInTheDocument());
  });
  it('suggests packing items from the plan, added one click at a time or all at once', async () => {
    const user = renderAt('packing');
    await user.click(await screen.findByRole('button', { name: 'Gợi ý hành lý' }));
    const dialog = await screen.findByRole('dialog', { name: 'Gợi ý hành lý' });
    const list = await within(dialog).findByRole('list', { name: 'Các gợi ý' });
    // Already packed items are marked, not offered again.
    const swim = within(list).getByText('Đồ bơi').closest('li') as HTMLElement;
    expect(within(swim).getByText('Đã có trong danh sách.')).toBeInTheDocument();
    expect(within(swim).queryByRole('button')).not.toBeInTheDocument();
    expect(within(list).getByText('Cho hoạt động “Ăn sáng trên đỉnh Bà Nà”.')).toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: 'Thêm Giày đi bộ đế bám' }));
    expect(await screen.findByText('Đã thêm Giày đi bộ đế bám.')).toBeInTheDocument();
    // A fresh preview: the item is now in the plan.
    await waitFor(() =>
      expect(
        within(
          within(dialog).getByText('Giày đi bộ đế bám').closest('li') as HTMLElement,
        ).getByText('Đã có'),
      ).toBeInTheDocument(),
    );

    await user.click(within(dialog).getByRole('button', { name: /^Thêm tất cả/ }));
    expect(await screen.findByText(/^Đã thêm 3 mục\./)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Xong' }));

    const clothes = await screen.findByRole('region', { name: 'Quần áo' });
    expect(within(clothes).getByText('Giày đi bộ đế bám')).toBeInTheDocument();
    expect(within(clothes).getByText('Áo mưa mỏng')).toBeInTheDocument();
  });

  it('lets read-only members look at suggestions without adding them', async () => {
    const user = renderAt('packing', readOnly(createMockPlanRepository()));
    await user.click(await screen.findByRole('button', { name: 'Gợi ý hành lý' }));
    const dialog = await screen.findByRole('dialog', { name: 'Gợi ý hành lý' });
    await within(dialog).findByRole('list', { name: 'Các gợi ý' });
    expect(
      within(dialog).getByText('Bạn xem được gợi ý. Người được sửa kế hoạch mới thêm được.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /^Thêm/ })).not.toBeInTheDocument();
  });
});
