import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockPlanRepository } from './plan-repository.mock';
import type { DressCodeInput, PlanRepository } from './plan-repository';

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

async function planWithSavedLooks() {
  const plan = createMockPlanRepository();
  const current = await plan.get(trip.id);
  const lantern = current.activities.find(
    (activity) => activity.title === 'Thả hoa đăng sông Hoài',
  )!;
  const looks: DressCodeInput[] = [
    {
      scopeType: 'ACTIVITY',
      planDate: null,
      activityId: lantern.id,
      label: 'Áo dài phố cổ',
      description: 'Tông màu: vàng, trắng, be. Áo dài hoặc váy sáng màu cho ảnh đêm hoa đăng.',
    },
    {
      scopeType: 'TRIP',
      planDate: null,
      activityId: null,
      label: 'Gọn nhẹ ngày mưa',
      description: 'Tông màu: xanh navy, xám, xanh rêu. Đồ nhanh khô cho ngày mưa.',
    },
    {
      scopeType: 'DAY',
      planDate: '2026-12-21',
      activityId: null,
      label: 'Đồ bơi và áo khoác mỏng',
      description: 'Sáng tắm biển, chiều lên núi.',
    },
  ];
  for (const look of looks) {
    const { plan_version: version } = await plan.get(trip.id);
    await plan.createDressCode(trip.id, version, look);
  }
  return plan;
}

