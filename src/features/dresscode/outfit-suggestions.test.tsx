import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { OutfitSuggestions } from './outfit-suggestions';
import type { DresscodeRepository, Scope } from './dresscode-types';

function setup(scope: Scope) {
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
  };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <OutfitSuggestions repository={repository} tripId="trip" scope={scope} onPick={vi.fn()} />
    </QueryClientProvider>,
  );
  return { repository, user: userEvent.setup() };
}

describe('grounded activity guidance', () => {
  it('renders notices only for the selected activities and preserves the empty-library explanation', async () => {
    const { user } = setup({
      scope_type: 'TRIP',
      selection_mode: 'SELECTED',
      activity_ids: ['chosen'],
    });
    await user.click(screen.getByText('Gợi ý theo hoạt động'));
    expect(await screen.findByText('Chọn giày phù hợp cho hoạt động được chọn.')).toBeVisible();
    expect(screen.queryByText('Lưu ý dành riêng cho hoạt động khác.')).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa có gợi ý trang phục đáng tin cậy/)).toBeVisible();
  });

  it('waits for a nonempty selection before requesting subset notices', async () => {
    const { repository } = setup({
      scope_type: 'TRIP',
      selection_mode: 'SELECTED',
      activity_ids: [],
    });
    await waitFor(() => expect(repository.library).toHaveBeenCalled());
    expect(repository.notices).not.toHaveBeenCalled();
    expect(
      screen.queryByText('Chọn giày phù hợp cho hoạt động được chọn.'),
    ).not.toBeInTheDocument();
  });
});
