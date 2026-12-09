import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { DresscodeWorkspace } from './dresscode-workspace';
import type { DresscodeRepository, Proposal, Workflow } from './dresscode-types';

function state(extra: Partial<Proposal> = {}, owner = true): Workflow {
  return {
    schema_version: 2,
    trip_id: MOCK_TRIPS[0]!.id,
    plan_version: 1,
    export_revision: 1,
    permissions: { can_edit: true, can_confirm: owner, can_vote: true },
    activities: [],
    decisions: [],
    effective_by_activity: {},
    legacy: [],
    proposals: [
      {
        id: 'p',
        title: 'Đại Nội',
        scope_type: 'TRIP',
        scope_key: 'TRIP',
        selection_mode: 'ALL',
        activity_ids: [],
        required_attributes: ['COLOR', 'GARMENT'],
        version: 1,
        status: 'VOTING',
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
                value: { mode: 'REQUIRED', name: 'Áo dài', accepted_variants: ['Cách tân'] },
              },
            ],
          },
        ],
        rounds: [
          {
            id: 'poll',
            status: 'OPEN',
            attributes: ['COLOR', 'GARMENT'],
            closes_at: new Date(Date.now() + 60_000).toISOString(),
            eligible_voter_count: 2,
            completed_member_count: 2,
            eligible: true,
            my_answers: {},
            tally: {
              COLOR: { counts: { purple: 2 }, total_votes: 2, winning_option_ids: ['purple'] },
              GARMENT: { counts: { aodai: 2 }, total_votes: 2, winning_option_ids: ['aodai'] },
            },
          },
        ],
        ready_results: {},
        ...extra,
      },
    ],
  };
}

function setup(value: Workflow) {
  const repository: DresscodeRepository = {
    get: vi.fn(async () => value),
    preview: vi.fn(async () => ({
      affected_activity_ids: [],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 1,
    })),
    execute: vi.fn(async () => ({ plan_version: 2 })),
  };
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <DresscodeWorkspace
        repository={repository}
        trip={MOCK_TRIPS[0]!}
        fallback={<p>Legacy rules</p>}
      />
    </QueryClientProvider>,
  );
  return { repository, user: userEvent.setup() };
}

