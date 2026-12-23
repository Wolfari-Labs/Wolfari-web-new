import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { RepositoriesProvider } from '@/app/repositories';
import { createMockRepositories } from '@/app/repositories.mock';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { buildStops } from '../itinerary-model';
import { planKeys } from '../queries';
import type { PlacePage } from '../plan-repository';
import { PlaceSearch } from './place-search';

async function fixture() {
  const repositories = createMockRepositories();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const trip = MOCK_TRIPS[0]!;
  const base = await repositories.plan.get(trip.id);
  client.setQueryData(planKeys.plan(trip.id), base);
  const model = buildStops(base, trip.timezone);
  const search = vi.spyOn(repositories.plan, 'searchPlacePage');
  const select = vi.spyOn(repositories.plan, 'selectPlace').mockResolvedValue(undefined);
  const app = (stops = model) => (
    <QueryClientProvider client={client}>
      <RepositoriesProvider repositories={repositories}>
        <PlaceSearch tripId={trip.id} stops={stops} />
      </RepositoriesProvider>
    </QueryClientProvider>
  );
  const view = render(app());
  const input = screen.getByRole('combobox', { name: 'Tìm điểm đến' });
  return { repositories, search, select, input, user: userEvent.setup(), view, model, app, trip };
}

describe('place selection', () => {
  it('submits two letters explicitly and ignores mouse and Enter from the abandoned term', async () => {
    const { input, user, search, select } = await fixture();
    await user.type(input, 'ha');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });
    expect(search).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    const old = await screen.findByRole('option', { name: 'Thêm Hang Múa vào lộ trình' });
    expect(search).toHaveBeenCalledOnce();
    await user.clear(input);
    await user.type(input, 'chua');
    expect(old).not.toBeInTheDocument();
    fireEvent.click(old);
    await user.keyboard('{Enter}');
    expect(select).not.toHaveBeenCalled();
    await user.dblClick(await screen.findByRole('option', { name: 'Thêm Chùa Cầu vào lộ trình' }));
    await waitFor(() => expect(select).toHaveBeenCalledOnce());
    expect(select.mock.calls[0]![2]).toContain('Chùa Cầu');
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('switches from the trip anchor to nationwide and keeps pagination scoped to that term', async () => {
    const { user, input, search, repositories, trip, model } = await fixture();
    const sample = (await repositories.plan.searchPlaces(trip.id, { q: 'Chùa Cầu' }))[0]!;
    const meta = { status: 'SUCCESS' as const, stale: false, warnings: [], bbox_truncated: false };
    search
      .mockResolvedValueOnce({ items: [sample], meta: { ...meta, area: 'AROUND' } })
      .mockResolvedValueOnce({
        items: [sample],
        meta: { ...meta, area: 'NATIONWIDE', nextCursor: 'page2' },
      })
      .mockResolvedValueOnce({ items: [{ ...sample, id: 'next', name: 'Chùa khác' }], meta });
    await user.type(input, 'chua{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Tìm trên toàn quốc' }));
    await user.click(await screen.findByRole('button', { name: 'Xem thêm' }));
    await screen.findByRole('option', { name: /Thêm Chùa khác/ });
    expect(search.mock.calls.map(([, params]) => params)).toEqual([
      { q: 'chua', near: model.at(-1)!.coordinate },
      { q: 'chua', nationwide: true },
      { q: 'chua', nationwide: true, cursor: 'page2' },
    ]);
    await user.clear(input);
    await user.type(input, 'Ngũ Hành Sơn{Enter}');
    await screen.findByRole('option', { name: /Ngũ Hành Sơn/ });
    expect(search.mock.calls[3]![1]).toEqual({ q: 'Ngũ Hành Sơn', near: model.at(-1)!.coordinate });
  });

  it('re-queries near the new stop and refuses an older answer or a stale provider response', async () => {
    const { search, select, view, model, app, trip, user, input, repositories } = await fixture();
    const item = (await repositories.plan.searchPlaces(trip.id, { q: 'Chùa Cầu' }))[0]!;
    let release!: (result: PlacePage) => void;
    const slow = new Promise<PlacePage>((resolve) => {
      release = resolve;
    });
    const page: PlacePage = {
      items: [item],
      meta: { status: 'SUCCESS', warnings: [], stale: false, bbox_truncated: false },
    };
    search
      .mockImplementationOnce(() => slow)
      .mockResolvedValueOnce({ ...page, meta: { ...page.meta, stale: true } });
    await user.type(input, 'chua{Enter}');
    await waitFor(() => expect(search).toHaveBeenCalledOnce());
    view.rerender(app([...model].reverse()));
    const option = await screen.findByRole('option', { name: 'Thêm Chùa Cầu vào lộ trình' });
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[0]![1].near).not.toEqual(search.mock.calls[1]![1].near);
    expect(search.mock.calls[0]![2]?.aborted).toBe(true);
    await act(async () => {
      release(page);
    });
    expect(option).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(option);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(select).not.toHaveBeenCalled();
  });

  it('disables only the exact provider and ID, not all branches with the same name', async () => {
    const { search, select, user, input, repositories, trip } = await fixture();
    const place = (await repositories.plan.searchPlaces(trip.id, { q: 'Chợ Hàn' }))[0]!;
    const branch = {
      ...place,
      id: 'second-branch',
      address: 'Another address',
      selection_token: 'token-2',
    };
    search.mockResolvedValueOnce({
      items: [place, branch],
      meta: { status: 'SUCCESS', warnings: [], stale: false, bbox_truncated: false },
    });
    await user.type(input, 'cho han{Enter}');
    expect(await screen.findByRole('option', { name: 'Chợ Hàn · Đã có' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    const free = screen.getByRole('option', { name: 'Thêm Chợ Hàn vào lộ trình' });
    expect(free).toHaveAccessibleDescription(expect.stringContaining('Another address'));
    await user.click(free);
    await waitFor(() => expect(select).toHaveBeenCalledOnce());
    expect(select.mock.calls[0]![2]).toBe('token-2');
  });
});
