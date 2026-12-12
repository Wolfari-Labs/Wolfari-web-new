import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DresscodeEmptyState } from './dresscode-empty-state';
import { outfitDisplayName } from './dresscode-model';
import type { DresscodeRepository, OutfitSuggestion, Workflow } from './dresscode-types';

const outfit: OutfitSuggestion = {
  id: 'retro_70s',
  name: 'Retro thập niên 70',
  recommended_colors: [{ name_vi: 'Kem', hex: '#E6D7BD' }],
  score: 0.81,
};
const bestOutfit: OutfitSuggestion = {
  id: 'phoi_lop_troi_mat',
  name: 'Layering nhiều lớp',
  score: 0.94,
};
const secondOutfit: OutfitSuggestion = {
  id: 'outdoor_trekking',
  name: 'Outdoor dã ngoại',
  score: 0.88,
};
const exploreOutfits: OutfitSuggestion[] = [
  { id: 'casual_nang_dong', name: 'Casual dạo phố' },
  { id: 'thanh_lich_thanh_thi', name: 'Thanh lịch tối giản' },
  { id: 'streetwear_phom_rong', name: 'Streetwear phom rộng' },
];
const state: Workflow = {
  schema_version: 2,
  trip_id: 'trip',
  plan_version: 4,
  export_revision: 1,
  permissions: { can_edit: true, can_confirm: true, can_vote: true },
  activities: [],
  proposals: [],
  decisions: [],
  effective_by_activity: {},
  legacy: [],
};

function setup(canEdit = true, withLibrary = true) {
  const repository: DresscodeRepository = {
    get: vi.fn(),
    preview: vi.fn(),
    execute: vi.fn(),
    ...(withLibrary
      ? {
          library: vi.fn(async () => ({
            catalog: [outfit, bestOutfit, secondOutfit, ...exploreOutfits],
            top_scored_outfits: [
              outfit,
              bestOutfit,
              { id: 'polo_casual', name: 'Polo casual', score: 0.2 },
              secondOutfit,
            ],
            outfits: [{ id: 'ranked-only', name: 'Áo dài' }],
            assets: [],
          })),
        }
      : {}),
  };
  const onCreate = vi.fn();
  const onRecommend = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DresscodeEmptyState
        state={{ ...state, permissions: { ...state.permissions, can_edit: canEdit } }}
        repository={repository}
        onCreate={onCreate}
        onRecommend={onRecommend}
      />
    </QueryClientProvider>,
  );
  return { repository, onCreate, onRecommend, user: userEvent.setup() };
}

describe('first Dresscode page', () => {
  it('shows trip recommendations by descending score and available library styles without a page heading', async () => {
    const { onRecommend, user } = setup();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByText('Chưa có trang phục nào')).toBeVisible();
    expect(screen.getByText('Chọn phạm vi để Wolfari gợi ý phong cách phù hợp.')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Mẫu nổi bật' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Khám phá thêm' })).toBeVisible();
    await screen.findAllByRole('heading', { name: outfitDisplayName(bestOutfit.name) });
    expect(
      screen
        .getAllByRole('heading', { level: 3 })
        .slice(0, 3)
        .map((heading) => heading.textContent),
    ).toEqual([bestOutfit, secondOutfit, outfit].map((entry) => outfitDisplayName(entry.name)));
    const library = screen.getByRole('region', { name: 'Các mẫu trong thư viện' });
    expect(
      within(library)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(
      [outfit, bestOutfit, secondOutfit, ...exploreOutfits].map((entry) =>
        outfitDisplayName(entry.name),
      ),
    );
    expect(
      screen.queryByRole('heading', { name: outfitDisplayName('Polo casual') }),
    ).not.toBeInTheDocument();
    expect(library).toHaveAttribute('aria-roledescription', 'băng chuyền');
    expect(screen.getByRole('button', { name: 'Mẫu trước' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mẫu tiếp theo' })).toBeVisible();
    const recommend = screen.getByRole('button', { name: 'Nhận gợi ý' });
    await user.click(recommend);
    expect(onRecommend).toHaveBeenCalledExactlyOnceWith(recommend);
  });

  it('passes the actual recommended record and its primary colour and display title to creation', async () => {
    const { repository, onCreate, onRecommend, user } = setup();
    const name = outfitDisplayName(outfit.name);
    const [sample] = await screen.findAllByRole('button', { name: `Xem mẫu ${name}` });
    expect(sample).toBeDefined();
    await user.click(sample!);
    const preview = screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' });
    expect(within(preview).getByRole('heading', { name })).toBeVisible();
    await user.click(await within(preview).findByRole('button', { name: 'Dùng mẫu này' }));
    expect(onCreate).toHaveBeenCalledExactlyOnceWith(
      sample,
      outfit,
      { name_vi: 'Kem', hex: '#E6D7BD' },
      name,
    );
    expect(repository.library).toHaveBeenCalledWith(
      'trip',
      { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
      expect.any(AbortSignal),
      4,
    );
    expect(repository.execute).not.toHaveBeenCalled();
    expect(onRecommend).not.toHaveBeenCalled();
  });

  it('keeps carousel previews local without creating a draft', async () => {
    const { onCreate, onRecommend, repository, user } = setup();
    const name = outfitDisplayName(exploreOutfits[2]!.name);
    const library = await screen.findByRole('region', { name: 'Các mẫu trong thư viện' });
    const sample = within(library).getByRole('button', { name: `Xem mẫu ${name}` });
    await user.click(sample);
    const preview = screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' });
    expect(within(preview).getByRole('heading', { name })).toBeVisible();
    expect(within(preview).getByRole('button', { name: 'Dùng mẫu này' })).toBeVisible();
    expect(within(preview).getByText(/Xám đậm/)).toBeVisible();
    expect(onRecommend).not.toHaveBeenCalled();
    expect(onCreate).not.toHaveBeenCalled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('lets a read-only member explore the real catalogue without offering creation', async () => {
    const { user, onCreate, onRecommend } = setup(false);
    expect(screen.queryByRole('button', { name: 'Nhận gợi ý' })).not.toBeInTheDocument();
    const library = await screen.findByRole('region', { name: 'Các mẫu trong thư viện' });
    await user.click(
      within(library).getByRole('button', {
        name: `Xem mẫu ${outfitDisplayName(outfit.name)}`,
      }),
    );
    const preview = screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' });
    expect(
      within(preview).getByRole('heading', { name: outfitDisplayName(outfit.name) }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Dùng mẫu này' })).not.toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();
    expect(onRecommend).not.toHaveBeenCalled();
  });
});
