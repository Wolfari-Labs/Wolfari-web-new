import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { tripDates } from '@/features/plan/itinerary-model';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { DresscodeBoard } from './dresscode-board';
import { hiddenDresscodesKey } from './dresscode-visibility';
import type { BoardItem } from './dresscode-board-model';
import type {
  Activity,
  DresscodeRepository,
  OutfitReferenceImage,
  Proposal,
  Workflow,
} from './dresscode-types';

const trip = MOCK_TRIPS[0]!;
const [firstDate, secondDate, thirdDate] = tripDates(trip) as [string, string, string, ...string[]];
const names = {
  trip: 'Quy ước cả chuyến',
  day: 'Quy ước ngày đầu',
  session: 'Quy ước buổi sáng',
  visit: 'Trang phục Làng Pháp',
  nextDay: 'Quy ước ngày hai',
  unplanned: 'Trang phục chưa xếp ngày',
  missing: 'Trang phục điểm đã xóa',
  legacy: 'Trang phục lịch sử chưa gán ngày',
};

function proposal(id: string, title: string, outfit: string, extra: Partial<Proposal>): Proposal {
  return {
    id,
    title,
    scope_type: 'TRIP',
    scope_key: 'TRIP',
    selection_mode: 'ALL',
    activity_ids: [],
    required_attributes: ['GARMENT'],
    version: 1,
    status: 'DRAFT',
    questions: [
      {
        attribute: 'GARMENT',
        options: [
          {
            id: `${id}-option`,
            label: outfit,
            value: { mode: 'REQUIRED', name: outfit, accepted_variants: [] },
          },
        ],
      },
    ],
    rounds: [],
    ready_results: {},
    ...extra,
  };
}

function activity(
  id: string,
  title: string,
  planDate: string | null,
  hour: number | null,
): Activity {
  return {
    id,
    title,
    plan_date: planDate,
    local_hour: hour,
    session: hour === null ? null : hour < 12 ? 'MORNING' : 'AFTERNOON',
    manual_session: null,
    session_source: 'AUTO',
  };
}

function workflow(): Workflow {
  const tripProposal = proposal('trip-rule', names.trip, 'Linen Casual', {
    status: 'CONFIRMED',
  });
  const dayProposal = proposal('day-rule', names.day, 'Denim Casual', {
    status: 'CONFIRMED',
    scope_type: 'DAY',
    scope_key: `DAY:${firstDate}`,
    plan_date: firstDate,
  });
  return {
    schema_version: 2,
    trip_id: trip.id,
    plan_version: 7,
    export_revision: 3,
    permissions: { can_edit: true, can_confirm: true, can_vote: true },
    activities: [
      activity('french', 'Làng Pháp', firstDate, 9),
      activity('cafe', 'Quán cà phê ven hồ', firstDate, 14),
      activity('beach', 'Bãi biển ngày hai', secondDate, 10),
      activity('inherited-only', 'Điểm chỉ dùng quy ước cả chuyến', thirdDate, 11),
      activity('unscheduled', 'Điểm chưa gán ngày', null, null),
    ],
    proposals: [
      proposal('gone-rule', names.missing, 'Retro Vintage', {
        status: 'CANCELLED',
        scope_type: 'ACTIVITY',
        scope_key: 'ACTIVITY:deleted-occurrence',
        target_id: 'deleted-occurrence',
      }),
      proposal('visit-rule', names.visit, 'European Royalty', {
        scope_type: 'ACTIVITY',
        scope_key: 'ACTIVITY:french',
        target_id: 'french',
      }),
      proposal('session-rule', names.session, 'Minimalist Casual', {
        status: 'VOTING',
        scope_type: 'SESSION',
        scope_key: `SESSION:${firstDate}:MORNING`,
        plan_date: firstDate,
        session: 'MORNING',
        rounds: [
          {
            id: 'session-poll',
            status: 'OPEN',
            attributes: ['GARMENT'],
            closes_at: '2099-01-01T00:00:00Z',
            eligible_voter_count: 4,
            completed_member_count: 2,
            my_answers: {},
            tally: {},
          },
        ],
      }),
      tripProposal,
      proposal('unplanned-rule', names.unplanned, 'Soft Casual', {
        scope_type: 'ACTIVITY',
        scope_key: 'ACTIVITY:unscheduled',
        target_id: 'unscheduled',
      }),
      proposal('next-day-rule', names.nextDay, 'Smart Casual', {
        status: 'CLOSED',
        scope_type: 'DAY',
        scope_key: `DAY:${secondDate}`,
        plan_date: secondDate,
      }),
      dayProposal,
    ],
    decisions: [tripProposal, dayProposal].map((item) => ({
      id: `${item.id}-decision`,
      proposal_id: item.id,
      scope_key: item.scope_key,
      scope_version: 1,
      active: true,
      values: { GARMENT: item.questions[0]!.options[0]!.value },
      origins: { GARMENT: 'DIRECT' },
    })),
    effective_by_activity: {
      french: {
        garment: {
          mode: 'REQUIRED',
          rule: { mode: 'REQUIRED', name: 'European Royalty', accepted_variants: [] },
        },
      },
      cafe: {
        garment: {
          mode: 'REQUIRED',
          rule: { mode: 'REQUIRED', name: 'Denim Casual', accepted_variants: [] },
        },
      },
      beach: {
        garment: {
          mode: 'REQUIRED',
          rule: { mode: 'REQUIRED', name: 'Linen Casual', accepted_variants: [] },
        },
      },
    },
    legacy: [
      {
        id: 'legacy-unplanned-day',
        label: names.legacy,
        scope_type: 'DAY',
        plan_date: null,
        description: 'Giữ nguyên ghi chú đã lưu',
      },
    ],
  };
}

