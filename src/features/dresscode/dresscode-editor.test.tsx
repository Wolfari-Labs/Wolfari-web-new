import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { DresscodeEditor, type Finish } from './dresscode-editor';
import type {
  Decision,
  Attribute,
  DraftInput,
  DresscodeRepository,
  OutfitColor,
  OutfitSuggestion,
  Proposal,
  Scope,
  Workflow,
} from './dresscode-types';

function setup(
  withBase = false,
  configuration: {
    fresh?: boolean;
    finish?: 'direct' | 'poll';
    pollOrigin?: boolean;
    inheritedOutfit?: boolean;
    inheritedColor?: boolean;
    freeColor?: boolean;
    activityShortcut?: boolean;
    attributes?: Attribute[];
    repository?: Partial<DresscodeRepository>;
    state?: Partial<Workflow>;
    initialScope?: Scope;
    initialOutfit?: OutfitSuggestion;
    initialColor?: OutfitColor;
    initialTitle?: string;
    initial?: Partial<Proposal>;
  } = {},
) {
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
    ...configuration.initial,
  };
  if (configuration.freeColor)
    initial.questions[0]!.options[0] = {
      id: 'free-color',
      label: 'Tự do',
      value: { mode: 'FREE' },
    };
  if (configuration.inheritedColor)
    initial.questions[0]!.options[0] = {
      id: 'inherited-color',
      label: 'Theo quy ước chung',
      value: { mode: 'INHERIT' },
    };
  if (configuration.inheritedOutfit)
    initial.questions[1]!.options[0] = {
      id: 'inherited-outfit',
      label: 'Theo quy ước chung',
      value: { mode: 'INHERIT' },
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
    origins: { COLOR: configuration.pollOrigin ? 'POLL' : 'DIRECT', GARMENT: 'DIRECT' },
  };
  if (configuration.attributes) {
    initial.required_attributes = configuration.attributes;
    initial.questions = initial.questions.filter((question) =>
      configuration.attributes?.includes(question.attribute),
    );
  }
  const state: Workflow = {
    schema_version: 2,
    trip_id: 'trip',
    plan_version: 7,
    export_revision: 1,
    permissions: { can_edit: true, can_confirm: true, can_vote: true },
    proposals: configuration.fresh ? [] : [initial],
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
    ...configuration.state,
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
    recommendations: vi.fn(async () => ({
      colors: [
        {
          id: 'advisory-white',
          name_vi: 'Trắng',
          hex: '#FFFFFF',
          context_label: 'Theo hoạt động đã chọn',
          source: 'DSS' as const,
        },
        {
          id: 'advisory-purple',
          name_vi: 'Tím',
          hex: '#6F4BA3',
          context_label: 'Theo hoạt động đã chọn',
          source: 'DSS' as const,
        },
        {
          id: 'advisory-navy',
          name_vi: 'Xanh navy',
          hex: '#263D5C',
          context_label: 'Theo hoạt động đã chọn',
          source: 'DSS' as const,
        },
      ],
    })),
    library: vi.fn(async () => ({
      outfits: [
        { id: 'test-aodai', name: 'Áo dài' },
        { id: 'test-shirt', name: 'Sơ mi' },
      ],
      assets: [],
    })),
    ...configuration.repository,
  };
  const onSave = vi.fn<(input: DraftInput, finish: Finish, duration: number) => Promise<void>>(
    async () => {},
  );
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const editor = (workflow: Workflow) => (
    <QueryClientProvider client={client}>
      <DresscodeEditor
        state={workflow}
        repository={repository}
        initial={configuration.fresh ? undefined : initial}
        initialFinish={configuration.finish}
        initialOutfit={configuration.initialOutfit}
        initialColor={configuration.initialColor}
        initialTitle={configuration.initialTitle}
        initialScope={
          configuration.activityShortcut
            ? {
                scope_type: 'ACTIVITY',
                target_id: 'activity',
                selection_mode: 'ALL',
                activity_ids: [],
              }
            : configuration.initialScope
        }
        activityShortcut={configuration.activityShortcut}
        base={withBase ? base : undefined}
        busy={false}
        dates={['2026-12-20']}
        onSave={onSave}
        onClose={onClose}
      />
    </QueryClientProvider>
  );
  const view = render(editor(state));
  return {
    repository,
    onSave,
    onClose,
    state,
    updateState: (update: Partial<Workflow>) => view.rerender(editor({ ...state, ...update })),
    user: userEvent.setup(),
  };
}

async function enterComposer(user: ReturnType<typeof userEvent.setup>) {
  const next = screen.queryByRole('button', { name: 'Tiếp tục' });
  if (next) await user.click(next);
  const choices = screen.queryByRole('group', { name: 'Cách chọn trang phục' });
  const custom = choices && within(choices).queryByRole('button', { name: 'Tự tạo trang phục' });
  if (custom && custom.getAttribute('aria-pressed') !== 'true') await user.click(custom);
}

function conceptSuggestions() {
  return within(screen.getByRole('group', { name: 'Trang phục' }));
}

function colorSuggestions() {
  return within(screen.getByRole('group', { name: 'Màu được gợi ý' }));
}

async function openCustomOutfit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(conceptSuggestions().getByRole('button', { name: /^Tạo kiểu mới/ }));
}

async function saveCustomOutfit(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Lưu kiểu trang phục' }));
}

async function openCustomColor(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /^(Thêm màu|Đổi màu)/ }));
}

async function addCompleteOption(
  user: ReturnType<typeof userEvent.setup>,
  outfit: string,
  color: string,
) {
  const garment = await conceptSuggestions().findByRole('button', { name: outfit });
  if (garment.getAttribute('aria-pressed') !== 'true') await user.click(garment);
  const swatch = await colorSuggestions().findByRole('button', { name: color });
  if (swatch.getAttribute('aria-pressed') !== 'true') await user.click(swatch);
  await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
}

function pollDraft() {
  return within(screen.getByRole('complementary', { name: 'Bản nháp bình chọn' }));
}

function occupiedProposal(overrides: Partial<Proposal> = {}): Proposal {
  return {
    id: 'occupied',
    title: 'Dresscode đã có',
    scope_type: 'TRIP',
    scope_key: 'TRIP',
    selection_mode: 'ALL',
    activity_ids: [],
    required_attributes: ['COLOR', 'GARMENT'],
    status: 'CONFIRMED',
    version: 1,
    questions: [],
    rounds: [],
    ready_results: {},
    ...overrides,
  };
}

function activeDecision(proposal: Proposal): Decision {
  return {
    id: 'occupied-decision',
    proposal_id: proposal.id,
    scope_key: proposal.scope_key,
    scope_version: 1,
    active: true,
    values: {},
    origins: { COLOR: 'DIRECT', GARMENT: 'DIRECT' },
  };
}

