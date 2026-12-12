import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tripDates } from '@/features/plan/itinerary-model';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { DresscodeSuggestionFlow } from './dresscode-suggestion-flow';
import { loadDresscodeSuggestions } from './dresscode-suggestion-model';
import type { DresscodeRepository, Workflow } from './dresscode-types';

vi.mock('./dresscode-suggestion-model', () => ({
  loadDresscodeSuggestions: vi.fn(),
}));

const trip = MOCK_TRIPS[0]!;
const firstDate = tripDates(trip)[0]!;
const looks = [
  ['linen', 'Linen Casual', 'Be cát', '#D4B68C', 0.91],
  ['coastal', 'Coastal Chic', 'Xanh biển', '#6CB4EE', 0.87],
  ['vintage', 'Retro Vintage', 'Nâu đất', '#987251', 0.81],
].map(([id, name, colorName, hex, score]) => ({
  outfit: {
    id: String(id),
    name: String(name),
    score: Number(score),
    reason: 'Phù hợp với lịch trình đã chọn.',
    reference_image: {
      url: `https://images.example.test/${id}.jpg`,
      source_url: `https://example.test/${id}`,
      attribution: 'Ảnh tham khảo',
      usage_status: 'REFERENCE_ONLY' as const,
    },
  },
  color: { name_vi: String(colorName), hex: String(hex) },
}));

function workflow(): Workflow {
  return {
    schema_version: 2,
    trip_id: trip.id,
    plan_version: 7,
    export_revision: 8,
    permissions: { can_edit: true, can_confirm: true, can_vote: true },
    activities: [
      {
        id: 'first-visit',
        title: 'Dạo phố cổ',
        plan_date: firstDate,
        local_hour: 9,
        session: 'MORNING',
        manual_session: null,
        session_source: 'AUTO',
      },
    ],
    proposals: [],
    decisions: [],
    effective_by_activity: {},
    legacy: [],
  };
}

function setup(state = workflow()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const repository: DresscodeRepository = {
    get: vi.fn(async () => state),
    execute: vi.fn(async () => ({ plan_version: 8 })),
    preview: vi.fn(async () => ({
      affected_activity_ids: [],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: state.plan_version,
    })),
  };
  const props = {
    state,
    trip,
    repository,
    disabled: false,
    canDismiss: true,
    onChoose: vi.fn(),
    onClose: vi.fn(),
  };
  const content = (nextState = state) => (
    <QueryClientProvider client={client}>
      <DresscodeSuggestionFlow {...props} state={nextState} />
    </QueryClientProvider>
  );
  const view = render(content());
  return {
    ...props,
    user: userEvent.setup(),
    rerenderState: (nextState: Workflow) => view.rerender(content(nextState)),
  };
}

beforeEach(() => {
  vi.mocked(loadDresscodeSuggestions).mockReset();
});

