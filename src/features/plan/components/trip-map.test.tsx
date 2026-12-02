import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TripMap } from './trip-map';

const maps = vi.hoisted(() => {
  type Listener = (event: { error?: Error }) => void;

  class MockMap {
    static instances: MockMap[] = [];
    listeners = new Map<string, Listener[]>();
    sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
    remove = vi.fn();
    addControl = vi.fn();
    addLayer = vi.fn();

    constructor(public options: { style: unknown }) {
      MockMap.instances.push(this);
    }

    on(type: string, layerOrListener: string | Listener, listener?: Listener) {
      const callback = typeof layerOrListener === 'function' ? layerOrListener : listener;
      if (callback) this.listeners.set(type, [...(this.listeners.get(type) ?? []), callback]);
      return this;
    }

    emit(type: string, event: { error?: Error } = {}) {
      for (const listener of this.listeners.get(type) ?? []) listener(event);
    }

    addSource(id: string) {
      this.sources.set(id, { setData: vi.fn() });
    }

    getSource(id: string) {
      return this.sources.get(id);
    }

    getBounds() {
      return {
        getWest: () => 108,
        getSouth: () => 15,
        getEast: () => 109,
        getNorth: () => 16,
      };
    }
  }

  return { MockMap };
});

vi.mock('maplibre-gl', () => ({
  Map: maps.MockMap,
  NavigationControl: vi.fn(),
}));

function renderMap() {
  return render(
    <TripMap stops={[]} route={[]} showRoute activeId={null} onSelect={() => undefined} />,
  );
}

async function mapAt(index: number) {
  await waitFor(() => expect(maps.MockMap.instances).toHaveLength(index + 1));
  return maps.MockMap.instances[index]!;
}

beforeEach(() => {
  maps.MockMap.instances = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe('trip map loading', () => {
  it('uses the raster fallback when the initial style request fails, including with no stops', async () => {
    renderMap();
    const primary = await mapAt(0);
    expect(primary.options.style).toBe('https://tiles.openfreemap.org/styles/positron');

    act(() => primary.emit('error', { error: new Error('Failed to fetch') }));
    const fallback = await mapAt(1);
    expect(primary.remove).toHaveBeenCalledOnce();
    const fallbackStyle = fallback.options.style as { sources: Record<string, unknown> };
    expect(Object.values(fallbackStyle.sources)).toContainEqual(
      expect.objectContaining({
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      }),
    );

    act(() => fallback.emit('load'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText('Không tải được bản đồ lúc này.')).not.toBeInTheDocument();
    expect(fallback.getSource('route')).toBeDefined();
    expect(fallback.getSource('points')).toBeDefined();

    // A later missing tile must not replace a map that is already usable.
    act(() => fallback.emit('error', { error: new Error('Tile 404') }));
    expect(screen.queryByText('Không tải được bản đồ lúc này.')).not.toBeInTheDocument();
    expect(maps.MockMap.instances).toHaveLength(2);
  });

  it('offers a working retry after both map sources fail', async () => {
    renderMap();
    const primary = await mapAt(0);
    act(() => primary.emit('error', { error: new Error('Failed to fetch') }));
    const fallback = await mapAt(1);
    act(() => fallback.emit('error', { error: new Error('Network unavailable') }));
    act(() => fallback.emit('load'));

    expect(screen.getByText('Không tải được bản đồ lúc này.')).toBeVisible();
    expect(fallback.getSource('route')).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    const retried = await mapAt(2);
    expect(fallback.remove).toHaveBeenCalledOnce();
    expect(retried.options.style).toBe(primary.options.style);

    act(() => retried.emit('load'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument();
  });

  it('stops waiting for stalled map sources and cleans up when unmounted', async () => {
    vi.useFakeTimers();
    const view = renderMap();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(maps.MockMap.instances).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(12_000);
    });
    expect(maps.MockMap.instances).toHaveLength(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12_000);
    });
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(maps.MockMap.instances).toHaveLength(3);
    const retried = maps.MockMap.instances[2]!;
    view.unmount();
    expect(retried.remove).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