describe('dresscode occupied time slot warning', () => {
  it.each(['direct', 'poll'] as const)(
    'blocks a new %s in an occupied scope and clears the warning when another day is chosen',
    async (finish) => {
      const occupied = occupiedProposal();
      const { user, onSave, repository } = setup(false, {
        fresh: true,
        finish,
        state: { proposals: [occupied], decisions: [activeDecision(occupied)] },
      });
      expect(screen.getByRole('alert')).toHaveTextContent('Trùng toàn bộ khoảng thời gian');
      expect(screen.getByRole('alert')).toHaveTextContent(occupied.title);
      expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
      fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
      expect(onSave).not.toHaveBeenCalled();
      expect(repository.preview).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Cả ngày' }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeEnabled();
      await enterComposer(user);
      expect(screen.getByLabelText('Tên trang phục')).toBeVisible();
    },
  );

  it.each(['direct', 'poll'] as const)(
    'saves a new %s session under an existing whole-day dresscode',
    async (finish) => {
      const day: Scope = {
        scope_type: 'DAY',
        plan_date: '2026-12-20',
        selection_mode: 'ALL',
        activity_ids: [],
      };
      const occupied = occupiedProposal({ ...day, scope_key: 'DAY:2026-12-20' });
      const { user, onSave } = setup(false, {
        fresh: true,
        finish,
        initialScope: day,
        state: { proposals: [occupied], decisions: [activeDecision(occupied)] },
      });
      expect(screen.getByRole('alert')).toHaveTextContent(occupied.title);
      expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'Cả buổi' }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeEnabled();
      await enterComposer(user);
      await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục buổi sáng');
      if (finish === 'poll') {
        await addCompleteOption(user, 'Tự do', 'Tự do');
        await addCompleteOption(user, 'Tự do', 'Trắng #FFFFFF');
        await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
      } else {
        await user.click(conceptSuggestions().getByRole('button', { name: 'Tự do' }));
        await user.click(colorSuggestions().getByRole('button', { name: 'Tự do' }));
        await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
      }
      await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
      expect(onSave.mock.calls[0]?.[0]).toMatchObject({
        scope_type: 'SESSION',
        plan_date: day.plan_date,
        session: 'MORNING',
      });
      expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty('base_decision_id');
      expect(occupied.status).toBe('CONFIRMED');
    },
  );

  it.each(['DRAFT', 'VOTING', 'CLOSED'] as const)(
    'reserves the time slot of a %s proposal',
    (status) => {
      const occupied = occupiedProposal({ status });
      setup(false, { fresh: true, state: { proposals: [occupied] } });
      expect(screen.getByRole('alert')).toHaveTextContent(occupied.title);
      expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    },
  );

  it('warns about a saved dresscode already shown on the board', () => {
    setup(false, {
      fresh: true,
      state: {
        legacy: [{ id: 'saved', label: 'Trang phục cả chuyến đã lưu', scope_type: 'TRIP' }],
      },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Trang phục cả chuyến đã lưu');
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
  });

  it('blocks the occupied morning and allows the afternoon of the same day', async () => {
    const scope: Scope = {
      scope_type: 'SESSION',
      plan_date: '2026-12-20',
      session: 'MORNING',
      selection_mode: 'ALL',
      activity_ids: [],
    };
    const occupied = occupiedProposal({
      ...scope,
      scope_key: 'SESSION:2026-12-20:MORNING',
    });
    const { user } = setup(false, {
      fresh: true,
      initialScope: scope,
      state: { proposals: [occupied], decisions: [activeDecision(occupied)] },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Buổi sáng');
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Buổi chiều' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeEnabled();
  });

  it('blocks the activity shortcut even when it starts directly at the outfit step', () => {
    const occupied = occupiedProposal({
      scope_type: 'ACTIVITY',
      scope_key: 'ACTIVITY:activity',
      target_id: 'activity',
    });
    const { onSave, repository } = setup(false, {
      fresh: true,
      finish: 'direct',
      activityShortcut: true,
      state: { proposals: [occupied], decisions: [activeDecision(occupied)] },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(occupied.title);
    expect(screen.getByRole('button', { name: 'Lưu nháp' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
    expect(onSave).not.toHaveBeenCalled();
    expect(repository.preview).not.toHaveBeenCalled();
  });

  it('keeps entered choices and blocks saving when the scope becomes occupied at step two', async () => {
    const { user, updateState, onSave, repository } = setup(false, {
      fresh: true,
      finish: 'direct',
    });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Dresscode đang soạn');
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Áo dài' }));
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeEnabled();
    const occupied = occupiedProposal();
    updateState({ proposals: [occupied], decisions: [activeDecision(occupied)] });
    expect(screen.getByRole('alert')).toHaveTextContent(occupied.title);
    expect(screen.getByLabelText('Tên trang phục')).toHaveValue('Dresscode đang soạn');
    expect(conceptSuggestions().getByRole('button', { name: 'Áo dài' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Lưu nháp' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
    expect(onSave).not.toHaveBeenCalled();
    expect(repository.preview).not.toHaveBeenCalled();
  });

  it('allows editing the current draft without conflicting with itself', async () => {
    const { user, onSave } = setup();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('shows the server occupancy warning and keeps the form after a concurrent create', async () => {
    const { user, onSave } = setup();
    onSave.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'STATE_CONFLICT',
        details: { reason: 'DRESSCODE_SCOPE_OCCUPIED' },
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Phạm vi này đã có trang phục hoặc bình chọn',
    );
    expect(screen.getByLabelText('Tên trang phục')).toHaveValue('Đại Nội');
  });
});

describe('dresscode replacement scope guidance', () => {
  it.each(['DIRECT', 'POLL'] as const)(
    'keeps a proposed change to a %s decision in the poll flow even when direct mode is requested',
    async (origin) => {
      const { user, onSave, repository, state } = setup(true, {
        finish: 'direct',
        pollOrigin: origin === 'POLL',
      });
      const official = structuredClone(state.decisions);
      const modes = within(screen.getByRole('group', { name: 'Cách tạo trang phục' }));
      const direct = modes.getByRole('button', { name: 'Thêm trực tiếp' });
      expect(direct).toBeDisabled();
      expect(modes.getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeVisible();
      expect(screen.queryByText('Thời gian bình chọn')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '1 giờ' })).not.toBeInTheDocument();
      expect(
        screen.getByText('Bình chọn chỉnh sửa tự kết thúc sau 24 giờ kể từ khi được tạo.'),
      ).toBeVisible();
      expect(
        screen.getByText(
          'Chỉ thay đổi khi cùng một phương án được hơn một nửa tổng số thành viên đồng ý. Không bỏ phiếu không được tính là đồng ý.',
        ),
      ).toBeVisible();
      await user.click(direct);
      expect(modes.getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(onSave).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
      await waitFor(() =>
        expect(onSave).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            base_decision_id: 'decision',
            scope_type: 'TRIP',
            selection_mode: 'ALL',
            activity_ids: [],
          }),
          'draft',
          24,
        ),
      );
      expect(repository.preview).not.toHaveBeenCalled();
      expect(repository.execute).not.toHaveBeenCalled();
      expect(state.decisions).toEqual(official);
    },
  );

  it('links a later edit of a confirmed replacement to its current decision', async () => {
    const { user, onSave } = setup(true, {
      finish: 'direct',
      initial: { base_decision_id: 'previous-decision' },
    });
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ base_decision_id: 'decision' }),
        'draft',
        24,
      ),
    );
  });

  it('keeps the base link and poll mode when a saved replacement draft is edited without a base prop', async () => {
    const { user, onSave } = setup(false, {
      finish: 'direct',
      initial: { base_decision_id: 'decision', version: 3 },
      state: {
        decisions: [
          {
            id: 'decision',
            proposal_id: 'old-official',
            scope_key: 'TRIP',
            scope_version: 2,
            active: true,
            values: { COLOR: { mode: 'FREE' }, GARMENT: { mode: 'FREE' } },
            origins: { COLOR: 'DIRECT', GARMENT: 'DIRECT' },
          },
        ],
      },
    });
    const modes = within(screen.getByRole('group', { name: 'Cách tạo trang phục' }));
    expect(modes.getByRole('button', { name: 'Thêm trực tiếp' })).toBeDisabled();
    expect(modes.getByRole('button', { name: 'Bình chọn' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ base_decision_id: 'decision', scope_type: 'TRIP' }),
        'draft',
        24,
      ),
    );
  });

  it('uses the edited direct draft choices when first converting it into a complete poll option', async () => {
    const { user, onSave } = setup(false, { finish: 'direct' });
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Sơ mi' }));
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(pollDraft().getByText('Sơ mi', { exact: true })).toBeVisible();
    expect(pollDraft().getByText('Trắng', { exact: true })).toBeVisible();
    expect(pollDraft().queryByText('Áo dài', { exact: true })).not.toBeInTheDocument();
    expect(pollDraft().queryByText('Tím', { exact: true })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    const input = onSave.mock.calls[0]?.[0];
    const color = input?.questions.find((question) => question.attribute === 'COLOR')?.options[0];
    const garment = input?.questions.find((question) => question.attribute === 'GARMENT')
      ?.options[0];
    expect(color?.value).toEqual({
      mode: 'FIXED',
      primary_color: { name_vi: 'Trắng', hex: '#FFFFFF' },
    });
    expect(garment?.value).toEqual({ mode: 'REQUIRED', name: 'Sơ mi' });
    expect(color?.combination_id).toBeTruthy();
    expect(color?.combination_id).toBe(garment?.combination_id);
    expect(JSON.stringify(input)).not.toContain('aodai');
    expect(JSON.stringify(input)).not.toContain('purple');
  });

  it('builds two complete options with the same outfit and different colours without multiplying their parts', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    const hint =
      'Bấm mẫu gợi ý để thêm ngay vào bình chọn. Khi tự tạo, chọn kiểu trang phục và màu rồi bấm Thêm phương án.';
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    const help = screen.getByRole('button', { name: 'Hướng dẫn phối phương án' });
    await user.click(help);
    expect(screen.getByRole('dialog', { name: 'Hướng dẫn phối phương án' })).toHaveTextContent(
      hint,
    );
    await user.keyboard('{Escape}');
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Tạo trang phục' })).toBeVisible();
    expect(help).toHaveFocus();
    await user.type(screen.getByLabelText('Tên trang phục'), 'Phối đồ Hội An');
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Áo dài' }));
    const add = screen.getByRole('button', { name: 'Thêm phương án' });
    expect(add).toBeDisabled();
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(add);
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeDisabled();
    expect(add).toBeDisabled();
    expect(conceptSuggestions().getByRole('button', { name: 'Áo dài' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(colorSuggestions().getByRole('button', { name: 'Trắng #FFFFFF' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await user.click(conceptSuggestions().getByRole('button', { name: 'Áo dài' }));
    expect(add).toBeDisabled();
    await user.click(colorSuggestions().getByRole('button', { name: 'Tím #6F4BA3' }));
    await user.click(add);
    const draft = screen.getByRole('complementary', { name: 'Bản nháp bình chọn' });
    expect(within(draft).getAllByText('Áo dài', { exact: true })).toHaveLength(2);
    expect(within(draft).getByText('Trắng', { exact: true })).toBeVisible();
    expect(within(draft).getByText('Tím', { exact: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const input = onSave.mock.calls[0]![0];
    expect(input.required_attributes).toEqual(['COLOR', 'GARMENT']);
    const colors = input.questions.find((question) => question.attribute === 'COLOR')!.options;
    const garments = input.questions.find((question) => question.attribute === 'GARMENT')!.options;
    expect(colors).toHaveLength(2);
    expect(garments).toHaveLength(2);
    expect(colors[0]!.combination_id).toBeTruthy();
    expect(colors[0]!.combination_id).toBe(garments[0]!.combination_id);
    expect(colors[1]!.combination_id).toBe(garments[1]!.combination_id);
    expect(colors[0]!.combination_id).not.toBe(colors[1]!.combination_id);
    expect(garments.map((option) => option.value)).toEqual([
      { mode: 'REQUIRED', name: 'Áo dài' },
      { mode: 'REQUIRED', name: 'Áo dài' },
    ]);
    expect(onSave.mock.calls[0]![1]).toBe('poll');
  });

  it('edits and removes an entire option and keeps the pair when switching creation mode', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Cặp tự do');
    await user.click(conceptSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(colorSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await user.click(screen.getByRole('button', { name: 'Sửa phương án 1' }));
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: 'Cập nhật phương án' }));
    const draft = screen.getByRole('complementary', { name: 'Bản nháp bình chọn' });
    expect(within(draft).queryByText('Màu tự do')).not.toBeInTheDocument();
    expect(within(draft).getByText('Trắng', { exact: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Thêm trực tiếp' }));
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(screen.getByRole('button', { name: 'Sửa phương án 1' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const input = onSave.mock.calls[0]![0];
    expect(input.questions[0]!.options).toHaveLength(1);
    expect(input.questions[1]!.options).toHaveLength(1);
    expect(input.questions[0]!.options[0]!.combination_id).toBe(
      input.questions[1]!.options[0]!.combination_id,
    );
    await user.click(screen.getByRole('button', { name: 'Bỏ phương án 1' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent(/nội dung hợp lệ/);
  });

  it('starts fresh creation with scope choices and opens the composer only after continuing', async () => {
    const { user, repository } = setup(false, { fresh: true, finish: 'direct' });
    const dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    expect(screen.getByText(/Bước 1\/2/)).toBeVisible();
    for (const name of ['Cả chuyến', 'Cả ngày', 'Cả buổi', 'Theo địa điểm'])
      expect(screen.getByRole('button', { name })).toBeVisible();
    expect(screen.queryByLabelText('Tên trang phục')).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('button', { name: 'Đóng' }).at(-1)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(repository.recommendations).not.toHaveBeenCalled();
    await enterComposer(user);
    expect(screen.getByText(/Bước 2\/2/)).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Tên trang phục')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Cả chuyến' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gợi ý màu' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Trắng #FFFFFF' })).toBeVisible();
  });

  it('keeps the same creation dialog and chosen scope when switching its mode', async () => {
    const { user } = setup(false, { fresh: true, finish: 'direct' });
    const dialog = screen.getByRole('dialog', { name: 'Tạo trang phục' });
    await user.click(screen.getByRole('button', { name: 'Cả ngày' }));
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(screen.getByRole('dialog', { name: 'Tạo trang phục' })).toBe(dialog);
    expect(screen.getByRole('button', { name: 'Cả ngày' })).toHaveAttribute('aria-pressed', 'true');
    await enterComposer(user);
    expect(screen.getByRole('dialog', { name: 'Tạo trang phục' })).toBe(dialog);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục chung');
    await user.click(screen.getByRole('button', { name: 'Thêm trực tiếp' }));
    expect(screen.getByRole('dialog', { name: 'Tạo trang phục' })).toBe(dialog);
    expect(screen.getByLabelText('Tên trang phục')).toHaveValue('Trang phục chung');
    expect(
      screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' }).parentElement,
    ).toHaveTextContent('Cả ngày');
  });

  it('restores all valid poll alternatives after a direct-mode roundtrip without losing scope, title or note', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await user.click(screen.getByRole('button', { name: 'Cả ngày' }));
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục nguyên ngày');
    expect(screen.getByLabelText('Ghi chú chung (không bắt buộc)')).toBeVisible();
    expect(screen.getByLabelText('Ghi chú chung (không bắt buộc)')).not.toBeRequired();
    await user.type(screen.getByLabelText('Ghi chú chung (không bắt buộc)'), 'Giữ các lựa chọn');
    await addCompleteOption(user, 'Áo dài', 'Trắng #FFFFFF');
    await addCompleteOption(user, 'Sơ mi', 'Tím #6F4BA3');
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    const before = onSave.mock.calls[0]?.[0];
    await user.click(screen.getByRole('button', { name: 'Thêm trực tiếp' }));
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Thêm trực tiếp' }));
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(pollDraft().getByText('Áo dài', { exact: true })).toBeVisible();
    expect(pollDraft().getByText('Sơ mi', { exact: true })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave.mock.calls[1]?.[0]).toEqual(before);
  });

  it('replaces one complete option without resurrecting its cached catalog identity or photo across modes', async () => {
    const reference = {
      url: 'https://images.example.test/old-ao-dai.jpg',
      source_url: 'https://example.test/old-ao-dai',
      attribution: 'Ảnh minh họa áo dài',
      usage_status: 'REFERENCE_ONLY' as const,
    };
    const { user, onSave } = setup(false, {
      fresh: true,
      finish: 'poll',
      repository: {
        library: vi.fn(async () => ({
          outfits: [
            { id: 'old-ao-dai', name: 'Áo dài', reference_image: reference },
            { id: 'kept-shirt', name: 'Sơ mi' },
          ],
          assets: [],
        })),
      },
    });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục đã thay');
    await addCompleteOption(user, 'Áo dài', 'Trắng #FFFFFF');
    await addCompleteOption(user, 'Sơ mi', 'Tím #6F4BA3');
    await user.click(screen.getByRole('button', { name: 'Sửa phương án 1' }));
    await openCustomOutfit(user);
    await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo nhóm mới');
    await saveCustomOutfit(user);
    await user.click(screen.getByRole('button', { name: 'Cập nhật phương án' }));
    expect(pollDraft().queryByText('Áo dài', { exact: true })).not.toBeInTheDocument();
    expect(pollDraft().getByText('Sơ mi', { exact: true })).toBeVisible();
    expect(pollDraft().getByText('Áo nhóm mới', { exact: true })).toBeVisible();
    expect(
      screen.getByRole('complementary').querySelector(`img[src="${reference.url}"]`),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Thêm trực tiếp' }));
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    const input = onSave.mock.calls[0]?.[0];
    expect(input?.questions.find((q) => q.attribute === 'GARMENT')?.options).toEqual([
      expect.objectContaining({
        label: 'Áo nhóm mới',
        value: { mode: 'REQUIRED', name: 'Áo nhóm mới' },
      }),
      expect.objectContaining({ label: 'Sơ mi', outfit_id: 'kept-shirt' }),
    ]);
    expect(JSON.stringify(input)).not.toContain('old-ao-dai');
  });

  it('retains cached alternatives for a tentative scope change but clears them after committing a new scope in direct mode', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục theo phạm vi');
    await addCompleteOption(user, 'Áo dài', 'Trắng #FFFFFF');
    await addCompleteOption(user, 'Sơ mi', 'Tím #6F4BA3');
    await user.click(screen.getByRole('button', { name: 'Thêm trực tiếp' }));
    await user.click(screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Về phạm vi' }),
    );
    await user.click(screen.getByRole('button', { name: 'Cả ngày' }));
    await user.click(screen.getByRole('button', { name: 'Cả chuyến' }));
    await enterComposer(user);
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(pollDraft().getByText('Sơ mi', { exact: true })).toBeVisible();
    expect(pollDraft().getByText('Tím', { exact: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Thêm trực tiếp' }));
    await user.click(screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Về phạm vi' }),
    );
    await user.click(screen.getByRole('button', { name: 'Cả ngày' }));
    await enterComposer(user);
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(pollDraft().queryByText('Sơ mi', { exact: true })).not.toBeInTheDocument();
    expect(pollDraft().queryByText('Tím', { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/nội dung hợp lệ/);
  });

  it('requires an itinerary occurrence before continuing with a destination scope', async () => {
    const { user } = setup(false, { fresh: true, finish: 'direct' });
    await user.click(screen.getByRole('button', { name: 'Theo địa điểm' }));
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    const destination = screen.getByRole('combobox');
    await user.selectOptions(destination, 'activity');
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeEnabled();
    await enterComposer(user);
    expect(screen.getByText(/Thăm Đại Nội/)).toBeVisible();
  });

  it('warns before editing a poll scope and preserves choices when returning to the original scope', async () => {
    const { user, onSave } = setup(false, { finish: 'poll' });
    await user.click(screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' }));
    const warning = screen.getByRole('alertdialog', { name: 'Chỉnh sửa phạm vi áp dụng?' });
    await user.click(within(warning).getByRole('button', { name: 'Ở lại bước 2' }));
    expect(screen.getByLabelText('Tên trang phục')).toHaveValue('Đại Nội');
    await user.click(screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' }));
    await user.click(screen.getByRole('button', { name: 'Về phạm vi' }));
    await user.click(screen.getByRole('button', { name: 'Cả ngày' }));
    await user.click(screen.getByRole('button', { name: 'Cả chuyến' }));
    await enterComposer(user);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      scope_type: 'TRIP',
      questions: [
        { attribute: 'COLOR', options: [expect.objectContaining({ id: 'purple' })] },
        { attribute: 'GARMENT', options: [expect.objectContaining({ id: 'aodai' })] },
      ],
    });
  });

  it('clears old poll choices only after continuing with a changed scope', async () => {
    const { user, onSave } = setup(false, { finish: 'poll' });
    await user.click(screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' }));
    await user.click(screen.getByRole('button', { name: 'Về phạm vi' }));
    await user.click(screen.getByRole('button', { name: 'Cả ngày' }));
    await enterComposer(user);
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/nội dung hợp lệ/);
    expect(screen.queryByRole('button', { name: 'Bỏ phương án Màu 1' })).not.toBeInTheDocument();
    expect(conceptSuggestions().getByRole('button', { name: 'Áo dài' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('opens activity creation at stage 2 and saves the selected occurrence without a scope step', async () => {
    const { user, onSave, repository } = setup(false, {
      fresh: true,
      finish: 'direct',
      activityShortcut: true,
    });
    expect(screen.getByText(/Bước 2\/2/)).toBeVisible();
    expect(screen.getByText(/Theo địa điểm · Thăm Đại Nội/)).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Tên trang phục' })).toHaveValue(
      'Trang phục · Thăm Đại Nội',
    );
    expect(screen.queryByRole('button', { name: 'Cả chuyến' })).not.toBeInTheDocument();
    expect(screen.queryByText('Chọn hoạt động', { exact: true })).not.toBeInTheDocument();
    await enterComposer(user);
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Trang phục · Thăm Đại Nội',
        scope_type: 'ACTIVITY',
        target_id: 'activity',
        plan_date: null,
        session: null,
        selection_mode: 'ALL',
        activity_ids: [],
      }),
      'draft',
      24,
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('requires every copied attribute when changing covered activities and clears IDs when returning to all', async () => {
    const { user, repository, onSave } = setup(true, { attributes: ['GARMENT'] });
    await user.click(screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Về phạm vi' }),
    );
    const activityToggle = screen.getByRole('checkbox', { name: 'Tùy chọn hoạt động áp dụng' });
    expect(activityToggle).toBeVisible();
    expect(activityToggle).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Thăm Đại Nội' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeEnabled();
    await user.click(activityToggle);
    expect(activityToggle).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Thăm Đại Nội' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Thăm Đại Nội' }));
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeEnabled();
    await enterComposer(user);
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Áo dài' }));
    expect(screen.getByText(/Khi đổi nhóm hoạt động áp dụng.*Màu/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Xem trước quy ước' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Về phạm vi' }),
    );
    await user.click(screen.getByRole('checkbox', { name: 'Tùy chọn hoạt động áp dụng' }));
    expect(screen.getByRole('checkbox', { name: 'Tùy chọn hoạt động áp dụng' })).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Thăm Đại Nội' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeEnabled();
    await enterComposer(user);
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Áo dài' }));
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          selection_mode: 'ALL',
          activity_ids: [],
          base_decision_id: 'decision',
        }),
        'draft',
        24,
      ),
    );
    expect(repository.preview).not.toHaveBeenCalled();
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
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'hãy đưa các nội dung sau vào đề xuất: Trang phục',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Hoặc giữ nguyên nhóm hoạt động');
  });

  it('blocks direct confirmation when the server requires a new vote', async () => {
    const { user, repository, onSave } = setup();
    vi.mocked(repository.preview).mockResolvedValue({
      affected_activity_ids: ['activity'],
      requires_revote_attributes: ['COLOR'],
      warnings: [],
      plan_version: 7,
    });
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Hãy tạo bình chọn lại để thay đổi.',
    );
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Tên trang phục')).toHaveValue('Đại Nội');
  });

  it('keeps the form and refuses to save against a newer plan version', async () => {
    const { user, repository, onSave } = setup();
    vi.mocked(repository.preview).mockResolvedValue({
      affected_activity_ids: ['activity'],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 8,
    });
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Dữ liệu hoặc thành viên vừa thay đổi',
    );
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Tên trang phục')).toHaveValue('Đại Nội');
  });

  it('prevents repeated submission and changes while final validation is pending', async () => {
    const { user, repository, onSave, onClose } = setup();
    let finishValidation!: (value: Awaited<ReturnType<DresscodeRepository['preview']>>) => void;
    vi.mocked(repository.preview).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishValidation = resolve;
        }),
    );
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Lưu nháp' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Phạm vi' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Tên trang phục')).toBeDisabled();
    fireEvent.submit(screen.getByRole('button', { name: 'Lưu nháp' }).closest('form')!);
    expect(repository.preview).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    finishValidation({
      affected_activity_ids: ['activity'],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 7,
    });
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[1]).toBe('direct');
  });
});

describe('dresscode creation choices', () => {
  const suggestedOutfit: OutfitSuggestion = {
    id: 'linen-catalog',
    name: 'Linen Casual',
    accepted_variants: ['Linen shirt'],
    media_ids: ['linen-media'],
    reference_image: {
      url: 'https://example.test/linen.jpg',
      source_url: 'https://example.test/styles/linen',
      attribution: 'Thư viện trang phục',
      usage_status: 'REFERENCE_ONLY',
    },
  };
  const suggestedScope: Scope = {
    scope_type: 'ACTIVITY',
    target_id: 'activity',
    selection_mode: 'ALL',
    activity_ids: [],
  };
  const suggestedColor: OutfitColor = { name_vi: 'Be cát', hex: '#d4b68c' };
  const suggestedLibrary = () => ({
    library: vi.fn(async () => ({ outfits: [suggestedOutfit], assets: [] })),
  });

  it.each(['direct', 'poll'] as const)(
    'asks for the scope of an unscoped %s sample and keeps its colour and outfit after the first day selection',
    async (finish) => {
      const { user, onSave, repository } = setup(false, {
        fresh: true,
        finish,
        initialOutfit: suggestedOutfit,
        initialColor: suggestedColor,
        initialTitle: 'Đồ lanh cho nhóm',
        repository: suggestedLibrary(),
      });
      expect(screen.getByText(/Bước 1\/2/)).toBeVisible();
      expect(screen.getByRole('button', { name: 'Tiếp tục' })).toBeVisible();
      expect(screen.queryByLabelText('Tên trang phục')).not.toBeInTheDocument();
      expect(repository.library).not.toHaveBeenCalled();
      expect(onSave).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Cả ngày' }));
      await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
      expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent(
        'Chọn trang phục',
      );
      expect(screen.getByLabelText('Tên trang phục')).toHaveValue('Đồ lanh cho nhóm');
      expect(
        screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' }).parentElement,
      ).toHaveTextContent('Cả ngày');
      expect(
        await conceptSuggestions().findByRole('button', { name: 'Vải lanh thoải mái' }),
      ).toHaveAttribute('aria-pressed', 'true');
      if (finish === 'poll') {
        expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeEnabled();
        expect(
          pollDraft().queryByRole('button', { name: 'Bỏ phương án 1' }),
        ).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
        await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
      } else {
        await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
      }
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
      const [input, savedFinish] = onSave.mock.calls[0]!;
      expect(savedFinish).toBe(finish === 'poll' ? 'draft' : 'direct');
      expect(input).toMatchObject({
        scope_type: 'DAY',
        plan_date: '2026-12-20',
        title: 'Đồ lanh cho nhóm',
        required_attributes: ['COLOR', 'GARMENT'],
      });
      expect(input.questions.find((question) => question.attribute === 'COLOR')?.options).toEqual([
        expect.objectContaining({
          value: { mode: 'FIXED', primary_color: { name_vi: 'Be cát', hex: '#D4B68C' } },
        }),
      ]);
      expect(input.questions.find((question) => question.attribute === 'GARMENT')?.options).toEqual(
        [
          expect.objectContaining({
            outfit_id: 'linen-catalog',
            value: { mode: 'REQUIRED', name: 'Linen Casual' },
            media_ids: ['linen-media'],
          }),
        ],
      );
    },
  );

  it('prefills a suggested title, scope and complete colour/outfit for direct creation', async () => {
    const { user, onSave } = setup(false, {
      fresh: true,
      finish: 'direct',
      initialScope: suggestedScope,
      initialOutfit: suggestedOutfit,
      initialColor: suggestedColor,
      initialTitle: 'Đồ lanh đi Đại Nội',
      repository: suggestedLibrary(),
    });
    expect(screen.getByText(/Bước 2\/2/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Tên trang phục')).toHaveValue('Đồ lanh đi Đại Nội');
    expect(
      await conceptSuggestions().findByRole('button', { name: 'Vải lanh thoải mái' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        ...suggestedScope,
        title: 'Đồ lanh đi Đại Nội',
        required_attributes: ['COLOR', 'GARMENT'],
        questions: [
          {
            attribute: 'COLOR',
            options: [
              expect.objectContaining({
                label: 'Be cát',
                value: {
                  mode: 'FIXED',
                  primary_color: { name_vi: 'Be cát', hex: '#D4B68C' },
                },
              }),
            ],
          },
          {
            attribute: 'GARMENT',
            options: [
              expect.objectContaining({
                outfit_id: 'linen-catalog',
                label: 'Linen Casual',
                value: { mode: 'REQUIRED', name: 'Linen Casual' },
                media_ids: ['linen-media'],
              }),
            ],
          },
        ],
      }),
      'direct',
      24,
    );
  });

  it('adds a scoped suggested pair to the poll draft without publishing it automatically', async () => {
    const { user, onSave } = setup(false, {
      fresh: true,
      finish: 'poll',
      initialScope: suggestedScope,
      initialOutfit: suggestedOutfit,
      initialColor: suggestedColor,
      initialTitle: 'Bình chọn đồ lanh',
      repository: suggestedLibrary(),
    });
    const draft = within(screen.getByRole('complementary', { name: 'Bản nháp bình chọn' }));
    expect(draft.getByRole('button', { name: 'Bỏ phương án 1' })).toBeVisible();
    expect(draft.getAllByRole('button', { name: /^Bỏ phương án/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const [input, finish] = onSave.mock.calls[0]!;
    expect(finish).toBe('draft');
    expect(input.title).toBe('Bình chọn đồ lanh');
    expect(input.questions[0]?.options).toEqual([
      expect.objectContaining({
        value: { mode: 'FIXED', primary_color: { name_vi: 'Be cát', hex: '#D4B68C' } },
        combination_id: expect.any(String),
      }),
    ]);
    expect(input.questions[1]?.options).toEqual([
      expect.objectContaining({
        outfit_id: 'linen-catalog',
        value: { mode: 'REQUIRED', name: 'Linen Casual' },
        media_ids: ['linen-media'],
        combination_id: input.questions[0]?.options[0]?.combination_id,
      }),
    ]);
  });

  it.each([undefined, { name_vi: 'Màu không hợp lệ', hex: 'invalid' }])(
    'does not invent a colour for an outfit prefill without a valid colour seed: %j',
    async (initialColor) => {
      const { user, onSave } = setup(false, {
        fresh: true,
        finish: 'direct',
        initialScope: suggestedScope,
        initialOutfit: suggestedOutfit,
        initialColor,
        initialTitle: 'Chỉ gợi ý kiểu dáng',
        repository: suggestedLibrary(),
      });
      await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
      expect(onSave.mock.calls[0]?.[0].required_attributes).toEqual(['GARMENT']);
      expect(onSave.mock.calls[0]?.[0].questions.map((question) => question.attribute)).toEqual([
        'GARMENT',
      ]);
    },
  );

  it('always shows both suggestion groups without attribute checkboxes or an arbitrary default colour', async () => {
    const { user, repository } = setup(false, { fresh: true, finish: 'direct' });
    await enterComposer(user);
    expect(screen.getByRole('heading', { name: 'Kiểu trang phục' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Màu chủ đạo' })).toBeVisible();
    expect(conceptSuggestions().getByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(colorSuggestions().getByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(
      screen.queryByRole('checkbox', { name: '1. Concept (kiểu dáng quần áo)' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: '2. Màu chủ đạo' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Màu đã chọn')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeDisabled();
    await waitFor(() => expect(repository.library).toHaveBeenCalled());
    expect(await conceptSuggestions().findByRole('button', { name: 'Áo dài' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('preserves a saved colour-only draft and includes an outfit only after an explicit choice', async () => {
    const { user, onSave } = setup(false, { attributes: ['COLOR'] });
    expect(screen.getByRole('heading', { name: 'Kiểu trang phục' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Màu chủ đạo' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave.mock.calls[0]?.[0].required_attributes).toEqual(['COLOR']);
    await user.click(conceptSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave.mock.calls[1]?.[0]).toMatchObject({
      required_attributes: ['COLOR', 'GARMENT'],
      questions: [
        { attribute: 'COLOR', options: [expect.objectContaining({ id: 'purple' })] },
        { attribute: 'GARMENT', options: [{ label: 'Tự do', value: { mode: 'FREE' } }] },
      ],
    });
  });

  it('keeps a saved required section mandatory after its last option is removed', async () => {
    const { user, onSave } = setup(false, { attributes: ['GARMENT'], finish: 'poll' });
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await user.click(screen.getByRole('button', { name: 'Bỏ phương án 1' }));
    await user.click(colorSuggestions().getByRole('button', { name: 'Tím #6F4BA3' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/nội dung hợp lệ/);
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeDisabled();
  });

  it('chooses a single colour directly with buttons and no image or option description controls', async () => {
    const { user, repository, onSave } = setup(false, { fresh: true, finish: 'direct' });
    await enterComposer(user);
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Màu cả nhóm');
    expect(repository.preview).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Xem trước quy ước' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Trắng #FFFFFF' }));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText('Thêm ảnh')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Mô tả phương án/)).not.toBeInTheDocument();
    expect(colorSuggestions().getByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Theo quy ước chung' })).not.toBeInTheDocument();
    expect(screen.queryByText('Thời gian bình chọn')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo bình chọn' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Ghi chú chung (không bắt buộc)')).toBeVisible();
    await user.type(screen.getByLabelText('Ghi chú chung (không bắt buộc)'), 'Chuẩn bị trước');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(repository.recommendations).toHaveBeenCalled();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        instruction: 'Chuẩn bị trước',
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
      'direct',
      24,
    );
  });

  it('creates complete options with two colour choices, a free style and one shared note', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Chọn màu');
    await addCompleteOption(user, 'Tự do', 'Trắng #FFFFFF');
    await addCompleteOption(user, 'Tự do', 'Tím #6F4BA3');
    expect(screen.getAllByLabelText('Ghi chú chung (không bắt buộc)')).toHaveLength(1);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Thêm ảnh')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Theo quy ước chung' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Ghi chú chung (không bắt buộc)')).toBeVisible();
    await user.type(
      screen.getByLabelText('Ghi chú chung (không bắt buộc)'),
      'Chọn một phương án nhé',
    );
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    const [input, finish] = onSave.mock.calls[0] ?? [];
    expect(finish).toBe('poll');
    expect(input?.instruction).toBe('Chọn một phương án nhé');
    expect(input?.questions.find((q) => q.attribute === 'COLOR')?.options).toEqual([
      expect.objectContaining({
        value: { mode: 'FIXED', primary_color: { name_vi: 'Trắng', hex: '#FFFFFF' } },
      }),
      expect.objectContaining({
        value: { mode: 'FIXED', primary_color: { name_vi: 'Tím', hex: '#6F4BA3' } },
      }),
    ]);
    expect(
      input?.questions
        .find((q) => q.attribute === 'GARMENT')
        ?.options.every((option) => option.value.mode === 'FREE'),
    ).toBe(true);
    expect(JSON.stringify(input)).not.toContain('description');
  });

  it('keeps catalog concepts read-only and lets the owner replace one with a custom concept across modes', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'direct' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục Hội An');
    await enterComposer(user);
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Áo dài' }));
    expect(screen.queryByLabelText('Tên concept / kiểu dáng')).not.toBeInTheDocument();
    expect(conceptSuggestions().getByRole('button', { name: 'Áo dài' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('button', { name: 'Bỏ chọn Áo dài' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Áo dài', { exact: true })).toHaveLength(1);
    expect(screen.queryByLabelText(/Biến thể được chấp nhận/)).not.toBeInTheDocument();
    await openCustomOutfit(user);
    await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo dài cách tân');
    await saveCustomOutfit(user);
    expect(screen.queryByLabelText('Tên concept / kiểu dáng')).not.toBeInTheDocument();
    expect(screen.getAllByText('Áo dài cách tân', { exact: true })[0]).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    await enterComposer(user);
    expect(screen.getAllByText('Áo dài cách tân', { exact: true })[0]).toBeVisible();
    for (const name of ['Bắt buộc', 'Khuyến khích', 'Theo quy ước chung'])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    await user.click(conceptSuggestions().getByRole('button', { name: 'Sơ mi' }));
    await user.click(screen.getByRole('button', { name: 'Thêm trực tiếp' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        questions: [
          {
            attribute: 'GARMENT',
            options: [
              expect.objectContaining({
                label: 'Sơ mi',
                value: { name: 'Sơ mi', mode: 'REQUIRED' },
              }),
            ],
          },
        ],
      }),
      'direct',
      24,
    );
    expect(JSON.stringify(onSave.mock.calls[0]?.[0])).not.toContain('accepted_variants');
  });

  it('adds custom choices explicitly and edits a complete option without adding a duplicate', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Bình chọn trang phục riêng');
    await openCustomOutfit(user);
    await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo nhóm riêng');
    await saveCustomOutfit(user);
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    expect(pollDraft().queryByText('Áo nhóm riêng', { exact: true })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    expect(pollDraft().getByText('Áo nhóm riêng', { exact: true })).toBeVisible();
    const edit = pollDraft().getByRole('button', { name: 'Sửa phương án 1' });
    expect(edit).not.toHaveTextContent('Sửa');
    expect(edit.querySelector('svg')).toBeInTheDocument();
    await user.click(edit);
    await user.click(screen.getByRole('button', { name: 'Sửa Áo nhóm riêng' }));
    expect(screen.getByLabelText('Tên concept / kiểu dáng')).toHaveValue('Áo nhóm riêng');
    await user.clear(screen.getByLabelText('Tên concept / kiểu dáng'));
    await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo nhóm đã sửa');
    await saveCustomOutfit(user);
    await user.click(screen.getByRole('button', { name: 'Cập nhật phương án' }));
    expect(pollDraft().queryByText('Áo nhóm riêng', { exact: true })).not.toBeInTheDocument();
    expect(pollDraft().getAllByText('Áo nhóm đã sửa', { exact: true })).toHaveLength(1);
    expect(pollDraft().getAllByRole('button', { name: /^Bỏ phương án/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    const input = onSave.mock.calls[0]?.[0];
    expect(input?.questions.find((q) => q.attribute === 'GARMENT')?.options).toEqual([
      expect.objectContaining({
        label: 'Áo nhóm đã sửa',
        value: { mode: 'REQUIRED', name: 'Áo nhóm đã sửa' },
      }),
    ]);
    expect(input?.questions.find((q) => q.attribute === 'COLOR')?.options).toHaveLength(1);
  });

  it('edits a directly added custom outfit from its selected tile and keeps the scope pencil', async () => {
    const { user } = setup(false, { fresh: true, finish: 'direct' });
    await enterComposer(user);
    const scopeEdit = screen.getByRole('button', { name: 'Sửa phạm vi áp dụng' });
    expect(scopeEdit).not.toHaveTextContent('Sửa');
    expect(scopeEdit.querySelector('svg')).toBeInTheDocument();
    await openCustomOutfit(user);
    await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo nhóm trực tiếp');
    await saveCustomOutfit(user);
    expect(
      screen.queryByRole('complementary', { name: 'Bản nháp bình chọn' }),
    ).not.toBeInTheDocument();
    const edit = screen.getByRole('button', { name: 'Sửa Áo nhóm trực tiếp' });
    expect(edit).toHaveAttribute('aria-pressed', 'true');
    expect(edit.querySelector('svg')).toBeInTheDocument();
    await user.click(edit);
    expect(screen.getByLabelText('Tên concept / kiểu dáng')).toHaveValue('Áo nhóm trực tiếp');
  });

  it('opens an outfit poll with required rules and no mode or variant inputs', async () => {
    const { user, repository, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục cả nhóm');
    await addCompleteOption(user, 'Áo dài', 'Trắng #FFFFFF');
    await addCompleteOption(user, 'Sơ mi', 'Trắng #FFFFFF');
    for (const name of ['Bắt buộc', 'Khuyến khích', 'Theo quy ước chung'])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Biến thể được chấp nhận/)).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Trang phục' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    const input = onSave.mock.calls[0]?.[0];
    expect(input?.questions.find((q) => q.attribute === 'GARMENT')?.options).toEqual([
      expect.objectContaining({ label: 'Áo dài', value: { mode: 'REQUIRED', name: 'Áo dài' } }),
      expect.objectContaining({ label: 'Sơ mi', value: { mode: 'REQUIRED', name: 'Sơ mi' } }),
    ]);
    expect(onSave.mock.calls[0]?.[1]).toBe('poll');
    expect(JSON.stringify(input)).not.toContain('accepted_variants');
    expect(repository.preview).toHaveBeenCalledWith('trip', input, 7);
  });

  it('requires a supported colour and style when converting a saved inherited colour into a poll', async () => {
    const { user, onSave } = setup(false, {
      finish: 'direct',
      inheritedColor: true,
      attributes: ['COLOR'],
    });
    expect(screen.queryByRole('button', { name: 'Theo quy ước chung' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).not.toHaveBeenCalled();
    await addCompleteOption(user, 'Tự do', 'Trắng #FFFFFF');
    await addCompleteOption(user, 'Tự do', 'Tím #6F4BA3');
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    const colors = onSave.mock.calls[0]?.[0].questions.find(
      (q) => q.attribute === 'COLOR',
    )?.options;
    expect(colors?.map((option) => option.value.mode)).toEqual(['FIXED', 'FIXED']);
  });

  it('preserves an explicit free colour when switching direct creation to a poll', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'direct' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Màu cả nhóm');
    await user.click(colorSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(colorSuggestions().getByRole('button', { name: 'Tự do' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Áo dài' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    const first = onSave.mock.calls[0]?.[0];
    expect(first?.questions.find((q) => q.attribute === 'COLOR')?.options).toEqual([
      expect.objectContaining({ label: 'Tự do', value: { mode: 'FREE' } }),
    ]);
    await addCompleteOption(user, 'Áo dài', 'Trắng #FFFFFF');
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    expect(
      onSave.mock.calls[1]?.[0].questions
        .find((q) => q.attribute === 'COLOR')
        ?.options.map((option) => option.value.mode),
    ).toEqual(['FREE', 'FIXED']);
    expect(onSave.mock.calls[1]?.[1]).toBe('poll');
  });

  it('selects a single free colour and rejects duplicate complete poll options', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Chọn màu hoặc tự do');
    await user.click(conceptSuggestions().getByRole('button', { name: 'Tự do' }));
    const free = colorSuggestions().getByRole('button', { name: 'Tự do' });
    expect(free).toHaveAttribute('aria-pressed', 'false');
    await user.click(free);
    await user.click(free);
    expect(free).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    expect(pollDraft().getAllByRole('button', { name: /^Bỏ phương án/ })).toHaveLength(1);
    await addCompleteOption(user, 'Tự do', 'Trắng #FFFFFF');
    await user.click(conceptSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(free);
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    const options = onSave.mock.calls[0]?.[0].questions.find(
      (q) => q.attribute === 'COLOR',
    )?.options;
    expect(options?.map((option) => option.value.mode)).toEqual(['FREE', 'FIXED']);
    expect(options?.filter((option) => option.value.mode === 'FREE')).toHaveLength(1);
  });

  it('keeps the saved free colour selected when reopening a poll draft', async () => {
    const { user, onSave } = setup(false, {
      attributes: ['COLOR'],
      finish: 'poll',
      freeColor: true,
    });
    expect(colorSuggestions().getByRole('button', { name: 'Tự do' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    await user.click(conceptSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await addCompleteOption(user, 'Tự do', 'Trắng #FFFFFF');
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    expect(
      onSave.mock.calls[0]?.[0].questions.find((q) => q.attribute === 'COLOR')?.options,
    ).toEqual([
      expect.objectContaining({ label: 'Tự do', value: { mode: 'FREE' } }),
      expect.objectContaining({
        label: 'Trắng',
        value: { mode: 'FIXED', primary_color: { name_vi: 'Trắng', hex: '#FFFFFF' } },
      }),
    ]);
  });

  it('preserves an explicit free outfit when switching direct creation to a poll', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'direct' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục cả nhóm');
    await user.click(conceptSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(conceptSuggestions().getByRole('button', { name: 'Tự do' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(
      onSave.mock.calls[0]?.[0].questions.find((q) => q.attribute === 'GARMENT')?.options,
    ).toEqual([expect.objectContaining({ label: 'Tự do', value: { mode: 'FREE' } })]);
  });

  it('requires an explicit colour choice for each new outfit option after saved inheritance', async () => {
    const { user, onSave } = setup(false, {
      finish: 'direct',
      inheritedColor: true,
      inheritedOutfit: true,
    });
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Áo dài' }));
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).not.toHaveBeenCalled();
    await user.click(colorSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await addCompleteOption(user, 'Sơ mi', 'Tự do');
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    const input = onSave.mock.calls[0]?.[0];
    expect(input?.required_attributes).toEqual(['COLOR', 'GARMENT']);
    expect(
      input?.questions
        .find((q) => q.attribute === 'COLOR')
        ?.options.map((option) => option.value.mode),
    ).toEqual(['FREE', 'FREE']);
    expect(
      input?.questions
        .find((q) => q.attribute === 'GARMENT')
        ?.options.map((option) => option.label),
    ).toEqual(['Áo dài', 'Sơ mi']);
  });

  it('keeps an unset colour unselected when converting a saved outfit-only draft to a poll', async () => {
    const { user, onSave } = setup(false, { attributes: ['GARMENT'], finish: 'direct' });
    expect(screen.queryByRole('button', { name: 'Theo quy ước chung' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).not.toHaveBeenCalled();
    await addCompleteOption(user, 'Áo dài', 'Trắng #FFFFFF');
    await addCompleteOption(user, 'Sơ mi', 'Trắng #FFFFFF');
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    expect(onSave.mock.calls[0]?.[0].required_attributes).toEqual(['COLOR', 'GARMENT']);
    expect(
      onSave.mock.calls[0]?.[0].questions
        .find((q) => q.attribute === 'COLOR')
        ?.options.every((option) => option.value.mode === 'FIXED'),
    ).toBe(true);
  });

  it('keeps a newly added free colour when converting a saved outfit-only draft to a poll', async () => {
    const { user, onSave } = setup(false, { attributes: ['GARMENT'], finish: 'direct' });
    await user.click(colorSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(colorSuggestions().getByRole('button', { name: 'Tự do' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await addCompleteOption(user, 'Sơ mi', 'Trắng #FFFFFF');
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    expect(onSave.mock.calls[0]?.[0].required_attributes).toEqual(['COLOR', 'GARMENT']);
    expect(
      onSave.mock.calls[0]?.[0].questions
        .find((q) => q.attribute === 'COLOR')
        ?.options.map((option) => option.value.mode),
    ).toEqual(['FREE', 'FIXED']);
  });

  it('toggles named and free outfit suggestions without duplicate poll options', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục cả nhóm');
    const outfit = await conceptSuggestions().findByRole('button', { name: 'Áo dài' });
    await user.click(outfit);
    expect(outfit).toHaveAttribute('aria-pressed', 'true');
    await user.click(outfit);
    expect(outfit).toHaveAttribute('aria-pressed', 'false');
    const free = conceptSuggestions().getByRole('button', { name: 'Tự do' });
    await user.click(free);
    expect(free).toHaveAttribute('aria-pressed', 'true');
    await user.click(free);
    expect(free).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByLabelText('Tên concept / kiểu dáng')).not.toBeInTheDocument();
    await addCompleteOption(user, 'Áo dài', 'Trắng #FFFFFF');
    await addCompleteOption(user, 'Sơ mi', 'Trắng #FFFFFF');
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    const options = onSave.mock.calls[0]?.[0].questions.find(
      (q) => q.attribute === 'GARMENT',
    )?.options;
    expect(options?.map((option) => option.value.mode)).toEqual(['REQUIRED', 'REQUIRED']);
    expect(options?.map((option) => option.label)).toEqual(['Áo dài', 'Sơ mi']);
  });

  it('opens a blank custom editor after a direct suggestion is deselected', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'direct' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục cả nhóm');
    await enterComposer(user);
    const outfit = await conceptSuggestions().findByRole('button', { name: 'Áo dài' });
    await user.click(outfit);
    expect(screen.queryByLabelText('Tên concept / kiểu dáng')).not.toBeInTheDocument();
    await user.click(outfit);
    expect(outfit).toHaveAttribute('aria-pressed', 'false');
    await openCustomOutfit(user);
    expect(screen.getByLabelText('Tên concept / kiểu dáng')).toHaveValue('');
    await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo nhóm tự nhập');
    await saveCustomOutfit(user);
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave.mock.calls[0]?.[0].questions[0]?.options).toEqual([
      expect.objectContaining({ value: { mode: 'REQUIRED', name: 'Áo nhóm tự nhập' } }),
    ]);
  });

  it('persists a catalog choice through poll conversion and removes its photo when replaced with a custom concept', async () => {
    const { user, onSave, repository } = setup(false, {
      fresh: true,
      finish: 'direct',
      repository: {
        library: vi.fn(async () => ({
          outfits: [
            {
              id: 'ao-dai',
              name: 'Áo dài',
              reference_image: {
                url: 'https://images.example.test/outfit.jpg',
                source_url: 'https://example.test/source',
                attribution: 'Ảnh minh họa áo dài',
                usage_status: 'REFERENCE_ONLY' as const,
              },
            },
          ],
          assets: [],
        })),
      },
    });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục cả nhóm');
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Áo dài' }));
    expect(repository.library).toHaveBeenCalledWith(
      'trip',
      expect.objectContaining({ scope_type: 'TRIP', selection_mode: 'ALL' }),
      expect.any(AbortSignal),
      7,
    );
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(
      onSave.mock.calls[0]?.[0].questions.find((q) => q.attribute === 'GARMENT')?.options[0],
    ).toMatchObject({ outfit_id: 'ao-dai', value: { mode: 'REQUIRED', name: 'Áo dài' } });
    expect(JSON.stringify(onSave.mock.calls[0]?.[0])).not.toContain('reference_image');
    expect(JSON.stringify(onSave.mock.calls[0]?.[0])).not.toContain('https://');
    await user.click(screen.getByRole('button', { name: 'Sửa phương án 1' }));
    await openCustomOutfit(user);
    await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo nhóm tự chọn');
    await saveCustomOutfit(user);
    await user.click(screen.getByRole('button', { name: 'Cập nhật phương án' }));
    expect(conceptSuggestions().getByRole('button', { name: 'Áo dài' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    const replacement = onSave.mock.calls[1]?.[0].questions.find((q) => q.attribute === 'GARMENT')
      ?.options[0];
    expect(replacement).toMatchObject({ value: { mode: 'REQUIRED', name: 'Áo nhóm tự chọn' } });
    expect(replacement).not.toHaveProperty('outfit_id');
    expect(JSON.stringify(onSave.mock.calls[1]?.[0])).not.toContain('https://');
  });

  it('opens an outfit poll with an explicitly chosen free option and a concrete outfit', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục cả nhóm');
    await addCompleteOption(user, 'Tự do', 'Trắng #FFFFFF');
    await addCompleteOption(user, 'Áo dài', 'Trắng #FFFFFF');
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    expect(
      onSave.mock.calls[0]?.[0].questions.find((q) => q.attribute === 'GARMENT')?.options,
    ).toEqual([
      expect.objectContaining({ label: 'Tự do', value: { mode: 'FREE' } }),
      expect.objectContaining({ label: 'Áo dài', value: { mode: 'REQUIRED', name: 'Áo dài' } }),
    ]);
    expect(onSave.mock.calls[0]?.[1]).toBe('poll');
  });

  it('shows the selected catalog image in the poll draft instead of a numbered placeholder', async () => {
    const reference = {
      url: 'https://images.example.test/poll-ao-dai.jpg',
      source_url: 'https://example.test/ao-dai',
      attribution: 'Nguồn ảnh áo dài',
      usage_status: 'REFERENCE_ONLY' as const,
    };
    const { user } = setup(false, {
      fresh: true,
      finish: 'poll',
      repository: {
        library: vi.fn(async () => ({
          outfits: [{ id: 'ao-dai', name: 'Áo dài', reference_image: reference }],
          assets: [],
        })),
      },
    });
    await enterComposer(user);
    await user.click(await conceptSuggestions().findByRole('button', { name: 'Áo dài' }));
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    const draft = screen.getByRole('complementary', { name: 'Bản nháp bình chọn' });
    expect(within(draft).getByAltText('')).toHaveAttribute('src', reference.url);
    expect(within(draft).queryByText('01', { exact: true })).not.toBeInTheDocument();
    expect(within(draft).queryByRole('button', { name: 'Sửa Áo dài' })).not.toBeInTheDocument();
    await user.click(within(draft).getByRole('button', { name: 'Bỏ phương án 1' }));
    expect(within(draft).queryByAltText('')).not.toBeInTheDocument();
    expect(conceptSuggestions().getByRole('button', { name: 'Áo dài' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('uses a custom uploaded outfit image as the poll draft thumbnail', async () => {
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:poll-custom-outfit');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      const media = vi.fn(async () => new Blob(['image'], { type: 'image/png' }));
      const { user } = setup(false, {
        fresh: true,
        finish: 'poll',
        repository: {
          media,
          uploadMedia: vi.fn(async () => ({
            image_id: 'poll-image',
            media_id: 'poll-image',
            mime_type: 'image/png',
            size_bytes: 5,
          })),
        },
      });
      await enterComposer(user);
      await openCustomOutfit(user);
      await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo nhóm có ảnh');
      await user.upload(
        screen.getByLabelText('Thêm ảnh'),
        new File(['photo'], 'outfit.png', { type: 'image/png' }),
      );
      await waitFor(() => expect(screen.queryByLabelText('Thêm ảnh')).not.toBeInTheDocument());
      await saveCustomOutfit(user);
      await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
      await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
      const draft = screen.getByRole('complementary', { name: 'Bản nháp bình chọn' });
      await waitFor(() =>
        expect(within(draft).getByAltText('')).toHaveAttribute('src', 'blob:poll-custom-outfit'),
      );
      expect(media).toHaveBeenCalledWith('trip', 'poll-image', expect.any(AbortSignal));
      expect(within(draft).queryByText('01', { exact: true })).not.toBeInTheDocument();
      expect(within(draft).getByRole('button', { name: 'Bỏ phương án 1' })).toBeEnabled();
    } finally {
      createUrl.mockRestore();
      revokeUrl.mockRestore();
    }
  });

  it('shows visual free-choice placeholders for outfit and colour without sequence numbers', async () => {
    const { user } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await addCompleteOption(user, 'Tự do', 'Tự do');
    expect(pollDraft().getByTitle('Tự do · Tự do').querySelector('svg')).toBeInTheDocument();
    expect(pollDraft().getByText('Màu tự do')).toBeVisible();
    expect(pollDraft().queryByText('01', { exact: true })).not.toBeInTheDocument();
    expect(pollDraft().queryByAltText('')).not.toBeInTheDocument();
    expect(pollDraft().getAllByText('Tự do', { exact: true })).toHaveLength(1);
  });

  it('keeps custom outfit entry and private image upload available without a catalog', async () => {
    const uploadMedia = vi
      .fn<NonNullable<DresscodeRepository['uploadMedia']>>()
      .mockResolvedValueOnce({
        image_id: 'discarded-image',
        media_id: 'discarded-image',
        mime_type: 'image/png',
        size_bytes: 5,
      })
      .mockResolvedValueOnce({
        image_id: 'custom-image',
        media_id: 'custom-image',
        mime_type: 'image/png',
        size_bytes: 5,
      });
    const { user, onSave } = setup(false, {
      fresh: true,
      finish: 'poll',
      repository: {
        library: vi.fn(async () => ({ outfits: [], assets: [] })),
        uploadMedia,
      },
    });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Trang phục tự chọn');
    await enterComposer(user);
    await openCustomOutfit(user);
    await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo nhóm tự thiết kế');
    const photo = new File(['photo'], 'outfit.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Thêm ảnh'), photo);
    await waitFor(() => expect(uploadMedia).toHaveBeenCalledWith('trip', photo));
    await waitFor(() => expect(screen.queryByLabelText('Thêm ảnh')).not.toBeInTheDocument());
    const sheet = screen.getByRole('dialog', { name: 'Tạo kiểu trang phục' });
    await user.click(within(sheet).getByRole('button', { name: 'Bỏ ảnh' }));
    expect(within(sheet).getByLabelText('Thêm ảnh')).toBeEnabled();
    await user.upload(within(sheet).getByLabelText('Thêm ảnh'), photo);
    await waitFor(() => expect(uploadMedia).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(sheet).queryByLabelText('Thêm ảnh')).not.toBeInTheDocument());
    await saveCustomOutfit(user);
    await user.click(colorSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(
      onSave.mock.calls[0]?.[0].questions.find((question) => question.attribute === 'GARMENT')
        ?.options,
    ).toEqual([
      expect.objectContaining({
        label: 'Áo nhóm tự thiết kế',
        value: { mode: 'REQUIRED', name: 'Áo nhóm tự thiết kế' },
        media_ids: ['custom-image'],
      }),
    ]);
  });

  it('converts an existing named outfit to required when switching into a poll', async () => {
    const { user, onSave } = setup(false, { attributes: ['GARMENT'] });
    expect(screen.queryByLabelText('Tên concept / kiểu dáng')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    await user.click(colorSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(
      onSave.mock.calls[0]?.[0].questions.find((q) => q.attribute === 'GARMENT')?.options,
    ).toEqual([
      expect.objectContaining({ label: 'Áo dài', value: { mode: 'REQUIRED', name: 'Áo dài' } }),
    ]);
    expect(JSON.stringify(onSave.mock.calls[0]?.[0])).not.toContain('accepted_variants');
  });

  it('requires a real outfit name before converting a saved inherited placeholder into a complete poll option', async () => {
    const { user, onSave } = setup(false, {
      inheritedOutfit: true,
      finish: 'direct',
      attributes: ['GARMENT'],
    });
    expect(screen.getByText('Theo quy ước chung', { selector: 'p' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(screen.queryByLabelText('Tên concept / kiểu dáng')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/nội dung hợp lệ/);
    await openCustomOutfit(user);
    await user.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo nhóm');
    await saveCustomOutfit(user);
    await user.click(colorSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(
      onSave.mock.calls[0]?.[0].questions.find((q) => q.attribute === 'GARMENT')?.options,
    ).toEqual([
      expect.objectContaining({ label: 'Áo nhóm', value: { mode: 'REQUIRED', name: 'Áo nhóm' } }),
    ]);
    expect(JSON.stringify(onSave.mock.calls[0]?.[0])).not.toContain('accepted_variants');
  });

  it('adds a custom colour only after the explicit colour choice button', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await enterComposer(user);
    await user.type(screen.getByLabelText('Tên trang phục'), 'Màu riêng');
    await user.click(conceptSuggestions().getByRole('button', { name: 'Tự do' }));
    const draft = pollDraft();
    await openCustomColor(user);
    fireEvent.change(screen.getByLabelText('Màu khác'), { target: { value: '#112233' } });
    fireEvent.change(screen.getByLabelText('Màu khác'), { target: { value: '#123456' } });
    expect(draft.queryByText('#123456')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chọn màu này' }));
    expect(pollDraft().queryByText('#123456')).not.toBeInTheDocument();
    const changeColor = colorSuggestions().getByRole('button', { name: /^Đổi màu:/ });
    expect(changeColor).toHaveTextContent('Bấm để đổi màu');
    expect(changeColor).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByLabelText('Màu đã chọn')).not.toBeInTheDocument();
    await user.click(changeColor);
    expect(screen.getByLabelText('Màu khác')).toHaveValue('#123456');
    fireEvent.change(screen.getByLabelText('Màu khác'), { target: { value: '#654321' } });
    await user.click(screen.getByRole('button', { name: 'Chọn màu này' }));
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    await addCompleteOption(user, 'Tự do', 'Trắng #FFFFFF');
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    const serialized = JSON.stringify(onSave.mock.calls[0]);
    expect(serialized).toContain('#654321');
    expect(serialized).not.toContain('#123456');
    expect(serialized).not.toContain('#112233');
  });

  it('keeps a rule confirmed by voting in the poll flow', async () => {
    setup(true, { pollOrigin: true });
    expect(screen.getByRole('button', { name: 'Thêm trực tiếp' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeInTheDocument();
  });

  it('limits the poll to ten complete options and keeps them when another colour is selected', async () => {
    const savedPairs = Array.from({ length: 9 }, (_, index) => ({
      id: `saved-pair-${index + 1}`,
      name: `Màu ${index + 1}`,
      hex: `#${String(index + 1).padStart(6, '0')}`,
    }));
    const { user, onSave } = setup(false, {
      finish: 'poll',
      initial: {
        questions: [
          {
            attribute: 'COLOR',
            options: savedPairs.map((pair) => ({
              id: `color-${pair.id}`,
              combination_id: pair.id,
              label: pair.name,
              value: {
                mode: 'FIXED',
                primary_color: { name_vi: pair.name, hex: pair.hex },
              },
            })),
          },
          {
            attribute: 'GARMENT',
            options: savedPairs.map((pair) => ({
              id: `garment-${pair.id}`,
              combination_id: pair.id,
              label: 'Tự do',
              value: { mode: 'FREE' },
            })),
          },
        ],
      },
    });
    await enterComposer(user);
    expect(pollDraft().getAllByRole('button', { name: /^Bỏ phương án/ })).toHaveLength(9);
    await user.click(await colorSuggestions().findByRole('button', { name: 'Trắng #FFFFFF' }));
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Thêm phương án' }));
    expect(pollDraft().getAllByRole('button', { name: /^Bỏ phương án/ })).toHaveLength(10);
    await user.click(conceptSuggestions().getByRole('button', { name: 'Tự do' }));
    await user.click(await colorSuggestions().findByRole('button', { name: 'Xanh navy #263D5C' }));
    expect(screen.getByRole('button', { name: 'Thêm phương án' })).toBeDisabled();
    expect(pollDraft().getAllByRole('button', { name: /^Bỏ phương án/ })).toHaveLength(10);
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    const [input] = onSave.mock.calls[0]!;
    const colors = input.questions.find((question) => question.attribute === 'COLOR')!.options;
    const garments = input.questions.find((question) => question.attribute === 'GARMENT')!.options;
    expect(colors).toHaveLength(10);
    expect(garments).toHaveLength(10);
    expect(colors.map((option) => option.combination_id)).toEqual(
      garments.map((option) => option.combination_id),
    );
    expect(colors.at(-1)?.value).toEqual({
      mode: 'FIXED',
      primary_color: { name_vi: 'Trắng', hex: '#FFFFFF' },
    });
  });
});
