import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { OutfitSuggestions } from './outfit-suggestions';
import type { DresscodeRepository, Scope } from './dresscode-types';

function setup(
  scope: Scope,
  options: {
    repository?: Partial<DresscodeRepository>;
    selectedNames?: string[];
    freeSelected?: boolean;
  } = {},
) {
  const onPick = vi.fn();
  const repository: DresscodeRepository = {
    get: vi.fn(async () => {
      throw new Error('Not used');
    }),
    preview: vi.fn(async () => ({
      affected_activity_ids: [],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 1,
    })),
    execute: vi.fn(async () => ({ plan_version: 1 })),
    library: vi.fn(async () => ({ outfits: [], assets: [], reason: 'CATALOG_EMPTY' })),
    notices: vi.fn(async () => ({
      by_activity: [
        {
          activity_id: 'chosen',
          all: [{ title: 'Đi bộ', message: 'Chọn giày phù hợp cho hoạt động được chọn.' }],
        },
        {
          activity_id: 'outside',
          all: [{ title: 'Ngoài phạm vi', message: 'Lưu ý dành riêng cho hoạt động khác.' }],
        },
      ],
    })),
    ...options.repository,
  };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <OutfitSuggestions
        repository={repository}
        tripId="trip"
        scope={scope}
        onPick={onPick}
        selectedNames={options.selectedNames}
        freeSelected={options.freeSelected}
      />
    </QueryClientProvider>,
  );
  return { repository, onPick, user: userEvent.setup() };
}

describe('grounded activity guidance', () => {
  it('renders notices only for the selected activities and preserves the empty-library explanation', async () => {
    const { user, repository } = setup({
      scope_type: 'TRIP',
      selection_mode: 'SELECTED',
      activity_ids: ['chosen'],
    });
    const toggle = screen.getByRole('button', { name: 'Gợi ý trang phục' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(repository.library).not.toHaveBeenCalled();
    expect(repository.notices).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    expect(document.querySelector('details')).toBeNull();
    expect(await screen.findByText('Chọn giày phù hợp cho hoạt động được chọn.')).toBeVisible();
    expect(screen.queryByText('Lưu ý dành riêng cho hoạt động khác.')).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa có gợi ý cho phạm vi này/)).toBeVisible();
    await user.click(toggle);
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    expect(
      screen.queryByText('Chọn giày phù hợp cho hoạt động được chọn.'),
    ).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('waits for a nonempty selection before requesting subset notices', async () => {
    const { repository, user } = setup({
      scope_type: 'TRIP',
      selection_mode: 'SELECTED',
      activity_ids: [],
    });
    expect(repository.library).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    await waitFor(() => expect(repository.library).toHaveBeenCalled());
    expect(repository.notices).not.toHaveBeenCalled();
    expect(
      screen.queryByText('Chọn giày phù hợp cho hoạt động được chọn.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tự do' })).toBeVisible();
  });

  it('offers a real free-choice option without inserting it automatically or fabricating outfits', async () => {
    const { user, onPick } = setup(
      { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
      { freeSelected: true },
    );
    expect(onPick).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    const free = screen.getByRole('button', { name: 'Tự do' });
    expect(free).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sơ mi' })).not.toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();
    await user.click(free);
    expect(onPick).toHaveBeenCalledWith({ mode: 'FREE' });
  });

  it('keeps actual library choices selectable with their variants and separates factual notices', async () => {
    const { user, onPick } = setup(
      { scope_type: 'TRIP', selection_mode: 'SELECTED', activity_ids: ['chosen'] },
      {
        repository: {
          library: vi.fn(async () => ({
            outfits: [
              {
                id: 'curated-shirt',
                name: 'Sơ mi',
                accepted_variants: ['Sơ mi linen'],
                media_ids: ['curated-photo'],
              },
            ],
            assets: [],
          })),
        },
      },
    );
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    await screen.findByRole('button', { name: 'Sơ mi' });
    expect(screen.getAllByRole('button', { name: 'Sơ mi' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Sơ mi' }));
    expect(onPick).toHaveBeenCalledWith({
      name: 'Sơ mi',
      accepted_variants: ['Sơ mi linen'],
      media_ids: ['curated-photo'],
    });
    const notices = await screen.findByRole('region', { name: 'Lưu ý theo điểm đến' });
    expect(notices).toHaveTextContent('Chọn giày phù hợp cho hoạt động được chọn.');
    expect(notices.querySelector('button')).toBeNull();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('preserves the free choice and manual fallback when both remote sources fail', async () => {
    const { user } = setup(
      { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
      {
        repository: {
          library: vi.fn(async () => {
            throw Error('Unavailable');
          }),
          notices: vi.fn(async () => {
            throw Error('Unavailable');
          }),
        },
      },
    );
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    expect(await screen.findByText('Chưa tải được lưu ý theo điểm đến.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa có gợi ý cho phạm vi này/)).toBeVisible();
  });
});