function setup(
  state = workflow(),
  busy = false,
  onCreate?: (origin?: HTMLButtonElement) => void,
  activeTrip = trip,
) {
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
  const onOpen = vi.fn<(item: BoardItem) => void>();
  const onCancel = vi.fn<(item: BoardItem) => void>();
  const onDelete = vi.fn<(item: BoardItem) => void>();
  const onCreateActivity = vi.fn<(activity: Activity) => void>();
  const board = (value: Workflow, currentTrip: typeof trip) => (
    <DresscodeBoard
      state={value}
      repository={repository}
      trip={currentTrip}
      onOpen={onOpen}
      onCancel={onCancel}
      onDelete={onDelete}
      onCreate={onCreate}
      onCreateActivity={onCreateActivity}
      busy={busy}
    />
  );
  const rendered = render(board(state, activeTrip));
  return {
    ...rendered,
    state,
    repository,
    onOpen,
    onCancel,
    onDelete,
    onCreateActivity,
    user: userEvent.setup(),
    rerenderBoard: (value: Workflow, currentTrip = activeTrip) =>
      rendered.rerender(board(value, currentTrip)),
  };
}

function rowName(title: string) {
  return new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: · |$)`);
}

function rowTitles() {
  return within(screen.getByRole('list', { name: 'Trang phục' }))
    .getAllByRole('listitem')
    .map(
      (row) => within(row).getAllByRole('button')[0]?.getAttribute('aria-label')?.split(' · ')[0],
    );
}

const statusLabels = {
  ALL: 'Tất cả trạng thái',
  NEEDS_VOTE: 'Chưa bình chọn',
  CONFIRMED: 'Đã chốt',
  VOTING: 'Đang bình chọn',
  DRAFT: 'Nháp',
  CLOSED: 'Chờ kết quả',
  CANCELLED: 'Đã hủy',
  HIDDEN: 'Đã ẩn',
} as const;

function statusFilter() {
  return screen.getByRole('menu', { name: 'Trạng thái' });
}

function statusOption(status: keyof typeof statusLabels) {
  return within(statusFilter()).getByRole('menuitemradio', {
    name: new RegExp(`^${statusLabels[status]}(?:●)?$`),
  });
}

async function selectStatus(
  user: ReturnType<typeof userEvent.setup>,
  status: keyof typeof statusLabels,
) {
  if (!screen.queryByRole('menu', { name: 'Trạng thái' })) {
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
  }
  await user.click(statusOption(status));
}

function referenceImage(filename: string): OutfitReferenceImage {
  return {
    url: `https://images.example.test/${filename}.jpg`,
    source_url: `https://example.test/styles/${filename}`,
    attribution: 'Nguồn ảnh minh họa',
    usage_status: 'REFERENCE_ONLY',
  };
}