describe('suggestion-first dresscode creation', () => {
  it('asks for the scope before fetching and defers the creation mode until a suggestion is chosen', () => {
    const { repository } = setup();
    expect(screen.getByRole('dialog', { name: 'Tạo trang phục' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Trang phục áp dụng khi nào?' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Cả chuyến' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Xem gợi ý' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo bình chọn' })).not.toBeInTheDocument();
    expect(loadDresscodeSuggestions).not.toHaveBeenCalled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('requests the chosen scope and shows three style and colour pairs before continuing', async () => {
    vi.mocked(loadDresscodeSuggestions).mockResolvedValue({ looks });
    const { user, repository, onChoose } = setup();
    await user.click(screen.getByRole('button', { name: 'Cả buổi' }));
    await user.click(screen.getByRole('button', { name: 'Buổi chiều' }));
    expect(loadDresscodeSuggestions).not.toHaveBeenCalled();
    screen.getByRole('button', { name: 'Xem gợi ý' }).focus();
    await user.keyboard('{Enter}');
    const first = await screen.findByRole('button', { name: 'Chọn Vải lanh thoải mái' });
    expect(screen.getByRole('heading', { name: 'Phong cách gợi ý' })).toHaveFocus();
    expect(loadDresscodeSuggestions).toHaveBeenCalledExactlyOnceWith(
      repository,
      trip.id,
      {
        scope_type: 'SESSION',
        selection_mode: 'ALL',
        activity_ids: [],
        plan_date: firstDate,
        session: 'AFTERNOON',
      },
      7,
      expect.any(AbortSignal),
    );
    expect(screen.getAllByRole('button', { name: /^Chọn / })).toHaveLength(3);
    expect(screen.queryByText('91/100')).not.toBeInTheDocument();
    expect(screen.queryByText('87/100')).not.toBeInTheDocument();
    expect(screen.queryByText('81/100')).not.toBeInTheDocument();
    expect(screen.getByText('Be cát')).toBeVisible();
    expect(screen.getByText('Xanh biển')).toBeVisible();
    expect(screen.getAllByAltText('')[0]).toHaveClass('object-cover');
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    await user.click(first);
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(onChoose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(onChoose).toHaveBeenCalledExactlyOnceWith({
      scope: {
        scope_type: 'SESSION',
        selection_mode: 'ALL',
        activity_ids: [],
        plan_date: firstDate,
        session: 'AFTERNOON',
      },
      outfit: looks[0]!.outfit,
      color: looks[0]!.color,
    });
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('hands a non-owner selected suggestion to the shared creation chooser without deciding a mode', async () => {
    vi.mocked(loadDresscodeSuggestions).mockResolvedValue({ looks });
    const state = workflow();
    state.permissions.can_confirm = false;
    const { user, onChoose } = setup(state);
    expect(screen.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cả chuyến' }));
    await user.click(screen.getByRole('button', { name: 'Xem gợi ý' }));
    await user.click(await screen.findByRole('button', { name: 'Chọn Vải lanh thoải mái' }));
    expect(screen.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo bình chọn' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(onChoose).toHaveBeenCalledWith({
      scope: { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
      outfit: looks[0]!.outfit,
      color: looks[0]!.color,
    });
  });

  it('discards the previous choice when changing scope and only queries again on request', async () => {
    vi.mocked(loadDresscodeSuggestions).mockResolvedValue({ looks });
    const { user, repository } = setup();
    await user.click(screen.getByRole('button', { name: 'Cả chuyến' }));
    await user.click(screen.getByRole('button', { name: 'Xem gợi ý' }));
    await user.click(await screen.findByRole('button', { name: 'Chọn Vải lanh thoải mái' }));
    screen.getByRole('button', { name: 'Đổi phạm vi' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'Trang phục áp dụng khi nào?' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: /^Chọn Vải lanh/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Theo địa điểm' }));
    expect(screen.getByRole('button', { name: 'Xem gợi ý' })).toBeDisabled();
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Chọn địa điểm trong lịch trình' }),
      'first-visit',
    );
    expect(loadDresscodeSuggestions).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Xem gợi ý' }));
    await screen.findByRole('button', { name: 'Chọn Vải lanh thoải mái' });
    expect(loadDresscodeSuggestions).toHaveBeenLastCalledWith(
      repository,
      trip.id,
      {
        scope_type: 'ACTIVITY',
        target_id: 'first-visit',
        selection_mode: 'ALL',
        activity_ids: [],
      },
      7,
      expect.any(AbortSignal),
    );
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
  });

  it('requires a fresh selection after the plan changes and the suggestions refetch', async () => {
    let resolveNew!: (value: { looks: typeof looks }) => void;
    const refreshed = new Promise<{ looks: typeof looks }>((resolve) => {
      resolveNew = resolve;
    });
    vi.mocked(loadDresscodeSuggestions)
      .mockResolvedValueOnce({ looks })
      .mockReturnValueOnce(refreshed);
    const { user, state, rerenderState, onChoose } = setup();
    await user.click(screen.getByRole('button', { name: 'Cả chuyến' }));
    await user.click(screen.getByRole('button', { name: 'Xem gợi ý' }));
    await user.click(await screen.findByRole('button', { name: 'Chọn Vải lanh thoải mái' }));
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeEnabled();
    rerenderState({ ...state, plan_version: 8 });
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    await waitFor(() => expect(loadDresscodeSuggestions).toHaveBeenCalledTimes(2));
    resolveNew({ looks });
    const first = await screen.findByRole('button', { name: 'Chọn Vải lanh thoải mái' });
    expect(first).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('shows an empty result without continuing to a creation mode and allows changing scope', async () => {
    vi.mocked(loadDresscodeSuggestions).mockResolvedValue({
      looks: [],
      reason: 'NO_SUITABLE_COLOR',
    });
    const { user, onChoose } = setup();
    await user.click(screen.getByRole('button', { name: 'Cả chuyến' }));
    await user.click(screen.getByRole('button', { name: 'Xem gợi ý' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Chưa có đủ phong cách và màu phù hợp',
    );
    expect(screen.queryByText('NO_SUITABLE_COLOR')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Chọn / })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Tạo bình chọn' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Đổi phạm vi' }));
    expect(screen.getByRole('heading', { name: 'Trang phục áp dụng khi nào?' })).toBeVisible();
    expect(onChoose).not.toHaveBeenCalled();
  });
});
