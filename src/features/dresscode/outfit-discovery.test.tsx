import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { OutfitDiscovery } from './outfit-discovery';
import { readOutfitDiscoveryIntent } from './outfit-discovery-model';
import { DresscodeEditor } from './dresscode-editor';
import { EffectiveDresscodeChip } from './activity-dresscode';
import type { DresscodeRepository, Workflow } from './dresscode-types';

function Destination() {
  const location = useLocation();
  const intent = readOutfitDiscoveryIntent(location.state);
  return (
    <p>
      {intent?.activity_id} · {intent?.outfit.id}
    </p>
  );
}

function setup(
  provisional = false,
  existing = false,
  configuration: {
    repository?: Partial<DresscodeRepository>;
    cachedContexts?: boolean;
  } = {},
) {
  const state: Workflow = {
    schema_version: 2,
    trip_id: 'trip',
    plan_version: 7,
    export_revision: 1,
    permissions: { can_edit: true, can_confirm: true, can_vote: true },
    activities: [
      {
        id: 'visit',
        title: 'Làng Pháp',
        plan_date: '2026-12-20',
        local_hour: 9,
        session: 'MORNING',
        manual_session: null,
        session_source: 'AUTO',
      },
    ],
    proposals: existing
      ? [
          {
            id: 'draft',
            title: 'Bản nháp',
            scope_type: 'ACTIVITY',
            target_id: 'visit',
            scope_key: 'ACTIVITY:visit',
            selection_mode: 'ALL',
            activity_ids: [],
            required_attributes: ['GARMENT'],
            version: 1,
            status: 'DRAFT',
            questions: [],
            rounds: [],
            ready_results: {},
          },
        ]
      : [],
    decisions: [],
    effective_by_activity: {},
    legacy: [],
  };
  const repository: DresscodeRepository = {
    get: vi.fn(async () => state),
    preview: vi.fn(async () => ({
      affected_activity_ids: [],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 7,
    })),
    execute: vi.fn(async () => ({ plan_version: 8 })),
    library: vi.fn<NonNullable<DresscodeRepository['library']>>(async () => ({
      outfits: [],
      assets: [],
      catalog: [
        {
          id: 'european_royalty',
          name: 'European Royalty',
          kind: 'special',
          reference_image: null,
        },
      ],
      discovery_outfits: [
        {
          id: 'european_royalty',
          name: 'European Royalty',
          kind: 'special',
          provisional,
          review_required: true,
          suggested_wear_duration_minutes: provisional ? null : 45,
        },
        { id: 'other-a', name: 'Mẫu A' },
        { id: 'other-b', name: 'Mẫu B' },
        { id: 'other-c', name: 'Mẫu C' },
        { id: 'other-d', name: 'Mẫu D', reference_image: null },
        { id: 'other-e', name: 'Mẫu E', reference_image: null },
        { id: 'other-f', name: 'Mẫu F', reference_image: null },
      ],
    })),
    ...configuration.repository,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (configuration.cachedContexts)
    client.setQueryData(
      [
        'dresscode-visit-context',
        'trip',
        JSON.stringify(['ACTIVITY', null, null, 'visit', 'ALL', []]),
        7,
      ],
      [
        {
          activity_id: 'visit',
          place_type_tags: ['mountain_trail'],
          planned_duration_hours: 99,
        },
      ],
    );
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/visit']}>
        <Routes>
          <Route
            path="/visit"
            element={<OutfitDiscovery state={state} activityId="visit" repository={repository} />}
          />
          <Route path="/app/trips/trip/dress-code" element={<Destination />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { repository, state, view, user: userEvent.setup() };
}

describe('per-visit concept discovery', () => {
  it('uses saved visit details and ignores stale supplemental context while keeping discovery selectable', async () => {
    const library = vi.fn<NonNullable<DresscodeRepository['library']>>(async () => ({
      outfits: [],
      assets: [],
      discovery_outfits: [
        {
          id: 'european_royalty',
          name: 'European Royalty',
          kind: 'special',
          provisional: true,
        },
      ],
      missing_context: [
        {
          activity_id: 'visit',
          fields: ['place_type_tags', 'plan_date', 'planned_duration_hours', 'visit_time_band'],
        },
      ],
    }));
    const { user, repository } = setup(true, false, {
      repository: { library },
      cachedContexts: true,
    });
    expect(await screen.findByRole('button', { name: 'Quý tộc châu Âu' })).toBeVisible();
    expect(screen.queryByText(/Bổ sung thông tin/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Loại địa điểm/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Thời gian ghé/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Buổi ghé/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cập nhật gợi ý' })).not.toBeInTheDocument();
    expect(library).toHaveBeenCalledWith(
      'trip',
      { scope_type: 'ACTIVITY', target_id: 'visit', selection_mode: 'ALL', activity_ids: [] },
      expect.any(AbortSignal),
      7,
    );
    expect(library.mock.calls.every((call) => call.length === 4)).toBe(true);
    expect(repository.execute).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Quý tộc châu Âu' }));
    expect(screen.getByText('visit · european_royalty')).toBeVisible();
  });

  it('keeps the unavailable discovery state without requesting users to reenter visit details', async () => {
    const library = vi.fn<NonNullable<DresscodeRepository['library']>>(async () => ({
      outfits: [],
      assets: [],
      discovery_outfits: [],
      reason: 'NEED_CONTEXT',
      missing_context: [{ activity_id: 'visit', fields: ['place_type_tags'] }],
    }));
    setup(false, false, { repository: { library } });
    expect(
      await screen.findByText('Chưa có concept đặc biệt phù hợp với thông tin lượt ghé hiện tại.'),
    ).toBeVisible();
    expect(screen.queryByText(/Bổ sung thông tin/)).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cập nhật gợi ý' })).not.toBeInTheDocument();
    expect(library.mock.calls.every((call) => call.length === 4)).toBe(true);
  });

  it('opens discovery for a visit that has no existing dresscode or poll', async () => {
    const { state, view, user } = setup();
    view.unmount();
    const onOpen = vi.fn();
    render(<EffectiveDresscodeChip state={state} activityId="visit" onOpen={onOpen} />);
    await user.click(screen.getByRole('button', { name: 'Khám phá trang phục: Làng Pháp' }));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('limits discovery to three special concepts and opens a form for the chosen occurrence', async () => {
    const { repository, user } = setup();
    expect(await screen.findByRole('button', { name: 'Quý tộc châu Âu' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mẫu A' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Mẫu B' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Mẫu C' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mẫu F' })).not.toBeInTheDocument();
    expect(
      screen.getByText('Tham khảo 45 phút; bạn tự chọn lúc mặc trong lượt ghé.'),
    ).toBeVisible();
    expect(repository.library).toHaveBeenCalledWith(
      'trip',
      { scope_type: 'ACTIVITY', target_id: 'visit', selection_mode: 'ALL', activity_ids: [] },
      expect.any(AbortSignal),
      7,
    );
    await user.click(screen.getAllByRole('link', { name: 'Tạo trang phục riêng' })[0]!);
    expect(screen.getByText('visit · european_royalty')).toBeVisible();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('preserves unknown wear duration and gives an existing scope a view action', async () => {
    setup(true, true);
    expect(await screen.findByText('Chưa đủ dữ liệu để đề xuất thời lượng mặc.')).toBeVisible();
    expect(screen.queryByText(/Tham khảo 45 phút/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Tạo trang phục riêng' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Xem trang phục' })).toHaveLength(3);
  });

  it('rejects invalid navigation state rather than guessing an occurrence or catalog choice', () => {
    for (const value of [
      null,
      {},
      { dresscodeDiscovery: {} },
      { dresscodeDiscovery: { activity_id: 'visit', outfit: {} } },
    ])
      expect(readOutfitDiscoveryIntent(value)).toBeUndefined();
  });

  it('prefills the editor with the exact occurrence, catalog ID and advisory duration', async () => {
    const { repository, state, view, user } = setup();
    view.unmount();
    const onSave = vi.fn(async () => undefined);
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <DresscodeEditor
          state={state}
          repository={repository}
          initialFinish="poll"
          initialScope={{
            scope_type: 'ACTIVITY',
            target_id: 'visit',
            selection_mode: 'ALL',
            activity_ids: [],
          }}
          initialOutfit={{
            id: 'european_royalty',
            name: 'European Royalty',
            kind: 'special',
            suggested_wear_duration_minutes: 45,
          }}
          dates={['2026-12-20']}
          busy={false}
          onSave={onSave}
          onClose={() => undefined}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/Theo địa điểm · Làng Pháp/)).toBeVisible();
    const selectedOutfit = await screen.findByRole('button', { name: 'Quý tộc châu Âu' });
    expect(selectedOutfit).toBeVisible();
    expect(selectedOutfit).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByLabelText('Tên concept / kiểu dáng')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Ghi chú chung (không bắt buộc)')).toHaveValue(
      'Concept mặc một phần tại lượt ghé; tham khảo 45 phút, tự chọn lúc mặc.',
    );
    await user.type(screen.getByLabelText('Tên trang phục'), 'Concept tại Làng Pháp');
    await user.click(
      within(screen.getByRole('group', { name: 'Màu được gợi ý' })).getByRole('button', {
        name: 'Tự do',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        scope_type: 'ACTIVITY',
        target_id: 'visit',
        questions: [
          {
            attribute: 'COLOR',
            options: [expect.objectContaining({ value: { mode: 'FREE' } })],
          },
          {
            attribute: 'GARMENT',
            options: [
              expect.objectContaining({
                outfit_id: 'european_royalty',
                value: { mode: 'REQUIRED', name: 'European Royalty' },
              }),
            ],
          },
        ],
      }),
      'draft',
      24,
    );
  });
});
