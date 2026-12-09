import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { tripDates } from '@/features/plan/itinerary-model';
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

function setup(value: Workflow, overrides: Partial<DresscodeRepository> = {}) {
  const repository: DresscodeRepository = {
    get: vi.fn(async () => value),
    preview: vi.fn(async () => ({
      affected_activity_ids: [],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 1,
    })),
    execute: vi.fn(async () => ({ plan_version: 2 })),
    recommendations: vi.fn(async () => ({
      colors: [
        {
          id: 'white',
          name_vi: 'Trắng',
          hex: '#FFFFFF',
          context_label: 'Gợi ý theo phạm vi',
          source: 'MOCK' as const,
        },
        {
          id: 'purple',
          name_vi: 'Tím',
          hex: '#6F4BA3',
          context_label: 'Gợi ý theo phạm vi',
          source: 'MOCK' as const,
        },
        {
          id: 'navy',
          name_vi: 'Xanh navy',
          hex: '#203864',
          context_label: 'Gợi ý theo phạm vi',
          source: 'MOCK' as const,
        },
      ],
    })),
    ...overrides,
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
  it('shows separate direct and poll actions to the owner', async () => {
    setup(state());
    expect(await screen.findByRole('button', { name: 'Thêm trực tiếp' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeVisible();
  });

  it('shows saved dress codes in the same list without an extra active-rules section', async () => {
    const current = state();
    current.proposals = [];
    const description = 'Tím #6F4BA3 và trắng #FFFFFF\nÁo nhóm, chuẩn bị trước chuyến đi.';
    current.legacy = [
      { id: 'saved-look', label: 'Áo nhóm cả chuyến', description, scope_type: 'TRIP' },
    ];
    const { user, repository } = setup(current);
    const list = await screen.findByRole('list', { name: 'Trang phục' });
    expect(within(list).getByRole('button', { name: /^Áo nhóm cả chuyến/ })).toBeVisible();
    expect(within(list).getByText('Đang áp dụng')).toBeVisible();
    expect(screen.queryByText('Chưa có Dresscode')).not.toBeInTheDocument();
    expect(screen.queryByText('Legacy rules')).not.toBeInTheDocument();
    expect(screen.queryByText('Quy ước đang áp dụng')).not.toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: /^Áo nhóm cả chuyến/ }));
    const detail = screen.getByRole('dialog', { name: 'Áo nhóm cả chuyến' });
    expect(within(detail).getByText(/Tím #6F4BA3 và trắng #FFFFFF/).textContent).toBe(description);
    expect(within(detail).getByText('Dresscode đã lưu này hiện chỉ có thể xem.')).toBeVisible();
    expect(within(detail).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
    await user.click(within(detail).getAllByRole('button', { name: 'Đóng' }).at(-1)!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('filters saved and new dress codes together by status', async () => {
    const current = state();
    current.legacy = [{ id: 'saved', label: 'Áo nhóm đã lưu', scope_type: 'TRIP' }];
    const { user } = setup(current);
    const list = await screen.findByRole('list', { name: 'Trang phục' });
    expect(within(list).getByRole('button', { name: /^Đại Nội/ })).toBeVisible();
    expect(within(list).getByRole('button', { name: /^Áo nhóm đã lưu/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Đang bình chọn' }));
    expect(screen.queryByRole('button', { name: /^Áo nhóm đã lưu/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Đại Nội/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Đã chốt' }));
    expect(screen.getByRole('button', { name: /^Áo nhóm đã lưu/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Đại Nội/ })).not.toBeInTheDocument();
  });

  it('uses the same scope, date and search filters for saved activity dress codes', async () => {
    const current = state();
    const dates = tripDates(MOCK_TRIPS[0]!);
    current.activities = [
      {
        id: 'second-visit',
        title: 'Lần ghé buổi tối',
        plan_date: dates[0]!,
        local_hour: 19,
        session: 'EVENING',
        manual_session: null,
        session_source: 'AUTO',
      },
    ];
    current.legacy = [
      {
        id: 'saved',
        label: 'Áo nhóm đã lưu',
        scope_type: 'ACTIVITY',
        activity_id: 'second-visit',
        description: 'Quần tối màu',
        public_description: 'Mang giày thoải mái',
      },
      { id: 'other', label: 'Áo sơ mi cả chuyến', scope_type: 'TRIP' },
    ];
    const { user } = setup(current);
    await screen.findByRole('button', { name: /^Áo nhóm đã lưu/ });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Phạm vi' }), 'ACTIVITY');
    expect(screen.queryByRole('button', { name: /^Áo sơ mi cả chuyến/ })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Trang phục' })).getByText('Lần ghé buổi tối'),
    ).toBeVisible();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ngày' }), dates[0]!);
    expect(screen.getByRole('button', { name: /^Áo nhóm đã lưu/ })).toBeVisible();
    await user.type(screen.getByRole('searchbox'), 'giày thoải mái');
    expect(screen.getByRole('button', { name: /^Áo nhóm đã lưu/ })).toBeVisible();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ngày' }), dates[1]!);
    expect(screen.queryByRole('button', { name: /^Áo nhóm đã lưu/ })).not.toBeInTheDocument();
  });

  it('saves a direct choice in one action then confirms the server-assigned option without opening a poll', async () => {
    let current = state();
    current.proposals = [];
    current.decisions = [
      {
        id: 'historical-decision',
        proposal_id: 'old-proposal',
        scope_key: 'TRIP',
        scope_version: 4,
        active: false,
        values: { COLOR: { mode: 'FREE' } },
        origins: { COLOR: 'DIRECT' },
      },
    ];
    const get = vi.fn(async () => current);
    const execute = vi.fn<DresscodeRepository['execute']>(async (_tripId, version, command) => {
      if (command.kind === 'save') {
        expect(version).toBe(1);
        current = {
          ...current,
          plan_version: 7,
          proposals: [
            {
              ...state({ status: 'DRAFT', rounds: [] }).proposals[0]!,
              ...command.input,
              id: 'server-proposal',
              scope_key: 'TRIP',
              questions: command.input.questions.map((question) => ({
                ...question,
                options: question.options.map((option) => ({
                  ...option,
                  id: 'server-color-option',
                })),
              })),
            },
          ],
        };
        return { plan_version: 7, proposal_id: 'server-proposal' };
      }
      if (command.kind === 'decide') {
        current = {
          ...current,
          plan_version: 8,
          proposals: current.proposals.map((proposal) => ({ ...proposal, status: 'CONFIRMED' })),
        };
        return { plan_version: 8, proposal_id: 'server-proposal' };
      }
      throw Error(`Unexpected direct-creation command: ${command.kind}`);
    });
    const { user, repository } = setup(current, { get, execute });
    await user.click(await screen.findByRole('button', { name: 'Thêm trực tiếp' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm trực tiếp' });
    await user.type(within(dialog).getByLabelText('Tên Dresscode'), 'Màu áo nhóm');
    await user.click(within(dialog).getByRole('button', { name: 'Gợi ý màu' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Trắng #FFFFFF' }));
    const confirm = within(dialog).getByRole('button', { name: 'Lưu ngay' });
    expect(confirm).toBeEnabled();
    expect(execute).not.toHaveBeenCalled();
    expect(
      within(dialog).queryByRole('button', { name: 'Xem trước quy ước' }),
    ).not.toBeInTheDocument();
    await user.click(confirm);
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(2));
    expect(repository.preview).toHaveBeenCalledWith(
      MOCK_TRIPS[0]!.id,
      expect.objectContaining({
        title: 'Màu áo nhóm',
        questions: [
          {
            attribute: 'COLOR',
            options: [
              {
                label: 'Trắng',
                value: { mode: 'FIXED', primary_color: { name_vi: 'Trắng', hex: '#FFFFFF' } },
              },
            ],
          },
        ],
      }),
      1,
    );
    expect(execute.mock.calls.map((call) => call[2].kind)).toEqual(['save', 'decide']);
    expect(execute).toHaveBeenNthCalledWith(
      2,
      MOCK_TRIPS[0]!.id,
      7,
      {
        kind: 'decide',
        proposal_id: 'server-proposal',
        direct: true,
        selections: { COLOR: 'server-color-option' },
        expected_scope_version: 4,
      },
      expect.any(String),
    );
    const saveOrder = execute.mock.invocationCallOrder[0]!;
    const decideOrder = execute.mock.invocationCallOrder[1]!;
    expect(vi.mocked(repository.preview).mock.invocationCallOrder[0]).toBeLessThan(saveOrder);
    expect(
      get.mock.invocationCallOrder.some((order) => order > saveOrder && order < decideOrder),
    ).toBe(true);
  });

  it('shows suggested swatches only after opening colour suggestions in a poll', async () => {
    const current = state();
    current.proposals = [];
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: 'Tạo bình chọn' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo bình chọn' });
    const mode = within(dialog).getByRole('group', { name: 'Cách tạo Dresscode' });
    expect(within(mode).getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).queryByRole('button', { name: 'Trắng #FFFFFF' })).not.toBeInTheDocument();
    expect(repository.recommendations).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Gợi ý màu' }));
    const white = await within(dialog).findByRole('button', { name: 'Trắng #FFFFFF' });
    const purple = within(dialog).getByRole('button', { name: 'Tím #6F4BA3' });
    expect(white).toBeVisible();
    expect(purple).toBeVisible();
    expect(white).toHaveAttribute('aria-pressed', 'false');
    await user.click(white);
    await user.click(purple);
    expect(white).toHaveAttribute('aria-pressed', 'true');
    expect(purple).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getAllByRole('button', { name: /^Bỏ phương án Màu/ })).toHaveLength(2);
    expect(within(dialog).queryByRole('img')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('offers a poll but no direct creation action to a non-owner editor', async () => {
    const { user } = setup(state({}, false));
    await screen.findByRole('button', { name: 'Tạo bình chọn' });
    expect(screen.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo bình chọn' });
    expect(
      within(dialog).queryByRole('button', { name: 'Thêm trực tiếp' }),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
  });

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

  it('requires both selections and submits colour and outfit in one vote command', async () => {
    const current = state({}, false);
    current.proposals[0]!.rounds[0]!.completed_member_count = 0;
    current.proposals[0]!.rounds[0]!.tally = {};
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    const submit = within(detail).getByRole('button', { name: 'Lưu phiếu' });
    expect(submit).toBeDisabled();
    await user.click(within(detail).getByRole('radio', { name: /Tím/ }));
    expect(submit).toBeDisabled();
    expect(repository.execute).not.toHaveBeenCalled();
    const outfit = within(detail).getByRole('radio', { name: /Áo dài.*Bắt buộc/ });
    await user.click(outfit);
    expect(outfit).toHaveAttribute('aria-checked', 'true');
    expect(within(outfit).getByText('Đã chọn')).toBeInTheDocument();
    expect(submit).toBeEnabled();
    await user.click(outfit);
    expect(outfit).toHaveAttribute('aria-checked', 'false');
    expect(submit).toBeDisabled();
    await user.click(outfit);
    await user.click(submit);
    await waitFor(() => expect(repository.execute).toHaveBeenCalledTimes(1));
    expect(repository.execute).toHaveBeenCalledWith(
      current.trip_id,
      1,
      {
        kind: 'vote',
        poll_id: 'poll',
        answers: [
          { attribute: 'COLOR', option_id: 'purple' },
          { attribute: 'GARMENT', option_id: 'aodai' },
        ],
      },
      expect.any(String),
    );
  });

  it('keeps the existing colour when changing the outfit to free choice', async () => {
    const current = state({}, false);
    current.proposals[0]!.questions[1]!.options.push({
      id: 'free',
      label: 'Tự do',
      value: { mode: 'FREE' },
    });
    current.proposals[0]!.rounds[0]!.my_answers = { COLOR: 'purple', GARMENT: 'aodai' };
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    await user.click(within(detail).getByRole('radio', { name: /Tự do/ }));
    await user.click(within(detail).getByRole('button', { name: 'Đổi phiếu' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        current.trip_id,
        1,
        {
          kind: 'vote',
          poll_id: 'poll',
          answers: [
            { attribute: 'COLOR', option_id: 'purple' },
            { attribute: 'GARMENT', option_id: 'free' },
          ],
        },
        expect.any(String),
      ),
    );
  });

  it('requires only the outfit answer in a missing-question round and keeps the ready colour', async () => {
    const current = state({}, false);
    const proposal = current.proposals[0]!;
    proposal.ready_results.COLOR = {
      counts: { purple: 1 },
      total_votes: 1,
      winning_option_ids: ['purple'],
    };
    proposal.rounds[0]!.attributes = ['GARMENT'];
    proposal.rounds[0]!.tally = {};
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).getByRole('radio', { name: /Tím/ })).toBeDisabled();
    await user.click(within(detail).getByRole('radio', { name: /Áo dài/ }));
    await user.click(within(detail).getByRole('button', { name: 'Lưu phiếu' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        current.trip_id,
        1,
        {
          kind: 'vote',
          poll_id: 'poll',
          answers: [{ attribute: 'GARMENT', option_id: 'aodai' }],
        },
        expect.any(String),
      ),
    );
  });

  it('lets a member complete a historical partial ballot without losing its colour answer', async () => {
    const current = state({}, false);
    current.proposals[0]!.rounds[0]!.my_answers = { COLOR: 'purple' };
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).getByRole('button', { name: 'Đổi phiếu' })).toBeDisabled();
    await user.click(within(detail).getByRole('radio', { name: /Áo dài/ }));
    await user.click(within(detail).getByRole('button', { name: 'Đổi phiếu' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        current.trip_id,
        1,
        expect.objectContaining({
          kind: 'vote',
          answers: [
            { attribute: 'COLOR', option_id: 'purple' },
            { attribute: 'GARMENT', option_id: 'aodai' },
          ],
        }),
        expect.any(String),
      ),
    );
  });

  it('supports keyboard selection between outfit cards', async () => {
    const current = state({}, false);
    current.proposals[0]!.questions[1]!.options.push({
      id: 'free',
      label: 'Tự do',
      value: { mode: 'FREE' },
    });
    const { user } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const group = screen.getByRole('radiogroup', { name: 'Trang phục' });
    const named = within(group).getByRole('radio', { name: /Áo dài/ });
    const free = within(group).getByRole('radio', { name: /Tự do/ });
    await user.click(named);
    await user.keyboard('{ArrowRight}');
    expect(free).toHaveFocus();
    expect(free).toHaveAttribute('aria-checked', 'true');
    expect(named).toHaveAttribute('aria-checked', 'false');
    await user.keyboard('{Home}');
    expect(named).toHaveFocus();
    expect(named).toHaveAttribute('aria-checked', 'true');
  });

  it('shows a confirmed free outfit alongside the independently chosen colour', async () => {
    const current = state({ status: 'CONFIRMED' });
    current.decisions = [
      {
        id: 'decision',
        proposal_id: 'p',
        scope_key: 'TRIP',
        scope_version: 1,
        active: true,
        values: {
          COLOR: { mode: 'FIXED', primary_color: { name_vi: 'Tím', hex: '#6F4BA3' } },
          GARMENT: { mode: 'FREE' },
        },
        origins: { COLOR: 'POLL', GARMENT: 'POLL' },
      },
    ];
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).getByText('Tím')).toBeVisible();
    expect(within(detail).getByText('Tự do')).toBeVisible();
    await user.click(within(detail).getByText('Nguồn quyết định'));
    expect(within(detail).getAllByText(/Nhóm bình chọn/)).toHaveLength(2);
    expect(within(detail).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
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

  it('lets a member propose a required outfit without mode, variant or description inputs', async () => {
    const current = state({}, false);
    current.permissions.can_edit = false;
    current.proposals[0]!.rounds[0]!.tally = {};
    current.proposals[0]!.rounds[0]!.completed_member_count = 0;
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.click(screen.getByRole('button', { name: 'Đề xuất trang phục bằng ảnh' }));
    const dialog = screen.getByRole('dialog', { name: 'Đề xuất trang phục bằng ảnh' });
    await user.type(within(dialog).getByLabelText('Tên kiểu trang phục'), 'Áo dài');
    expect(
      within(dialog).queryByLabelText('Mô tả phương án (không bắt buộc)'),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Biến thể được chấp nhận/)).not.toBeInTheDocument();
    for (const name of ['Bắt buộc', 'Khuyến khích', 'Tự do', 'Theo quy ước chung'])
      expect(within(dialog).queryByRole('button', { name })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Gửi phương án' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        MOCK_TRIPS[0]!.id,
        1,
        {
          kind: 'add-option',
          proposal_id: 'p',
          attribute: 'GARMENT',
          label: 'Áo dài',
          media_ids: [],
          value: { mode: 'REQUIRED', name: 'Áo dài' },
        },
        expect.any(String),
      ),
    );
    expect(vi.mocked(repository.execute).mock.calls[0]?.[2]).not.toHaveProperty('description');
  });

  it('renders a new outfit poll whose options omit accepted variants', async () => {
    const current = state();
    current.proposals[0]!.questions[1]!.options[0]!.value = {
      mode: 'REQUIRED',
      name: 'Áo dài',
    };
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).getByRole('radio', { name: /Áo dài.*Bắt buộc/ })).toBeVisible();
    expect(within(detail).queryByText('Cách tân')).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('preserves the mode and variants on an existing read-only outfit ballot', async () => {
    const current = state({}, false);
    current.permissions.can_edit = false;
    current.proposals[0]!.questions[1]!.options[0]!.value = {
      mode: 'RECOMMENDED',
      name: 'Áo dài',
      accepted_variants: ['Áo dài cách tân'],
    };
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    expect(
      within(detail).getByRole('radio', { name: /Áo dài.*Khuyến khích.*Áo dài cách tân/ }),
    ).toBeVisible();
    expect(within(detail).queryByText('Bắt buộc')).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
    expect(current.proposals[0]!.questions[1]!.options[0]!.value).toEqual({
      mode: 'RECOMMENDED',
      name: 'Áo dài',
      accepted_variants: ['Áo dài cách tân'],
    });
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

  it('hides outfit contributions in an open round that only asks about colour', async () => {
    const current = state({}, false);
    const round = current.proposals[0]!.rounds[0]!;
    round.attributes = ['COLOR'];
    round.tally = {};
    round.completed_member_count = 0;
    const { user } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    expect(
      screen.queryByRole('button', { name: 'Đề xuất trang phục bằng ảnh' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Áo dài/ })).toBeDisabled();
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