describe('Dresscode board', () => {
  it('appends one creation tile only to the card list and passes its keyboard focus origin', async () => {
    const onCreate = vi.fn<(origin?: HTMLButtonElement) => void>();
    const { user, onOpen, repository } = setup(workflow(), false, onCreate);
    const list = screen.getByRole('list', { name: 'Trang phục' });
    const tile = within(list).getByRole('button', { name: 'Trang phục mới' });
    expect(list.lastElementChild).toContainElement(tile);
    tile.focus();
    await user.keyboard('{Enter}');
    expect(onCreate).toHaveBeenCalledExactlyOnceWith(tile);
    expect(onOpen).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trang phục của nhóm' }));
    expect(screen.getAllByRole('button', { name: 'Trang phục mới' })).toHaveLength(1);
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('does not show an unconnected creation tile', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
  });

  it('hides the creation tile from read-only members in either view', async () => {
    const onCreate = vi.fn<(origin?: HTMLButtonElement) => void>();
    const current = workflow();
    current.permissions.can_edit = false;
    const readonly = setup(current, false, onCreate);
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
    await readonly.user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('disables the creation tile while a command is pending', async () => {
    const onCreate = vi.fn<(origin?: HTMLButtonElement) => void>();
    const { user } = setup(workflow(), true, onCreate);
    const tile = screen.getByRole('button', { name: 'Trang phục mới' });
    expect(tile).toBeDisabled();
    await user.click(tile);
    expect(onCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['CANCELLED', false],
    ['CANCELLED', true],
    ['HIDDEN', false],
    ['HIDDEN', true],
  ] as const)(
    'keeps the usual card and itinerary layout for %s with populated=%s',
    async (status, populated) => {
      const current = workflow();
      if (status === 'CANCELLED' && !populated)
        current.proposals = current.proposals.filter((proposal) => proposal.status !== 'CANCELLED');
      if (status === 'HIDDEN' && populated)
        localStorage.setItem(
          hiddenDresscodesKey(current.trip_id, trip.current_membership.user_id),
          JSON.stringify(['proposal:visit-rule']),
        );
      const before = structuredClone(current);
      const onCreate = vi.fn<(origin?: HTMLButtonElement) => void>();
      const { user, repository, onCreateActivity } = setup(current, false, onCreate);
      await selectStatus(user, status);
      const list = screen.getByRole('list', { name: 'Trang phục' });
      const tile = within(list).getByRole('button', { name: 'Trang phục mới' });
      expect(tile).toBeVisible();
      expect(screen.getByRole('searchbox', { name: 'Tìm trang phục' })).toBeVisible();
      const title = status === 'CANCELLED' ? names.missing : names.visit;
      const action = status === 'CANCELLED' ? 'Xóa trang phục' : 'Hiện lại';
      if (populated) {
        expect(within(list).getByRole('button', { name: rowName(title) })).toBeVisible();
        await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${title}` }));
        expect(screen.getByRole('menuitem', { name: action })).toBeVisible();
        await user.keyboard('{Escape}');
      } else expect(screen.getByText('Không có trang phục phù hợp')).toBeVisible();
      await user.click(tile);
      expect(onCreate).toHaveBeenCalledExactlyOnceWith(tile);

      await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
      const itinerary = screen.getByLabelText('Hành trình');
      for (const date of tripDates(trip))
        expect(
          within(itinerary).getByRole('button', { name: `Thu gọn ngày: ${date}` }),
        ).toBeVisible();
      expect(
        within(itinerary).getByRole('button', {
          name: 'Thêm trang phục riêng: Điểm chỉ dùng quy ước cả chuyến',
        }),
      ).toBeVisible();
      // The filtered-out activity draft still occupies its scope, including when hidden.
      expect(
        within(itinerary).queryByRole('button', { name: 'Thêm trang phục riêng: Làng Pháp' }),
      ).not.toBeInTheDocument();
      if (populated) {
        expect(within(itinerary).getByRole('button', { name: rowName(title) })).toBeVisible();
        await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${title}` }));
        expect(screen.getByRole('menuitem', { name: action })).toBeVisible();
        await user.keyboard('{Escape}');
      } else expect(screen.getByText('Không có trang phục phù hợp')).toBeVisible();
      expect(onCreateActivity).not.toHaveBeenCalled();
      expect(current).toEqual(before);
      expect(repository.execute).not.toHaveBeenCalled();
      expect(repository.preview).not.toHaveBeenCalled();
    },
  );

  it('searches saved dresscodes in either view and keeps creation out of search results', async () => {
    const onCreate = vi.fn<(origin?: HTMLButtonElement) => void>();
    const { user, repository } = setup(workflow(), false, onCreate);
    const search = screen.getByRole('searchbox', { name: 'Tìm trang phục' });
    await user.type(search, 'lịch sử');
    expect(rowTitles()).toEqual([names.legacy]);
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(search).toHaveValue('lịch sử');
    expect(screen.getByRole('button', { name: rowName(names.legacy) })).toBeVisible();
    expect(screen.queryByRole('button', { name: rowName(names.trip) })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
    await user.clear(search);
    expect(screen.queryByRole('button', { name: 'Trang phục mới' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trang phục của nhóm' }));
    expect(screen.getByRole('button', { name: 'Trang phục mới' })).toBeVisible();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('opens pending votes from the notice after clearing the search and selected status', async () => {
    const { user, repository } = setup();
    const viewPending = screen.getByRole('button', { name: 'Xem ngay' });
    expect(viewPending.parentElement).toHaveTextContent('Bạn có 1 phương án chờ bình chọn.');
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await selectStatus(user, 'DRAFT');
    const search = screen.getByRole('searchbox', { name: 'Tìm trang phục' });
    await user.type(search, 'lịch sử');
    expect(screen.getByText('Không có trang phục phù hợp')).toBeVisible();
    await user.click(viewPending);
    expect(search).toHaveValue('');
    expect(rowTitles()).toEqual([names.session]);
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    expect(statusOption('NEEDS_VOTE')).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Xem tất cả' }));
    expect(rowTitles()).toHaveLength(7);
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    expect(statusOption('ALL')).toHaveAttribute('aria-checked', 'true');
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('shows a compact colour swatch in cards and keeps the colour text in the itinerary', async () => {
    const state = workflow();
    const color = { mode: 'FIXED', primary_color: { name_vi: 'Be cát', hex: '#D4B68C' } } as const;
    const proposal = state.proposals.find((item) => item.id === 'trip-rule')!;
    proposal.required_attributes.push('COLOR');
    proposal.questions.push({
      attribute: 'COLOR',
      options: [{ id: 'trip-color', label: 'Be cát', value: color }],
    });
    state.decisions.find((item) => item.proposal_id === proposal.id)!.values.COLOR = color;
    const { user } = setup(state);
    const assertSummary = () => {
      const row = screen.getByRole('button', { name: rowName(names.trip) });
      expect(within(row).getByText('Vải lanh thoải mái', { exact: true })).toBeVisible();
      expect(within(row).getByText('Đã chốt', { exact: true })).toBeVisible();
      expect(within(row).queryByText(names.trip, { exact: true })).not.toBeInTheDocument();
      return row;
    };
    const card = assertSummary();
    expect(within(card).getByTitle('Be cát')).toBeVisible();
    expect(card).toHaveAccessibleDescription(expect.stringContaining('Be cát'));
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(within(assertSummary()).getByText('Be cát', { exact: true })).toBeVisible();
  });

  it('keeps complete poll totals in nonvisual card descriptions and itinerary summaries', async () => {
    const state = workflow();
    const proposal = state.proposals.find((item) => item.id === 'session-rule')!;
    proposal.required_attributes = ['COLOR', 'GARMENT'];
    proposal.questions = [
      {
        attribute: 'COLOR',
        options: ['#FFFFFF', '#D4B68C'].map((hex, index) => ({
          id: `color-${index}`,
          combination_id: `pair-${index}`,
          label: hex,
          value: { mode: 'FIXED', primary_color: { name_vi: hex, hex } },
        })),
      },
      {
        attribute: 'GARMENT',
        options: ['Linen Casual', 'Minimalist Casual'].map((name, index) => ({
          id: `garment-${index}`,
          combination_id: `pair-${index}`,
          label: name,
          value: { mode: 'REQUIRED', name },
        })),
      },
    ];
    proposal.rounds[0]!.attributes = ['COLOR', 'GARMENT'];
    const { user } = setup(state);
    const row = screen.getByRole('button', { name: rowName(names.session) });
    expect(within(row).getByText(names.session, { exact: true })).toBeVisible();
    expect(row).toHaveAccessibleDescription(expect.stringContaining('2 phương án · 2 phiếu'));
    expect(document.getElementById(row.getAttribute('aria-describedby')!)).toHaveClass('sr-only');
    expect(within(row).getByText('Đang bình chọn', { exact: true })).toBeVisible();
    expect(within(row).queryByText(/đã hoàn tất/)).not.toBeInTheDocument();
    expect(within(row).queryByText(/2 màu/)).not.toBeInTheDocument();
    expect(within(row).queryByText(/2 kiểu trang phục/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    const itineraryRow = screen.getByRole('button', { name: rowName(names.session) });
    expect(within(itineraryRow).getByText('2 phương án · 2 phiếu', { exact: true })).toBeVisible();
    expect(within(itineraryRow).queryByText(/2 màu/)).not.toBeInTheDocument();
    expect(within(itineraryRow).queryByText(/2 kiểu trang phục/)).not.toBeInTheDocument();
  });

  it('previews the authoritative confirmed outfit instead of the first candidate photo', () => {
    const state = workflow();
    const current = state.proposals.find((item) => item.id === 'trip-rule')!;
    const first = current.questions[0]!.options[0]!;
    first.reference_image = referenceImage('linen-first');
    const chosen = {
      id: 'chosen-outfit',
      label: 'Áo dài',
      value: { mode: 'REQUIRED' as const, name: 'Áo dài', accepted_variants: [] },
      reference_image: referenceImage('aodai-chosen'),
    };
    current.questions[0]!.options.push(chosen);
    state.decisions.find((item) => item.proposal_id === current.id)!.values.GARMENT = chosen.value;
    setup(state);
    const card = screen.getByRole('button', { name: rowName(names.trip) });
    const image = within(card).getByAltText('');
    expect(image).toHaveAttribute('src', chosen.reference_image.url);
    expect(image).toHaveClass('object-cover');
    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(within(card).getByTitle('Áo dài · Ảnh tham khảo')).toBeInTheDocument();
    expect(within(card).queryByRole('img')).not.toBeInTheDocument();
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
    expect(within(card).queryByText('Vải lanh thoải mái', { exact: true })).not.toBeInTheDocument();
  });

  it('previews two current ballot options and opens the full voting record by keyboard', async () => {
    const state = workflow();
    const current = state.proposals.find((item) => item.id === 'session-rule')!;
    current.questions[0]!.options[0]!.reference_image = referenceImage('outdated-option');
    const options = ['Linen Casual', 'Retro Vintage', 'Coastal Chic'].map((name, index) => ({
      id: `round-outfit-${index}`,
      label: name,
      value: { mode: 'REQUIRED' as const, name },
      reference_image: referenceImage(`round-option-${index}`),
    }));
    current.rounds[0]!.questions = [{ attribute: 'GARMENT', options }];
    const { user, onOpen, repository } = setup(state);
    const card = screen.getByRole('button', { name: rowName(names.session) });
    expect(
      within(card)
        .getAllByAltText('')
        .map((image) => image.getAttribute('src')),
    ).toEqual([options[0]!.reference_image.url, options[1]!.reference_image.url]);
    expect(card).toHaveAccessibleDescription(expect.stringContaining('3 phương án · 2 phiếu'));
    expect(within(card).getByText('Đang bình chọn', { exact: true })).toBeVisible();
    card.focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'proposal:session-rule', proposal: current }),
      card,
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'omits the submitted-ballot line from group cards whether all attributes are answered: %s',
    (complete) => {
      const state = workflow();
      const current = state.proposals.find((item) => item.id === 'session-rule')!;
      const garmentId = current.questions[0]!.options[0]!.id;
      current.required_attributes = ['COLOR', 'GARMENT'];
      current.questions.push({
        attribute: 'COLOR',
        options: [
          {
            id: 'ballot-color',
            label: 'Trắng',
            value: {
              mode: 'FIXED',
              primary_color: { name_vi: 'Trắng', hex: '#FFFFFF' },
            },
          },
        ],
      });
      current.rounds[0]!.attributes = ['COLOR', 'GARMENT'];
      current.rounds[0]!.my_answers = complete
        ? { COLOR: 'ballot-color', GARMENT: garmentId }
        : { COLOR: 'ballot-color' };
      setup(state);
      const card = screen.getByRole('button', { name: rowName(names.session) });
      expect(within(card).queryByText('Bạn đã bình chọn', { exact: true })).not.toBeInTheDocument();
      expect(within(card).getByText('Đang bình chọn', { exact: true })).toBeVisible();
    },
  );

  it('keeps card cancellation separate from opening the outfit or deleting it', async () => {
    const { user, onOpen, onCancel, onDelete, repository } = setup();
    const card = screen.getByRole('button', { name: rowName(names.day) });
    const tile = card.closest('li')!;
    const actions = within(tile).getByRole('button', {
      name: `Thao tác trang phục: ${names.day}`,
    });
    expect(card).not.toContainElement(actions);
    await user.click(actions);
    expect(screen.queryByRole('menuitem', { name: 'Xóa trang phục' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Hủy trang phục' }));
    expect(onCancel).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'proposal:day-rule' }),
      actions,
    );
    expect(onOpen).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it.each(['Trang phục của nhóm', 'Theo lịch trình'])(
    'keeps cancelled dresscodes out of %s until explicitly filtered and allows deletion',
    async (view) => {
      const { user, onDelete, onOpen, repository } = setup();
      if (view === 'Theo lịch trình') await user.click(screen.getByRole('button', { name: view }));
      expect(
        screen.queryByRole('button', { name: rowName(names.missing) }),
      ).not.toBeInTheDocument();
      await selectStatus(user, 'CANCELLED');
      expect(screen.getByRole('button', { name: rowName(names.missing) })).toBeVisible();
      const trigger = screen.getByRole('button', {
        name: `Thao tác trang phục: ${names.missing}`,
      });
      await user.click(trigger);
      await user.click(screen.getByRole('menuitem', { name: 'Xóa trang phục' }));
      expect(onDelete).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ key: 'proposal:gone-rule', status: 'CANCELLED' }),
        trigger,
      );
      expect(onOpen).not.toHaveBeenCalled();
      expect(repository.execute).not.toHaveBeenCalled();
      await selectStatus(user, 'ALL');
      expect(
        screen.queryByRole('button', { name: rowName(names.missing) }),
      ).not.toBeInTheDocument();
    },
  );

  it('keeps the cancelled filter available when only cancelled dresscodes remain', async () => {
    const current = workflow();
    current.proposals = current.proposals.filter((proposal) => proposal.status === 'CANCELLED');
    current.decisions = [];
    current.legacy = [];
    const { user, repository } = setup(current);
    expect(screen.getByText('Không có trang phục đang hiển thị')).toBeVisible();
    expect(
      screen.getByText('Mở Bộ lọc → Đã hủy hoặc Đã ẩn để xem các trang phục đã lưu.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(screen.getByText('Không có trang phục đang hiển thị')).toBeVisible();
    await selectStatus(user, 'CANCELLED');
    expect(screen.getByRole('button', { name: rowName(names.missing) })).toBeVisible();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it.each([
    [names.visit, 'DRAFT'],
    [names.session, 'VOTING'],
    [names.nextDay, 'CLOSED'],
    [names.day, 'CONFIRMED'],
  ] as const)('offers only cancellation for the %s card with status %s', async (title, status) => {
    const { user, onOpen, onCancel, onDelete, repository } = setup();
    const actions = screen.getByRole('button', { name: `Thao tác trang phục: ${title}` });
    await user.click(actions);
    expect(screen.queryByRole('menuitem', { name: 'Xóa trang phục' })).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('menuitem', {
        name: status === 'VOTING' || status === 'CLOSED' ? 'Hủy cuộc bình chọn' : 'Hủy trang phục',
      }),
    );
    expect(onCancel).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title,
        status,
      }),
      actions,
    );
    expect(onOpen).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('keeps the same header and keyboard focus when switching views', async () => {
    const { user } = setup();
    expect(screen.queryByRole('heading', { name: /^Trang phục của nhóm/ })).not.toBeInTheDocument();
    const search = screen.getByRole('searchbox', { name: 'Tìm trang phục' });
    expect(search).toBeVisible();
    expect(screen.getByRole('button', { name: 'Bộ lọc' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    screen.getByRole('button', { name: 'Theo lịch trình' }).focus();
    await user.keyboard('{Enter}');
    const itinerary = screen.getByRole('button', { name: 'Theo lịch trình' });
    expect(itinerary).toHaveFocus();
    expect(itinerary).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Hành trình')).toBeVisible();
    expect(screen.getByRole('searchbox', { name: 'Tìm trang phục' })).toBe(search);
    const filters = screen.getByRole('button', { name: 'Bộ lọc' });
    const views = screen.getByRole('group', { name: 'Cách xem trang phục' });
    expect(views.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filters).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu', { name: 'Trạng thái' })).not.toBeInTheDocument();
    await user.click(filters);
    expect(statusOption('ALL')).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{Escape}');
    screen.getByRole('button', { name: 'Trang phục của nhóm' }).focus();
    await user.keyboard('{Enter}');
    const list = screen.getByRole('button', { name: 'Trang phục của nhóm' });
    expect(list).toHaveFocus();
    expect(list).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('list', { name: 'Trang phục' })).toBeVisible();
    expect(screen.getByRole('searchbox', { name: 'Tìm trang phục' })).toBe(search);
    expect(screen.getByRole('button', { name: 'Bộ lọc' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('menu', { name: 'Trạng thái' })).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(list).toHaveFocus();
  });

  it('filters the overview from the status dropdown while keeping saved dresscodes in confirmed results', async () => {
    const { user, repository } = setup();
    for (const name of ['Tất cả', 'Đã chốt', 'Đang bình chọn', 'Nháp'])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(rowTitles()).toHaveLength(7);
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    expect(statusOption('ALL')).toHaveAttribute('aria-checked', 'true');
    await selectStatus(user, 'CONFIRMED');
    expect(rowTitles()).toEqual([names.trip, names.day, names.legacy]);
    await selectStatus(user, 'VOTING');
    expect(rowTitles()).toEqual([names.session]);
    await selectStatus(user, 'DRAFT');
    expect(rowTitles()).toEqual([names.visit, names.unplanned]);
    await selectStatus(user, 'CLOSED');
    expect(rowTitles()).toEqual([names.nextDay]);
    await selectStatus(user, 'ALL');
    expect(rowTitles()).toHaveLength(7);
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('opens all status options directly from the filter button and closes on selection', async () => {
    const { user } = setup();
    const filters = screen.getByRole('button', { name: 'Bộ lọc' });
    const views = screen.getByRole('group', { name: 'Cách xem trang phục' });
    expect(views.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filters).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu', { name: 'Trạng thái' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    const search = screen.getByRole('searchbox', { name: 'Tìm trang phục' });
    expect(search).toBeVisible();
    await user.click(filters);
    expect(filters).toHaveAttribute('aria-expanded', 'true');
    expect(search).toBeVisible();
    const menu = statusFilter();
    expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(8);
    for (const label of Object.values(statusLabels)) {
      expect(
        within(menu).getByRole('menuitemradio', { name: new RegExp(`^${label}(?:●)?$`) }),
      ).toBeVisible();
    }
    expect(statusOption('ALL')).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await selectStatus(user, 'DRAFT');
    expect(rowTitles()).toEqual([names.visit, names.unplanned]);
    expect(filters).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu', { name: 'Trạng thái' })).not.toBeInTheDocument();
    expect(filters).toHaveFocus();
    expect(search).toBeVisible();
    expect(rowTitles()).toEqual([names.visit, names.unplanned]);
    await user.click(filters);
    expect(statusOption('DRAFT')).toHaveAttribute('aria-checked', 'true');
    expect(statusOption('ALL')).toHaveAttribute('aria-checked', 'false');
  });

  it('supports keyboard status selection and Escape returns focus without changing the filter', async () => {
    const { user } = setup();
    const filters = screen.getByRole('button', { name: 'Bộ lọc' });
    filters.focus();
    await user.keyboard('{Enter}');
    expect(statusOption('ALL')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu', { name: 'Trạng thái' })).not.toBeInTheDocument();
    expect(filters).toHaveFocus();
    expect(rowTitles()).toHaveLength(7);
    await user.keyboard('{Enter}{End}{ArrowUp}{Enter}');
    expect(filters).toHaveFocus();
    expect(rowTitles()).toEqual([names.missing]);
    await user.keyboard('{Enter}');
    expect(statusOption('CANCELLED')).toHaveAttribute('aria-checked', 'true');
  });

  it('combines status and search without mutating stored rules', async () => {
    const { user, repository } = setup();
    expect(rowTitles()).toHaveLength(7);
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await selectStatus(user, 'DRAFT');
    expect(rowTitles()).toEqual([names.visit, names.unplanned]);
    const search = screen.getByRole('searchbox', { name: 'Tìm trang phục' });
    await user.type(search, 'Làng Pháp');
    expect(rowTitles()).toEqual([names.visit]);
    await selectStatus(user, 'CONFIRMED');
    expect(screen.getByText('Không có trang phục phù hợp')).toBeVisible();
    await user.clear(search);
    expect(rowTitles()).toEqual([names.trip, names.day, names.legacy]);
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('opens the same stored record by full-row click or keyboard without executing a command', async () => {
    const { state, repository, user, onOpen } = setup();
    const row = screen.getByRole('button', { name: rowName(names.visit) });
    await user.click(row);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls[0]![0].proposal).toBe(
      state.proposals.find((item) => item.id === 'visit-rule'),
    );
    row.focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen.mock.calls[1]![0]).toMatchObject({
      key: 'proposal:visit-rule',
      scope_type: 'ACTIVITY',
      target_id: 'french',
    });
    await user.click(screen.getByRole('button', { name: rowName(names.legacy) }));
    expect(onOpen.mock.calls[2]![0].legacy).toMatchObject({
      id: 'legacy-unplanned-day',
      title: names.legacy,
      read_only: true,
    });
    expect(repository.execute).not.toHaveBeenCalled();
    expect(repository.preview).not.toHaveBeenCalled();
    expect(repository.get).not.toHaveBeenCalled();
  });

  it('places each scope once in the itinerary and nests an activity rule at its own occurrence', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    const itinerary = screen.getByLabelText('Hành trình');
    for (const title of Object.values(names).filter((title) => title !== names.missing))
      expect(within(itinerary).getAllByRole('button', { name: rowName(title) })).toHaveLength(1);
    expect(within(itinerary).queryByRole('button', { name: rowName(names.missing) })).toBeNull();
    const day = screen
      .getByRole('button', { name: `Thu gọn ngày: ${firstDate}` })
      .closest('section')!;
    expect(within(day).getByRole('button', { name: rowName(names.day) })).toBeVisible();
    expect(within(day).getByRole('button', { name: rowName(names.session) })).toBeVisible();
    const stopTitle = within(day).getByText('Làng Pháp', { exact: true });
    const visitCard = within(day).getByRole('button', { name: rowName(names.visit) });
    let branch = stopTitle.parentElement;
    while (branch && !branch.contains(visitCard)) branch = branch.parentElement;
    expect(branch).toContainElement(visitCard);
    expect(branch).not.toContainElement(
      within(day).getByText('Quán cà phê ven hồ', { exact: true }),
    );
    const nextDay = screen
      .getByRole('button', { name: `Thu gọn ngày: ${secondDate}` })
      .closest('section')!;
    expect(within(nextDay).getByRole('button', { name: rowName(names.nextDay) })).toBeVisible();
    expect(within(nextDay).queryByRole('button', { name: rowName(names.trip) })).toBeNull();
    expect(within(nextDay).queryByRole('button', { name: rowName(names.day) })).toBeNull();
  });

  it('includes the activity and visit time in the same clickable dresscode row', async () => {
    const { user, onOpen, onCreateActivity, repository } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    const itinerary = screen.getByLabelText('Hành trình');
    const row = within(itinerary).getByRole('button', { name: rowName(names.visit) });
    const activityTitle = within(row).getByText('Làng Pháp', { exact: true });
    expect(within(row).getByText('09h', { exact: true })).toBeVisible();
    expect(within(row).getByText('Quý tộc châu Âu', { exact: true })).toBeVisible();
    expect(within(itinerary).getAllByText('Làng Pháp', { exact: true })).toHaveLength(1);
    await user.click(activityTitle);
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'proposal:visit-rule', target_id: 'french' }),
      row,
    );
    expect(onCreateActivity).not.toHaveBeenCalled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('collapses the stops while retaining the day-level outfit and trip rule', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(screen.getByText('Làng Pháp', { exact: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: `Thu gọn ngày: ${firstDate}` }));
    expect(screen.queryByText('Làng Pháp', { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText('Quán cà phê ven hồ', { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: rowName(names.visit) })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: rowName(names.session) })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: rowName(names.day) })).toBeVisible();
    expect(screen.getByRole('button', { name: rowName(names.trip) })).toBeVisible();
    const expand = screen.getByRole('button', { name: `Mở ngày: ${firstDate}` });
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    await user.click(expand);
    expect(screen.getByRole('button', { name: rowName(names.visit) })).toBeVisible();
    expect(screen.getByRole('button', { name: rowName(names.session) })).toBeVisible();
  });

  it('preserves status and search when switching views', async () => {
    const { user } = setup();
    const search = screen.getByRole('searchbox', { name: 'Tìm trang phục' });
    expect(search).toBeVisible();
    await selectStatus(user, 'DRAFT');
    await user.type(search, 'Làng Pháp');
    expect(rowTitles()).toEqual([names.visit]);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(screen.getByRole('searchbox', { name: 'Tìm trang phục' })).toBe(search);
    expect(search).toHaveValue('Làng Pháp');
    expect(screen.getByRole('button', { name: rowName(names.visit) })).toBeVisible();
    expect(screen.queryByRole('button', { name: rowName(names.trip) })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    expect(statusOption('DRAFT')).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Trang phục của nhóm' }));
    expect(rowTitles()).toEqual([names.visit]);
    expect(screen.getByRole('button', { name: 'Bộ lọc' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await selectStatus(user, 'ALL');
    expect(rowTitles()).toEqual([names.visit]);
    await user.clear(search);
    expect(search).toBeVisible();
    expect(rowTitles()).toHaveLength(7);
  });

  it('retains all trip days and stops when only a trip rule supplies Dresscode context', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    const itinerary = screen.getByLabelText('Hành trình');
    for (const date of tripDates(trip))
      expect(
        within(itinerary).getByRole('button', { name: `Thu gọn ngày: ${date}` }),
      ).toBeVisible();
    const day = screen
      .getByRole('button', { name: `Thu gọn ngày: ${thirdDate}` })
      .closest('section')!;
    expect(within(day).getByText('Điểm chỉ dùng quy ước cả chuyến', { exact: true })).toBeVisible();
    const tripRules = within(itinerary).getAllByRole('button', { name: rowName(names.trip) });
    expect(tripRules).toHaveLength(1);
    expect(day).not.toContainElement(tripRules[0]!);
    expect(
      within(day).getByRole('button', {
        name: 'Thêm trang phục riêng: Điểm chỉ dùng quy ước cả chuyến',
      }),
    ).toBeVisible();
  });

  it('retains deleted occurrences and records with no usable date under Not scheduled', async () => {
    const { user, onOpen, repository } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    const unassigned = screen.getByText('Chưa xếp lịch', { exact: true }).closest('div')!;
    for (const title of [names.unplanned, names.legacy])
      expect(within(unassigned).getByRole('button', { name: rowName(title) })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await selectStatus(user, 'CANCELLED');
    await user.click(screen.getByRole('button', { name: rowName(names.missing) }));
    expect(onOpen).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: names.missing,
        target_id: 'deleted-occurrence',
        plan_date: null,
      }),
      expect.any(HTMLButtonElement),
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('opens details and cancellation from separate menus without collapsing the day', async () => {
    const { user, onOpen, onCancel, onDelete, repository } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.day}` }));
    await user.click(screen.getByRole('menuitem', { name: 'Xem chi tiết' }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'proposal:day-rule' }),
      expect.any(HTMLButtonElement),
    );
    expect(screen.getByText('Làng Pháp', { exact: true })).toBeVisible();
    for (const [title, key] of [
      [names.day, 'proposal:day-rule'],
      [names.session, 'proposal:session-rule'],
    ]) {
      await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${title}` }));
      await user.click(
        screen.getByRole('menuitem', {
          name: title === names.session ? 'Hủy cuộc bình chọn' : 'Hủy trang phục',
        }),
      );
      expect(onCancel).toHaveBeenLastCalledWith(
        expect.objectContaining({ key }),
        expect.any(HTMLButtonElement),
      );
    }
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: `Thu gọn ngày: ${firstDate}` })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('supports keyboard menus with Escape returning focus to the action button', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    const trigger = screen.getByRole('button', {
      name: `Thao tác trang phục: ${names.trip}`,
    });
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menuitem', { name: 'Xem chi tiết' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('adds a dresscode for the chosen activity even when it inherits the trip rule', async () => {
    const { state, user, onCreateActivity, onOpen } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    await user.click(
      screen.getByRole('button', {
        name: 'Thêm trang phục riêng: Điểm chỉ dùng quy ước cả chuyến',
      }),
    );
    expect(onCreateActivity).toHaveBeenCalledExactlyOnceWith(
      state.activities.find((activity) => activity.id === 'inherited-only'),
      expect.any(HTMLButtonElement),
    );
    expect(onOpen).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: 'Thêm trang phục riêng: Làng Pháp' }),
    ).not.toBeInTheDocument();
    // A hidden activity draft still occupies its scope.
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await selectStatus(user, 'CONFIRMED');
    expect(
      screen.queryByRole('button', { name: 'Thêm trang phục riêng: Làng Pháp' }),
    ).not.toBeInTheDocument();
  });

  it('keeps activity creation available before the first dresscode is created', async () => {
    const current = workflow();
    current.proposals = [];
    current.decisions = [];
    current.legacy = [];
    const { user, onCreateActivity } = setup(current);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    await user.click(screen.getByRole('button', { name: 'Thêm trang phục riêng: Làng Pháp' }));
    expect(onCreateActivity).toHaveBeenCalledExactlyOnceWith(
      current.activities[0],
      expect.any(HTMLButtonElement),
    );
  });

  it('shows a plus again when the activity only has cancelled history', async () => {
    const current = workflow();
    current.proposals.find((proposal) => proposal.id === 'visit-rule')!.status = 'CANCELLED';
    const { user } = setup(current);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(screen.queryByRole('button', { name: rowName(names.visit) })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm trang phục riêng: Làng Pháp' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Bộ lọc' }));
    await selectStatus(user, 'CANCELLED');
    expect(screen.getByRole('button', { name: rowName(names.visit) })).toBeVisible();
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.visit}` }));
    expect(screen.getByRole('menuitem', { name: 'Xóa trang phục' })).toBeVisible();
  });

  it.each(['Danh sách', 'Theo lịch trình'])(
    'hides and restores confirmed and saved dresscodes in %s without changing trip rules',
    async (view) => {
      const current = workflow();
      const before = structuredClone(current);
      const { user, repository } = setup(current);
      if (view === 'Theo lịch trình') await user.click(screen.getByRole('button', { name: view }));
      const filters = screen.getByRole('button', { name: 'Bộ lọc' });
      for (const title of [names.trip, names.legacy]) {
        await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${title}` }));
        await user.click(screen.getByRole('menuitem', { name: 'Ẩn trang phục' }));
        expect(screen.queryByRole('button', { name: rowName(title) })).not.toBeInTheDocument();
        expect(filters).toHaveFocus();
      }
      await selectStatus(user, 'CONFIRMED');
      expect(screen.queryByRole('button', { name: rowName(names.trip) })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: rowName(names.legacy) })).not.toBeInTheDocument();
      await selectStatus(user, 'HIDDEN');
      for (const title of [names.trip, names.legacy])
        expect(screen.getByRole('button', { name: rowName(title) })).toBeVisible();
      expect(screen.queryByRole('button', { name: rowName(names.day) })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.trip}` }));
      expect(screen.queryByRole('menuitem', { name: 'Ẩn trang phục' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('menuitem', { name: 'Hiện lại' }));
      expect(screen.queryByRole('button', { name: rowName(names.trip) })).not.toBeInTheDocument();
      expect(filters).toHaveFocus();
      await selectStatus(user, 'ALL');
      expect(screen.getByRole('button', { name: rowName(names.trip) })).toBeVisible();
      expect(screen.queryByRole('button', { name: rowName(names.legacy) })).not.toBeInTheDocument();
      expect(current).toEqual(before);
      expect(repository.execute).not.toHaveBeenCalled();
      expect(repository.preview).not.toHaveBeenCalled();
    },
  );

  it('remembers hidden dresscodes after remount and isolates them when the account or trip changes', async () => {
    const current = workflow();
    const first = setup(current);
    await first.user.click(
      screen.getByRole('button', { name: `Thao tác trang phục: ${names.trip}` }),
    );
    await first.user.click(screen.getByRole('menuitem', { name: 'Ẩn trang phục' }));
    expect(
      JSON.parse(
        localStorage.getItem(
          hiddenDresscodesKey(current.trip_id, trip.current_membership.user_id),
        )!,
      ),
    ).toContain('proposal:trip-rule');
    first.unmount();

    const second = setup(current);
    expect(screen.queryByRole('button', { name: rowName(names.trip) })).not.toBeInTheDocument();
    const anotherUser = structuredClone(trip);
    anotherUser.current_membership.user_id = 'another-viewer';
    second.rerenderBoard(current, anotherUser);
    expect(screen.getByRole('button', { name: rowName(names.trip) })).toBeVisible();
    second.rerenderBoard(current, trip);
    expect(screen.queryByRole('button', { name: rowName(names.trip) })).not.toBeInTheDocument();

    const anotherTrip = structuredClone(trip);
    anotherTrip.id = 'another-trip';
    second.rerenderBoard({ ...current, trip_id: anotherTrip.id }, anotherTrip);
    expect(screen.getByRole('button', { name: rowName(names.trip) })).toBeVisible();
    second.rerenderBoard(current, trip);
    expect(screen.queryByRole('button', { name: rowName(names.trip) })).not.toBeInTheDocument();
    expect(first.repository.execute).not.toHaveBeenCalled();
    expect(second.repository.execute).not.toHaveBeenCalled();
  });

  it('keeps the hidden filter reachable when every dresscode is hidden', async () => {
    const current = workflow();
    current.proposals = current.proposals.filter((proposal) => proposal.id === 'trip-rule');
    current.decisions = current.decisions.filter(
      (decision) => decision.proposal_id === 'trip-rule',
    );
    current.legacy = [];
    localStorage.setItem(
      hiddenDresscodesKey(current.trip_id, trip.current_membership.user_id),
      JSON.stringify(['proposal:trip-rule']),
    );
    const { user, repository } = setup(current);
    expect(screen.queryByRole('button', { name: rowName(names.trip) })).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa có trang phục', { exact: true })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    await selectStatus(user, 'HIDDEN');
    expect(screen.getByRole('button', { name: rowName(names.trip) })).toBeVisible();
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.trip}` }));
    await user.click(screen.getByRole('menuitem', { name: 'Hiện lại' }));
    await selectStatus(user, 'ALL');
    expect(screen.getByRole('button', { name: rowName(names.trip) })).toBeVisible();
    expect(current.decisions[0]).toMatchObject({ active: true });
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('keeps a hidden cancelled record available in the hidden itinerary filter', async () => {
    const { user, repository } = setup();
    await selectStatus(user, 'CANCELLED');
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.missing}` }));
    await user.click(screen.getByRole('menuitem', { name: 'Ẩn trang phục' }));
    await selectStatus(user, 'HIDDEN');
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(screen.getByRole('button', { name: rowName(names.missing) })).toBeVisible();
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.missing}` }));
    expect(screen.getByRole('menuitem', { name: 'Hiện lại' })).toBeVisible();
    expect(screen.getByRole('menuitem', { name: 'Xóa trang phục' })).toBeVisible();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it.each(['Trang phục của nhóm', 'Theo lịch trình'])(
    'finds hidden cancelled dresscodes through Cancelled in %s without unhiding them',
    async (view) => {
      const current = workflow();
      const storageKey = hiddenDresscodesKey(current.trip_id, trip.current_membership.user_id);
      localStorage.setItem(storageKey, JSON.stringify(['proposal:gone-rule']));
      const { user, repository } = setup(current);
      if (view === 'Theo lịch trình') await user.click(screen.getByRole('button', { name: view }));
      expect(
        screen.queryByRole('button', { name: rowName(names.missing) }),
      ).not.toBeInTheDocument();
      await selectStatus(user, 'CANCELLED');
      const cancelled = screen.getByRole('button', { name: rowName(names.missing) });
      expect(cancelled).toBeVisible();
      expect(cancelled).toHaveAccessibleName(expect.stringContaining('Đã ẩn'));
      await user.click(
        screen.getByRole('button', { name: `Thao tác trang phục: ${names.missing}` }),
      );
      expect(screen.getByRole('menuitem', { name: 'Hiện lại' })).toBeVisible();
      expect(screen.getByRole('menuitem', { name: 'Xóa trang phục' })).toBeVisible();
      expect(
        screen.queryByRole('menuitem', { name: /^Hủy (trang phục|cuộc bình chọn)$/ }),
      ).not.toBeInTheDocument();
      await user.keyboard('{Escape}');
      await selectStatus(user, 'ALL');
      expect(
        screen.queryByRole('button', { name: rowName(names.missing) }),
      ).not.toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem(storageKey)!)).toContain('proposal:gone-rule');
      expect(repository.execute).not.toHaveBeenCalled();
    },
  );

  it('allows read-only details while omitting creation and deletion actions', async () => {
    const current = workflow();
    current.permissions.can_edit = false;
    const before = structuredClone(current);
    const { user, repository } = setup(current);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(screen.queryByRole('button', { name: /^Thêm trang phục riêng:/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.day}` }));
    expect(screen.getByRole('menuitem', { name: 'Xem chi tiết' })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: 'Xóa trang phục' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Ẩn trang phục' }));
    expect(screen.queryByRole('button', { name: rowName(names.day) })).not.toBeInTheDocument();
    await selectStatus(user, 'HIDDEN');
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.day}` }));
    await user.click(screen.getByRole('menuitem', { name: 'Hiện lại' }));
    await selectStatus(user, 'ALL');
    expect(screen.getByRole('button', { name: rowName(names.day) })).toBeVisible();
    await selectStatus(user, 'CANCELLED');
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.missing}` }));
    expect(screen.getByRole('menuitem', { name: 'Xem chi tiết' })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: 'Xóa trang phục' })).not.toBeInTheDocument();
    expect(current).toEqual(before);
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('disables write actions while a command is pending', async () => {
    const { user, onCreateActivity, onCancel, onDelete } = setup(workflow(), true);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(
      screen.getByRole('button', { name: 'Thêm trang phục riêng: Quán cà phê ven hồ' }),
    ).toBeDisabled();
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.day}` }));
    expect(screen.getByRole('menuitem', { name: 'Hủy trang phục' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('menuitem', { name: 'Ẩn trang phục' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.session}` }));
    expect(screen.getByRole('menuitem', { name: 'Hủy cuộc bình chọn' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.keyboard('{Escape}');
    await selectStatus(user, 'CANCELLED');
    await user.click(screen.getByRole('button', { name: `Thao tác trang phục: ${names.missing}` }));
    expect(screen.getByRole('menuitem', { name: 'Xóa trang phục' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(onCreateActivity).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });
});
