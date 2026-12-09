import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ColorSuggestions } from './color-suggestions';
import type { DresscodeRepository, Scope } from './dresscode-types';

const all: Scope = { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] };

function setup({
  scope = all,
  recommendations,
  selectedHexes,
}: {
  scope?: Scope;
  recommendations?: DresscodeRepository['recommendations'];
  selectedHexes?: string[];
} = {}) {
  const repository: DresscodeRepository = {
    get: vi.fn(async () => {
      throw Error('Not used');
    }),
    preview: vi.fn(async () => ({
      affected_activity_ids: [],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 1,
    })),
    execute: vi.fn(async () => ({ plan_version: 1 })),
    recommendations,
  };
  const onPick = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const renderChoice = (selectedScope: Scope) => (
    <QueryClientProvider client={queryClient}>
      <ColorSuggestions
        repository={repository}
        tripId="trip"
        scope={selectedScope}
        onPick={onPick}
        selectedHexes={selectedHexes}
      />
    </QueryClientProvider>
  );
  const result = render(renderChoice(scope));
  return {
    ...result,
    onPick,
    user: userEvent.setup(),
    rerenderScope: (selectedScope: Scope) => result.rerender(renderChoice(selectedScope)),
  };
}

describe('compact colour suggestion swatches', () => {
  it('always offers a named basic palette without photographs or a collapsed menu', async () => {
    const { container, user, onPick } = setup();
    const palette = screen.getByRole('group', { name: 'Bảng màu cơ bản' });
    expect(palette.querySelectorAll('button')).toHaveLength(8);
    expect(container.querySelector('details')).toBeNull();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trắng #FFFFFF' }));
    expect(onPick).toHaveBeenCalledWith({ name_vi: 'Trắng', hex: '#FFFFFF' });
    expect(screen.getByText(/hoặc nhập màu riêng/)).toBeVisible();
  });

  it('renders actual recommendation labels/context, accepts multi-selection and strips metadata on pick', async () => {
    const recommendations = vi.fn<NonNullable<DresscodeRepository['recommendations']>>(
      async () => ({
        colors: [
          {
            id: 'white',
            name_vi: 'Trắng ngà',
            hex: '#ffffff',
            context_label: 'Bảng màu tham khảo',
            source: 'DSS',
          },
          {
            id: 'blue',
            name_vi: 'Xanh biển',
            hex: '#123ABC',
            context_label: 'Màu có thể cân nhắc',
            source: 'DSS',
          },
        ],
      }),
    );
    const scope: Scope = {
      scope_type: 'ACTIVITY',
      target_id: 'activity',
      selection_mode: 'ALL',
      activity_ids: [],
    };
    const { user, onPick } = setup({
      scope,
      recommendations,
      selectedHexes: ['#FFFFFF', '#123abc'],
    });
    const blue = await screen.findByRole('button', { name: 'Xanh biển #123ABC' });
    expect(blue).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Trắng ngà #FFFFFF' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('button', { name: 'Trắng #FFFFFF' })).not.toBeInTheDocument();
    expect(screen.getByText('Màu có thể cân nhắc')).toBeVisible();
    expect(recommendations).toHaveBeenCalledWith('trip', scope, expect.any(AbortSignal));
    await user.click(blue);
    expect(onPick).toHaveBeenCalledWith({ name_vi: 'Xanh biển', hex: '#123ABC' });
    expect(onPick.mock.calls[0]?.[0]).not.toHaveProperty('source');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('waits for a valid selected scope and retains basic choices while it is incomplete', async () => {
    const recommendations = vi.fn<NonNullable<DresscodeRepository['recommendations']>>(
      async () => ({ colors: [] }),
    );
    const { rerenderScope } = setup({
      scope: { ...all, selection_mode: 'SELECTED', activity_ids: [] },
      recommendations,
    });
    expect(screen.getByRole('button', { name: 'Tím #6F4BA3' })).toBeVisible();
    expect(recommendations).not.toHaveBeenCalled();
    const selected: Scope = { ...all, selection_mode: 'SELECTED', activity_ids: ['chosen'] };
    rerenderScope(selected);
    await waitFor(() =>
      expect(recommendations).toHaveBeenCalledWith('trip', selected, expect.any(AbortSignal)),
    );
  });

  it('keeps the palette usable on empty or failed recommendations and can retry', async () => {
    const recommendations = vi
      .fn<NonNullable<DresscodeRepository['recommendations']>>()
      .mockRejectedValueOnce(Error('Unavailable'))
      .mockResolvedValue({ colors: [], reason: 'NO_DATA' });
    const { user, onPick } = setup({ recommendations });
    expect(await screen.findByText(/Chưa tải được gợi ý/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Kem #F5ECD7' }));
    expect(onPick).toHaveBeenCalledWith({ name_vi: 'Kem', hex: '#F5ECD7' });
    await user.click(screen.getByRole('button', { name: 'Tải lại' }));
    await waitFor(() => expect(recommendations).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(/Chưa tải được gợi ý/)).not.toBeInTheDocument());
    expect(screen.getByRole('group', { name: 'Bảng màu cơ bản' })).toBeVisible();
  });
});
