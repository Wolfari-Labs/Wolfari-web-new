import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { DresscodeEditor } from './dresscode-editor';
import type { Decision, DresscodeRepository, Proposal, Workflow } from './dresscode-types';

function setup(withBase = false) {
  const initial: Proposal = {
    id: 'proposal',
    title: 'Đại Nội',
    instruction: null,
    scope_type: 'TRIP',
    scope_key: 'TRIP',
    selection_mode: 'ALL',
    activity_ids: [],
    required_attributes: ['COLOR', 'GARMENT'],
    status: withBase ? 'CONFIRMED' : 'DRAFT',
    version: 1,
    questions: [
      {
        attribute: 'COLOR',
        options: [
          {
            id: 'purple',
            label: 'Tím',
            value: { mode: 'FIXED', primary_color: { name_vi: 'Tím', hex: '#6F4BA3' } },
          },
        ],
      },
      {
        attribute: 'GARMENT',
        options: [
          {
            id: 'aodai',
            label: 'Áo dài',
            value: { mode: 'RECOMMENDED', name: 'Áo dài', accepted_variants: [] },
          },
        ],
      },
    ],
    rounds: [],
    ready_results: {},
  };
  const base: Decision = {
    id: 'decision',
    proposal_id: initial.id,
    scope_key: 'TRIP',
    scope_version: 1,
    active: true,
    values: {
      COLOR: initial.questions[0]!.options[0]!.value,
      GARMENT: initial.questions[1]!.options[0]!.value,
    },
    origins: { COLOR: 'DIRECT', GARMENT: 'DIRECT' },
  };
  const state: Workflow = {
    schema_version: 2,
    trip_id: 'trip',
    plan_version: 7,
    export_revision: 1,
    permissions: { can_edit: true, can_confirm: true, can_vote: true },
    proposals: [initial],
    decisions: withBase ? [base] : [],
    effective_by_activity: {},
    legacy: [],
    activities: [
      {
        id: 'activity',
        title: 'Thăm Đại Nội',
        plan_date: '2026-12-20',
        local_hour: 9,
        session: 'MORNING',
        manual_session: null,
        session_source: 'AUTO',
      },
    ],
  };
  const repository: DresscodeRepository = {
    get: vi.fn(async () => state),
    execute: vi.fn(async () => ({ plan_version: 8 })),
    preview: vi.fn(async () => ({
      affected_activity_ids: ['activity'],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 7,
    })),
  };
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DresscodeEditor
        state={state}
        repository={repository}
        initial={initial}
        base={withBase ? base : undefined}
        busy={false}
        dates={['2026-12-20']}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return { repository, user: userEvent.setup() };
}

describe('dresscode replacement scope guidance', () => {
  it('requires every copied attribute when changing covered activities and clears IDs when returning to all', async () => {
    const { user, repository } = setup(true);
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Chỉ những hoạt động được chọn' }));
    await user.click(screen.getByRole('checkbox', { name: 'Thăm Đại Nội' }));
    expect(screen.getByText(/Khi đổi nhóm hoạt động áp dụng.*Màu/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xem trước quy ước' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Chỉ những hoạt động được chọn' }));
    await user.click(screen.getByRole('button', { name: 'Xem trước quy ước' }));
    await waitFor(() =>
      expect(repository.preview).toHaveBeenCalledWith(
        'trip',
        expect.objectContaining({ selection_mode: 'ALL', activity_ids: [] }),
        7,
      ),
    );
    expect(screen.queryByText(/Khi đổi nhóm hoạt động áp dụng/)).not.toBeInTheDocument();
  });

  it('explains the server conflict with the missing attributes instead of a generic retry message', async () => {
    const { user, repository } = setup();
    vi.mocked(repository.preview).mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'STATE_CONFLICT',
        details: { reason: 'SCOPE_CHANGE_REQUIRES_ATTRIBUTES', missing_attributes: ['GARMENT'] },
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Xem trước quy ước' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'hãy đưa các nội dung sau vào đề xuất: Trang phục',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Hoặc giữ nguyên nhóm hoạt động');
  });
});
