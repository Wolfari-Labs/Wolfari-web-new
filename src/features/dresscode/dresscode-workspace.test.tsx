import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { tripDates } from '@/features/plan/itinerary-model';
import { DresscodeWorkspace } from './dresscode-workspace';
import type { OutfitDiscoveryIntent } from './outfit-discovery-model';
import type {
  DresscodeRepository,
  OutfitReferenceImage,
  Proposal,
  Workflow,
} from './dresscode-types';

const outfitReference: OutfitReferenceImage = {
  url: 'https://images.example.com/ao-dai.jpg',
  source_url: 'https://example.com/outfits/ao-dai',
  attribution: 'Nguồn ảnh áo dài',
  usage_status: 'REFERENCE_ONLY',
};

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
      <DresscodeWorkspace
        repository={repository}
        trip={MOCK_TRIPS[0]!}
        initialDiscovery={initialDiscovery}
        fallback={<p>Legacy rules</p>}
      />
    </QueryClientProvider>,
  );
  return { repository, user: userEvent.setup() };
}

async function chooseCreationMode(
  user: ReturnType<typeof userEvent.setup>,
  finish: 'direct' | 'poll' = 'direct',
) {
  await user.click(await screen.findByRole('button', { name: 'Tạo Dresscode' }));
  const chooser = screen.getByRole('dialog', { name: 'Tạo Dresscode' });
  await user.click(
    within(chooser).getByRole('button', {
      name: finish === 'direct' ? 'Thêm trực tiếp' : 'Tạo bình chọn',
    }),
  );
  return screen.findByRole('dialog', { name: 'Tạo Dresscode' });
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
    await user.click(dialog.getByRole('radio', { name: 'Áo dài · Trắng' }));
    expect(confirm).toBeEnabled();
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
    ['Xem chi tiết', 'Đại Nội'],
    ['Xóa Dresscode', 'Xóa Dresscode'],
  ])('returns keyboard focus to the action menu after closing %s', async (action, title) => {
    const { user } = setup(state());
    await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
    const trigger = screen.getByRole('button', { name: 'Thao tác Dresscode: Đại Nội' });
    trigger.focus();
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('menuitem', { name: action }));
    const dialog = screen.getByRole('dialog', { name: title });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('returns keyboard focus to the activity plus after closing its editor', async () => {
    const current = state();
    current.activities = [
      {
        id: 'visit',
        title: 'Làng Pháp',
        plan_date: tripDates(MOCK_TRIPS[0]!)[0]!,
        local_hour: 10,
        session: 'MORNING',
        manual_session: null,
        session_source: 'AUTO',
      },
    ];
    const { user } = setup(current);
    await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
    const trigger = screen.getByRole('button', { name: 'Thêm Dresscode riêng: Làng Pháp' });
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('creates a dresscode for the selected activity directly at stage 2', async () => {
    const current = state();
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
    const { user, repository } = setup(current);
    await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
    await user.click(screen.getByRole('button', { name: 'Thêm Dresscode riêng: Làng Pháp' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo Dresscode' });
    expect(within(dialog).getByText(/Bước 2\/2/)).toBeVisible();
    expect(within(dialog).queryByText('Bạn muốn tạo bằng cách nào?')).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Theo địa điểm · Làng Pháp/)).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Cả chuyến' })).not.toBeInTheDocument();
    await user.click(await within(dialog).findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() =>
      expect(repository.execute).toHaveBeenCalledWith(
        MOCK_TRIPS[0]!.id,
        1,
        expect.objectContaining({
          kind: 'save',
          input: expect.objectContaining({
            title: 'Dresscode · Làng Pháp',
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
    const dialog = await screen.findByRole('dialog', { name: 'Tạo Dresscode' });
    expect(within(dialog).getByRole('listitem', { current: 'step' })).toHaveTextContent(
      'Chọn Dresscode',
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
    expect(within(dialog).getByLabelText('Tên Dresscode')).toHaveValue('Đại Nội');
    expect(within(dialog).queryByText('Bạn muốn tạo bằng cách nào?')).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it.each(['VOTING', 'CONFIRMED'] as const)(
    'reviews and deletes a %s dresscode using the current plan version',
    async (status) => {
      const current = state({ status });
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
      let resolveDelete!: () => void;
      const pending = new Promise<void>((resolve) => {
        resolveDelete = resolve;
      });
      const { user, repository } = setup(current, {
        execute: vi.fn(async () => {
          await pending;
          current.proposals[0]!.status = 'CANCELLED';
          return { plan_version: 2 };
        }),
      });
      await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
      await user.click(screen.getByRole('button', { name: 'Thao tác Dresscode: Đại Nội' }));
      await user.click(screen.getByRole('menuitem', { name: 'Xóa Dresscode' }));
      const dialog = screen.getByRole('dialog', { name: 'Xóa Dresscode' });
      expect(within(dialog).getByText('Đại Nội', { exact: true })).toBeVisible();
      expect(repository.execute).not.toHaveBeenCalled();
      const confirm = within(dialog).getByRole('button', { name: 'Xóa' });
      await user.click(confirm);
      expect(confirm).toBeDisabled();
      expect(within(dialog).getAllByRole('button', { name: 'Đóng' }).at(-1)).toBeDisabled();
      expect(repository.execute).toHaveBeenCalledWith(
        MOCK_TRIPS[0]!.id,
        1,
        { kind: 'delete', proposal_id: 'p' },
        expect.any(String),
      );
      resolveDelete();
      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: 'Xóa Dresscode' })).not.toBeInTheDocument(),
      );
      expect(
        screen.queryByRole('button', { name: 'Thao tác Dresscode: Đại Nội' }),
      ).not.toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Theo lịch trình' })).toHaveFocus(),
      );
    },
  );

  it('keeps a failed delete review open and displays the error inside it', async () => {
    const { user, repository } = setup(state(), {
      execute: vi.fn(async () => {
        throw new ApiError({ status: 403, code: 'FORBIDDEN' });
      }),
    });
    await user.click(await screen.findByRole('button', { name: 'Theo lịch trình' }));
    await user.click(screen.getByRole('button', { name: 'Thao tác Dresscode: Đại Nội' }));
    await user.click(screen.getByRole('menuitem', { name: 'Xóa Dresscode' }));
    const dialog = screen.getByRole('dialog', { name: 'Xóa Dresscode' });
    await user.click(within(dialog).getByRole('button', { name: 'Xóa' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Bạn không còn quyền thực hiện thao tác này.',
    );
    expect(repository.execute).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByRole('button', { name: 'Xóa' })).toBeEnabled();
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
      const create = await screen.findByRole('button', { name: 'Tạo Dresscode' });
      expect(screen.getAllByRole('button', { name: 'Tạo Dresscode' })).toHaveLength(1);
      expect(screen.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Tạo bình chọn' })).not.toBeInTheDocument();
      await user.click(create);
      const chooser = screen.getByRole('dialog', { name: 'Tạo Dresscode' });
      expect(within(chooser).getByRole('button', { name: 'Thêm trực tiếp' })).toBeVisible();
      expect(within(chooser).getByRole('button', { name: 'Tạo bình chọn' })).toBeVisible();
      expect(
        within(chooser).queryByRole('heading', { name: 'Dresscode áp dụng khi nào?' }),
      ).not.toBeInTheDocument();
      expect(within(chooser).queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
      expect(repository.library).not.toHaveBeenCalled();
      expect(repository.recommendations).not.toHaveBeenCalled();
      expect(repository.preview).not.toHaveBeenCalled();
      expect(repository.execute).not.toHaveBeenCalled();
      const backgroundFocus = vi.fn();
      create.addEventListener('focus', backgroundFocus);
      await user.click(within(chooser).getByRole('button', { name: choice }));
      const dialog = screen.getByRole('dialog', { name: 'Tạo Dresscode' });
      await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
      expect(backgroundFocus).not.toHaveBeenCalled();
      create.removeEventListener('focus', backgroundFocus);
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      expect(
        within(dialog).getByRole('heading', { name: 'Dresscode áp dụng khi nào?' }),
      ).toBeVisible();
      const modes = within(dialog).getByRole('group', { name: 'Cách tạo Dresscode' });
      const selectedMode = finish === 'direct' ? 'Thêm trực tiếp' : 'Bình chọn';
      expect(within(modes).getByRole('button', { name: selectedMode })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(within(dialog).getByRole('button', { name: 'Tiếp tục' })).toBeVisible();
      expect(
        within(dialog).queryByRole('button', { name: 'Tạo bình chọn' }),
      ).not.toBeInTheDocument();
      expect(repository.library).not.toHaveBeenCalled();
      expect(repository.recommendations).not.toHaveBeenCalled();
      expect(within(dialog).getByRole('alert')).toHaveTextContent('Đại Nội');
      expect(within(dialog).getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
      await user.click(within(dialog).getByRole('button', { name: 'Cả ngày' }));
      expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
      expect(within(dialog).getByRole('listitem', { current: 'step' })).toHaveTextContent(
        'Chọn Dresscode',
      );
      expect(within(dialog).getByRole('button', { name: action })).toBeVisible();
      expect(within(modes).getByRole('button', { name: selectedMode })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(repository.execute).not.toHaveBeenCalled();
    },
  );

  it('closes the initial creation choice and restores header focus, then offers it again on reopening', async () => {
    const { user, repository } = setup(state());
    const create = await screen.findByRole('button', { name: 'Tạo Dresscode' });
    await user.click(create);
    const dialog = screen.getByRole('dialog', { name: 'Tạo Dresscode' });
    expect(within(dialog).getByRole('button', { name: 'Thêm trực tiếp' })).toBeVisible();
    await user.click(within(dialog).getAllByRole('button', { name: 'Đóng' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(create).toHaveFocus();
    await user.click(create);
    expect(
      within(screen.getByRole('dialog', { name: 'Tạo Dresscode' })).getByRole('button', {
        name: 'Tạo bình chọn',
      }),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(create).toHaveFocus();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('closes a selected scope step directly and restores focus to the header action', async () => {
    const { user, repository } = setup(state());
    const create = await screen.findByRole('button', { name: 'Tạo Dresscode' });
    const dialog = await chooseCreationMode(user);
    expect(
      within(dialog).getByRole('heading', { name: 'Dresscode áp dụng khi nào?' }),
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
    expect(screen.queryByRole('button', { name: 'Tạo Dresscode' })).not.toBeInTheDocument();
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
    await user.selectOptions(screen.getByRole('combobox', { name: 'Trạng thái' }), 'VOTING');
    expect(screen.queryByRole('button', { name: /^Áo nhóm đã lưu/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Đại Nội/ })).toBeVisible();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Trạng thái' }), 'CONFIRMED');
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
      within(screen.getByRole('list', { name: 'Trang phục' })).getByText(/Lần ghé buổi tối/),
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
    const dialog = await chooseCreationMode(user);
    await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
    await user.type(within(dialog).getByLabelText('Tên Dresscode'), 'Màu áo nhóm');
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
    const { user, repository } = setup(current);
    const dialog = await chooseCreationMode(user, 'poll');
    const mode = within(dialog).getByRole('group', { name: 'Cách tạo Dresscode' });
    expect(screen.getByRole('dialog', { name: 'Tạo Dresscode' })).toBe(dialog);
    expect(within(mode).getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).queryByRole('button', { name: 'Trắng #FFFFFF' })).not.toBeInTheDocument();
    expect(repository.recommendations).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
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
    await user.click(await screen.findByRole('button', { name: 'Tạo Dresscode' }));
    expect(screen.queryByRole('button', { name: 'Thêm trực tiếp' })).not.toBeInTheDocument();
    const chooser = screen.getByRole('dialog', { name: 'Tạo Dresscode' });
    expect(within(chooser).getByRole('button', { name: 'Tạo bình chọn' })).toBeVisible();
    expect(
      within(chooser).queryByRole('heading', { name: 'Dresscode áp dụng khi nào?' }),
    ).not.toBeInTheDocument();
    expect(repository.execute).not.toHaveBeenCalled();
    expect(repository.recommendations).not.toHaveBeenCalled();
    await user.click(within(chooser).getByRole('button', { name: 'Tạo bình chọn' }));
    const dialog = screen.getByRole('dialog', { name: 'Tạo Dresscode' });
    expect(
      within(dialog).getByRole('heading', { name: 'Dresscode áp dụng khi nào?' }),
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
