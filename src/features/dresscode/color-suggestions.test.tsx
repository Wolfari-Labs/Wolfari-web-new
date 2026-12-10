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

describe('on-demand colour suggestion swatches', () => {
  it('requests and displays suggestions only after opening the colour suggestion button', async () => {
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
    const toggle = screen.getByRole('button', { name: 'Gợi ý màu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(recommendations).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Màu được gợi ý' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Bảng màu cơ bản' })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const blue = await screen.findByRole('button', { name: 'Xanh biển #123ABC' });
    expect(blue).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Trắng ngà #FFFFFF' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('button', { name: 'Trắng #FFFFFF' })).not.toBeInTheDocument();
    expect(screen.getByText('Theo công thức · Màu có thể cân nhắc')).toBeVisible();
    expect(recommendations).toHaveBeenCalledWith('trip', scope, expect.any(AbortSignal));
    await user.click(blue);
    expect(onPick).toHaveBeenCalledWith({ name_vi: 'Xanh biển', hex: '#123ABC' });
    expect(onPick.mock.calls[0]?.[0]).not.toHaveProperty('source');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.queryByRole('button', { name: 'Xanh biển #123ABC' })).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Xanh biển #123ABC' })).toBeVisible();
    expect(recommendations).toHaveBeenCalledTimes(1);
  });

  it('shows only the first three distinct valid colours in the ranking order', async () => {
    const colors = [
      { id: 'invalid', name_vi: 'Lỗi', hex: '#GGGGGG' },
      { id: 'one', name_vi: 'Hạng một', hex: '#ABCDEF' },
      { id: 'duplicate', name_vi: 'Trùng màu', hex: '#abcdef' },
      { id: 'no-name', name_vi: ' ', hex: '#112233' },
      { id: 'two', name_vi: 'Hạng hai', hex: '#123456' },
      { id: 'three', name_vi: 'Hạng ba', hex: '#654321' },
      { id: 'four', name_vi: 'Hạng bốn', hex: '#FFFFFF' },
    ].map((color) => ({
      ...color,
      context_label: 'Xếp hạng theo phạm vi',
      source: 'DSS' as const,
    }));
    const { user } = setup({
      recommendations: vi.fn(async () => ({ colors })),
    });
    await user.click(screen.getByRole('button', { name: 'Gợi ý màu' }));
    const suggestions = await screen.findByRole('group', { name: 'Màu được gợi ý' });
    expect(
      [...suggestions.querySelectorAll('button')].map((button) =>
        button.getAttribute('aria-label'),
      ),
    ).toEqual(['Hạng một #ABCDEF', 'Hạng hai #123456', 'Hạng ba #654321']);
    expect(screen.queryByRole('button', { name: 'Hạng bốn #FFFFFF' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Bảng màu cơ bản' })).not.toBeInTheDocument();
  });

  it('waits for both an explicit request and a valid selected scope', async () => {
    const recommendations = vi.fn<NonNullable<DresscodeRepository['recommendations']>>(
      async () => ({ colors: [] }),
    );
    const { user, rerenderScope } = setup({
      scope: { ...all, selection_mode: 'SELECTED', activity_ids: [] },
      recommendations,
    });
    await user.click(screen.getByRole('button', { name: 'Gợi ý màu' }));
    expect(screen.getByText('Chọn phạm vi và hoạt động để xem màu gợi ý.')).toBeVisible();
    expect(recommendations).not.toHaveBeenCalled();
    const selected: Scope = { ...all, selection_mode: 'SELECTED', activity_ids: ['chosen'] };
    rerenderScope(selected);
    await waitFor(() =>
      expect(recommendations).toHaveBeenCalledWith('trip', selected, expect.any(AbortSignal)),
    );
  });

  it('offers retry and manual-colour guidance without substituting a basic palette', async () => {
    const recommendations = vi
      .fn<NonNullable<DresscodeRepository['recommendations']>>()
      .mockRejectedValueOnce(Error('Unavailable'))
      .mockResolvedValue({ colors: [], reason: 'NO_DATA' });
    const { user } = setup({ recommendations });
    await user.click(screen.getByRole('button', { name: 'Gợi ý màu' }));
    expect(await screen.findByText(/Chưa tải được gợi ý/)).toBeVisible();
    expect(screen.getByText(/Bạn vẫn có thể chọn màu concept hoặc nhập màu riêng/)).toBeVisible();
    expect(screen.queryByRole('group', { name: 'Bảng màu cơ bản' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tải lại' }));
    await waitFor(() => expect(recommendations).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(/Chưa tải được gợi ý/)).not.toBeInTheDocument());
    expect(screen.getByText(/Chưa có màu gợi ý cho phạm vi này/)).toBeVisible();
    expect(screen.queryByRole('group', { name: 'Màu được gợi ý' })).not.toBeInTheDocument();
  });

  it('provides a truthful empty state after opening when recommendations are unavailable', async () => {
    const { user } = setup();
    expect(screen.queryByText(/Chưa có màu gợi ý/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gợi ý màu' }));
    expect(screen.getByText(/Chưa có màu gợi ý cho phạm vi này/)).toBeVisible();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });
});
