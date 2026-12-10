import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useOutfitLibrary } from './outfit-context-model';
import type { DresscodeRepository, Scope } from './dresscode-types';

const scope: Scope = { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] };
function setup() {
  const library = vi.fn<NonNullable<DresscodeRepository['library']>>(
    async (_tripId, currentScope, _signal, version) => ({
      schema_version: 2,
      plan_version: version,
      outfits: [{ id: `${currentScope.scope_type}-${version}`, name: 'Kiểu từ điểm đến đã lưu' }],
      assets: [],
      reason: 'READY',
    }),
  );
  const repository: DresscodeRepository = {
    library,
    get: vi.fn<DresscodeRepository['get']>(),
    preview: vi.fn<DresscodeRepository['preview']>(),
    execute: vi.fn<DresscodeRepository['execute']>(),
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const mount = (shown = true) =>
    renderHook(
      ({ currentScope, version, visible }) =>
        useOutfitLibrary(repository, 'trip', currentScope, version, visible),
      { wrapper, initialProps: { currentScope: scope, version: 7, visible: shown } },
    );
  return { library, client, mount };
}

describe('outfit recommendations from saved destination context', () => {
  it('loads saved context only when shown and reuses the result when the composer reopens', async () => {
    const { library, client, mount } = setup();
    const first = mount(false);
    expect(library).not.toHaveBeenCalled();
    first.rerender({ currentScope: scope, version: 7, visible: true });
    await waitFor(() => expect(first.result.current.library.data?.outfits[0]?.id).toBe('TRIP-7'));
    expect(library).toHaveBeenCalledExactlyOnceWith('trip', scope, expect.any(AbortSignal), 7);
    first.unmount();
    const reopened = mount();
    await waitFor(() =>
      expect(reopened.result.current.library.data?.outfits[0]?.id).toBe('TRIP-7'),
    );
    expect(library).toHaveBeenCalledTimes(1);
    expect(reopened.result.current).not.toHaveProperty('updateContexts');
    reopened.unmount();
    client.clear();
  });

  it('ignores cached manual supplements and old recommendation caches, including after refresh', async () => {
    const { library, client, mount } = setup();
    const supplement = [
      {
        activity_id: 'visit',
        place_type_tags: ['beach'],
        walking_level: 1,
        planned_duration_hours: 2,
      },
    ];
    client.setQueryData(
      ['dresscode-visit-context', 'trip', JSON.stringify(['TRIP', null, null, null, 'ALL', []]), 7],
      supplement,
    );
    for (const context of [[], supplement])
      client.setQueryData(
        [
          'dresscode-library',
          'trip',
          JSON.stringify(scope),
          7,
          'place-duration-v5',
          JSON.stringify(context),
        ],
        { outfits: [{ id: 'manual-override', name: 'Thông tin nhập tạm cũ' }], assets: [] },
      );
    const view = mount();
    await waitFor(() => expect(view.result.current.library.data?.outfits[0]?.id).toBe('TRIP-7'));
    expect(library).toHaveBeenCalledExactlyOnceWith('trip', scope, expect.any(AbortSignal), 7);
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['dresscode-library'] });
    });
    expect(library).toHaveBeenCalledTimes(2);
    for (const call of library.mock.calls) {
      expect(call).toHaveLength(4);
      expect(call).toEqual(['trip', scope, expect.any(AbortSignal), 7]);
    }
    view.unmount();
    client.clear();
  });

  it('isolates results by actual scope, selected activities and Plan version', async () => {
    const { library, client, mount } = setup();
    const view = mount();
    await waitFor(() => expect(view.result.current.library.data?.outfits[0]?.id).toBe('TRIP-7'));
    const day: Scope = { ...scope, scope_type: 'DAY', plan_date: '2026-12-22' };
    view.rerender({ currentScope: day, version: 7, visible: true });
    await waitFor(() =>
      expect(library).toHaveBeenLastCalledWith('trip', day, expect.any(AbortSignal), 7),
    );
    const selected: Scope = { ...day, selection_mode: 'SELECTED', activity_ids: ['visit'] };
    view.rerender({ currentScope: selected, version: 7, visible: true });
    await waitFor(() =>
      expect(library).toHaveBeenLastCalledWith('trip', selected, expect.any(AbortSignal), 7),
    );
    view.rerender({ currentScope: selected, version: 8, visible: true });
    await waitFor(() => expect(view.result.current.library.data?.outfits[0]?.id).toBe('DAY-8'));
    expect(library).toHaveBeenLastCalledWith('trip', selected, expect.any(AbortSignal), 8);
    view.rerender({ currentScope: scope, version: 7, visible: true });
    await waitFor(() => expect(view.result.current.library.data?.outfits[0]?.id).toBe('TRIP-7'));
    expect(library).toHaveBeenCalledTimes(4);
    view.unmount();
    client.clear();
  });
});
