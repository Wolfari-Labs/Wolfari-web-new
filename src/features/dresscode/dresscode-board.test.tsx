import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { tripDates } from '@/features/plan/itinerary-model';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { DresscodeBoard } from './dresscode-board';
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

function setup(state = workflow(), busy = false) {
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
  const onDelete = vi.fn<(item: BoardItem) => void>();
  const onCreateActivity = vi.fn<(activity: Activity) => void>();
  render(
    <DresscodeBoard
      state={state}
      repository={repository}
      trip={trip}
      onOpen={onOpen}
      onDelete={onDelete}
      onCreateActivity={onCreateActivity}
      busy={busy}
    />,
  );
  return { state, repository, onOpen, onDelete, onCreateActivity, user: userEvent.setup() };
}

function rowName(title: string) {
  return new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: · |$)`);
}

function rowTitles() {
  return within(screen.getByRole('list', { name: 'Trang phục' }))
    .getAllByRole('listitem')
    .map(
      (row) =>
        within(row).getAllByRole('button')[0]?.getAttribute('aria-label')?.split(' · ')[0],
    );
}

function scopeFilter() {
  return screen.getByRole('combobox', { name: 'Phạm vi' });
}

function statusFilter() {
  return screen.getByRole('combobox', { name: 'Trạng thái' });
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
  it('shows the confirmed outfit and colour once in both views without the extra proposal subtitle', async () => {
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
      expect(within(row).getByText('Linen Casual', { exact: true })).toBeVisible();
      expect(within(row).getByText('Be cát', { exact: true })).toBeVisible();
      expect(within(row).getByText('Đã chốt', { exact: true })).toBeVisible();
      expect(within(row).queryByText(names.trip, { exact: true })).not.toBeInTheDocument();
    };
    assertSummary();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    assertSummary();
  });

  it('summarizes complete poll options and ballots together without counting each colour and outfit twice', () => {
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
    setup(state);
    const row = screen.getByRole('button', { name: rowName(names.session) });
    expect(within(row).getByText(names.session, { exact: true })).toBeVisible();
    expect(within(row).getByText('2 phương án · 2 phiếu', { exact: true })).toBeVisible();
    expect(within(row).getByText('Đang bình chọn', { exact: true })).toBeVisible();
    expect(within(row).queryByText(/đã hoàn tất/)).not.toBeInTheDocument();
    expect(within(row).queryByText(/2 màu/)).not.toBeInTheDocument();
    expect(within(row).queryByText(/2 kiểu trang phục/)).not.toBeInTheDocument();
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
    state.decisions.find((item) => item.proposal_id === current.id)!.values.GARMENT =
      chosen.value;
    setup(state);
    const card = screen.getByRole('button', { name: rowName(names.trip) });
    const image = within(card).getByAltText('');
    expect(image).toHaveAttribute('src', chosen.reference_image.url);
    expect(image).toHaveClass('object-contain');
    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(within(card).getByTitle('Áo dài · Ảnh tham khảo')).toBeInTheDocument();
    expect(within(card).queryByRole('img')).not.toBeInTheDocument();
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
    expect(within(card).queryByText('Linen Casual', { exact: true })).not.toBeInTheDocument();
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
    expect(within(card).getAllByAltText('').map((image) => image.getAttribute('src'))).toEqual([
      options[0]!.reference_image.url,
      options[1]!.reference_image.url,
    ]);
    expect(within(card).getByText('3 phương án · 2 phiếu', { exact: true })).toBeVisible();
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
    'marks the current ballot as submitted only when all attributes are answered: %s',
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
      if (complete) {
        expect(within(card).getByText('Bạn đã bình chọn', { exact: true })).toBeVisible();
      } else {
        expect(
          within(card).queryByText('Bạn đã bình chọn', { exact: true }),
        ).not.toBeInTheDocument();
      }
    },
  );

  it('keeps card actions separate so deletion does not open the outfit', async () => {
    const { user, onOpen, onDelete, repository } = setup();
    const card = screen.getByRole('button', { name: rowName(names.day) });
    const tile = card.closest('li')!;
    const actions = within(tile).getByRole('button', {
      name: `Thao tác Dresscode: ${names.day}`,
    });
    expect(card).not.toContainElement(actions);
    await user.click(actions);
    await user.click(screen.getByRole('menuitem', { name: 'Xóa Dresscode' }));
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ key: 'proposal:day-rule' }),
      actions,
    );
    expect(onOpen).not.toHaveBeenCalled();
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('combines accessible quick scope and status filters without mutating stored rules', async () => {
    const { user, repository } = setup();
    expect(rowTitles()).toHaveLength(8);
    await user.selectOptions(scopeFilter(), 'ACTIVITY');
    expect(scopeFilter()).toHaveValue('ACTIVITY');
    expect(rowTitles()).toEqual(
      expect.arrayContaining([names.visit, names.unplanned, names.missing]),
    );
    expect(rowTitles()).toHaveLength(3);
    await user.selectOptions(statusFilter(), 'DRAFT');
    expect(rowTitles()).toEqual([names.visit, names.unplanned]);
    await user.selectOptions(scopeFilter(), 'ALL');
    await user.selectOptions(statusFilter(), 'CONFIRMED');
    expect(rowTitles()).toEqual([names.trip, names.day, names.legacy]);
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('toggles scope and status sorting in both directions', async () => {
    const { state, user } = setup();
    const scopes = new Map(state.proposals.map((item) => [item.title, item.scope_type]));
    scopes.set(names.legacy, 'DAY');
    const statuses = new Map(state.proposals.map((item) => [item.title, item.status] as const));
    statuses.set(names.legacy, 'CONFIRMED');
    const sort = screen.getByRole('combobox', { name: 'Sắp xếp' });
    await user.selectOptions(sort, 'SCOPE:ASC');
    expect(rowTitles().map((title) => scopes.get(title!))).toEqual([
      'TRIP',
      'DAY',
      'DAY',
      'DAY',
      'SESSION',
      'ACTIVITY',
      'ACTIVITY',
      'ACTIVITY',
    ]);
    await user.selectOptions(sort, 'SCOPE:DESC');
    expect(rowTitles().map((title) => scopes.get(title!))).toEqual([
      'ACTIVITY',
      'ACTIVITY',
      'ACTIVITY',
      'SESSION',
      'DAY',
      'DAY',
      'DAY',
      'TRIP',
    ]);
    await user.selectOptions(sort, 'STATUS:ASC');
    expect(rowTitles().map((title) => statuses.get(title!))).toEqual([
      'CONFIRMED',
      'CONFIRMED',
      'CONFIRMED',
      'VOTING',
      'CLOSED',
      'DRAFT',
      'DRAFT',
      'CANCELLED',
    ]);
    await user.selectOptions(sort, 'STATUS:DESC');
    expect(rowTitles().map((title) => statuses.get(title!))).toEqual([
      'CANCELLED',
      'DRAFT',
      'DRAFT',
      'CLOSED',
      'VOTING',
      'CONFIRMED',
      'CONFIRMED',
      'CONFIRMED',
    ]);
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
    expect(within(row).getByText('European Royalty', { exact: true })).toBeVisible();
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

  it('preserves search, date, scope and status when switching views', async () => {
    const { user } = setup();
    const search = screen.getByRole('searchbox', { name: 'Tìm Dresscode, hoạt động…' });
    const date = screen.getByRole('combobox', { name: 'Ngày' });
    await user.type(search, 'Làng Pháp');
    await user.selectOptions(date, firstDate);
    await user.selectOptions(scopeFilter(), 'ACTIVITY');
    await user.selectOptions(statusFilter(), 'DRAFT');
    expect(rowTitles()).toEqual([names.visit]);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(search).toHaveValue('Làng Pháp');
    expect(date).toHaveValue(firstDate);
    expect(scopeFilter()).toHaveValue('ACTIVITY');
    expect(statusFilter()).toHaveValue('DRAFT');
    expect(screen.getByRole('button', { name: rowName(names.visit) })).toBeVisible();
    expect(screen.queryByRole('button', { name: rowName(names.trip) })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dresscode của nhóm' }));
    expect(rowTitles()).toEqual([names.visit]);
    await user.clear(search);
    await user.selectOptions(scopeFilter(), 'ALL');
    await user.selectOptions(statusFilter(), 'ALL');
    await user.selectOptions(date, 'ALL');
    expect(search).toHaveValue('');
    expect(date).toHaveValue('ALL');
    expect(rowTitles()).toHaveLength(8);
  });

  it('retains a selected day and its stops when only a trip rule supplies Dresscode context', async () => {
    const { user } = setup();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ngày' }), thirdDate);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    const itinerary = screen.getByLabelText('Hành trình');
    const day = screen
      .getByRole('button', { name: `Thu gọn ngày: ${thirdDate}` })
      .closest('section')!;
    expect(within(day).getByText('Điểm chỉ dùng quy ước cả chuyến', { exact: true })).toBeVisible();
    const tripRules = within(itinerary).getAllByRole('button', { name: rowName(names.trip) });
    expect(tripRules).toHaveLength(1);
    expect(day).not.toContainElement(tripRules[0]!);
    expect(
      within(day).getByRole('button', {
        name: 'Thêm Dresscode riêng: Điểm chỉ dùng quy ước cả chuyến',
      }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Sắp xếp: Phạm vi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sắp xếp: Trạng thái' })).not.toBeInTheDocument();
    expect(scopeFilter()).toHaveValue('ALL');
    expect(statusFilter()).toHaveValue('ALL');
  });

  it('retains deleted occurrences and records with no usable date under Not scheduled', async () => {
    const { user, onOpen, repository } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    const unassigned = screen.getByText('Chưa xếp lịch', { exact: true }).closest('div')!;
    for (const title of [names.unplanned, names.legacy])
      expect(within(unassigned).getByRole('button', { name: rowName(title) })).toBeVisible();
    await user.selectOptions(statusFilter(), 'CANCELLED');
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

  it('opens details and deletion from separate menus without collapsing the day', async () => {
    const { user, onOpen, onDelete, repository } = setup();
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    await user.click(screen.getByRole('button', { name: `Thao tác Dresscode: ${names.day}` }));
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
      await user.click(screen.getByRole('button', { name: `Thao tác Dresscode: ${title}` }));
      await user.click(screen.getByRole('menuitem', { name: 'Xóa Dresscode' }));
      expect(onDelete).toHaveBeenLastCalledWith(
        expect.objectContaining({ key }),
        expect.any(HTMLButtonElement),
      );
    }
    expect(onOpen).toHaveBeenCalledTimes(1);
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
      name: `Thao tác Dresscode: ${names.trip}`,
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
        name: 'Thêm Dresscode riêng: Điểm chỉ dùng quy ước cả chuyến',
      }),
    );
    expect(onCreateActivity).toHaveBeenCalledExactlyOnceWith(
      state.activities.find((activity) => activity.id === 'inherited-only'),
      expect.any(HTMLButtonElement),
    );
    expect(onOpen).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: 'Thêm Dresscode riêng: Làng Pháp' }),
    ).not.toBeInTheDocument();
    // A hidden activity draft still occupies its scope.
    await user.selectOptions(statusFilter(), 'CONFIRMED');
    expect(
      screen.queryByRole('button', { name: 'Thêm Dresscode riêng: Làng Pháp' }),
    ).not.toBeInTheDocument();
  });

  it('keeps activity creation available before the first dresscode is created', async () => {
    const current = workflow();
    current.proposals = [];
    current.decisions = [];
    current.legacy = [];
    const { user, onCreateActivity } = setup(current);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    await user.click(screen.getByRole('button', { name: 'Thêm Dresscode riêng: Làng Pháp' }));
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
    expect(screen.getByRole('button', { name: 'Thêm Dresscode riêng: Làng Pháp' })).toBeVisible();
    await user.selectOptions(statusFilter(), 'CANCELLED');
    expect(screen.getByRole('button', { name: rowName(names.visit) })).toBeVisible();
    await user.click(screen.getByRole('button', { name: `Thao tác Dresscode: ${names.visit}` }));
    expect(screen.queryByRole('menuitem', { name: 'Xóa Dresscode' })).not.toBeInTheDocument();
  });

  it('allows read-only details while omitting creation and deletion actions', async () => {
    const current = workflow();
    current.permissions.can_edit = false;
    const { user } = setup(current);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(screen.queryByRole('button', { name: /^Thêm Dresscode riêng:/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: `Thao tác Dresscode: ${names.day}` }));
    expect(screen.getByRole('menuitem', { name: 'Xem chi tiết' })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: 'Xóa Dresscode' })).toBeNull();
  });

  it('disables write actions while a command is pending', async () => {
    const { user, onCreateActivity, onDelete } = setup(workflow(), true);
    await user.click(screen.getByRole('button', { name: 'Theo lịch trình' }));
    expect(
      screen.getByRole('button', { name: 'Thêm Dresscode riêng: Quán cà phê ven hồ' }),
    ).toBeDisabled();
    await user.click(screen.getByRole('button', { name: `Thao tác Dresscode: ${names.day}` }));
    expect(screen.getByRole('menuitem', { name: 'Xóa Dresscode' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(onCreateActivity).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });
});
