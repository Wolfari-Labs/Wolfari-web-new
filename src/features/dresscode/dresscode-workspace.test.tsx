import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { tripDates } from '@/features/plan/itinerary-model';
import { DresscodeWorkspace, ProposalDetail } from './dresscode-workspace';
import type { OutfitDiscoveryIntent } from './outfit-discovery-model';
import type {
  DresscodeRepository,
  OutfitReferenceImage,
  OutfitSuggestion,
  Proposal,
  Workflow,
} from './dresscode-types';

const outfitReference: OutfitReferenceImage = {
  url: 'https://images.example.com/ao-dai.jpg',
  source_url: 'https://example.com/outfits/ao-dai',
  attribution: 'Nguồn ảnh áo dài',
  usage_status: 'REFERENCE_ONLY',
};

const suggestedOutfits: OutfitSuggestion[] = [
  { id: 'linen', name: 'Linen Casual', score: 0.91, reference_image: outfitReference },
  { id: 'coastal', name: 'Coastal Chic', score: 0.87, reference_image: outfitReference },
  { id: 'vintage', name: 'Retro Vintage', score: 0.81, reference_image: outfitReference },
];

const suggestionLibrary = () => ({
  schema_version: 2 as const,
  plan_version: 1,
  outfits: suggestedOutfits,
  top_scored_outfits: suggestedOutfits,
  catalog: suggestedOutfits,
  assets: [],
});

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

function confirmedState(extra: Partial<Proposal> = {}, owner = true): Workflow {
  const current = state({ status: 'CONFIRMED', ...extra }, owner);
  const proposal = current.proposals[0]!;
  current.decisions = [
    {
      id: 'confirmed',
      proposal_id: proposal.id,
      scope_key: proposal.scope_key,
      scope_version: 1,
      active: true,
      values: {
        COLOR: structuredClone(proposal.questions[0]!.options[0]!.value),
        GARMENT: structuredClone(proposal.questions[1]!.options[0]!.value),
      },
      origins: { COLOR: 'POLL', GARMENT: 'POLL' },
    },
  ];
  return current;
}

function replacementState(members: number, support: number, beforeDeadline = false): Workflow {
  const current = confirmedState({ rounds: [] });
  const proposed = structuredClone(state().proposals[0]!);
  const required = Math.floor(members / 2) + 1;
  proposed.id = 'replacement';
  proposed.title = 'Đề xuất sửa áo nhóm';
  proposed.status = beforeDeadline ? 'VOTING' : 'CLOSED';
  proposed.base_decision_id = current.decisions[0]!.id;
  proposed.required_attributes = ['GARMENT'];
  proposed.questions = [
    {
      attribute: 'GARMENT',
      options: [
        { id: 'new-shirt', label: 'Sơ mi mới', value: { mode: 'REQUIRED', name: 'Sơ mi mới' } },
      ],
    },
  ];
  const round = proposed.rounds[0]!;
  round.status = beforeDeadline ? 'OPEN' : 'CLOSED';
  round.attributes = ['GARMENT'];
  round.closes_at = new Date(Date.now() + (beforeDeadline ? 60_000 : -60_000)).toISOString();
  round.eligible_voter_count = members;
  round.completed_member_count = support;
  round.tally = {
    GARMENT: {
      counts: { 'new-shirt': support },
      total_votes: support,
      winning_option_ids: ['new-shirt'],
    },
  };
  proposed.replacement_vote = {
    eligible_voter_count: members,
    required_votes: required,
    support_count: support,
    deadline_at: round.closes_at,
    deadline_reached: !beforeDeadline,
    has_majority: support >= required,
    majority_option_ids: support >= required ? { GARMENT: ['new-shirt'] } : {},
  };
  proposed.can_confirm = !beforeDeadline && support >= required;
  current.proposals.push(proposed);
  return current;
}

function activityShortcutState(owner = true): Workflow {
  const current = state({}, owner);
  current.activities = [
    {
      id: 'visit',
      title: 'Làng Pháp',
      plan_date: tripDates(MOCK_TRIPS[0]!)[0]!,
      local_hour: 9,
      session: 'MORNING',
      manual_session: null,
      session_source: 'AUTO',
    },
  ];
  return current;
}

function setup(
  value: Workflow,
  overrides: Partial<DresscodeRepository> = {},
  initialDiscovery?: OutfitDiscoveryIntent,
) {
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
      <TooltipProvider delayDuration={0}>
        <DresscodeWorkspace
          repository={repository}
          trip={MOCK_TRIPS[0]!}
          initialDiscovery={initialDiscovery}
          fallback={<p>Legacy rules</p>}
        />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return { repository, user: userEvent.setup() };
}

async function chooseCreationMode(
  user: ReturnType<typeof userEvent.setup>,
  finish: 'direct' | 'poll' = 'direct',
) {
  await user.click(await screen.findByRole('button', { name: 'Tạo trang phục' }));
  const chooser = screen.getByRole('dialog', { name: 'Tạo trang phục' });
  await user.click(
    within(chooser).getByRole('button', {
      name: finish === 'direct' ? 'Thêm trực tiếp' : 'Tạo bình chọn',
    }),
  );
  return screen.findByRole('dialog', { name: 'Tạo trang phục' });
}

function pairedState(owner = false): Workflow {
  const current = state({}, owner);
  const proposal = current.proposals[0]!;
  proposal.questions = [
    {
      attribute: 'COLOR',
      options: ['#FFFFFF', '#6F4BA3'].map((hex, index) => ({
        id: `color-${index}`,
        combination_id: `00000000-0000-4000-8000-00000000000${index}`,
        label: index ? 'Tím' : 'Trắng',
        value: { mode: 'FIXED', primary_color: { name_vi: index ? 'Tím' : 'Trắng', hex } },
      })),
    },
    {
      attribute: 'GARMENT',
      options: [0, 1].map((index) => ({
        id: `garment-${index}`,
        combination_id: `00000000-0000-4000-8000-00000000000${index}`,
        label: 'Áo dài',
        value: { mode: 'REQUIRED', name: 'Áo dài' },
      })),
    },
  ];
  proposal.rounds[0]!.questions = structuredClone(proposal.questions);
  proposal.rounds[0]!.completed_member_count = 0;
  proposal.rounds[0]!.tally = {};
  return current;
}

