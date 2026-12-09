import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { DresscodeEditor, type Finish } from './dresscode-editor';
import type {
  Decision,
  DraftInput,
  DresscodeRepository,
  Proposal,
  Workflow,
} from './dresscode-types';

function setup(
  withBase = false,
  configuration: {
    fresh?: boolean;
    finish?: 'direct' | 'poll';
    pollOrigin?: boolean;
    repository?: Partial<DresscodeRepository>;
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
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DresscodeEditor
        state={state}
        repository={repository}
        initial={configuration.fresh ? undefined : initial}
        initialFinish={configuration.finish}
        base={withBase ? base : undefined}
        busy={false}
        dates={['2026-12-20']}
        onSave={onSave}
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
  return { repository, onSave, onClose, user: userEvent.setup() };
}

describe('dresscode replacement scope guidance', () => {
  it('requires every copied attribute when changing covered activities and clears IDs when returning to all', async () => {
    const { user, repository } = setup(true);
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Chỉ những hoạt động được chọn' }));
    await user.click(screen.getByRole('checkbox', { name: 'Thăm Đại Nội' }));
    expect(screen.getByText(/Khi đổi nhóm hoạt động áp dụng.*Màu/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Xem trước quy ước' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Chỉ những hoạt động được chọn' }));
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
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
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'hãy đưa các nội dung sau vào đề xuất: Trang phục',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Hoặc giữ nguyên nhóm hoạt động');
  });

  it('blocks direct confirmation when inherited rules require a new vote', async () => {
    const { user, repository, onSave } = setup();
    vi.mocked(repository.preview).mockResolvedValue({
      affected_activity_ids: ['activity'],
      requires_revote_attributes: ['COLOR'],
      warnings: [],
      plan_version: 7,
    });
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Muốn đổi phải bình chọn lại');
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Tên Dresscode')).toHaveValue('Đại Nội');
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
    expect(screen.getByLabelText('Tên Dresscode')).toHaveValue('Đại Nội');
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
    const [headerClose, footerClose] = screen.getAllByRole('button', { name: 'Đóng' });
    expect(footerClose).toBeDisabled();
    await user.click(headerClose!);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Tên Dresscode')).toBeDisabled();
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
  it('chooses a single colour directly with buttons and no image or option description controls', async () => {
    const { user, repository, onSave } = setup(false, { fresh: true, finish: 'direct' });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Màu cả nhóm');
    expect(repository.preview).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Xem trước quy ước' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gợi ý màu' }));
    await user.click(await screen.findByRole('button', { name: 'Trắng #FFFFFF' }));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText('Thêm ảnh')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Mô tả phương án/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Theo quy ước chung' })).toBeVisible();
    expect(screen.queryByText('Thời gian bình chọn')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo bình chọn' })).not.toBeInTheDocument();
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

  it('creates a poll with two colour buttons and one shared note', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Chọn màu');
    await user.click(screen.getByRole('button', { name: 'Gợi ý màu' }));
    await user.click(await screen.findByRole('button', { name: 'Trắng #FFFFFF' }));
    await user.click(screen.getByRole('button', { name: /^Tím #/ }));
    expect(screen.getAllByLabelText('Ghi chú chung (không bắt buộc)')).toHaveLength(1);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText('Thêm ảnh')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tự do' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Theo quy ước chung' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Ghi chú chung (không bắt buộc)'), 'Chọn một màu nhé');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    const [input, finish] = onSave.mock.calls[0] ?? [];
    expect(finish).toBe('poll');
    expect(input).toMatchObject({
      instruction: 'Chọn một màu nhé',
      questions: [
        {
          attribute: 'COLOR',
          options: [
            { value: { mode: 'FIXED', primary_color: { hex: '#FFFFFF' } } },
            { value: { mode: 'FIXED', primary_color: { name_vi: 'Tím' } } },
          ],
        },
      ],
    });
    expect(JSON.stringify(input)).not.toContain('description');
    expect(JSON.stringify(input)).not.toContain('media_ids');
  });

  it('offers outfit boxes in direct and poll modes and lets the owner edit the chosen template', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'direct' });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Trang phục Hội An');
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi trang phục' }));
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    await user.click(await screen.findByRole('button', { name: 'Áo dài' }));
    expect(screen.getByLabelText('Tên kiểu trang phục')).toHaveValue('Áo dài');
    expect(screen.getByRole('button', { name: 'Khuyến khích' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Bắt buộc' })).toBeVisible();
    expect(
      within(screen.getByRole('group', { name: 'Trang phục' })).getByRole('button', {
        name: 'Tự do',
      }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Theo quy ước chung' })).toBeVisible();
    expect(screen.queryByLabelText(/Biến thể được chấp nhận/)).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Tên kiểu trang phục'));
    await user.type(screen.getByLabelText('Tên kiểu trang phục'), 'Áo dài cách tân');
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(screen.getByLabelText('Tên kiểu trang phục')).toHaveValue('Áo dài cách tân');
    expect(screen.queryByRole('button', { name: 'Bắt buộc' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Khuyến khích' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tự do' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Theo quy ước chung' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sơ mi' }));
    expect(screen.getAllByLabelText('Tên kiểu trang phục')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Thêm trực tiếp' }));
    expect(screen.getAllByLabelText('Tên kiểu trang phục')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Bắt buộc' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Khuyến khích' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu ngay' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Lưu ngay' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        questions: [
          {
            attribute: 'GARMENT',
            options: [
              expect.objectContaining({
                label: 'Áo dài cách tân',
                value: expect.objectContaining({ name: 'Áo dài cách tân', mode: 'RECOMMENDED' }),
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

  it('opens an outfit poll with required rules and no mode or variant inputs', async () => {
    const { user, repository, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Trang phục cả nhóm');
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi trang phục' }));
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    await user.click(await screen.findByRole('button', { name: 'Áo dài' }));
    await user.click(screen.getByRole('button', { name: 'Sơ mi' }));
    for (const name of ['Bắt buộc', 'Khuyến khích', 'Theo quy ước chung'])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tự do' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByLabelText(/Biến thể được chấp nhận/)).not.toBeInTheDocument();
    expect(screen.getByText(/Chọn trang phục hoặc Tự do để nhóm bình chọn/)).toBeVisible();
    expect(screen.queryByText(/rồi chọn mức áp dụng/)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    const input = onSave.mock.calls[0]?.[0];
    expect(input?.questions).toEqual([
      {
        attribute: 'GARMENT',
        options: [
          expect.objectContaining({
            label: 'Áo dài',
            value: { mode: 'REQUIRED', name: 'Áo dài' },
          }),
          expect.objectContaining({
            label: 'Sơ mi',
            value: { mode: 'REQUIRED', name: 'Sơ mi' },
          }),
        ],
      },
    ]);
    expect(onSave.mock.calls[0]?.[1]).toBe('poll');
    expect(JSON.stringify(input)).not.toContain('accepted_variants');
    expect(repository.preview).toHaveBeenCalledWith('trip', input, 7);
  });

  it.each(['Tự do', 'Theo quy ước chung'])(
    'requires specific colours after switching direct %s into a poll',
    async (mode) => {
      const { user, onSave } = setup(false, { fresh: true, finish: 'direct' });
      await user.type(screen.getByLabelText('Tên Dresscode'), 'Màu cả nhóm');
      await user.click(screen.getByRole('button', { name: mode }));
      await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
      expect(screen.queryByLabelText('Màu đã chọn')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
      expect(onSave).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Chọn màu này' }));
      await user.click(screen.getByRole('button', { name: 'Gợi ý màu' }));
      await user.click(await screen.findByRole('button', { name: 'Trắng #FFFFFF' }));
      await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
      const question = onSave.mock.calls[0]?.[0].questions[0];
      expect(question?.attribute).toBe('COLOR');
      expect(question?.options).toHaveLength(2);
      expect(question?.options.map((option) => option.value.mode)).toEqual(['FIXED', 'FIXED']);
    },
  );

  it('preserves an explicit free outfit when switching direct creation to a poll', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'direct' });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Trang phục cả nhóm');
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi trang phục' }));
    await user.click(screen.getByRole('button', { name: 'Tự do' }));
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(screen.queryByLabelText('Tên kiểu trang phục')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave.mock.calls[0]?.[0].questions).toEqual([
      { attribute: 'GARMENT', options: [{ label: 'Tự do', value: { mode: 'FREE' } }] },
    ]);
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    expect(screen.getByRole('button', { name: 'Tự do' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('toggles named and free outfit suggestions without duplicate poll options', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Trang phục cả nhóm');
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi trang phục' }));
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    const outfit = await screen.findByRole('button', { name: 'Áo dài' });
    await user.click(outfit);
    expect(outfit).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByLabelText('Tên kiểu trang phục')).toHaveLength(1);
    await user.click(outfit);
    expect(outfit).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByLabelText('Tên kiểu trang phục')).not.toBeInTheDocument();
    const free = screen.getByRole('button', { name: 'Tự do' });
    await user.click(free);
    expect(free).toHaveAttribute('aria-pressed', 'true');
    await user.click(free);
    expect(free).toHaveAttribute('aria-pressed', 'false');
    await user.click(outfit);
    await user.click(screen.getByRole('button', { name: 'Sơ mi' }));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    const options = onSave.mock.calls[0]?.[0].questions[0]?.options;
    expect(options).toHaveLength(2);
    expect(options?.map((option) => option.value.mode)).toEqual(['REQUIRED', 'REQUIRED']);
    expect(options?.map((option) => option.label)).toEqual(['Áo dài', 'Sơ mi']);
  });

  it('restores manual outfit entry when a direct suggestion is deselected', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'direct' });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Trang phục cả nhóm');
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi trang phục' }));
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    const outfit = await screen.findByRole('button', { name: 'Áo dài' });
    await user.click(outfit);
    expect(screen.getByLabelText('Tên kiểu trang phục')).toHaveValue('Áo dài');
    await user.click(outfit);
    expect(outfit).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByLabelText('Tên kiểu trang phục')).toHaveValue('');
    await user.type(screen.getByLabelText('Tên kiểu trang phục'), 'Áo nhóm tự nhập');
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave.mock.calls[0]?.[0].questions[0]?.options).toEqual([
      expect.objectContaining({ value: { mode: 'RECOMMENDED', name: 'Áo nhóm tự nhập' } }),
    ]);
  });

  it('opens an outfit poll with an explicitly chosen free option and a concrete outfit', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Trang phục cả nhóm');
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi trang phục' }));
    await user.click(screen.getByRole('button', { name: 'Gợi ý trang phục' }));
    await user.click(screen.getByRole('button', { name: 'Tự do' }));
    await user.click(await screen.findByRole('button', { name: 'Áo dài' }));
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0].questions).toEqual([
      {
        attribute: 'GARMENT',
        options: [
          { label: 'Tự do', value: { mode: 'FREE' } },
          expect.objectContaining({ label: 'Áo dài', value: { mode: 'REQUIRED', name: 'Áo dài' } }),
        ],
      },
    ]);
    expect(onSave.mock.calls[0]?.[1]).toBe('poll');
  });

  it('keeps custom outfit entry and private image upload available without a catalog', async () => {
    const uploadMedia = vi.fn(async () => ({
      image_id: 'custom-image',
      media_id: 'custom-image',
      mime_type: 'image/png',
      size_bytes: 5,
    }));
    const { user, onSave } = setup(false, {
      fresh: true,
      finish: 'poll',
      repository: {
        library: vi.fn(async () => ({ outfits: [], assets: [] })),
        uploadMedia,
      },
    });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Trang phục tự chọn');
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi trang phục' }));
    await user.type(screen.getByLabelText('Tên kiểu trang phục'), 'Áo nhóm tự thiết kế');
    const photo = new File(['photo'], 'outfit.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Thêm ảnh'), photo);
    await waitFor(() => expect(uploadMedia).toHaveBeenCalledWith('trip', photo));
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave.mock.calls[0]?.[0].questions[0]?.options).toEqual([
      expect.objectContaining({
        label: 'Áo nhóm tự thiết kế',
        value: { mode: 'REQUIRED', name: 'Áo nhóm tự thiết kế' },
        media_ids: ['custom-image'],
      }),
    ]);
  });

  it('converts an existing named outfit to required when switching into a poll', async () => {
    const { user, onSave } = setup();
    await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
    expect(screen.getByLabelText('Tên kiểu trang phục')).toHaveValue('Áo dài');
    await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
    expect(screen.getByLabelText('Tên kiểu trang phục')).toHaveValue('Áo dài');
    await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(onSave.mock.calls[0]?.[0].questions).toEqual([
      {
        attribute: 'GARMENT',
        options: [
          expect.objectContaining({
            id: 'aodai',
            label: 'Áo dài',
            value: { mode: 'REQUIRED', name: 'Áo dài' },
          }),
        ],
      },
    ]);
    expect(JSON.stringify(onSave.mock.calls[0]?.[0])).not.toContain('accepted_variants');
  });

  it.each(['Theo quy ước chung'])(
    'requires an outfit name after switching a direct %s placeholder into a poll',
    async (mode) => {
      const { user, onSave } = setup(false, { fresh: true, finish: 'direct' });
      await user.type(screen.getByLabelText('Tên Dresscode'), 'Trang phục cả nhóm');
      await user.click(screen.getByRole('checkbox', { name: 'Thay đổi màu' }));
      await user.click(screen.getByRole('checkbox', { name: 'Thay đổi trang phục' }));
      await user.click(screen.getByRole('button', { name: mode }));
      expect(screen.queryByLabelText('Tên kiểu trang phục')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Bình chọn' }));
      expect(screen.getByLabelText('Tên kiểu trang phục')).toHaveValue('');
      expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
      expect(onSave).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(/nội dung hợp lệ/);
      await user.type(screen.getByLabelText('Tên kiểu trang phục'), 'Áo nhóm');
      await user.click(screen.getByRole('button', { name: 'Lưu nháp' }));
      expect(onSave.mock.calls[0]?.[0].questions).toEqual([
        {
          attribute: 'GARMENT',
          options: [
            expect.objectContaining({
              label: 'Áo nhóm',
              value: { mode: 'REQUIRED', name: 'Áo nhóm' },
            }),
          ],
        },
      ]);
      expect(JSON.stringify(onSave.mock.calls[0]?.[0])).not.toContain('accepted_variants');
    },
  );

  it('adds a custom colour only after the explicit colour choice button', async () => {
    const { user, onSave } = setup(false, { fresh: true, finish: 'poll' });
    await user.type(screen.getByLabelText('Tên Dresscode'), 'Màu riêng');
    fireEvent.change(screen.getByLabelText('Màu khác'), { target: { value: '#112233' } });
    fireEvent.change(screen.getByLabelText('Màu khác'), { target: { value: '#123456' } });
    expect(screen.queryByLabelText('Màu đã chọn')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chọn màu này' }));
    await user.click(screen.getByRole('button', { name: 'Gợi ý màu' }));
    await user.click(await screen.findByRole('button', { name: 'Trắng #FFFFFF' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: 'Tạo bình chọn' }));
    const serialized = JSON.stringify(onSave.mock.calls[0]);
    expect(serialized).toContain('#123456');
    expect(serialized).not.toContain('#112233');
  });

  it('keeps a rule confirmed by voting in the poll flow', async () => {
    setup(true, { pollOrigin: true });
    expect(screen.getByRole('button', { name: 'Thêm trực tiếp' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Lưu ngay' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo bình chọn' })).toBeInTheDocument();
  });

  it('explains the option limit and keeps existing choices when another colour is added', async () => {
    const { user } = setup(false, { fresh: true, finish: 'poll' });
    for (let index = 1; index <= 10; index++) {
      fireEvent.change(screen.getByLabelText('Màu khác'), {
        target: { value: `#${String(index).padStart(6, '0')}` },
      });
      await user.click(screen.getByRole('button', { name: 'Chọn màu này' }));
    }
    expect(screen.getAllByRole('button', { name: /^Bỏ phương án Màu/ })).toHaveLength(10);
    await user.click(screen.getByRole('button', { name: 'Gợi ý màu' }));
    await user.click(await screen.findByRole('button', { name: 'Trắng #FFFFFF' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Tối đa 10 phương án');
    expect(screen.getAllByRole('button', { name: /^Bỏ phương án Màu/ })).toHaveLength(10);
  });
});
