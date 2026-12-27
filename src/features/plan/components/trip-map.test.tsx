import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TripMap, type TripCamera } from './trip-map';
import { buildStops } from '../itinerary-model';
import { createMockPlanRepository } from '../plan-repository.mock';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';

const maps = vi.hoisted(() => {
  type Listener = (event: { error?: Error }) => void;

  class MockMap {
    static instances: MockMap[] = [];
    listeners = new Map<string, Listener[]>();
    sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
    remove = vi.fn();
    addControl = vi.fn();
    removeControl = vi.fn();
    getLayer = vi.fn();
    zoomIn = vi.fn();
    zoomOut = vi.fn();
    addLayer = vi.fn();
    easeTo = vi.fn();
    resize = vi.fn();
    fitBounds = vi.fn();
    jumpTo = vi.fn();
    project = ([x, y]: [number, number]) => ({ x: x * 1000, y: y * 1000 });
    getZoom = () => 13;
    getCenter = () => ({ toArray: () => [108.25, 16.12] });
    getPitch = () => 0;
    getBearing = () => 0;
    getMaxZoom = () => 22;
    off(type: string, fn: Listener) {
      this.listeners.set(
        type,
        (this.listeners.get(type) ?? []).filter((listener) => listener !== fn),
      );
    }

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
  AttributionControl: class {
    constructor(public options: { compact: boolean; customAttribution: string }) {}
  },
  LngLatBounds: class {
    extend = vi.fn();
  },
  Marker: class {
    constructor(private options: { element: HTMLElement }) {}
    getElement() {
      return this.options.element;
    }
    addTo() {
      document.querySelector('.maplibre-test')?.appendChild(this.options.element);
      return this;
    }
    setLngLat(point: [number, number]) {
      this.options.element.dataset.point = point.join(',');
      return this;
    }
    remove() {
      this.options.element.remove();
    }
  },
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
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(550);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(720);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('trip map loading', () => {
  it('names the route sources in its corner, except the one the basemap already names', async () => {
    const osm = {
      text: '© OpenStreetMap contributors',
      url: 'https://www.openstreetmap.org/copyright',
    };
    const fix = { text: 'Góp ý <sửa> bản đồ', url: 'https://www.openstreetmap.org/fixthemap' };
    const props = { stops: [], route: [], showRoute: true, activeId: null, onSelect: vi.fn() };
    const view = render(<TripMap {...props} />);
    const map = await mapAt(0);
    act(() => map.emit('load'));
    const corner = () =>
      (map.addControl.mock.lastCall?.[0] as { options: { customAttribution: string } }).options
        .customAttribution;
    expect(corner()).toBe('');
    view.rerender(<TripMap {...props} credits={[osm, fix]} />);
    expect(corner()).toBe(
      '<a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Góp ý &lt;sửa&gt; bản đồ</a>',
    );
    // Only one corner at a time, and it stays while another day's routes are looked up.
    expect(map.removeControl).toHaveBeenCalledTimes(1);
    view.rerender(<TripMap {...props} credits={[]} />);
    expect(map.addControl).toHaveBeenCalledTimes(2);
  });

  it('names a place that is not on the route yet and brings it into view only when needed', async () => {
    const props = { stops: [], route: [], showRoute: false, activeId: null, onSelect: vi.fn() };
    const inside = { latitude: 15.5, longitude: 108.5 };
    const view = render(<TripMap {...props} draftPin={inside} draftLabel="Chùa Cầu" />);
    const map = await mapAt(0);
    act(() => map.emit('load'));
    expect(map.easeTo).not.toHaveBeenCalled();
    view.rerender(
      <TripMap {...props} draftPin={{ latitude: 21, longitude: 105.8 }} draftLabel="Hồ Gươm" />,
    );
    expect(map.easeTo).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ center: [105.8, 21] }),
      { selectedByUser: true },
    );
  });

  it('adds a picked place with its "+", while a pin still being placed stays a picture', async () => {
    const onAddDraft = vi.fn();
    const props = {
      stops: [],
      route: [],
      showRoute: false,
      activeId: null,
      onSelect: vi.fn(),
      onAddDraft,
      draftPin: { latitude: 15.5, longitude: 108.5 },
      className: 'maplibre-test',
    };
    const view = render(<TripMap {...props} draftLabel="Cầu Rồng" />);
    const map = await mapAt(0);
    act(() => map.emit('load'));
    fireEvent.click(screen.getByRole('button', { name: 'Thêm Cầu Rồng vào lịch trình' }));
    expect(onAddDraft).toHaveBeenCalledOnce();
    view.rerender(<TripMap {...props} />);
    expect(screen.getByRole('img', { name: 'Ghim mới' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /vào lịch trình/ })).not.toBeInTheDocument();
  });

  it('retains the camera across fullscreen changes and only zooms or fits on request', async () => {
    const plan = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const stops = buildStops(plan, 'Asia/Ho_Chi_Minh').slice(0, 2);
    const props = {
      stops,
      route: [],
      showRoute: false,
      activeId: stops[0]!.location.id,
      onSelect: vi.fn(),
      onToggleFullscreen: vi.fn(),
      onViewChange: vi.fn(),
    };
    const view = render(<TripMap {...props} />);
    const map = await mapAt(0);
    act(() => map.emit('load'));
    fireEvent.click(screen.getByRole('button', { name: 'Toàn màn hình' }));
    expect(props.onToggleFullscreen).toHaveBeenCalledOnce();
    view.rerender(<TripMap {...props} fullscreen />);
    expect(screen.getByRole('button', { name: 'Thoát toàn màn hình' })).toBeVisible();
    act(() => {
      map.emit('resize');
      map.emit('moveend');
    });
    expect(props.onViewChange).toHaveBeenLastCalledWith([108, 15, 109, 16], 'selection');
    expect(map.fitBounds).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xem gần' }));
    expect(map.easeTo).toHaveBeenCalledWith(expect.objectContaining({ zoom: 16 }), {
      selectedByUser: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xem vừa tuyến' }));
    expect(map.fitBounds).toHaveBeenCalledOnce();
    expect(maps.MockMap.instances).toHaveLength(1);
  });
  it('waits for a visible panel, then uses its dimensions exactly once before reporting the frame', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0);
    const disconnect = vi.fn();
    let resize: () => void;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    const initial = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const stops = buildStops(initial, 'Asia/Ho_Chi_Minh').slice(0, 2);
    const report = vi.fn();
    const props = {
      stops,
      route: [],
      showRoute: false,
      activeId: null,
      onSelect: vi.fn(),
      onViewChange: report,
    };
    const view = render(<TripMap {...props} />);
    await waitFor(() => expect(resize).toBeDefined());
    expect(maps.MockMap.instances).toHaveLength(0);
    width.mockReturnValue(260);
    act(() => resize());
    const map = await mapAt(0);
    expect(disconnect).toHaveBeenCalled();
    expect(map.options).toMatchObject({
      bounds: [108.2244, 16.0612, 108.2272, 16.0678],
      fitBoundsOptions: { maxZoom: 16, padding: { left: 260 * 0.28 } },
    });
    expect(report).not.toHaveBeenCalled();
    act(() => map.emit('load'));
    expect(report).toHaveBeenCalledExactlyOnceWith([108, 15, 109, 16], 'initial');
    act(() => map.emit('moveend'));
    width.mockReturnValue(820);
    view.rerender(<TripMap {...props} stops={stops.slice(0, 1)} />);
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.jumpTo).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();
    expect(maps.MockMap.instances).toHaveLength(1);
  });

  it('includes a road detour that resolves before first display and never refits on late geometry', async () => {
    const initial = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const stops = buildStops(initial, 'Asia/Ho_Chi_Minh').slice(0, 2);
    const props = { stops, showRoute: true, activeId: null, onSelect: vi.fn() };
    const view = render(<TripMap {...props} route={[undefined]} routeStatus={['loading']} />);
    const line = [
      stops[0]!.coordinate!,
      { longitude: 108.24, latitude: 16.08 },
      stops[1]!.coordinate!,
    ];
    view.rerender(<TripMap {...props} route={[line]} routeStatus={['ok']} />);
    const map = await mapAt(0);
    expect(map.options).toMatchObject({ bounds: [108.2244, 16.0612, 108.24, 16.08] });
    act(() => map.emit('load'));
    act(() => map.emit('moveend'));
    view.rerender(<TripMap {...props} route={[undefined]} routeStatus={['loading']} />);
    view.rerender(
      <TripMap
        {...props}
        route={[[...line, { longitude: 109, latitude: 17 }]]}
        routeStatus={['ok']}
      />,
    );
    expect(maps.MockMap.instances).toHaveLength(1);
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();
  });

  it('does not wait indefinitely for roads or take the camera back when they arrive', async () => {
    const initial = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const stops = buildStops(initial, 'Asia/Ho_Chi_Minh').slice(0, 2);
    const props = { stops, showRoute: true, activeId: null, onSelect: vi.fn() };
    vi.useFakeTimers();
    const view = render(<TripMap {...props} route={[undefined]} routeStatus={['loading']} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(349);
    });
    expect(maps.MockMap.instances).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    const map = maps.MockMap.instances[0]!;
    expect(map.options).toMatchObject({ bounds: [108.2244, 16.0612, 108.2272, 16.0678] });
    act(() => map.emit('load'));
    act(() => map.emit('moveend'));
    view.rerender(
      <TripMap
        {...props}
        route={[[stops[0]!.coordinate!, { longitude: 109, latitude: 17 }]]}
        routeStatus={['ok']}
      />,
    );
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.jumpTo).not.toHaveBeenCalled();
  });

  it('restores the last camera only when reopening on the same page and fits afresh after reload', async () => {
    const initial = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const stops = buildStops(initial, 'Asia/Ho_Chi_Minh').slice(0, 1);
    const cameraRef: { current: TripCamera | null } = { current: null };
    const props = {
      stops,
      showRoute: false,
      route: [],
      activeId: stops[0]!.location.id,
      onSelect: vi.fn(),
      cameraRef,
    };
    const first = render(<TripMap {...props} />);
    const map = await mapAt(0);
    expect(map.options).toMatchObject({ fitBoundsOptions: { maxZoom: 13 } });
    act(() => map.emit('load'));
    map.getZoom = () => 15;
    act(() => map.emit('moveend'));
    first.unmount();
    const second = render(<TripMap {...props} />);
    const restored = await mapAt(1);
    expect(restored.options).toMatchObject({ center: [108.25, 16.12], zoom: 15 });
    expect(restored.options).not.toHaveProperty('bounds');
    restored.getZoom = () => 15;
    act(() => restored.emit('load'));
    expect(restored.easeTo).not.toHaveBeenCalled();
    // An empty day has no bounds of its own. Hiding the map should not reset it to the country.
    second.rerender(<TripMap {...props} stops={[]} fitKey="empty-day" />);
    expect(restored.fitBounds).not.toHaveBeenCalled();
    second.unmount();
    const emptyDay = render(<TripMap {...props} stops={[]} fitKey="empty-day" />);
    expect((await mapAt(2)).options).toMatchObject({ center: [108.25, 16.12], zoom: 15 });
    emptyDay.unmount();
    render(<TripMap {...props} cameraRef={{ current: null }} />);
    const reloaded = await mapAt(3);
    expect(reloaded.options).toMatchObject({ bounds: [108.2244, 16.0678, 108.2244, 16.0678] });
    expect(reloaded.options).not.toHaveProperty('zoom');
  });

  it('keeps an empty trip’s user-chosen camera on first add and ignores hover-only highlights', async () => {
    const initial = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const first = buildStops(initial, 'Asia/Ho_Chi_Minh')[0]!;
    const props = {
      route: [],
      showRoute: false,
      onSelect: vi.fn(),
      onSelectPoint: vi.fn(),
      onViewChange: vi.fn(),
    };
    const view = render(<TripMap {...props} stops={[]} activeId={null} />);
    const map = await mapAt(0);
    act(() => map.emit('load'));
    act(() => map.emit('moveend'));
    view.rerender(
      <TripMap {...props} stops={[first]} activeId={first.location.id} focusId={null} />,
    );
    expect(map.jumpTo).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();
    view.rerender(
      <TripMap
        {...props}
        stops={[first]}
        activeId={first.location.id}
        focusId={first.location.id}
        detailOpen
      />,
    );
    expect(map.easeTo).toHaveBeenCalledOnce();
    act(() => map.emit('moveend'));
    view.rerender(
      <TripMap {...props} stops={[first]} activeId={null} focusId={first.location.id} detailOpen />,
    );
    expect(map.easeTo).toHaveBeenCalledOnce();
  });

  it('refreshes edited marker names and coordinates but fits only on load and explicit day changes', async () => {
    const initial = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const stops = buildStops(initial, 'Asia/Ho_Chi_Minh').slice(0, 2);
    const props = {
      className: 'maplibre-test',
      route: [],
      showRoute: false,
      activeId: stops[0]!.location.id,
      onSelect: vi.fn(),
    };
    const view = render(<TripMap {...props} stops={stops} />);
    const map = await mapAt(0);
    act(() => map.emit('load'));
    expect(map.options).toHaveProperty('bounds');
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '1. Chợ Hàn' })).toBeVisible();
    const edited = [
      {
        ...stops[0]!,
        location: { ...stops[0]!.location, name: 'New name' },
        coordinate: { latitude: 16.05, longitude: 108.25 },
      },
      stops[1]!,
    ];
    view.rerender(<TripMap {...props} stops={edited} />);
    const marker = screen.getByRole('button', { name: '1. New name' });
    expect(marker).toHaveAttribute('data-point', '108.25,16.05');
    expect(marker.firstElementChild).toHaveClass('bg-accent');
    expect(screen.queryByRole('button', { name: '1. Chợ Hàn' })).toBeNull();
    expect(map.fitBounds).not.toHaveBeenCalled();
    view.rerender(<TripMap {...props} stops={edited} fitKey="day-1" />);
    expect(map.fitBounds).toHaveBeenCalledOnce();
    view.rerender(<TripMap {...props} stops={[{ ...edited[0]!, coordinate: null }]} />);
    expect(screen.queryByRole('button', { name: '1. New name' })).toBeNull();
  });

  it('groups overlapping saved pins and reveals each place without moving the camera', async () => {
    const plan = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const stops = buildStops(plan, 'Asia/Ho_Chi_Minh').slice(0, 2);
    const select = vi.fn();
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(32);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
    render(
      <TripMap
        route={[]}
        stops={stops}
        showRoute
        activeId={null}
        onSelect={select}
        className="maplibre-test"
      />,
    );
    const map = await mapAt(0);
    act(() => map.emit('load'));
    const group = screen.getByRole('button', { name: /Xem cụm 2 địa điểm.*Chợ Hàn.*Cầu Rồng/ });
    expect(group.firstElementChild).toHaveTextContent('2 điểm');
    fireEvent.click(group);
    fireEvent.click(screen.getByRole('button', { name: '2. Cầu Rồng' }));
    expect(select).toHaveBeenCalledExactlyOnceWith(stops[1]!.location.id);
    map.project = ([x, y]) => ({ x: x * 10000, y: y * 10000 });
    act(() => map.emit('zoomend'));
    expect(screen.getByRole('button', { name: '1. Chợ Hàn' })).toBeVisible();
    expect(screen.getByRole('button', { name: '2. Cầu Rồng' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Xem cụm/ })).toBeNull();
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();
    expect(maps.MockMap.instances).toHaveLength(1);
  });

  it('declutters labels above another pin and restores them when the pins separate', async () => {
    const plan = await createMockPlanRepository().get(MOCK_TRIPS[0]!.id);
    const stops = buildStops(plan, 'Asia/Ho_Chi_Minh').slice(0, 2);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(22);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
    render(
      <TripMap
        route={[]}
        stops={stops}
        showRoute
        activeId={null}
        onSelect={vi.fn()}
        className="maplibre-test"
      />,
    );
    const map = await mapAt(0);
    map.project = ([x]) => ({ x: 0, y: x === stops[0]!.coordinate!.longitude ? 0 : 40 });
    act(() => map.emit('load'));
    const first = screen.getByRole('button', { name: '1. Chợ Hàn' });
    expect(first.lastElementChild).toHaveClass('opacity-0');
    expect(first).toBeVisible();
    map.project = ([x]) => ({ x: 0, y: x === stops[0]!.coordinate!.longitude ? 0 : 120 });
    act(() => map.emit('resize'));
    expect(first.lastElementChild).not.toHaveClass('opacity-0');
    expect(map.fitBounds).not.toHaveBeenCalled();
  });

  it('retains both return legs, updates same-length geometry and never draws an unconfirmed line', async () => {
    const a = { longitude: 108, latitude: 16 },
      b = { longitude: 109, latitude: 17 };
    const base = { stops: [], showRoute: true, activeId: null, onSelect: vi.fn() };
    const view = render(
      <TripMap
        {...base}
        route={[
          [a, b],
          [b, a],
        ]}
        routeStatus={['ok', 'ok']}
      />,
    );
    const map = await mapAt(0);
    act(() => map.emit('load'));
    const data = map.sources.get('route')!.setData;
    expect(data.mock.lastCall![0].features).toHaveLength(2);
    const c = { ...b, latitude: 17.5 };
    view.rerender(
      <TripMap
        {...base}
        route={[
          [a, c],
          [c, a],
        ]}
        routeStatus={['ok', 'ok']}
      />,
    );
    expect(data.mock.lastCall![0].features[1].geometry.coordinates).toEqual([
      [109, 17.5],
      [108, 16],
    ]);
    view.rerender(
      <TripMap
        {...base}
        route={[[a, c], undefined, null]}
        routeStatus={['limited', 'loading', 'unavailable']}
      />,
    );
    expect(data.mock.lastCall![0].features).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent(/giới hạn tìm đường/);
    expect(screen.getByRole('status')).toHaveTextContent(/chưa có dịch vụ/);
  });

  it('groups nearby suggestions separately, lets one select coincident hits and leaves the camera alone on data changes', async () => {
    const a = { id: 'a', name: 'One', coordinate: { longitude: 108, latitude: 16 } };
    const b = { ...a, id: 'b', name: 'Two' };
    const props = {
      stops: [],
      className: 'maplibre-test',
      route: [],
      showRoute: false,
      activeId: null,
      onSelect: vi.fn(),
      onSelectPoint: vi.fn(),
    };
    const view = render(<TripMap {...props} points={[a, b]} />);
    const map = await mapAt(0);
    act(() => map.emit('load'));
    fireEvent.click(screen.getByRole('button', { name: 'Xem cụm 2 địa điểm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Two' }));
    expect(props.onSelectPoint).toHaveBeenCalledWith('b');
    view.rerender(<TripMap {...props} points={[a, b]} activePointId="b" />);
    expect(map.resize).toHaveBeenCalledBefore(map.easeTo);
    expect(map.easeTo).toHaveBeenCalledOnce();
    const nearby = { ...b, coordinate: { longitude: 108.01, latitude: 16.01 } };
    view.rerender(<TripMap {...props} points={[a, nearby]} activePointId="b" />);
    const selected = screen.getByRole('button', { name: 'Xem cụm 2 địa điểm' });
    expect(selected).toHaveAttribute('aria-current', 'location');
    expect(selected).toHaveAttribute('data-point', '108.01,16.01');
    expect(selected).toHaveClass('ring-primary');
    act(() => map.emit('moveend'));
    view.rerender(<TripMap {...props} points={[b]} activePointId="b" />);
    expect(map.easeTo).toHaveBeenCalledOnce();
    expect(map.sources.get('points')!.setData.mock.lastCall![0].features).toHaveLength(1);
    const hit = screen.getByRole('button', { name: 'Two', pressed: true });
    fireEvent.click(hit);
    expect(props.onSelectPoint).toHaveBeenCalledTimes(2);
    expect(map.listeners.get('zoomend')).toHaveLength(0);
  });

  it('waits for the style when route and point data arrive during a reload', async () => {
    const view = renderMap();
    const primary = await mapAt(0);
    const read = vi.spyOn(primary, 'getSource');
    const report = vi.fn();
    const point = { id: '1', name: 'Hội An', coordinate: { longitude: 108, latitude: 16 } };

    view.rerender(
      <TripMap
        stops={[]}
        route={[null]}
        showRoute
        activeId={null}
        onSelect={() => undefined}
        points={[point]}
        onViewChange={report}
      />,
    );
    // A real MapLibre map throws if getSource runs before it has a style.
    expect(read).not.toHaveBeenCalled();
    act(() => primary.emit('load'));
    expect(primary.sources.get('route')?.setData).toHaveBeenCalledOnce();
    expect(primary.sources.get('points')?.setData).toHaveBeenCalledWith({
      type: 'FeatureCollection',
      features: [
        expect.objectContaining({ properties: { id: '1', name: 'Hội An', active: false } }),
      ],
    });
    expect(report).toHaveBeenCalledOnce();

    view.unmount();
    act(() => primary.emit('moveend'));
    expect(primary.remove).toHaveBeenCalledOnce();
    expect(report).toHaveBeenCalledOnce();
  });

  it('discards the pending map and ignores a late load after navigation', async () => {
    const view = renderMap();
    const primary = await mapAt(0);
    view.unmount();
    act(() => primary.emit('load'));
    expect(primary.remove).toHaveBeenCalledOnce();
    expect(primary.sources.size).toBe(0);
  });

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
      await vi.advanceTimersByTimeAsync(16);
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