describe('dress code workspace', () => {
  it('shows the first-time reference page and asks for scope before requesting recommendations', async () => {
    const current = state();
    current.proposals = [];
    const { user, repository } = setup(current, {
      library: vi.fn(async () => suggestionLibrary()),
    });
    expect(await screen.findByText('Chưa có trang phục nào')).toBeVisible();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Trang phục' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Cùng lên đồ cho chuyến đi của nhóm' }),
    ).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Mẫu nổi bật' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Khám phá thêm' })).toBeVisible();
    expect(screen.queryByRole('searchbox', { name: 'Tìm trang phục' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo trang phục' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Nhận gợi ý' }));
    const suggestions = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(
      within(suggestions).getByRole('heading', { name: 'Trang phục áp dụng khi nào?' }),
    ).toBeVisible();
    expect(within(suggestions).getByRole('button', { name: 'Cả chuyến' })).toBeVisible();
    expect(within(suggestions).getByRole('button', { name: 'Xem gợi ý' })).toBeEnabled();
    expect(
      within(suggestions).queryByRole('button', { name: 'Thêm trực tiếp' }),
    ).not.toBeInTheDocument();
    expect(
      within(suggestions).queryByRole('button', { name: 'Tạo bình chọn' }),
    ).not.toBeInTheDocument();
    expect(repository.recommendations).not.toHaveBeenCalled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it.each([
    ['direct', 'Thêm trực tiếp'],
    ['poll', 'Tạo bình chọn'],
  ] as const)(
    'carries the suggested scope and outfit through the %s chooser into editor step 2',
    async (_finish, choice) => {
      const current = state();
      current.proposals = [];
      const { user, repository } = setup(current, {
        library: vi.fn(async () => suggestionLibrary()),
      });
      await user.click(await screen.findByRole('button', { name: 'Nhận gợi ý' }));
      let dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
      await user.click(within(dialog).getByRole('button', { name: 'Cả buổi' }));
      await user.click(within(dialog).getByRole('button', { name: 'Buổi chiều' }));
      await user.click(within(dialog).getByRole('button', { name: 'Xem gợi ý' }));
      await user.click(
        await within(dialog).findByRole('button', { name: 'Chọn Vải lanh thoải mái' }),
      );
      expect(
        within(dialog).queryByRole('button', { name: 'Thêm trực tiếp' }),
      ).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
      dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
      expect(within(dialog).getByText('Bạn muốn tạo bằng cách nào?')).toBeVisible();
      expect(
        within(dialog).queryByRole('heading', { name: 'Trang phục áp dụng khi nào?' }),
      ).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: choice }));
      dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
      expect(within(dialog).getByLabelText('Tên trang phục')).toBeVisible();
      expect(
        within(dialog).queryByRole('heading', { name: 'Trang phục áp dụng khi nào?' }),
      ).not.toBeInTheDocument();
      expect(within(dialog).getByText(/Cả buổi · .*Buổi chiều/)).toBeVisible();
      expect(
        within(dialog).getAllByText('Vải lanh thoải mái', { exact: true }).length,
      ).toBeGreaterThan(0);
      expect(repository.execute).not.toHaveBeenCalled();
    },
  );

  it('keeps the populated page toolbar when a search has no results instead of showing first-time content', async () => {
    const { user } = setup(state());
    const search = await screen.findByRole('searchbox', { name: 'Tìm trang phục' });
    expect(screen.queryByRole('heading', { name: /^Trang phục của nhóm/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Trang phục' })).not.toBeInTheDocument();
    await user.type(search, 'không có trang phục nào tên này');
    expect(screen.getByText('Không có trang phục phù hợp')).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Cùng lên đồ cho chuyến đi của nhóm' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa có trang phục nào')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Mẫu nổi bật' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Tạo trang phục đầu tiên' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo trang phục' })).toBeVisible();
    await user.clear(search);
    expect(screen.getByRole('button', { name: /^Đại Nội/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Trang phục mới' })).toBeVisible();
  });

  it('opens the same creation chooser from the last tile and restores focus to that tile on dismissal', async () => {
    const { user, repository } = setup(state());
    const tile = await screen.findByRole('button', { name: 'Trang phục mới' });
    expect(screen.getAllByRole('button', { name: 'Tạo trang phục' })).toHaveLength(1);
    tile.focus();
    await user.keyboard('{Enter}');
    const chooser = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(within(chooser).getByRole('button', { name: 'Thêm trực tiếp' })).toBeVisible();
    expect(within(chooser).getByRole('button', { name: 'Tạo bình chọn' })).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(tile).toHaveFocus();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('keeps empty-trip reference samples browsable without creation actions for a read-only member', async () => {
    const current = state({}, false);
    current.proposals = [];
    current.permissions.can_edit = false;
    const { user, repository } = setup(current, {
      library: vi.fn(async () => suggestionLibrary()),
    });
    expect(await screen.findByText('Chưa có trang phục nào')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Mẫu nổi bật' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Khám phá thêm' })).toBeVisible();
    for (const name of [
      'Tạo trang phục',
      'Tạo trang phục đầu tiên',
      'Trang phục mới',
      'Nhận gợi ý',
    ])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    const previewButton = await screen.findAllByRole('button', {
      name: 'Xem mẫu Vải lanh thoải mái',
    });
    await user.click(previewButton[0]!);
    let preview = screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' });
    expect(within(preview).getByRole('heading', { name: 'Vải lanh thoải mái' })).toBeVisible();
    expect(within(preview).queryByRole('button', { name: 'Dùng mẫu này' })).not.toBeInTheDocument();
    await user.click(within(preview).getByRole('button', { name: 'Đóng' }));
    const gallery = screen.getByRole('region', { name: 'Các mẫu trong thư viện' });
    await user.click(
      within(gallery).getAllByRole('button', { name: 'Xem mẫu Vải lanh thoải mái' })[0]!,
    );
    preview = screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' });
    expect(within(preview).getByRole('heading', { name: 'Vải lanh thoải mái' })).toBeVisible();
    expect(within(preview).queryByRole('button', { name: 'Dùng mẫu này' })).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('shows one radio per complete outfit and submits both linked IDs from that one choice', async () => {
    const current = pairedState();
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Đại Nội' }));
    expect(dialog.getAllByRole('radio')).toHaveLength(2);
    const vote = dialog.getByRole('button', { name: 'Lưu phiếu' });
    expect(vote).toBeDisabled();
    await user.click(dialog.getByRole('radio', { name: 'Áo dài · Trắng' }));
    expect(vote).toBeEnabled();
    await user.keyboard('{ArrowDown}');
    expect(dialog.getByRole('radio', { name: 'Áo dài · Tím' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(vote);
    await waitFor(() => expect(repository.execute).toHaveBeenCalledTimes(1));
    expect(repository.execute).toHaveBeenCalledWith(
      current.trip_id,
      1,
      {
        kind: 'vote',
        poll_id: 'poll',
        answers: [
          { attribute: 'COLOR', option_id: 'color-1' },
          { attribute: 'GARMENT', option_id: 'garment-1' },
        ],
      },
      expect.any(String),
    );
  });

  it('lets the owner choose one whole tied option when confirming a paired poll', async () => {
    const current = pairedState(true);
    const round = current.proposals[0]!.rounds[0]!;
    round.status = 'CLOSED';
    round.completed_member_count = 2;
    round.tally = {
      COLOR: {
        counts: { 'color-0': 1, 'color-1': 1 },
        total_votes: 2,
        winning_option_ids: ['color-0', 'color-1'],
      },
      GARMENT: {
        counts: { 'garment-0': 1, 'garment-1': 1 },
        total_votes: 2,
        winning_option_ids: ['garment-0', 'garment-1'],
      },
    };
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Đại Nội' }));
    const confirm = dialog.getByRole('button', { name: 'Chốt kết quả' });
    expect(confirm).toBeDisabled();
    const conditions = dialog.getByLabelText('Điều kiện để chốt kết quả');
    await user.hover(conditions);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Chọn một phương án hoàn chỉnh trong các phương án đang dẫn đầu.',
    );
    await user.click(dialog.getByRole('radio', { name: 'Áo dài · Trắng' }));
    expect(confirm).toBeEnabled();
    await user.hover(conditions);
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
    await user.click(confirm);
    await waitFor(() => expect(repository.execute).toHaveBeenCalledTimes(1));
    expect(repository.execute).toHaveBeenCalledWith(
      current.trip_id,
      1,
      expect.objectContaining({
        kind: 'decide',
        selections: { COLOR: 'color-0', GARMENT: 'garment-0' },
      }),
      expect.any(String),
    );
  });

  it.each([
    ['Xem chi tiết', 'Đại Nội', 'dialog'],
    ['Hủy cuộc bình chọn', 'Hủy cuộc bình chọn này?', 'alertdialog'],
  ])('returns keyboard focus to the action menu after closing %s', async (action, title, role) => {
    const { user } = setup(state());
    await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
    const trigger = screen.getByRole('button', { name: 'Thao tác trang phục: Đại Nội' });
    trigger.focus();
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('menuitem', { name: action }));
    const dialog = screen.getByRole(role, { name: title });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole(role)).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it.each(['choice', 'editor'] as const)(
    'returns keyboard focus to the activity plus after closing its %s',
    async (stage) => {
      const { user, repository } = setup(activityShortcutState());
      await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
      const trigger = screen.getByRole('button', { name: 'Thêm trang phục riêng: Làng Pháp' });
      await user.click(trigger);
      const chooser = screen.getByRole('dialog', { name: 'Tạo trang phục' });
      expect(within(chooser).getByText('Bạn muốn tạo bằng cách nào?')).toBeVisible();
      if (stage === 'editor') {
        await user.click(within(chooser).getByRole('button', { name: 'Thêm trực tiếp' }));
        expect(
          within(screen.getByRole('dialog')).getByRole('listitem', { current: 'step' }),
        ).toHaveTextContent('Chọn trang phục');
      }
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(trigger).toHaveFocus();
      await user.click(trigger);
      expect(
        within(screen.getByRole('dialog')).getByText('Bạn muốn tạo bằng cách nào?'),
      ).toBeVisible();
      expect(repository.execute).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['direct', 'Thêm trực tiếp', 'Thêm trực tiếp', 'Lưu ngay'],
    ['poll', 'Tạo bình chọn', 'Bình chọn', 'Tạo bình chọn'],
  ] as const)(
    'chooses %s before creating a dresscode at the selected activity stage 2',
    async (finish, choice, selectedMode, action) => {
      const { user, repository } = setup(activityShortcutState());
      await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
      await user.click(screen.getByRole('button', { name: 'Thêm trang phục riêng: Làng Pháp' }));
      const chooser = screen.getByRole('dialog', { name: 'Tạo trang phục' });
      expect(within(chooser).getByText('Bạn muốn tạo bằng cách nào?')).toBeVisible();
      expect(within(chooser).getByRole('button', { name: 'Thêm trực tiếp' })).toBeVisible();
      expect(within(chooser).getByRole('button', { name: 'Tạo bình chọn' })).toBeVisible();
      expect(
        within(chooser).queryByRole('group', { name: 'Cách chọn trang phục' }),
      ).not.toBeInTheDocument();
      expect(repository.recommendations).not.toHaveBeenCalled();
      expect(repository.preview).not.toHaveBeenCalled();
      expect(repository.execute).not.toHaveBeenCalled();
      await user.click(within(chooser).getByRole('button', { name: choice }));
      const dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
      expect(within(dialog).getByRole('listitem', { current: 'step' })).toHaveTextContent(
        'Chọn trang phục',
      );
      expect(within(dialog).queryByText('Bạn muốn tạo bằng cách nào?')).not.toBeInTheDocument();
      expect(within(dialog).getByText(/Theo địa điểm · Làng Pháp/)).toBeVisible();
      expect(within(dialog).getByLabelText('Tên trang phục')).toHaveValue('Trang phục · Làng Pháp');
      expect(within(dialog).queryByRole('button', { name: 'Cả chuyến' })).not.toBeInTheDocument();
      const modes = within(dialog).getByRole('group', { name: 'Cách tạo trang phục' });
      expect(within(modes).getByRole('button', { name: selectedMode })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(within(dialog).getByRole('button', { name: action })).toBeVisible();
      await user.click(
        within(within(dialog).getByRole('group', { name: 'Cách chọn trang phục' })).getByRole(
          'button',
          { name: 'Tự tạo trang phục' },
        ),
      );
      if (finish === 'poll')
        await user.click(within(dialog).getAllByRole('button', { name: 'Tự do' })[0]!);
      await user.click(await within(dialog).findByRole('button', { name: 'Trắng #FFFFFF' }));
      if (finish === 'poll')
        await user.click(within(dialog).getByRole('button', { name: 'Thêm phương án' }));
      await user.click(within(dialog).getByRole('button', { name: 'Lưu nháp' }));
      await waitFor(() =>
        expect(repository.execute).toHaveBeenCalledWith(
          MOCK_TRIPS[0]!.id,
          1,
          expect.objectContaining({
            kind: 'save',
            input: expect.objectContaining({
              title: 'Trang phục · Làng Pháp',
              scope_type: 'ACTIVITY',
              target_id: 'visit',
              plan_date: null,
              session: null,
              selection_mode: 'ALL',
              activity_ids: [],
            }),
          }),
          expect.any(String),
        ),
      );
    },
  );

  it('can choose a different activity creation method without losing the activity scope', async () => {
    const { user, repository } = setup(activityShortcutState());
    await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
    await user.click(screen.getByRole('button', { name: 'Thêm trang phục riêng: Làng Pháp' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Thêm trực tiếp' }),
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Chọn cách thêm' }),
    );
    const chooser = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(within(chooser).getByText('Bạn muốn tạo bằng cách nào?')).toBeVisible();
    await user.click(within(chooser).getByRole('button', { name: 'Tạo bình chọn' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(within(dialog).getByRole('listitem', { current: 'step' })).toHaveTextContent(
      'Chọn trang phục',
    );
    expect(within(dialog).getByText(/Theo địa điểm · Làng Pháp/)).toBeVisible();
    expect(within(dialog).getByLabelText('Tên trang phục')).toHaveValue('Trang phục · Làng Pháp');
    expect(
      within(within(dialog).getByRole('group', { name: 'Cách tạo trang phục' })).getByRole(
        'button',
        { name: 'Bình chọn' },
      ),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('offers only poll creation from an activity plus to an editor who cannot confirm', async () => {
    const { user, repository } = setup(activityShortcutState(false));
    await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
    await user.click(screen.getByRole('button', { name: 'Thêm trang phục riêng: Làng Pháp' }));
    const chooser = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(
      within(chooser).queryByRole('button', { name: 'Thêm trực tiếp' }),
    ).not.toBeInTheDocument();
    expect(repository.recommendations).not.toHaveBeenCalled();
    await user.click(within(chooser).getByRole('button', { name: 'Tạo bình chọn' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(within(dialog).getByRole('listitem', { current: 'step' })).toHaveTextContent(
      'Chọn trang phục',
    );
    expect(within(dialog).getByText(/Theo địa điểm · Làng Pháp/)).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('opens a discovered outfit directly at the selected destination without the initial chooser', async () => {
    const current = state();
    current.activities = [
      {
        id: 'discovery-visit',
        title: 'Làng Pháp',
        plan_date: tripDates(MOCK_TRIPS[0]!)[0]!,
        local_hour: 10,
        session: 'MORNING',
        manual_session: null,
        session_source: 'AUTO',
      },
    ];
    const { repository } = setup(
      current,
      {},
      {
        activity_id: 'discovery-visit',
        outfit: {
          id: 'european_royalty',
          name: 'European Royalty',
          kind: 'special',
          reference_image: outfitReference,
          suggested_wear_duration_minutes: 45,
        },
      },
    );
    const dialog = await screen.findByRole('dialog', { name: 'Tạo trang phục' });
    expect(within(dialog).getByRole('listitem', { current: 'step' })).toHaveTextContent(
      'Chọn trang phục',
    );
    expect(
      within(dialog).queryByText(
        'Bước 2/2 · Phối kiểu trang phục cùng màu sắc trong từng phương án.',
      ),
    ).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Theo địa điểm · Làng Pháp/)).toBeVisible();
    expect(within(dialog).queryByText('Bạn muốn tạo bằng cách nào?')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('edits a saved draft directly without reopening the creation choice', async () => {
    const current = state({ status: 'DRAFT', rounds: [] });
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    await user.click(within(detail).getByRole('button', { name: 'Sửa bản nháp' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa bản nháp' });
    expect(within(dialog).getByText(/Bước 2\/2/)).toBeVisible();
    expect(within(dialog).getByLabelText('Tên trang phục')).toHaveValue('Đại Nội');
    expect(within(dialog).queryByText('Bạn muốn tạo bằng cách nào?')).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it.each([
    ['cards', 'owner', true],
    ['itinerary', 'owner', true],
    ['cards', 'editing member', false],
    ['itinerary', 'editing member', false],
  ] as const)(
    'opens an edit proposal from the %s menu for an %s without changing the official Dresscode',
    async (view, _role, owner) => {
      const current = confirmedState({}, owner);
      const official = structuredClone(current.proposals);
      const decisions = structuredClone(current.decisions);
      const { user, repository } = setup(current);
      const trigger = await screen.findByRole('button', {
        name: 'Thao tác trang phục: Đại Nội',
      });
      if (view === 'itinerary')
        await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
      const menuTrigger =
        view === 'itinerary'
          ? screen.getByRole('button', { name: 'Thao tác trang phục: Đại Nội' })
          : trigger;
      await user.click(menuTrigger);
      await user.click(screen.getByRole('menuitem', { name: 'Đề xuất chỉnh sửa' }));
      const editor = await screen.findByRole('dialog');
      const modes = within(within(editor).getByRole('group', { name: 'Cách tạo trang phục' }));
      expect(modes.getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      if (owner) expect(modes.getByRole('button', { name: 'Thêm trực tiếp' })).toBeDisabled();
      else expect(modes.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
      expect(within(editor).getByLabelText('Tên trang phục')).toHaveValue('Đại Nội');
      expect(within(editor).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
      expect(
        within(editor).getByText('Bình chọn chỉnh sửa tự kết thúc sau 24 giờ kể từ khi được tạo.'),
      ).toBeVisible();
      expect(repository.execute).not.toHaveBeenCalled();
      expect(current.proposals).toEqual(official);
      expect(current.decisions).toEqual(decisions);
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(menuTrigger).toHaveFocus();
      expect(repository.execute).not.toHaveBeenCalled();
    },
  );

  it.each(['DIRECT', 'POLL'] as const)(
    'keeps an edit proposal to a %s Dresscode pending instead of automatically confirming a new one',
    async (origin) => {
      const current = confirmedState(origin === 'DIRECT' ? { rounds: [] } : {});
      current.decisions[0]!.origins = { COLOR: origin, GARMENT: origin };
      const official = structuredClone(current.proposals[0]!);
      const decision = structuredClone(current.decisions[0]!);
      const execute = vi.fn<DresscodeRepository['execute']>(async (_tripId, _version, command) => {
        if (command.kind !== 'save') throw Error(`Unexpected replacement command: ${command.kind}`);
        current.proposals.push({
          ...structuredClone(official),
          ...structuredClone(command.input),
          id: 'pending-change',
          status: 'DRAFT',
          version: 1,
          rounds: [],
          ready_results: {},
          questions: command.input.questions.map((question) => ({
            ...question,
            options: question.options.map((option, index) => ({
              ...option,
              id: option.id ?? `${question.attribute}-${index}`,
            })),
          })),
        });
        current.plan_version += 1;
        return { plan_version: current.plan_version, proposal_id: 'pending-change' };
      });
      const { user } = setup(current, { execute });
      await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Đề xuất thay đổi' }),
      );
      const editor = screen.getByRole('dialog');
      const modes = within(within(editor).getByRole('group', { name: 'Cách tạo trang phục' }));
      expect(modes.getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(modes.getByRole('button', { name: 'Thêm trực tiếp' })).toBeDisabled();
      expect(within(editor).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
      expect(within(editor).queryByText('Thời gian bình chọn')).not.toBeInTheDocument();
      expect(within(editor).queryByRole('button', { name: '1 giờ' })).not.toBeInTheDocument();
      expect(
        within(editor).getByText('Bình chọn chỉnh sửa tự kết thúc sau 24 giờ kể từ khi được tạo.'),
      ).toBeVisible();
      expect(execute).not.toHaveBeenCalled();
      await user.click(within(editor).getByRole('button', { name: 'Lưu nháp' }));
      await waitFor(() => expect(execute).toHaveBeenCalledOnce());
      expect(execute.mock.calls.map((call) => call[2].kind)).toEqual(['save']);
      const saved = execute.mock.calls[0]![2];
      expect(saved).toMatchObject({
        kind: 'save',
        input: {
          base_decision_id: decision.id,
          scope_type: official.scope_type,
          selection_mode: official.selection_mode,
          activity_ids: official.activity_ids,
        },
      });
      expect(saved).not.toHaveProperty('proposalId');
      expect(current.proposals).toHaveLength(2);
      expect(current.proposals.filter((proposal) => proposal.status === 'CONFIRMED')).toEqual([
        official,
      ]);
      expect(current.proposals.find((proposal) => proposal.id === 'pending-change')).toMatchObject({
        status: 'DRAFT',
        base_decision_id: decision.id,
      });
      expect(current.decisions).toEqual([decision]);
    },
  );

  it.each([
    [6, 3, false],
    [6, 4, true],
    [10, 2, false],
  ] as const)(
    'requires an absolute majority before applying a replacement (%s members, %s supporters)',
    async (members, support, allowed) => {
      const current = replacementState(members, support);
      const originalDecision = structuredClone(current.decisions[0]!);
      const { user, repository } = setup(current);
      if (!allowed) expect(await screen.findByText('Không đủ phiếu thay đổi')).toBeVisible();
      await user.click(await screen.findByRole('button', { name: /^Đề xuất sửa áo nhóm/ }));
      const detail = screen.getByRole('dialog', { name: 'Đề xuất sửa áo nhóm' });
      expect(
        within(detail).getByText(
          `Cần ít nhất ${Math.floor(members / 2) + 1}/${members} thành viên chọn cùng một phương án. Số người cùng chọn nhiều nhất hiện tại: ${support}.`,
        ),
      ).toBeVisible();
      const confirm = within(detail).getByRole('button', { name: 'Chốt kết quả' });
      if (allowed) {
        expect(confirm).toBeEnabled();
        await user.click(confirm);
        await waitFor(() =>
          expect(repository.execute).toHaveBeenCalledWith(
            current.trip_id,
            current.plan_version,
            {
              kind: 'decide',
              proposal_id: 'replacement',
              direct: false,
              selections: { GARMENT: 'new-shirt' },
              expected_scope_version: 1,
            },
            expect.any(String),
          ),
        );
      } else {
        expect(confirm).toBeDisabled();
        expect(within(detail).getByRole('status')).toHaveTextContent(
          'Không có phương án đạt hơn một nửa tổng số thành viên đồng ý. Trang phục hiện tại được giữ nguyên.',
        );
        expect(repository.execute).not.toHaveBeenCalled();
      }
      expect(current.decisions).toEqual([originalDecision]);
    },
  );

  it('waits for the replacement deadline even when every member has voted', async () => {
    const current = replacementState(6, 6, true);
    // A stale optimistic permission flag must never enable early application.
    current.proposals[1]!.can_confirm = true;
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đề xuất sửa áo nhóm/ }));
    const detail = screen.getByRole('dialog', { name: 'Đề xuất sửa áo nhóm' });
    expect(within(detail).getByRole('button', { name: 'Chốt kết quả' })).toBeDisabled();
    expect(
      within(detail).getByText(
        'Đề xuất chỉnh sửa chỉ được xét sau khi hết hạn bình chọn, kể cả khi mọi người đã bỏ phiếu.',
      ),
    ).toBeVisible();
    expect(within(detail).queryByLabelText('Thời gian bình chọn')).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('keeps a saved edit proposal linked to the active Dresscode and updates the same pending record', async () => {
    const current = confirmedState({ rounds: [] });
    current.decisions[0]!.origins = { COLOR: 'DIRECT', GARMENT: 'DIRECT' };
    const official = structuredClone(current.proposals[0]!);
    const decision = structuredClone(current.decisions[0]!);
    current.proposals.push({
      ...structuredClone(official),
      id: 'pending-change',
      title: 'Đề xuất chỉnh sửa Đại Nội',
      status: 'DRAFT',
      version: 3,
      base_decision_id: decision.id,
    });
    const execute = vi.fn<DresscodeRepository['execute']>(async (_tripId, _version, command) => {
      if (command.kind !== 'save')
        throw Error(`Unexpected pending replacement command: ${command.kind}`);
      const index = current.proposals.findIndex((proposal) => proposal.id === command.proposalId);
      if (index < 0) throw Error('Expected to update the existing edit proposal');
      const previous = current.proposals[index]!;
      current.proposals[index] = {
        ...previous,
        ...structuredClone(command.input),
        version: previous.version + 1,
        questions: command.input.questions.map((question) => ({
          ...question,
          options: question.options.map((option, optionIndex) => ({
            ...option,
            id: option.id ?? `${question.attribute}-${optionIndex}`,
          })),
        })),
      };
      current.plan_version += 1;
      return { plan_version: current.plan_version, proposal_id: previous.id };
    });
    const { user } = setup(current, { execute });
    await user.click(await screen.findByRole('button', { name: /^Đề xuất chỉnh sửa Đại Nội/ }));
    const detail = screen.getByRole('dialog');
    for (const option of within(detail).getAllByRole('radio')) await user.click(option);
    expect(within(detail).getByRole('button', { name: 'Lưu ngay' })).toBeDisabled();
    await user.hover(within(detail).getByLabelText('Điều kiện để lưu trang phục'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Đề xuất thay đổi cần được bình chọn trước khi áp dụng. Trang phục hiện tại được giữ đến khi chốt kết quả mới.',
    );
    expect(execute).not.toHaveBeenCalled();
    await user.click(within(detail).getByRole('button', { name: 'Sửa bản nháp' }));
    const editor = screen.getByRole('dialog');
    const modes = within(within(editor).getByRole('group', { name: 'Cách tạo trang phục' }));
    expect(modes.getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(modes.getByRole('button', { name: 'Thêm trực tiếp' })).toBeDisabled();
    expect(within(editor).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    await user.click(within(editor).getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(execute).toHaveBeenCalledOnce());
    expect(execute.mock.calls.map((call) => call[2].kind)).toEqual(['save']);
    expect(execute).toHaveBeenCalledWith(
      current.trip_id,
      1,
      expect.objectContaining({
        kind: 'save',
        proposalId: 'pending-change',
        expected_version: 3,
        input: expect.objectContaining({ base_decision_id: decision.id, scope_type: 'TRIP' }),
      }),
      expect.any(String),
    );
    expect(current.proposals).toHaveLength(2);
    expect(current.proposals.find((proposal) => proposal.id === 'pending-change')).toMatchObject({
      status: 'DRAFT',
      version: 4,
      base_decision_id: decision.id,
    });
    expect(current.proposals.filter((proposal) => proposal.status === 'CONFIRMED')).toEqual([
      official,
    ]);
    expect(current.decisions).toEqual([decision]);
  });

  it.each(['VOTING', 'CLOSED', 'DRAFT', 'CONFIRMED'] as const)(
    'requires cancellation confirmation for a %s card using the current plan version',
    async (status) => {
      const current = state({ status, ...(status === 'DRAFT' ? { rounds: [] } : {}) });
      const poll = status === 'VOTING' || status === 'CLOSED';
      const cancelAction = poll ? 'Hủy cuộc bình chọn' : 'Hủy trang phục';
      const cancelTitle = poll ? 'Hủy cuộc bình chọn này?' : 'Hủy trang phục này?';
      if (status === 'CONFIRMED')
        current.decisions = [
          {
            id: 'decision',
            proposal_id: 'p',
            scope_key: 'TRIP',
            scope_version: 1,
            active: true,
            values: {},
            origins: {},
          },
        ];
      let resolveCancel!: () => void;
      const pending = new Promise<void>((resolve) => {
        resolveCancel = resolve;
      });
      const { user, repository } = setup(current, {
        execute: vi.fn(async () => {
          await pending;
          current.proposals[0]!.status = 'CANCELLED';
          return { plan_version: 2 };
        }),
      });
      await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
      await user.click(screen.getByRole('button', { name: 'Thao tác trang phục: Đại Nội' }));
      expect(screen.queryByRole('menuitem', { name: 'Xóa trang phục' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('menuitem', { name: cancelAction }));
      const dialog = screen.getByRole('alertdialog', { name: cancelTitle });
      expect(within(dialog).getByText('Đại Nội', { exact: true })).toBeVisible();
      if (status === 'VOTING')
        expect(dialog).toHaveAccessibleDescription(expect.stringContaining('dừng nhận phiếu'));
      else if (status === 'CLOSED')
        expect(dialog).toHaveAccessibleDescription(
          expect.stringContaining('không thể chốt kết quả'),
        );
      else if (status === 'CONFIRMED')
        expect(dialog).toHaveAccessibleDescription(expect.stringContaining('ngừng áp dụng'));
      expect(dialog).toHaveAccessibleDescription(expect.stringContaining('Đã hủy'));
      expect(dialog).toHaveAccessibleDescription(expect.stringContaining('Bộ lọc → Đã hủy'));
      expect(repository.execute).not.toHaveBeenCalled();
      const confirm = within(dialog).getByRole('button', { name: cancelAction });
      await user.click(confirm);
      expect(confirm).toBeDisabled();
      expect(within(dialog).getAllByRole('button', { name: 'Đóng' }).at(-1)).toBeDisabled();
      expect(
        within(dialog).getByRole('button', {
          name: poll ? 'Giữ cuộc bình chọn' : 'Giữ trang phục',
        }),
      ).toBeDisabled();
      await user.keyboard('{Escape}');
      expect(screen.getByRole('alertdialog', { name: cancelTitle })).toBe(dialog);
      expect(repository.execute).toHaveBeenCalledWith(
        MOCK_TRIPS[0]!.id,
        1,
        { kind: 'cancel', proposal_id: 'p' },
        expect.any(String),
      );
      resolveCancel();
      await waitFor(() =>
        expect(screen.queryByRole('alertdialog', { name: cancelTitle })).not.toBeInTheDocument(),
      );
      expect(
        screen.queryByRole('button', { name: 'Thao tác trang phục: Đại Nội' }),
      ).not.toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Theo lịch trình' })).toHaveFocus(),
      );
    },
  );

  it('deletes a cancelled dresscode from the group list after review while keeping the official rule', async () => {
    const current = confirmedState();
    const official = structuredClone(current.proposals[0]!);
    const decisions = structuredClone(current.decisions);
    const cancelled = structuredClone(current.proposals[0]!);
    cancelled.id = 'cancelled-outfit';
    cancelled.title = 'Bình chọn đã hủy';
    cancelled.status = 'CANCELLED';
    cancelled.rounds = cancelled.rounds.map((round) => ({ ...round, status: 'CANCELLED' }));
    const history = structuredClone(cancelled);
    current.proposals.push(cancelled);
    let finishDelete!: () => void;
    const pending = new Promise<void>((resolve) => {
      finishDelete = resolve;
    });
    const { user, repository } = setup(current, {
      execute: vi.fn(async () => {
        await pending;
        current.proposals = current.proposals.filter((proposal) => proposal.id !== cancelled.id);
        current.plan_version = 2;
        return { plan_version: 2 };
      }),
    });
    expect(await screen.findByRole('button', { name: /^Đại Nội/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Bình chọn đã hủy/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Đã hủy' }));
    const trigger = screen.getByRole('button', {
      name: 'Thao tác trang phục: Bình chọn đã hủy',
    });
    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: 'Xóa trang phục' }));
    const dialog = screen.getByRole('dialog', { name: 'Xóa trang phục này?' });
    expect(
      within(dialog).getByText(
        'Trang phục đã hủy sẽ được xóa khỏi danh sách của cả nhóm, kể cả trong Bộ lọc → Đã hủy. Bạn và các thành viên sẽ không thể mở lại chi tiết trang phục này từ danh sách sau khi xóa.',
        { selector: 'p' },
      ),
    ).toBeVisible();
    expect(repository.execute).not.toHaveBeenCalled();
    const confirm = within(dialog).getByRole('button', { name: 'Xóa' });
    await user.click(confirm);
    expect(confirm).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Xóa trang phục này?' })).toBe(dialog);
    expect(repository.execute).toHaveBeenCalledExactlyOnceWith(
      current.trip_id,
      1,
      { kind: 'delete', proposal_id: cancelled.id },
      expect.any(String),
    );
    finishDelete();
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Xóa trang phục này?' })).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole('button', { name: 'Thao tác trang phục: Bình chọn đã hủy' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Tất cả trạng thái' }));
    expect(screen.getByRole('button', { name: /^Đại Nội/ })).toBeVisible();
    expect(current.proposals).toEqual([official]);
    expect(current.decisions).toEqual(decisions);
    expect(cancelled).toEqual(history);
  });

  it.each(['card', 'detail'] as const)(
    'cancels a confirmed dresscode from its %s, finds it in Cancelled, then deletes it separately',
    async (source) => {
      const current = confirmedState();
      const proposal = current.proposals[0]!;
      const history = structuredClone(proposal.questions);
      const { user, repository } = setup(current, {
        execute: vi.fn(async (_tripId, _version, command) => {
          if (command.kind === 'cancel') {
            proposal.status = 'CANCELLED';
            current.decisions.forEach((decision) => {
              if (decision.proposal_id === proposal.id) decision.active = false;
            });
          } else if (command.kind === 'delete') {
            current.proposals = current.proposals.filter((item) => item.id !== proposal.id);
          }
          current.plan_version += 1;
          return { plan_version: current.plan_version };
        }),
      });
      if (source === 'card') {
        await user.click(
          await screen.findByRole('button', { name: 'Thao tác trang phục: Đại Nội' }),
        );
        expect(screen.queryByRole('menuitem', { name: 'Xóa trang phục' })).not.toBeInTheDocument();
        await user.click(screen.getByRole('menuitem', { name: 'Hủy trang phục' }));
      } else {
        await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
        const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
        expect(
          within(detail).queryByRole('button', { name: 'Xóa trang phục' }),
        ).not.toBeInTheDocument();
        await user.click(within(detail).getByRole('button', { name: 'Hủy trang phục' }));
      }
      const cancelReview = screen.getByRole('alertdialog', { name: 'Hủy trang phục này?' });
      expect(cancelReview).toHaveAccessibleDescription(expect.stringContaining('ngừng áp dụng'));
      expect(cancelReview).toHaveAccessibleDescription(expect.stringContaining('Bộ lọc → Đã hủy'));
      expect(repository.execute).not.toHaveBeenCalled();
      await user.click(within(cancelReview).getByRole('button', { name: 'Hủy trang phục' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(repository.execute).toHaveBeenCalledExactlyOnceWith(
        current.trip_id,
        1,
        { kind: 'cancel', proposal_id: proposal.id },
        expect.any(String),
      );
      expect(proposal.status).toBe('CANCELLED');
      expect(current.decisions[0]!.active).toBe(false);
      expect(proposal.questions).toEqual(history);
      const detail = screen.queryByRole('dialog', { name: 'Đại Nội' });
      if (detail) {
        expect(within(detail).getByText('Đã hủy', { exact: true })).toBeVisible();
        expect(
          within(detail).queryByRole('button', { name: 'Hủy trang phục' }),
        ).not.toBeInTheDocument();
        await user.click(within(detail).getAllByRole('button', { name: 'Đóng' }).at(-1)!);
      }
      expect(
        screen.queryByRole('button', { name: 'Thao tác trang phục: Đại Nội' }),
      ).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
      expect(
        screen.queryByRole('button', { name: 'Thao tác trang phục: Đại Nội' }),
      ).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
      await user.click(screen.getByRole('menuitemradio', { name: 'Đã hủy' }));
      await user.click(screen.getByRole('button', { name: 'Thao tác trang phục: Đại Nội' }));
      expect(
        screen.queryByRole('menuitem', { name: /^Hủy (trang phục|cuộc bình chọn)$/ }),
      ).not.toBeInTheDocument();
      await user.click(screen.getByRole('menuitem', { name: 'Xóa trang phục' }));
      const deleteReview = screen.getByRole('dialog', { name: 'Xóa trang phục này?' });
      expect(repository.execute).toHaveBeenCalledTimes(1);
      await user.click(within(deleteReview).getByRole('button', { name: 'Xóa' }));
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'Xóa trang phục này?' }),
        ).not.toBeInTheDocument(),
      );
      expect(repository.execute).toHaveBeenCalledTimes(2);
      expect(repository.execute).toHaveBeenLastCalledWith(
        current.trip_id,
        2,
        { kind: 'delete', proposal_id: proposal.id },
        expect.any(String),
      );
      expect(
        screen.queryByRole('button', { name: 'Thao tác trang phục: Đại Nội' }),
      ).not.toBeInTheDocument();
    },
  );

  it.each(['VOTING', 'CONFIRMED', 'CANCELLED'] as const)(
    'keeps a failed %s card action open and displays the error inside it',
    async (status) => {
      const cancelling = status !== 'CANCELLED';
      const cancelAction = status === 'VOTING' ? 'Hủy cuộc bình chọn' : 'Hủy trang phục';
      const cancelTitle = status === 'VOTING' ? 'Hủy cuộc bình chọn này?' : 'Hủy trang phục này?';
      const { user, repository } = setup(
        status === 'VOTING'
          ? state()
          : status === 'CANCELLED'
            ? state({ status: 'CANCELLED' })
            : confirmedState(),
        {
          execute: vi.fn(async () => {
            throw new ApiError({ status: 403, code: 'FORBIDDEN' });
          }),
        },
      );
      await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
      if (status === 'CANCELLED') {
        await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
        await user.click(screen.getByRole('menuitemradio', { name: 'Đã hủy' }));
      }
      await user.click(screen.getByRole('button', { name: 'Thao tác trang phục: Đại Nội' }));
      await user.click(
        screen.getByRole('menuitem', { name: cancelling ? cancelAction : 'Xóa trang phục' }),
      );
      const dialog = screen.getByRole(cancelling ? 'alertdialog' : 'dialog', {
        name: cancelling ? cancelTitle : 'Xóa trang phục này?',
      });
      const confirm = within(dialog).getByRole('button', {
        name: cancelling ? cancelAction : 'Xóa',
      });
      await user.click(confirm);
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Bạn không còn quyền thực hiện thao tác này.',
      );
      expect(repository.execute).toHaveBeenCalledTimes(1);
      expect(confirm).toBeEnabled();
      expect(repository.execute).toHaveBeenCalledWith(
        MOCK_TRIPS[0]!.id,
        1,
        { kind: cancelling ? 'cancel' : 'delete', proposal_id: 'p' },
        expect.any(String),
      );
    },
  );

  it.each(['keep', 'escape'] as const)(
    'dismisses the cancellation review with %s while preserving the ballot and focus',
    async (dismissal) => {
      const nativeConfirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      try {
        const { user, repository } = setup(pairedState());
        await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
        const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
        await user.click(within(detail).getByRole('radio', { name: 'Áo dài · Tím' }));
        const trigger = within(detail).getByRole('button', { name: 'Hủy cuộc bình chọn' });
        await user.click(trigger);
        const review = screen.getByRole('alertdialog', { name: 'Hủy cuộc bình chọn này?' });
        expect(review).toHaveAccessibleDescription(expect.stringContaining('dừng nhận phiếu'));
        expect(review).toHaveAccessibleDescription(expect.stringContaining('Bộ lọc → Đã hủy'));
        expect(review).not.toHaveAccessibleDescription(
          expect.stringContaining('Trang phục đang áp dụng vẫn được giữ nguyên.'),
        );
        const keep = within(review).getByRole('button', { name: 'Giữ cuộc bình chọn' });
        await waitFor(() => expect(keep).toHaveFocus());
        expect(nativeConfirm).not.toHaveBeenCalled();
        expect(repository.execute).not.toHaveBeenCalled();
        if (dismissal === 'keep') await user.click(keep);
        else await user.keyboard('{Escape}');
        await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
        expect(screen.getByRole('dialog', { name: 'Đại Nội' })).toBe(detail);
        expect(within(detail).getByRole('radio', { name: 'Áo dài · Tím' })).toHaveAttribute(
          'aria-checked',
          'true',
        );
        await waitFor(() => expect(trigger).toHaveFocus());
        expect(nativeConfirm).not.toHaveBeenCalled();
        expect(repository.execute).not.toHaveBeenCalled();
      } finally {
        nativeConfirm.mockRestore();
      }
    },
  );

  it('confirms cancellation once and locks the review until the request finishes', async () => {
    const current = state();
    let resolveCancel!: () => void;
    const pending = new Promise<void>((resolve) => {
      resolveCancel = resolve;
    });
    const { user, repository } = setup(current, {
      execute: vi.fn(async () => {
        await pending;
        current.proposals[0]!.status = 'CANCELLED';
        return { plan_version: 2 };
      }),
    });
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.click(screen.getByRole('button', { name: 'Hủy cuộc bình chọn' }));
    const review = screen.getByRole('alertdialog', { name: 'Hủy cuộc bình chọn này?' });
    const confirm = within(review).getByRole('button', { name: 'Hủy cuộc bình chọn' });
    await user.click(confirm);
    expect(confirm).toBeDisabled();
    expect(within(review).getByRole('button', { name: 'Giữ cuộc bình chọn' })).toBeDisabled();
    expect(within(review).getByRole('button', { name: 'Đóng' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog', { name: 'Hủy cuộc bình chọn này?' })).toBe(review);
    await user.click(confirm);
    expect(repository.execute).toHaveBeenCalledExactlyOnceWith(
      current.trip_id,
      1,
      { kind: 'cancel', proposal_id: 'p' },
      expect.any(String),
    );
    resolveCancel();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(current.proposals[0]!.status).toBe('CANCELLED');
  });

  it('keeps a failed cancellation review open with an inline error and allows retry', async () => {
    const current = state();
    const execute = vi
      .fn<DresscodeRepository['execute']>()
      .mockRejectedValueOnce(new ApiError({ status: 403, code: 'FORBIDDEN' }))
      .mockImplementationOnce(async () => {
        current.proposals[0]!.status = 'CANCELLED';
        return { plan_version: 2 };
      });
    const { user } = setup(current, { execute });
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.click(screen.getByRole('button', { name: 'Hủy cuộc bình chọn' }));
    const review = screen.getByRole('alertdialog', { name: 'Hủy cuộc bình chọn này?' });
    await user.click(within(review).getByRole('button', { name: 'Hủy cuộc bình chọn' }));
    expect(await within(review).findByRole('alert')).toHaveTextContent(
      'Bạn không còn quyền thực hiện thao tác này.',
    );
    expect(execute).toHaveBeenCalledOnce();
    expect(within(review).getByRole('button', { name: 'Giữ cuộc bình chọn' })).toBeEnabled();
    const retry = within(review).getByRole('button', { name: 'Hủy cuộc bình chọn' });
    expect(retry).toBeEnabled();
    await user.click(retry);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenLastCalledWith(
      current.trip_id,
      1,
      { kind: 'cancel', proposal_id: 'p' },
      expect.any(String),
    );
  });

  it.each([
    ['direct', 'Thêm trực tiếp', 'Lưu ngay'],
    ['poll', 'Tạo bình chọn', 'Tạo bình chọn'],
  ] as const)(
    'opens %s through the initial choice and preserves that mode into stage 2',
    async (finish, choice, action) => {
      const { user, repository } = setup(state(), {
        library: vi.fn(async () => ({ outfits: [], assets: [] })),
      });
      const create = await screen.findByRole('button', { name: 'Tạo trang phục' });
      expect(screen.getAllByRole('button', { name: 'Tạo trang phục' })).toHaveLength(1);
      expect(screen.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Tạo bình chọn' })).not.toBeInTheDocument();
      await user.click(create);
      const chooser = screen.getByRole('dialog', { name: 'Tạo trang phục' });
      expect(within(chooser).getByRole('button', { name: 'Thêm trực tiếp' })).toBeVisible();
      expect(within(chooser).getByRole('button', { name: 'Tạo bình chọn' })).toBeVisible();
      expect(
        within(chooser).queryByRole('heading', { name: 'Trang phục áp dụng khi nào?' }),
      ).not.toBeInTheDocument();
      expect(within(chooser).queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
      expect(repository.library).toHaveBeenCalledExactlyOnceWith(
        MOCK_TRIPS[0]!.id,
        { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
        expect.any(AbortSignal),
        1,
      );
      expect(repository.recommendations).not.toHaveBeenCalled();
      expect(repository.preview).not.toHaveBeenCalled();
      expect(repository.execute).not.toHaveBeenCalled();
      const backgroundFocus = vi.fn();
      create.addEventListener('focus', backgroundFocus);
      await user.click(within(chooser).getByRole('button', { name: choice }));
      const dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
      await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
      expect(backgroundFocus).not.toHaveBeenCalled();
      create.removeEventListener('focus', backgroundFocus);
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      expect(
        within(dialog).getByRole('heading', { name: 'Trang phục áp dụng khi nào?' }),
      ).toBeVisible();
      const modes = within(dialog).getByRole('group', { name: 'Cách tạo trang phục' });
      const selectedMode = finish === 'direct' ? 'Thêm trực tiếp' : 'Bình chọn';
      expect(within(modes).getByRole('button', { name: selectedMode })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(within(dialog).getByRole('button', { name: 'Tiếp tục' })).toBeVisible();
      expect(
        within(dialog).queryByRole('button', { name: 'Tạo bình chọn' }),
      ).not.toBeInTheDocument();
      expect(repository.library).toHaveBeenCalledTimes(1);
      expect(repository.recommendations).not.toHaveBeenCalled();
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Đại Nội');
      expect(within(dialog).getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
      await user.click(within(dialog).getByRole('button', { name: 'Cả ngày' }));
      expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
      expect(within(dialog).getByRole('listitem', { current: 'step' })).toHaveTextContent(
        'Chọn trang phục',
      );
      expect(within(dialog).getByRole('button', { name: action })).toBeVisible();
      expect(within(modes).getByRole('button', { name: selectedMode })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(repository.execute).not.toHaveBeenCalled();
    },
  );

  it('closes the initial creation choice and restores floating-action focus, then offers it again on reopening', async () => {
    const { user, repository } = setup(state());
    const create = await screen.findByRole('button', { name: 'Tạo trang phục' });
    await user.click(create);
    const dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(within(dialog).getByRole('button', { name: 'Thêm trực tiếp' })).toBeVisible();
    await user.click(within(dialog).getAllByRole('button', { name: 'Đóng' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(create).toHaveFocus();
    await user.click(create);
    expect(
      within(screen.getByRole('dialog', { name: 'Tạo trang phục' })).getByRole('button', {
        name: 'Tạo bình chọn',
      }),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(create).toHaveFocus();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('closes a selected scope step directly and restores focus to the floating action', async () => {
    const { user, repository } = setup(state());
    const create = await screen.findByRole('button', { name: 'Tạo trang phục' });
    const dialog = await chooseCreationMode(user);
    expect(
      within(dialog).getByRole('heading', { name: 'Trang phục áp dụng khi nào?' }),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(create).toHaveFocus();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('does not offer creation to a read-only member', async () => {
    const current = state({}, false);
    current.permissions.can_edit = false;
    setup(current);
    await screen.findByRole('button', { name: 'Theo lịch trình' });
    expect(screen.queryByRole('button', { name: 'Tạo trang phục' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo bình chọn' })).not.toBeInTheDocument();
  });

  it('shows the saved catalog image without a source caption or selecting a vote', async () => {
    const current = state({}, false);
    const option = current.proposals[0]!.questions[1]!.options[0]!;
    option.outfit_id = 'ao-dai';
    option.reference_image = outfitReference;
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    const card = within(detail).getByRole('radio', { name: /Áo dài/ });
    expect(within(card).getByRole('img')).toHaveAttribute('src', outfitReference.url);
    expect(
      within(detail).queryByRole('link', { name: outfitReference.attribution }),
    ).not.toBeInTheDocument();
    expect(card).toHaveAttribute('aria-checked', 'false');
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('keeps the selected library illustration visible after the result is confirmed', async () => {
    const current = state({ status: 'CONFIRMED' });
    const option = current.proposals[0]!.questions[1]!.options[0]!;
    option.outfit_id = 'ao-dai';
    option.reference_image = outfitReference;
    current.decisions = [
      {
        id: 'confirmed',
        proposal_id: 'p',
        scope_key: 'TRIP',
        scope_version: 1,
        active: true,
        values: {
          COLOR: current.proposals[0]!.questions[0]!.options[0]!.value,
          GARMENT: structuredClone(option.value),
        },
        origins: { COLOR: 'POLL', GARMENT: 'POLL' },
      },
    ];
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).getByRole('img')).toHaveAttribute('src', outfitReference.url);
    expect(
      within(detail).queryByRole('link', { name: outfitReference.attribution }),
    ).not.toBeInTheDocument();
    expect(
      within(detail).getByText('Ảnh chỉ minh họa kiểu dáng; màu sắc được chọn riêng.'),
    ).toBeVisible();
    expect(within(detail).queryByRole('radio')).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('shows the confirmed outfit, selected colour code and shared note with activity time and place', async () => {
    const instruction = 'Chuẩn bị trang phục trước ngày đi và gửi ảnh vào nhóm.';
    const current = confirmedState({
      scope_type: 'ACTIVITY',
      scope_key: 'ACTIVITY:hue',
      target_id: 'hue',
      instruction,
    });
    current.activities = [
      {
        id: 'hue',
        title: 'Đại Nội Huế',
        plan_date: '2026-12-19',
        local_hour: 14,
        manual_session: null,
        session: 'AFTERNOON',
        session_source: 'AUTO',
      },
    ];
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = within(screen.getByRole('dialog', { name: 'Đại Nội' }));
    expect(detail.getByRole('heading', { name: 'Áo dài' })).toBeVisible();
    expect(detail.getByText('Bảng màu đã chọn')).toBeVisible();
    expect(detail.getByText('Tím', { exact: true })).toBeVisible();
    expect(detail.getByText('#6F4BA3', { exact: true })).toBeVisible();
    expect(detail.getByText('Ghi chú chung', { exact: true })).toBeVisible();
    expect(detail.getByText(instruction)).toBeVisible();
    expect(detail.getByText(/chiều.*19\/12\/2026/i)).toBeVisible();
    expect(detail.getByText('Đại Nội Huế', { exact: true, selector: 'span' })).toBeVisible();
    expect(detail.queryByRole('radio')).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('shows each confirmed destination notice once and only for activities actually covered by the scope', async () => {
    const current = confirmedState({
      scope_type: 'DAY',
      scope_key: 'DAY:2026-12-19',
      plan_date: '2026-12-19',
      selection_mode: 'SELECTED',
      activity_ids: ['selected', 'wrong-date'],
    });
    current.activities = [
      {
        id: 'selected',
        title: 'Đại Nội Huế',
        plan_date: '2026-12-19',
        local_hour: 14,
        manual_session: null,
        session: 'AFTERNOON',
        session_source: 'AUTO',
      },
      {
        id: 'unselected',
        title: 'Bảo tàng',
        plan_date: '2026-12-19',
        local_hour: 16,
        manual_session: null,
        session: 'AFTERNOON',
        session_source: 'AUTO',
      },
      {
        id: 'wrong-date',
        title: 'Chùa Thiên Mụ',
        plan_date: '2026-12-20',
        local_hour: 9,
        manual_session: null,
        session: 'MORNING',
        session_source: 'AUTO',
      },
    ];
    const notice = 'Ưu tiên giày thoải mái vì cần đi bộ nhiều.';
    const notices = vi.fn(async () => ({
      by_activity: [
        {
          activity_id: 'selected',
          all: [
            { title: 'Đi bộ', message: notice },
            { title: 'Đi bộ', message: notice },
          ],
        },
        {
          activity_id: 'unselected',
          all: [{ title: 'Bảo tàng', message: 'Lưu ý của hoạt động chưa chọn.' }],
        },
        {
          activity_id: 'wrong-date',
          all: [{ title: 'Tham quan', message: 'Lưu ý của ngày khác.' }],
        },
      ],
    }));
    const { user, repository } = setup(current, { notices });
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = within(screen.getByRole('dialog', { name: 'Đại Nội' }));
    await detail.findByText(notice);
    expect(detail.getAllByText(notice)).toHaveLength(1);
    expect(detail.queryByText('Lưu ý của hoạt động chưa chọn.')).not.toBeInTheDocument();
    expect(detail.queryByText('Lưu ý của ngày khác.')).not.toBeInTheDocument();
    expect(notices).toHaveBeenCalledWith(
      current.trip_id,
      expect.objectContaining({
        scope_type: 'DAY',
        plan_date: '2026-12-19',
        selection_mode: 'SELECTED',
      }),
      expect.any(AbortSignal),
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('keeps confirmed details available without change actions for a read-only member', async () => {
    const current = confirmedState({}, false);
    current.permissions = { can_edit: false, can_confirm: false, can_vote: false };
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: 'Thao tác trang phục: Đại Nội' }));
    expect(screen.queryByRole('menuitem', { name: 'Đề xuất chỉnh sửa' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = within(screen.getByRole('dialog', { name: 'Đại Nội' }));
    expect(detail.getByRole('heading', { name: 'Áo dài' })).toBeVisible();
    expect(detail.getByText('#6F4BA3', { exact: true })).toBeVisible();
    expect(
      detail.queryByRole('button', { name: /Đề xuất thay đổi|Sửa quy ước trực tiếp/ }),
    ).not.toBeInTheDocument();
    expect(detail.queryByRole('button', { name: 'Chốt kết quả' })).not.toBeInTheDocument();
    expect(detail.queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  describe('cancelled and hidden outfit details', () => {
    async function filterStatus(
      user: ReturnType<typeof userEvent.setup>,
      label: 'Đã hủy' | 'Đã ẩn',
    ) {
      await user.click(await screen.findByRole('button', { name: 'Bộ lọc' }));
      await user.click(screen.getByRole('menuitemradio', { name: label }));
    }

    async function openDetail(user: ReturnType<typeof userEvent.setup>) {
      await user.click(await screen.findByRole('button', { name: 'Thao tác trang phục: Đại Nội' }));
      await user.click(screen.getByRole('menuitem', { name: 'Xem chi tiết' }));
      return screen.getByRole('dialog', { name: 'Đại Nội' });
    }

    function expectNoChanges(detail: HTMLElement) {
      expect(
        within(detail).queryByRole('button', {
          name: /^(Lưu phiếu|Đổi phiếu|Chốt kết quả|Lưu ngay|Tạo bình chọn|Mở vòng bình chọn mới|Bình chọn lại phần còn thiếu|Hủy cuộc bình chọn|Hủy trang phục|Sửa bản nháp|Đề xuất thay đổi|Thêm phương án hoàn chỉnh|Đề xuất trang phục bằng ảnh)$/,
        }),
      ).not.toBeInTheDocument();
    }

    it.each(['CANCELLED', 'OPEN'] as const)(
      'retains the cancelled proposal’s last %s snapshot, votes, image and answer as read-only detail',
      async (roundStatus) => {
        const current = pairedState(true);
        const proposal = current.proposals[0]!;
        proposal.status = 'CANCELLED';
        const cancelled = structuredClone(proposal.rounds[0]!);
        cancelled.id = 'last-cancelled';
        cancelled.status = roundStatus;
        cancelled.eligible_voter_count = 4;
        cancelled.completed_member_count = 4;
        cancelled.my_answers = { COLOR: 'color-1', GARMENT: 'garment-1' };
        cancelled.tally = {
          COLOR: {
            counts: { 'color-0': 1, 'color-1': 3 },
            total_votes: 4,
            winning_option_ids: ['color-1'],
          },
          GARMENT: {
            counts: { 'garment-0': 1, 'garment-1': 3 },
            total_votes: 4,
            winning_option_ids: ['garment-1'],
          },
        };
        const savedOutfit = cancelled.questions![1]!.options[1]!;
        savedOutfit.label = 'Sơ mi xanh';
        savedOutfit.value = { mode: 'REQUIRED', name: 'Sơ mi xanh' };
        savedOutfit.reference_image = outfitReference;
        proposal.rounds = [
          {
            ...structuredClone(cancelled),
            id: 'earlier-closed',
            status: 'CLOSED',
            my_answers: { COLOR: 'color-0', GARMENT: 'garment-0' },
            tally: {
              COLOR: {
                counts: { 'color-0': 8 },
                total_votes: 8,
                winning_option_ids: ['color-0'],
              },
            },
          },
          cancelled,
        ];
        proposal.ready_results.COLOR = {
          counts: { 'color-0': 9 },
          total_votes: 9,
          winning_option_ids: ['color-0'],
        };
        const before = structuredClone(current);
        const { user, repository } = setup(current);
        await filterStatus(user, 'Đã hủy');
        const detail = await openDetail(user);
        expect(within(detail).getByText('Đã hủy', { exact: true })).toBeVisible();
        const chosen = within(detail).getByRole('radio', { name: 'Sơ mi xanh · Tím' });
        expect(chosen).toHaveAttribute('aria-checked', 'true');
        expect(chosen).toBeDisabled();
        expect(chosen.querySelector('img')).toHaveAttribute('src', outfitReference.url);
        expect(within(chosen.parentElement!).getByText('3 phiếu')).toBeVisible();
        expect(within(chosen.parentElement!).getByText('75%')).toBeVisible();
        expect(within(detail).queryByText('8 phiếu')).not.toBeInTheDocument();
        expect(within(detail).queryByText('9 phiếu')).not.toBeInTheDocument();
        expect(within(detail).getAllByRole('radio')).toHaveLength(2);
        for (const option of within(detail).getAllByRole('radio')) expect(option).toBeDisabled();
        expectNoChanges(detail);
        await user.click(chosen);
        expect(repository.execute).not.toHaveBeenCalled();
        expect(current).toEqual(before);
      },
    );

    it('retains separate outfit and colour options for an older cancelled poll', async () => {
      const current = state({ status: 'CANCELLED' });
      const proposal = current.proposals[0]!;
      proposal.rounds[0]!.status = 'CANCELLED';
      proposal.rounds[0]!.my_answers = { COLOR: 'purple', GARMENT: 'aodai' };
      proposal.questions[1]!.options[0]!.reference_image = outfitReference;
      const { user, repository } = setup(current);
      await filterStatus(user, 'Đã hủy');
      const detail = await openDetail(user);
      const outfit = within(detail).getByRole('radio', { name: /Áo dài/ });
      expect(outfit).toBeDisabled();
      expect(outfit).toHaveAttribute('aria-checked', 'true');
      expect(within(outfit).getByRole('img')).toHaveAttribute('src', outfitReference.url);
      expect(within(detail).getAllByText('2 phiếu')).toHaveLength(2);
      for (const option of within(detail).getAllByRole('radio')) expect(option).toBeDisabled();
      expectNoChanges(detail);
      expect(repository.execute).not.toHaveBeenCalled();
    });

    it('retains the exact historical confirmed layout and photo after cancellation', async () => {
      const current = pairedState(true);
      const proposal = current.proposals[0]!;
      proposal.status = 'CANCELLED';
      proposal.instruction = 'Giữ nguyên ghi chú của bộ trang phục đã chốt.';
      proposal.rounds[0]!.status = 'CANCELLED';
      const wrongReference = { ...outfitReference, url: 'https://images.example.com/wrong.jpg' };
      proposal.questions[1]!.options[0]!.reference_image = wrongReference;
      proposal.questions[1]!.options[1]!.reference_image = outfitReference;
      current.decisions = [
        {
          id: 'recorded',
          proposal_id: proposal.id,
          scope_key: proposal.scope_key,
          scope_version: 2,
          active: false,
          values: {
            COLOR: structuredClone(proposal.questions[0]!.options[1]!.value),
            GARMENT: structuredClone(proposal.questions[1]!.options[1]!.value),
          },
          origins: { COLOR: 'POLL', GARMENT: 'POLL' },
        },
        {
          id: 'different-scope',
          proposal_id: proposal.id,
          scope_key: 'DAY:2026-12-19',
          scope_version: 99,
          active: false,
          values: {
            COLOR: structuredClone(proposal.questions[0]!.options[0]!.value),
            GARMENT: structuredClone(proposal.questions[1]!.options[0]!.value),
          },
          origins: { COLOR: 'POLL', GARMENT: 'POLL' },
        },
        {
          id: 'another-proposal',
          proposal_id: 'another-proposal',
          scope_key: proposal.scope_key,
          scope_version: 100,
          active: true,
          values: {
            COLOR: structuredClone(proposal.questions[0]!.options[0]!.value),
            GARMENT: structuredClone(proposal.questions[1]!.options[0]!.value),
          },
          origins: { COLOR: 'DIRECT', GARMENT: 'DIRECT' },
        },
      ];
      const notices = vi.fn(async () => ({ by_activity: [] }));
      const { user, repository } = setup(current, { notices });
      await filterStatus(user, 'Đã hủy');
      const detail = await openDetail(user);
      expect(within(detail).getByRole('heading', { name: 'Áo dài' })).toBeVisible();
      expect(within(detail).getByText('Bảng màu đã chọn')).toBeVisible();
      expect(within(detail).getByText('#6F4BA3', { exact: true })).toBeVisible();
      expect(within(detail).getByText(proposal.instruction)).toBeVisible();
      expect(within(detail).getByText('Đã hủy', { exact: true })).toBeVisible();
      expect(within(detail).getByRole('img')).toHaveAttribute('src', outfitReference.url);
      expect(within(detail).queryByRole('radio')).not.toBeInTheDocument();
      expectNoChanges(detail);
      expect(notices).not.toHaveBeenCalled();
      expect(repository.execute).not.toHaveBeenCalled();
    });

    it('does not turn a cancelled unconfirmed poll into another scope or proposal’s chosen outfit', async () => {
      const current = pairedState(true);
      const proposal = current.proposals[0]!;
      proposal.status = 'CANCELLED';
      proposal.rounds[0]!.status = 'CANCELLED';
      proposal.rounds[0]!.my_answers = {};
      proposal.rounds[0]!.tally.COLOR = {
        counts: { 'color-1': 4 },
        total_votes: 4,
        winning_option_ids: ['color-1'],
      };
      current.decisions = [
        {
          id: 'wrong-scope',
          proposal_id: proposal.id,
          scope_key: 'DAY:2026-12-19',
          scope_version: 2,
          active: false,
          values: {
            COLOR: structuredClone(proposal.questions[0]!.options[1]!.value),
            GARMENT: structuredClone(proposal.questions[1]!.options[1]!.value),
          },
          origins: { COLOR: 'POLL', GARMENT: 'POLL' },
        },
        {
          id: 'wrong-proposal',
          proposal_id: 'different',
          scope_key: proposal.scope_key,
          scope_version: 3,
          active: true,
          values: {
            COLOR: structuredClone(proposal.questions[0]!.options[1]!.value),
            GARMENT: structuredClone(proposal.questions[1]!.options[1]!.value),
          },
          origins: { COLOR: 'POLL', GARMENT: 'POLL' },
        },
      ];
      const { user, repository } = setup(current);
      await filterStatus(user, 'Đã hủy');
      const detail = await openDetail(user);
      expect(within(detail).queryByText('Bảng màu đã chọn')).not.toBeInTheDocument();
      const options = within(detail).getAllByRole('radio');
      expect(options).toHaveLength(2);
      for (const option of options) {
        expect(option).toHaveAttribute('aria-checked', 'false');
        expect(option).toBeDisabled();
      }
      expectNoChanges(detail);
      expect(repository.execute).not.toHaveBeenCalled();
    });

    it.each(['VOTING', 'CONFIRMED', 'CANCELLED'] as const)(
      'retains the same %s detail after hiding the card',
      async (status) => {
        const current = pairedState(true);
        const proposal = current.proposals[0]!;
        proposal.status = status;
        proposal.questions[1]!.options[1]!.reference_image = outfitReference;
        proposal.rounds[0]!.questions = structuredClone(proposal.questions);
        proposal.rounds[0]!.my_answers = { COLOR: 'color-1', GARMENT: 'garment-1' };
        if (status === 'CANCELLED') proposal.rounds[0]!.status = 'CANCELLED';
        if (status === 'CONFIRMED')
          current.decisions = [
            {
              id: 'selected',
              proposal_id: proposal.id,
              scope_key: proposal.scope_key,
              scope_version: 1,
              active: true,
              values: {
                COLOR: structuredClone(proposal.questions[0]!.options[1]!.value),
                GARMENT: structuredClone(proposal.questions[1]!.options[1]!.value),
              },
              origins: { COLOR: 'POLL', GARMENT: 'POLL' },
            },
          ];
        const { user, repository } = setup(current);
        if (status === 'CANCELLED') await filterStatus(user, 'Đã hủy');
        const normal = await openDetail(user);
        const presentation = (dialog: HTMLElement) => ({
          headings: within(dialog)
            .getAllByRole('heading')
            .map((heading) => heading.textContent),
          images: Array.from(dialog.querySelectorAll('img')).map((image) =>
            image.getAttribute('src'),
          ),
          options: within(dialog)
            .queryAllByRole('radio')
            .map((option) => [
              option.getAttribute('aria-label'),
              option.getAttribute('aria-checked'),
            ]),
          buttons: within(dialog)
            .getAllByRole('button')
            .map((button) => [button.textContent, button.hasAttribute('disabled')]),
        });
        const originalPresentation = presentation(normal);
        await user.click(within(normal).getAllByRole('button', { name: 'Đóng' }).at(-1)!);
        await user.click(screen.getByRole('button', { name: 'Thao tác trang phục: Đại Nội' }));
        await user.click(screen.getByRole('menuitem', { name: 'Ẩn trang phục' }));
        await filterStatus(user, 'Đã ẩn');
        const hidden = await openDetail(user);
        expect(presentation(hidden)).toEqual(originalPresentation);
        if (status === 'VOTING') {
          expect(within(hidden).getByRole('button', { name: 'Đổi phiếu' })).toBeDisabled();
          await user.click(within(hidden).getByRole('radio', { name: 'Áo dài · Trắng' }));
          expect(within(hidden).getByRole('button', { name: 'Đổi phiếu' })).toBeEnabled();
        } else if (status === 'CONFIRMED')
          expect(within(hidden).getByRole('button', { name: 'Đề xuất thay đổi' })).toBeEnabled();
        else expectNoChanges(hidden);
        expect(repository.execute).not.toHaveBeenCalled();
      },
    );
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
    expect(screen.queryByText('Chưa có trang phục')).not.toBeInTheDocument();
    expect(screen.queryByText('Legacy rules')).not.toBeInTheDocument();
    expect(screen.queryByText('Quy ước đang áp dụng')).not.toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: /^Áo nhóm cả chuyến/ }));
    const detail = screen.getByRole('dialog', { name: 'Áo nhóm cả chuyến' });
    expect(within(detail).getByText(/Tím #6F4BA3 và trắng #FFFFFF/).textContent).toBe(description);
    expect(within(detail).getByText('Trang phục đã lưu này hiện chỉ có thể xem.')).toBeVisible();
    expect(within(detail).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
    await user.click(within(detail).getAllByRole('button', { name: 'Đóng' }).at(-1)!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the empty state when only superseded confirmed records remain in history', async () => {
    const current = confirmedState();
    current.decisions[0]!.active = false;
    current.legacy = [
      {
        id: 'historical-mirror',
        label: 'Quy ước cũ',
        scope_type: 'TRIP',
        reserves_scope: false,
      },
    ];
    const before = structuredClone(current);
    const { repository } = setup(current);
    expect(await screen.findByText('Chưa có trang phục nào')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Quy ước cũ/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Đại Nội/ })).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
    expect(current).toEqual(before);
  });

  it('keeps historical mirrors out of confirmed cards after saving an edit proposal', async () => {
    const current = confirmedState({ rounds: [] });
    const official = structuredClone(current.proposals[0]!);
    const decisions = structuredClone(current.decisions);
    const { user, repository } = setup(current, {
      execute: vi.fn<DresscodeRepository['execute']>(async (_tripId, _version, command) => {
        if (command.kind !== 'save') throw Error(`Unexpected edit command: ${command.kind}`);
        current.proposals.push({
          ...structuredClone(official),
          ...structuredClone(command.input),
          id: 'pending-change',
          title: 'Đề xuất sửa Đại Nội',
          status: 'DRAFT',
          version: 1,
          rounds: [],
          ready_results: {},
          questions: command.input.questions.map((question) => ({
            ...question,
            options: question.options.map((option, index) => ({
              ...option,
              id: option.id ?? `${question.attribute}-${index}`,
            })),
          })),
        });
        current.legacy = ['first-mirror', 'second-mirror'].map((id) => ({
          id,
          label: 'Trang phục đã thay thế',
          scope_type: 'TRIP',
          reserves_scope: false,
        }));
        current.plan_version += 1;
        return { plan_version: current.plan_version, proposal_id: 'pending-change' };
      }),
    });
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Đề xuất thay đổi' }),
    );
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu nháp' }));
    const pending = await screen.findByRole('dialog', { name: 'Đề xuất sửa Đại Nội' });
    await user.click(within(pending).getAllByRole('button', { name: 'Đóng' }).at(-1)!);
    const list = screen.getByRole('list', { name: 'Trang phục' });
    const cardName = /^(Đại Nội|Đề xuất sửa Đại Nội|Trang phục đã thay thế)/;
    expect(within(list).getAllByRole('button', { name: cardName })).toHaveLength(2);
    expect(within(list).getByRole('button', { name: /^Đề xuất sửa Đại Nội/ })).toBeVisible();
    expect(screen.queryByText('Trang phục đã thay thế')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Đã chốt' }));
    expect(within(list).getAllByRole('button', { name: cardName })).toHaveLength(1);
    expect(within(list).getByRole('button', { name: /^Đại Nội/ })).toBeVisible();
    expect(current.decisions).toEqual(decisions);
    expect(repository.execute).toHaveBeenCalledOnce();
  });

  it('filters saved and new dress codes together by status', async () => {
    const current = state();
    current.legacy = [{ id: 'saved', label: 'Áo nhóm đã lưu', scope_type: 'TRIP' }];
    const { user } = setup(current);
    const list = await screen.findByRole('list', { name: 'Trang phục' });
    expect(within(list).getByRole('button', { name: /^Đại Nội/ })).toBeVisible();
    expect(within(list).getByRole('button', { name: /^Áo nhóm đã lưu/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Đang bình chọn' }));
    expect(screen.queryByRole('button', { name: /^Áo nhóm đã lưu/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Đại Nội/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Đã chốt' }));
    expect(screen.getByRole('button', { name: /^Áo nhóm đã lưu/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Đại Nội/ })).not.toBeInTheDocument();
  });

  it('keeps activity search and status applied to saved dress codes across views', async () => {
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
    const search = screen.getByRole('searchbox', { name: 'Tìm trang phục' });
    await user.type(search, 'Lần ghé buổi tối');
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Đã chốt' }));
    expect(screen.queryByRole('button', { name: /^Áo sơ mi cả chuyến/ })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Trang phục' })).getByText(/Lần ghé buổi tối/),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(search).toHaveValue('Lần ghé buổi tối');
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    expect(screen.getByRole('menuitemradio', { name: /^Đã chốt/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /^Áo nhóm đã lưu/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Áo sơ mi cả chuyến/ })).not.toBeInTheDocument();
    await user.clear(search);
    expect(screen.getByRole('button', { name: /^Áo sơ mi cả chuyến/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Đại Nội/ })).not.toBeInTheDocument();
  });

  it('saves a direct choice in one action then confirms the server-assigned option without opening a poll', async () => {
    let current = state();
    current.proposals = [];
    current.legacy = [
      {
        id: 'historical-style',
        label: 'Quy ước cũ',
        scope_type: 'TRIP',
        reserves_scope: false,
      },
    ];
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
    const dialog = await chooseCreationMode(user);
    await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
    await user.click(
      within(within(dialog).getByRole('group', { name: 'Cách chọn trang phục' })).getByRole(
        'button',
        { name: 'Tự tạo trang phục' },
      ),
    );
    await user.type(within(dialog).getByLabelText('Tên trang phục'), 'Màu áo nhóm');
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

  it('shows suggested swatches after choosing the poll scope', async () => {
    const current = state();
    current.proposals = [];
    current.legacy = [
      {
        id: 'historical-style',
        label: 'Quy ước cũ',
        scope_type: 'TRIP',
        reserves_scope: false,
      },
    ];
    const { user, repository } = setup(current);
    const dialog = await chooseCreationMode(user, 'poll');
    const mode = within(dialog).getByRole('group', { name: 'Cách tạo trang phục' });
    expect(screen.getByRole('dialog', { name: 'Tạo trang phục' })).toBe(dialog);
    expect(within(mode).getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).queryByRole('button', { name: 'Trắng #FFFFFF' })).not.toBeInTheDocument();
    expect(repository.recommendations).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
    await user.click(
      within(within(dialog).getByRole('group', { name: 'Cách chọn trang phục' })).getByRole(
        'button',
        { name: 'Tự tạo trang phục' },
      ),
    );
    const white = await within(dialog).findByRole('button', { name: 'Trắng #FFFFFF' });
    const purple = within(dialog).getByRole('button', { name: 'Tím #6F4BA3' });
    expect(white).toBeVisible();
    expect(purple).toBeVisible();
    expect(white).toHaveAttribute('aria-pressed', 'false');
    await user.click(white);
    await user.click(purple);
    expect(white).toHaveAttribute('aria-pressed', 'false');
    expect(purple).toHaveAttribute('aria-pressed', 'true');
    const draft = within(dialog).getByRole('complementary', { name: 'Bản nháp bình chọn' });
    expect(within(draft).queryByRole('button', { name: /^Bỏ phương án / })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Màu đã chọn')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('img')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('offers a poll but no direct creation action to a non-owner editor', async () => {
    const { user, repository } = setup(state({}, false));
    await user.click(await screen.findByRole('button', { name: 'Tạo trang phục' }));
    expect(screen.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
    const chooser = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(within(chooser).getByRole('button', { name: 'Tạo bình chọn' })).toBeVisible();
    expect(
      within(chooser).queryByRole('heading', { name: 'Trang phục áp dụng khi nào?' }),
    ).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
    expect(repository.recommendations).not.toHaveBeenCalled();
    await user.click(within(chooser).getByRole('button', { name: 'Tạo bình chọn' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(
      within(dialog).getByRole('heading', { name: 'Trang phục áp dụng khi nào?' }),
    ).toBeVisible();
    expect(within(dialog).queryByText('Bạn muốn tạo bằng cách nào?')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      within(dialog).queryByRole('button', { name: 'Thêm trực tiếp' }),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Đại Nội');
    expect(within(dialog).getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Cả ngày' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
    expect(within(dialog).getByRole('button', { name: 'Tạo bình chọn' })).toBeVisible();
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

  it('orders independent choices by their displayed votes with stable ties and submits the sorted outfit ID', async () => {
    const current = state({}, false);
    const proposal = current.proposals[0]!;
    const ids = ['zero', 'tie-first', 'highest', 'tie-second', 'missing'];
    proposal.questions = [
      {
        attribute: 'COLOR',
        options: ids.map((id, index) => ({
          id: `color-${id}`,
          label: `Màu ${index + 1}`,
          value: {
            mode: 'FIXED',
            primary_color: { name_vi: `Màu ${index + 1}`, hex: '#FFFFFF' },
          },
        })),
      },
      {
        attribute: 'GARMENT',
        options: ids.map((id, index) => ({
          id: `outfit-${id}`,
          label: `Kiểu ${index + 1}`,
          value: { mode: 'REQUIRED', name: `Kiểu ${index + 1}` },
        })),
      },
    ];
    proposal.ready_results.COLOR = {
      counts: {
        'color-zero': 0,
        'color-tie-first': 2,
        'color-highest': 5,
        'color-tie-second': 2,
      },
      total_votes: 9,
      winning_option_ids: ['color-highest'],
    };
    const round = proposal.rounds[0]!;
    round.attributes = ['GARMENT'];
    round.completed_member_count = 9;
    round.eligible_voter_count = 10;
    round.tally = {
      COLOR: {
        counts: { 'color-zero': 9 },
        total_votes: 9,
        winning_option_ids: ['color-zero'],
      },
      GARMENT: {
        counts: {
          'outfit-zero': 0,
          'outfit-tie-first': 2,
          'outfit-highest': 5,
          'outfit-tie-second': 2,
        },
        total_votes: 9,
        winning_option_ids: ['outfit-highest'],
      },
    };
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    const colorRadios = within(detail)
      .getAllByRole('radio')
      .filter((radio): radio is HTMLInputElement => radio instanceof HTMLInputElement);
    expect(colorRadios.map((radio) => radio.value)).toEqual([
      'color-highest',
      'color-tie-first',
      'color-tie-second',
      'color-zero',
      'color-missing',
    ]);
    const outfits = within(
      within(detail).getByRole('radiogroup', { name: 'Trang phục' }),
    ).getAllByRole('radio');
    expect(outfits.map((outfit) => outfit.getAttribute('aria-label'))).toEqual([
      'Kiểu 3 Bắt buộc',
      'Kiểu 2 Bắt buộc',
      'Kiểu 4 Bắt buộc',
      'Kiểu 1 Bắt buộc',
      'Kiểu 5 Bắt buộc',
    ]);
    expect(outfits[0]).toHaveAttribute('tabindex', '0');
    expect(proposal.questions[0]!.options.map((option) => option.id)).toEqual(
      ids.map((id) => `color-${id}`),
    );
    expect(proposal.questions[1]!.options.map((option) => option.id)).toEqual(
      ids.map((id) => `outfit-${id}`),
    );
    await user.click(outfits[0]!);
    await user.click(within(detail).getByRole('button', { name: 'Lưu phiếu' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        current.trip_id,
        1,
        {
          kind: 'vote',
          poll_id: 'poll',
          answers: [{ attribute: 'GARMENT', option_id: 'outfit-highest' }],
        },
        expect.any(String),
      ),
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

  it('keeps the outfit answer when changing the colour vote to free choice', async () => {
    const current = state({}, false);
    current.proposals[0]!.questions[0]!.options.push({
      id: 'free-color',
      label: 'Tự do',
      value: { mode: 'FREE' },
    });
    current.proposals[0]!.rounds[0]!.my_answers = { COLOR: 'purple', GARMENT: 'aodai' };
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    await user.click(within(detail).getByRole('radio', { name: /Tự do/ }));
    expect(within(detail).getByRole('radio', { name: /Áo dài/ })).toBeChecked();
    await user.click(within(detail).getByRole('button', { name: 'Đổi phiếu' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        current.trip_id,
        1,
        {
          kind: 'vote',
          poll_id: 'poll',
          answers: [
            { attribute: 'COLOR', option_id: 'free-color' },
            { attribute: 'GARMENT', option_id: 'aodai' },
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
    expect(within(detail).queryByText('Nguồn quyết định')).not.toBeInTheDocument();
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

  it('explains the deadline or participation condition on hover even when the unfinished poll already has votes', async () => {
    const current = state();
    current.proposals[0]!.rounds[0]!.completed_member_count = 1;
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = within(screen.getByRole('dialog', { name: 'Đại Nội' }));
    const confirm = detail.getByRole('button', { name: 'Chốt kết quả' });
    expect(confirm).toBeDisabled();
    const conditions = detail.getByLabelText('Điều kiện để chốt kết quả');
    await user.hover(conditions);
    const hint = await screen.findByRole('tooltip');
    expect(hint).toHaveTextContent(
      'Chờ cuộc bình chọn kết thúc hoặc tất cả thành viên đều tham gia bình chọn.',
    );
    expect(hint).not.toHaveTextContent('Cần có phiếu hợp lệ');
    await user.click(conditions);
    expect(confirm).toBeDisabled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('makes disabled confirmation conditions keyboard accessible and dismisses them with Escape', async () => {
    const current = state();
    current.proposals[0]!.rounds[0]!.completed_member_count = 1;
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    const conditions = within(detail).getByLabelText('Điều kiện để chốt kết quả');
    expect(conditions).toHaveAttribute('tabindex', '0');
    conditions.focus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Chờ cuộc bình chọn kết thúc hoặc tất cả thành viên đều tham gia bình chọn.',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
    expect(conditions).toHaveFocus();
    expect(detail).toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('omits a disabled-condition hint when the poll is ready to confirm', async () => {
    const { user, repository } = setup(state());
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = within(screen.getByRole('dialog', { name: 'Đại Nội' }));
    const confirm = detail.getByRole('button', { name: 'Chốt kết quả' });
    expect(confirm).toBeEnabled();
    const conditions = confirm.parentElement!;
    expect(conditions).not.toHaveAttribute('tabindex');
    await user.hover(conditions);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('honours a server confirmation guard even when the live poll has reached 100%', async () => {
    const { user, repository } = setup(
      state({ can_confirm: false, cannot_confirm_reason: 'BASE_DECISION_CHANGED' }),
    );
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    expect(screen.getByRole('button', { name: 'Chốt kết quả' })).toBeDisabled();
    await user.hover(screen.getByLabelText('Điều kiện để chốt kết quả'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Trang phục đang áp dụng đã thay đổi. Hãy tải lại dữ liệu và kiểm tra đề xuất trước khi chốt.',
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('explains an unrecognized server confirmation guard without exposing its internal reason code', async () => {
    const { user, repository } = setup(
      state({ can_confirm: false, cannot_confirm_reason: 'OTHER_SERVER_GUARD' }),
    );
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.hover(screen.getByLabelText('Điều kiện để chốt kết quả'));
    const hint = await screen.findByRole('tooltip');
    expect(hint).toHaveTextContent(
      'Đề xuất hiện chưa thể chốt. Hãy tải lại dữ liệu để kiểm tra trạng thái mới nhất.',
    );
    expect(hint).not.toHaveTextContent('OTHER_SERVER_GUARD');
    expect(screen.getByRole('button', { name: 'Chốt kết quả' })).toBeDisabled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('explains that a voting proposal needs a valid poll round before it can be confirmed', async () => {
    const { user, repository } = setup(state({ rounds: [] }));
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.hover(screen.getByLabelText('Điều kiện để chốt kết quả'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Cần mở một vòng bình chọn và có kết quả hợp lệ trước khi chốt.',
    );
    expect(screen.getByRole('button', { name: 'Chốt kết quả' })).toBeDisabled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('explains which prerequisite prevents saving an incomplete direct draft', async () => {
    const { user, repository } = setup(state({ status: 'DRAFT', rounds: [] }));
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const conditions = screen.getByLabelText('Điều kiện để lưu trang phục');
    await user.hover(conditions);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Chọn đủ các nội dung của trang phục trước khi lưu.',
    );
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeDisabled();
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
    await user.hover(screen.getByLabelText('Điều kiện để lưu trang phục'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Nội dung tại phạm vi này đã được nhóm bình chọn. Hãy tạo bình chọn lại để thay đổi.',
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it.each([
    ['AUTO', null],
    ['MANUAL', 'EVENING'],
  ] as const)(
    'omits session assignment controls for editors with %s activities',
    async (source, manual) => {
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
      await screen.findByRole('button', { name: /^Đại Nội/ });
      expect(screen.queryByText('Sắp buổi cho hoạt động')).not.toBeInTheDocument();
      expect(screen.queryByRole('combobox', { name: /Đại Nội buổi sáng/ })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
      expect(screen.getByText('Đại Nội buổi sáng', { exact: true })).toBeVisible();
      expect(screen.queryByText('Sắp buổi cho hoạt động')).not.toBeInTheDocument();
      expect(repository.execute).not.toHaveBeenCalled();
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
    expect(screen.queryByText('Nguồn quyết định')).not.toBeInTheDocument();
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
    const conditions = within(detail).getByLabelText('Điều kiện để chốt kết quả');
    await user.hover(conditions);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Cần có phiếu hợp lệ cho đủ nội dung bình chọn. Hãy mở bình chọn lại phần còn thiếu.',
    );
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
    await user.type(within(dialog).getByLabelText('Tên concept / kiểu dáng'), 'Áo dài');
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

  it.each([false, true])(
    'locks existing published options immediately and still permits new options (has votes: %s)',
    async (hasVotes) => {
      const current = state({ content_locked: hasVotes });
      if (!hasVotes) {
        current.proposals[0]!.rounds[0]!.tally = {};
        current.proposals[0]!.rounds[0]!.completed_member_count = 0;
      }
      const { user, repository } = setup(current);
      await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
      const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
      expect(
        within(detail).getByRole('button', { name: 'Đề xuất trang phục bằng ảnh' }),
      ).toBeEnabled();
      expect(
        within(detail).queryByText(
          'Sau khi tạo bình chọn, phương án đã thêm không thể sửa hoặc xóa. Bạn có thể thêm phương án mới khi bình chọn còn mở.',
        ),
      ).not.toBeInTheDocument();
      expect(
        within(detail).queryByRole('button', { name: 'Sửa bản nháp' }),
      ).not.toBeInTheDocument();
      expect(
        within(detail).queryByRole('button', { name: /Bỏ phương án/ }),
      ).not.toBeInTheDocument();
      expect(repository.execute).not.toHaveBeenCalled();
    },
  );

  it('adds a new option after voting without changing existing choices or submitting another vote', async () => {
    const current = state({ content_locked: true }, false);
    current.permissions.can_edit = false;
    const proposal = current.proposals[0]!;
    const round = proposal.rounds[0]!;
    round.my_answers = { COLOR: 'purple', GARMENT: 'aodai' };
    const originalQuestions = structuredClone(proposal.questions);
    const originalAnswers = structuredClone(round.my_answers);
    const originalTally = structuredClone(round.tally);
    const { user, repository } = setup(current, {
      execute: vi.fn<DresscodeRepository['execute']>(async (_tripId, _version, command) => {
        if (command.kind !== 'add-option') throw Error(`Unexpected command: ${command.kind}`);
        proposal.questions
          .find((question) => question.attribute === command.attribute)!
          .options.push({
            id: 'new-shirt',
            label: command.label,
            value: command.value,
            media_ids: command.media_ids,
          });
        current.plan_version += 1;
        return { plan_version: current.plan_version, proposal_id: proposal.id };
      }),
    });
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    await user.click(screen.getByRole('button', { name: 'Đề xuất trang phục bằng ảnh' }));
    const contribution = screen.getByRole('dialog', { name: 'Đề xuất trang phục bằng ảnh' });
    await user.type(within(contribution).getByLabelText('Tên concept / kiểu dáng'), 'Sơ mi mới');
    await user.click(within(contribution).getByRole('button', { name: 'Gửi phương án' }));
    await waitFor(() => expect(repository.execute).toHaveBeenCalledOnce());
    const detail = await screen.findByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).getByRole('radio', { name: /Sơ mi mới/ })).toBeVisible();
    expect(within(detail).getByRole('radio', { name: /Áo dài/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    for (const question of originalQuestions) {
      expect(
        proposal.questions.find((item) => item.attribute === question.attribute)!.options,
      ).toEqual(expect.arrayContaining(question.options));
    }
    expect(round.my_answers).toEqual(originalAnswers);
    expect(round.tally).toEqual(originalTally);
    expect(vi.mocked(repository.execute).mock.calls.map((call) => call[2].kind)).toEqual([
      'add-option',
    ]);
  });

  it('allows a member to append a complete option after voting without exposing published option edits', async () => {
    const current = state({ content_locked: true }, false);
    current.permissions.can_edit = false;
    const proposal = current.proposals[0]!;
    for (const question of proposal.questions)
      question.options[0]!.combination_id = 'original-pair';
    proposal.rounds[0]!.my_answers = { COLOR: 'purple', GARMENT: 'aodai' };
    const before = structuredClone(proposal);
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    const detail = screen.getByRole('dialog', { name: 'Đại Nội' });
    expect(within(detail).getByRole('radio', { name: /Áo dài.*Tím/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(within(detail).getByRole('button', { name: 'Thêm phương án hoàn chỉnh' }));
    const contribution = screen.getByRole('dialog', { name: 'Thêm phương án trang phục' });
    expect(
      within(contribution).queryByRole('button', { name: /Bỏ phương án/ }),
    ).not.toBeInTheDocument();
    await user.click(within(contribution).getByRole('button', { name: 'Tạo kiểu mới' }));
    await user.type(within(contribution).getByLabelText('Tên concept / kiểu dáng'), 'Sơ mi xanh');
    await user.click(
      within(within(contribution).getByRole('group', { name: 'Màu được gợi ý' })).getByRole(
        'button',
        { name: 'Tự do' },
      ),
    );
    await user.click(within(contribution).getByRole('button', { name: 'Gửi phương án' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        current.trip_id,
        1,
        expect.objectContaining({
          kind: 'add-combination',
          proposal_id: proposal.id,
          color: { label: 'Tự do', value: { mode: 'FREE' } },
          garment: expect.objectContaining({
            label: 'Sơ mi xanh',
            value: { mode: 'REQUIRED', name: 'Sơ mi xanh' },
          }),
        }),
        expect.any(String),
      ),
    );
    expect(proposal).toEqual(before);
    expect(repository.execute).toHaveBeenCalledOnce();
  });

  it('dismisses a stale contribution form when its poll expires', async () => {
    const current = state();
    const proposal = current.proposals[0]!;
    const repository: DresscodeRepository = {
      get: vi.fn(),
      preview: vi.fn(),
      execute: vi.fn(),
      recommendations: vi.fn(async () => ({ colors: [] })),
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onCommand = vi.fn(async () => undefined);
    const detail = (now: number) => (
      <QueryClientProvider client={client}>
        <TooltipProvider delayDuration={0}>
          <ProposalDetail
            proposal={proposal}
            state={current}
            repository={repository}
            now={now}
            busy={false}
            onCommand={onCommand}
            onEdit={vi.fn()}
            onClose={vi.fn()}
          />
        </TooltipProvider>
      </QueryClientProvider>
    );
    const view = render(detail(Date.now()));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Đề xuất trang phục bằng ảnh' }));
    expect(screen.getByRole('dialog', { name: 'Đề xuất trang phục bằng ảnh' })).toBeVisible();
    view.rerender(detail(Date.parse(proposal.rounds[0]!.closes_at)));
    expect(
      screen.queryByRole('dialog', { name: 'Đề xuất trang phục bằng ảnh' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Đại Nội' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Đề xuất trang phục bằng ảnh' }),
    ).not.toBeInTheDocument();
    expect(onCommand).not.toHaveBeenCalled();
  });

  it('keeps published options immutable when the original voter leaves and the live tally becomes zero', async () => {
    const current = state({ content_locked: true });
    current.proposals[0]!.rounds[0]!.tally = {};
    current.proposals[0]!.rounds[0]!.completed_member_count = 0;
    const { user } = setup(current);
    await user.click(await screen.findByRole('button', { name: /^Đại Nội/ }));
    expect(screen.getByRole('button', { name: 'Đề xuất trang phục bằng ảnh' })).toBeEnabled();
    expect(
      screen.queryByText(
        'Sau khi tạo bình chọn, phương án đã thêm không thể sửa hoặc xóa. Bạn có thể thêm phương án mới khi bình chọn còn mở.',
      ),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sửa bản nháp' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bỏ phương án/ })).not.toBeInTheDocument();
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