beforeEach(() => {
  // jsdom has no object URLs; reference images use them.
  URL.createObjectURL = vi.fn(() => 'blob:reference');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('dress codes', () => {
  it('starts without the three active sample dresscodes', async () => {
    renderAt('dress-code');
    expect(await screen.findByText('Chưa có trang phục nào')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Trang phục' })).not.toBeInTheDocument();
    for (const label of ['Gọn nhẹ ngày mưa', 'Đồ bơi và áo khoác mỏng', 'Áo dài phố cổ'])
      expect(screen.queryByText(label, { exact: true })).not.toBeInTheDocument();
  });

  it('shows each look as a photo card in trip order, with its colours as swatches', async () => {
    const user = renderAt('dress-code', await planWithSavedLooks());
    expect(
      await screen.findByRole('heading', { name: 'Trang phục', level: 2 }),
    ).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Mọi thứ trong chuyến đi' });
    expect(within(nav).getByRole('link', { name: 'Trang phục' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const looks = screen.getByRole('list', { name: 'Trang phục' });
    // Whole trip first, then by day and time.
    expect(
      within(looks)
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual(['Gọn nhẹ ngày mưa', 'Đồ bơi và áo khoác mỏng', 'Áo dài phố cổ']);

    const aoDai = within(looks).getByText('Áo dài phố cổ').closest('li') as HTMLElement;
    expect(within(aoDai).getByText('Ngày 3 · 18:30')).toHaveAttribute(
      'title',
      'Ngày 3 · 18:30 · Thả hoa đăng sông Hoài',
    );
    // "Tông màu: …" becomes swatches; the rest of the advice stays as text.
    expect(within(aoDai).getByLabelText('Tông màu: vàng, trắng, be.')).toBeInTheDocument();
    expect(
      within(aoDai).getByText('Áo dài hoặc váy sáng màu cho ảnh đêm hoa đăng.'),
    ).toBeInTheDocument();
    // Without its own photo, a card shows an illustration of the look.
    expect(aoDai.querySelector('img')).toHaveAttribute('src', '/media/dress/aodai-960.webp');

    await user.click(screen.getByRole('button', { name: 'Theo hoạt động' }));
    expect(screen.queryByText('Gọn nhẹ ngày mưa')).not.toBeInTheDocument();
    expect(screen.getByText('Áo dài phố cổ')).toBeInTheDocument();
  });

  it('adds a day dress code from an outfit idea with a photo, edits and deletes it', async () => {
    const user = renderAt('dress-code');
    const [add] = await screen.findAllByRole('button', { name: 'Thêm trang phục' });
    if (!add) throw new Error('Missing add button');
    await user.click(add);
    let dialog = await screen.findByRole('dialog', { name: 'Thêm trang phục' });
    await user.click(within(dialog).getByRole('radio', { name: 'Một ngày' }));
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Ngày' }), '2026-12-22');
    // December in central Vietnam: the idea for rainy days comes first.
    expect(within(dialog).getByLabelText('Thời tiết dự kiến')).toHaveValue('rainy');
    await user.click(within(dialog).getByRole('button', { name: 'Dùng gợi ý Gọn nhẹ ngày mưa' }));
    expect(within(dialog).getByLabelText('Tên trang phục')).toHaveValue('Gọn nhẹ ngày mưa');
    expect(
      (within(dialog).getByLabelText('Mô tả (không bắt buộc)') as HTMLTextAreaElement).value,
    ).toMatch(/^Tông màu: xanh navy, xám, xanh rêu\. Đồ nhanh khô/);
    await user.clear(within(dialog).getByLabelText('Tên trang phục'));
    await user.type(within(dialog).getByLabelText('Tên trang phục'), 'Áo mưa xanh navy');
    await user.upload(
      within(dialog).getByLabelText('Chọn ảnh'),
      new File(['png'], 'outfit.png', { type: 'image/png' }),
    );
    expect(within(dialog).getByRole('img', { name: 'Ảnh vừa chọn' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Thêm trang phục' }));

    const looks = await screen.findByRole('list', { name: 'Trang phục' });
    const card = async () =>
      (await within(looks).findByText('Áo mưa xanh navy')).closest('li') as HTMLElement;
    expect(
      await within(await card()).findByRole('img', {
        name: 'Ảnh tham khảo cho Áo mưa xanh navy',
      }),
    ).toBeInTheDocument();
    expect(within(await card()).getByText('Ngày 3 · 22/12')).toBeInTheDocument();

    const options = () => screen.getByRole('button', { name: 'Tuỳ chọn cho Áo mưa xanh navy' });
    await user.click(options());
    await user.click(await screen.findByRole('menuitem', { name: 'Sửa' }));
    dialog = await screen.findByRole('dialog', { name: 'Sửa trang phục' });
    await user.click(within(dialog).getByRole('button', { name: 'Bỏ ảnh' }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    // Without its photo the card falls back to the rainy-day illustration.
    await waitFor(async () =>
      expect((await card()).querySelector('img')).toHaveAttribute(
        'src',
        '/media/dress/rain-960.webp',
      ),
    );

    await user.click(options());
    await user.click(await screen.findByRole('menuitem', { name: 'Xoá' }));
    await waitFor(() => expect(screen.queryByText('Áo mưa xanh navy')).toBeNull());
  });

  it('is read-only for members who cannot edit the plan', async () => {
    renderAt('dress-code', readOnly(createMockPlanRepository()));
    expect(
      await screen.findByText(
        'Bạn chỉ xem được trang phục. Người được sửa kế hoạch mới thêm hoặc đổi được.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm trang phục' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Tuỳ chọn cho/ })).not.toBeInTheDocument();
  });

  it('suggests dress codes for activities and adds one as an activity dress code', async () => {
    const user = renderAt('dress-code', await planWithSavedLooks());
    await user.click(await screen.findByRole('button', { name: 'Gợi ý trang phục' }));
    const dialog = await screen.findByRole('dialog', { name: 'Gợi ý trang phục' });
    const list = await within(dialog).findByRole('list', { name: 'Các gợi ý' });
    const lantern = within(list).getByText('Hợp với “Thả hoa đăng sông Hoài”.').closest('li');
    expect(lantern).toHaveTextContent('Hoạt động này đã có trang phục do thành viên đặt.');

    const beach = within(list).getByText('Hợp với “Tắm biển sớm”.').closest('li') as HTMLElement;
    await user.click(within(beach).getByRole('button', { name: 'Thêm Trắng – xanh biển' }));
    expect(await screen.findByText('Đã thêm Trắng – xanh biển.')).toBeInTheDocument();
    await user.click(await within(dialog).findByRole('button', { name: 'Bỏ qua gợi ý' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const looks = screen.getByRole('list', { name: 'Trang phục' });
    const card = within(looks).getByText('Trắng – xanh biển').closest('li') as HTMLElement;
    expect(within(card).getByText('Từ gợi ý')).toBeInTheDocument();
    expect(within(card).getByText('Ngày 2 · 06:00')).toHaveAttribute(
      'title',
      'Ngày 2 · 06:00 · Tắm biển sớm',
    );
  });
});