describe('dress code workspace', () => {
  it('leaves a 100% poll open and only the owner explicitly confirms both winners', async () => {
    const { user, repository } = setup(state({ can_confirm: true }));
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = await screen.findByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).getByText(/bình chọn vẫn mở/)).toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
    await user.click(within(detail).getByRole('button', { name: 'Chốt kết quả' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        MOCK_TRIPS[0]!.id,
        1,
        {
          kind: 'decide',
          proposal_id: 'p',
          direct: false,
          expected_scope_version: 0,
          selections: { COLOR: 'purple', GARMENT: 'aodai' },
        },
        expect.any(String),
      ),
    );
  });

  it('does not expose an owner confirmation action to an editor', async () => {
    const { user } = setup(state({}, false));
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = await screen.findByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).queryByRole('button', { name: 'Chốt kết quả' })).not.toBeInTheDocument();
    expect(within(detail).getByText('Chờ chủ chuyến xác nhận.')).toBeInTheDocument();
  });

  it('honours a server confirmation guard even when the live poll has reached 100%', async () => {
    const { user, repository } = setup(
      state({ can_confirm: false, cannot_confirm_reason: 'BASE_DECISION_CHANGED' }),
    );
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    expect(screen.getByRole('button', { name: 'Chốt kết quả' })).toBeDisabled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('uses the API attribute list to block direct confirmation of a protected draft', async () => {
    const { user, repository } = setup(
      state({
        status: 'DRAFT',
        rounds: [],
        can_confirm: true,
        requires_revote_attributes: ['GARMENT'],
      }),
    );
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    for (const option of screen.getAllByRole('radio')) await user.click(option);
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeDisabled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it.each([
    ['AUTO', null, 'EVENING', 'EVENING'],
    ['MANUAL', 'EVENING', '', null],
  ] as const)(
    'lets an editor change an activity from %s session assignment',
    async (source, manual, selected, expected) => {
      const current = state();
      current.activities = [
        {
          id: 'activity',
          title: 'Đại Nội buổi sáng',
          plan_date: '2026-12-20',
          local_hour: 9,
          session: manual ?? 'MORNING',
          manual_session: manual,
          session_source: source,
        },
      ];
      const { user, repository } = setup(current);
      await user.click(await screen.findByText('Sắp buổi cho hoạt động'));
      await user.selectOptions(
        screen.getByRole('combobox', { name: /Đại Nội buổi sáng/ }),
        selected,
      );
      await waitFor(() =>
        expect(repository.execute).toHaveBeenCalledWith(
          MOCK_TRIPS[0]!.id,
          1,
          { kind: 'set-session', activity_id: 'activity', session: expected },
          expect.any(String),
        ),
      );
    },
  );

  it('does not expose session assignment controls to a member without edit permission', async () => {
    const current = state({}, false);
    current.permissions.can_edit = false;
    current.activities = [
      {
        id: 'activity',
        title: 'Đại Nội buổi sáng',
        plan_date: '2026-12-20',
        local_hour: 9,
        session: 'MORNING',
        manual_session: null,
        session_source: 'AUTO',
      },
    ];
    setup(current);
    await screen.findByRole('button', { name: /^Đại Nội/ });
    expect(screen.queryByText('Sắp buổi cho hoạt động')).not.toBeInTheDocument();
  });

  it('labels unknown legacy provenance without presenting it as a direct owner decision', async () => {
    const current = state({ status: 'CONFIRMED', rounds: [] });
    current.decisions = [
      {
        id: 'decision',
        proposal_id: 'p',
        active: true,
        scope_key: 'TRIP',
        scope_version: 1,
        values: { GARMENT: { mode: 'FREE' } },
        origins: { GARMENT: 'LEGACY_UNKNOWN' },
      },
    ];
    const { user } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.click(screen.getByText('Nguồn quyết định'));
    expect(screen.getAllByText(/Nguồn cũ chưa được xác minh/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Chốt trực tiếp/)).not.toBeInTheDocument();
  });

  it('keeps the colour result pending and opens only the missing outfit question', async () => {
    const current = state();
    const proposal = current.proposals[0]!;
    proposal.status = 'CLOSED';
    proposal.ready_results.COLOR = {
      counts: { purple: 1 },
      total_votes: 1,
      winning_option_ids: ['purple'],
    };
    const round = proposal.rounds[0]!;
    round.status = 'CLOSED';
    round.tally.GARMENT = { counts: { aodai: 0 }, total_votes: 0, winning_option_ids: [] };
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = await screen.findByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).getByRole('button', { name: 'Chốt kết quả' })).toBeDisabled();
    expect(within(detail).getByText(/áp dụng cùng lúc/)).toBeInTheDocument();
    await user.click(within(detail).getByRole('button', { name: 'Bình chọn lại phần còn thiếu' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        MOCK_TRIPS[0]!.id,
        1,
        expect.objectContaining({ kind: 'open', proposal_id: 'p', attributes: ['GARMENT'] }),
        expect.any(String),
      ),
    );
  });

  it('accepts a member outfit description before the first vote and preserves the rule name', async () => {
    const current = state({}, false);
    current.permissions.can_edit = false;
    current.proposals[0]!.rounds[0]!.tally = {};
    current.proposals[0]!.rounds[0]!.completed_member_count = 0;
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.click(screen.getByRole('button', { name: 'Đề xuất trang phục bằng ảnh' }));
    const dialog = screen.getByRole('dialog', { name: 'Đề xuất trang phục bằng ảnh' });
    await user.type(within(dialog).getByLabelText('Tên kiểu trang phục'), 'Áo dài');
    await user.type(
      within(dialog).getByLabelText('Mô tả phương án (không bắt buộc)'),
      'Áo dài cách tân cũng phù hợp',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Gửi phương án' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        MOCK_TRIPS[0]!.id,
        1,
        expect.objectContaining({
          kind: 'add-option',
          description: 'Áo dài cách tân cũng phù hợp',
          value: { mode: 'RECOMMENDED', name: 'Áo dài', accepted_variants: [] },
        }),
        expect.any(String),
      ),
    );
  });

  it('keeps the content locked when the original voter leaves and the live tally becomes zero', async () => {
    const current = state({ content_locked: true });
    current.proposals[0]!.rounds[0]!.tally = {};
    current.proposals[0]!.rounds[0]!.completed_member_count = 0;
    const { user } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    expect(
      screen.queryByRole('button', { name: 'Đề xuất trang phục bằng ảnh' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('Nội dung đã có phiếu được giữ nguyên. Muốn đổi phải bình chọn lại.'),
    ).toBeInTheDocument();
  });

  it('allows closing a failed modal and retries the exact unknown command with its original key', async () => {
    const { user, repository } = setup(state());
    vi.mocked(repository.execute).mockRejectedValueOnce(new TypeError('Connection lost'));
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.click(screen.getByRole('button', { name: 'Chốt kết quả' }));
    const close = screen.getAllByRole('button', { name: 'Đóng' }).at(-1)!;
    await waitFor(() => expect(close).toBeEnabled());
    await user.click(close);
    await user.click(screen.getByRole('button', { name: 'Thử lại lệnh cũ' }));
    await waitFor(() => expect(repository.execute).toHaveBeenCalledTimes(2));
    expect(vi.mocked(repository.execute).mock.calls[1]).toEqual(
      vi.mocked(repository.execute).mock.calls[0],
    );
  });
});
