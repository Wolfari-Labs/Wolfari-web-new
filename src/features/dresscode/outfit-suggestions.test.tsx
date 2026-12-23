import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { OutfitSuggestions } from './outfit-suggestions';
import type { Activity, DresscodeRepository, OutfitReferenceImage, Scope } from './dresscode-types';

const reference: OutfitReferenceImage = {
  url: 'https://images.example.test/outfit.jpg',
  source_url: 'https://example.test/source',
  attribution: 'Nguồn minh họa',
  usage_status: 'REFERENCE_ONLY',
};

function setup(
  scope: Scope,
  options: {
    repository?: Partial<DresscodeRepository>;
    selectedNames?: string[];
    freeSelected?: boolean;
    activities?: Pick<Activity, 'id' | 'title'>[];
    variant?: 'default' | 'editor';
  } = {},
) {
  const onPick = vi.fn();
  const onCustom = vi.fn();
  const repository: DresscodeRepository = {
    get: vi.fn(async () => {
      throw new Error('Not used');
    }),
    preview: vi.fn(async () => ({
      affected_activity_ids: [],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 1,
    })),
    execute: vi.fn(async () => ({ plan_version: 1 })),
    library: vi.fn(async () => ({ outfits: [], assets: [], reason: 'CATALOG_EMPTY' })),
    notices: vi.fn(async () => ({
      by_activity: [
        {
          activity_id: 'chosen',
          all: [{ title: 'Đi bộ', message: 'Chọn giày phù hợp cho hoạt động được chọn.' }],
        },
        {
          activity_id: 'outside',
          all: [{ title: 'Ngoài phạm vi', message: 'Lưu ý dành riêng cho hoạt động khác.' }],
        },
      ],
    })),
    ...options.repository,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const content = (currentScope: Scope, version = 7) => (
    <QueryClientProvider client={client}>
      <OutfitSuggestions
        repository={repository}
        tripId="trip"
        scope={currentScope}
        version={version}
        onPick={onPick}
        selectedNames={options.selectedNames}
        freeSelected={options.freeSelected}
        activities={options.activities}
        variant={options.variant}
        onCustom={options.variant === 'editor' ? onCustom : undefined}
      />
    </QueryClientProvider>
  );
  const view = render(content(scope));
  return {
    repository,
    onPick,
    onCustom,
    client,
    user: userEvent.setup(),
    rerenderScope: (nextScope: Scope, version?: number) =>
      view.rerender(content(nextScope, version)),
  };
}

describe('grounded activity guidance', () => {
  it('identifies the matched itinerary item without implying the outfit suits every destination', async () => {
    const { user } = setup(
      { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
      {
        activities: [
          { id: 'hike', title: 'Trekking đường mòn' },
          { id: 'museum', title: 'Tham quan bảo tàng' },
        ],
        repository: {
          library: vi.fn(async () => ({
            outfits: [
              {
                id: 'trekking',
                name: 'Trang phục trekking',
                matched_activity_ids: ['hike'],
                missing_context_activity_ids: ['museum'],
                reason: 'Lịch trình có hoạt động trekking hoặc hiking.',
              },
            ],
            assets: [],
          })),
        },
      },
    );
    await user.click(screen.getByRole('button', { name: 'Gợi ý concept' }));
    expect(await screen.findByText('Phù hợp tại: Trekking đường mòn')).toBeVisible();
    expect(screen.getByText('Chưa đủ thông tin để đánh giá Tham quan bảo tàng')).toBeVisible();
    expect(screen.queryByText(/Phù hợp tại:.*Tham quan bảo tàng/)).not.toBeInTheDocument();
  });

  it('renders notices only for the selected activities and preserves the empty-library explanation', async () => {
    const { user, repository } = setup({
      scope_type: 'TRIP',
      selection_mode: 'SELECTED',
      activity_ids: ['chosen'],
    });
    const toggle = screen.getByRole('button', { name: 'Gợi ý concept' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(repository.library).not.toHaveBeenCalled();
    expect(repository.notices).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    expect(document.querySelector('details')).toBeNull();
    expect(await screen.findByText('Chọn giày phù hợp cho hoạt động được chọn.')).toBeVisible();
    expect(screen.queryByText('Lưu ý dành riêng cho hoạt động khác.')).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa có gợi ý cho phạm vi này/)).toBeVisible();
    await user.click(toggle);
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    expect(
      screen.queryByText('Chọn giày phù hợp cho hoạt động được chọn.'),
    ).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('waits for a nonempty selection before requesting contextual suggestions or notices', async () => {
    const { repository, user } = setup({
      scope_type: 'TRIP',
      selection_mode: 'SELECTED',
      activity_ids: [],
    });
    expect(repository.library).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Gợi ý concept' }));
    expect(repository.library).not.toHaveBeenCalled();
    expect(repository.notices).not.toHaveBeenCalled();
    expect(
      screen.queryByText('Chọn giày phù hợp cho hoạt động được chọn.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tự do' })).toBeVisible();
  });

  it('offers a real free-choice option without inserting it automatically or fabricating outfits', async () => {
    const { user, onPick } = setup(
      { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
      { freeSelected: true },
    );
    expect(onPick).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Gợi ý concept' }));
    const free = screen.getByRole('button', { name: 'Tự do' });
    expect(free).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sơ mi' })).not.toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();
    await user.click(free);
    expect(onPick).toHaveBeenCalledWith({ mode: 'FREE' });
  });

  it('keeps actual library choices selectable with their variants and separates factual notices', async () => {
    const { user, onPick } = setup(
      { scope_type: 'TRIP', selection_mode: 'SELECTED', activity_ids: ['chosen'] },
      {
        repository: {
          library: vi.fn(async () => ({
            outfits: [
              {
                id: 'curated-shirt',
                name: 'Sơ mi',
                accepted_variants: ['Sơ mi linen'],
                media_ids: ['curated-photo'],
              },
            ],
            assets: [],
          })),
        },
      },
    );
    await user.click(screen.getByRole('button', { name: 'Gợi ý concept' }));
    await screen.findByRole('button', { name: 'Sơ mi' });
    expect(screen.getAllByRole('button', { name: 'Sơ mi' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Sơ mi' }));
    expect(onPick).toHaveBeenCalledWith({
      outfit_id: 'curated-shirt',
      name: 'Sơ mi',
      accepted_variants: ['Sơ mi linen'],
      media_ids: ['curated-photo'],
    });
    const notices = await screen.findByRole('region', { name: 'Lưu ý theo điểm đến' });
    expect(notices).toHaveTextContent('Chọn giày phù hợp cho hoạt động được chọn.');
    expect(notices.querySelector('button')).toBeNull();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('queries the exact scope and plan version, then discards old suggestions when the scope changes', async () => {
    const first: Scope = {
      scope_type: 'TRIP',
      selection_mode: 'SELECTED',
      activity_ids: ['chosen'],
    };
    const library = vi.fn<NonNullable<DresscodeRepository['library']>>();
    library.mockImplementation(async (_tripId, scope) => ({
      outfits: scope.activity_ids.includes('chosen') ? [{ id: 'ao-dai', name: 'Áo dài' }] : [],
      assets: [],
    }));
    const { user, rerenderScope } = setup(first, { repository: { library } });
    await user.click(screen.getByRole('button', { name: 'Gợi ý concept' }));
    expect(await screen.findByRole('button', { name: 'Áo dài' })).toBeVisible();
    expect(library).toHaveBeenLastCalledWith('trip', first, expect.any(AbortSignal), 7);
    const second: Scope = {
      scope_type: 'SESSION',
      plan_date: '2026-12-20',
      session: 'AFTERNOON',
      selection_mode: 'ALL',
      activity_ids: [],
    };
    rerenderScope(second, 8);
    await waitFor(() =>
      expect(library).toHaveBeenLastCalledWith('trip', second, expect.any(AbortSignal), 8),
    );
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
  });

  it('shows Casual first within three ranked concepts and keeps styles without images selectable', async () => {
    const suggestions = [
      {
        id: 'ao-dai',
        name: 'Áo dài',
        score: 0.95,
        reference_image: reference,
        reason: 'Hoạt động phù hợp.',
      },
      { id: 'ao-ngu-than', name: 'Áo ngũ thân', score: 0.8 },
      { id: 'ao-ba-ba', name: 'Áo bà ba', score: 0.7 },
      { id: 'ao-tu-than', name: 'Áo tứ thân', score: 0.6 },
      { id: 'v13:normcore', name: 'Normcore', score: 0.85, reference_image: null },
      { id: 'hiphop_2000s', name: 'Hip-hop 2000s', score: 0.5, reference_image: null },
      { id: 'casual_nang_dong', name: 'Casual năng động', score: 0.1, reference_image: null },
    ];
    const { user, onPick } = setup(
      { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
      {
        repository: {
          library: vi.fn(async () => ({
            outfits: suggestions,
            catalog: suggestions,
            assets: [],
          })),
        },
      },
    );
    await user.click(screen.getByRole('button', { name: 'Gợi ý concept' }));
    expect(await screen.findByRole('button', { name: 'Áo dài' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Áo tứ thân' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Đường phố phom rộng thập niên 2000' }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('button', { name: 'Cơ bản giản dị' })).getByText(
        'Chưa có ảnh tham khảo',
      ),
    ).toBeVisible();
    expect(screen.getByText('Hoạt động phù hợp.')).toBeVisible();
    expect(screen.getByRole('img')).toHaveAttribute('src', reference.url);
    expect(screen.queryByRole('link', { name: reference.attribution })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Áo dài' }));
    expect(onPick).toHaveBeenLastCalledWith({
      outfit_id: 'ao-dai',
      name: 'Áo dài',
      reference_image: reference,
    });
    expect(screen.queryByRole('button', { name: 'Tự chọn từ thư viện' })).not.toBeInTheDocument();
    const conceptGrid = screen.getByLabelText('Trang phục');
    expect(
      [...conceptGrid.querySelectorAll('button')].map((button) =>
        button.getAttribute('aria-label'),
      ),
    ).toEqual(['Dạo phố năng động', 'Áo dài', 'Cơ bản giản dị']);
    expect(conceptGrid).not.toContainElement(screen.getByRole('button', { name: 'Tự do' }));
    expect(screen.getAllByRole('button', { name: 'Áo dài' })).toHaveLength(1);
  });

  it('uses stored visit metadata without showing supplemental fields or sending cached overrides', async () => {
    const library = vi.fn<NonNullable<DresscodeRepository['library']>>(async () => ({
      outfits: [
        { id: 'linen_casual', name: 'Linen Casual', coverage: 0.85, review_required: true },
      ],
      assets: [],
      missing_context: [
        {
          activity_id: 'chosen',
          fields: [
            'plan_date',
            'place_type_tags',
            'walking_level',
            'planned_duration_hours',
            'visit_time_band',
          ],
        },
      ],
      place_type_labels_vi: { old_town: 'Phố cổ' },
    }));
    const first: Scope = {
      scope_type: 'DAY',
      plan_date: '2026-12-20',
      selection_mode: 'ALL',
      activity_ids: [],
    };
    const { user, repository, rerenderScope, client } = setup(first, {
      activities: [{ id: 'chosen', title: 'Phố cổ' }],
      repository: { library },
    });
    client.setQueryData(
      [
        'dresscode-visit-context',
        'trip',
        JSON.stringify(['DAY', '2026-12-20', null, null, 'ALL', []]),
        7,
      ],
      [{ activity_id: 'chosen', place_type_tags: ['mountain_trail'], planned_duration_hours: 99 }],
    );
    await user.click(screen.getByRole('button', { name: 'Gợi ý concept' }));
    expect(await screen.findByRole('button', { name: 'Vải lanh thoải mái' })).toBeVisible();
    expect(screen.queryByText(/Bổ sung thông tin/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Loại địa điểm/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Thời gian ghé/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Buổi ghé/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cập nhật gợi ý' })).not.toBeInTheDocument();
    expect(library).toHaveBeenLastCalledWith('trip', first, expect.any(AbortSignal), 7);
    expect(library.mock.calls.every((call) => call.length === 4)).toBe(true);
    expect(screen.getByText('Phù hợp với 85% thời lượng các điểm ghé.')).toBeVisible();
    expect(screen.getByText('Cần kiểm tra quy định trang phục tại nơi ghé.')).toBeVisible();
    expect(repository.execute).not.toHaveBeenCalled();
    const second: Scope = { ...first, plan_date: '2026-12-21' };
    rerenderScope(second, 8);
    await waitFor(() =>
      expect(library).toHaveBeenLastCalledWith('trip', second, expect.any(AbortSignal), 8),
    );
    expect(library.mock.calls.every((call) => call.length === 4)).toBe(true);
    expect(screen.queryByText(/Bổ sung thông tin/)).not.toBeInTheDocument();
  });

  it('keeps distinctive recommendations returned with full coverage for a wider scope', async () => {
    const { user } = setup(
      { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
      {
        repository: {
          library: vi.fn(async () => ({
            outfits: [],
            discovery_outfits: [
              {
                id: 'european_royalty',
                name: 'European Royalty',
                kind: 'special' as const,
                coverage: 1,
              },
            ],
            assets: [],
          })),
        },
      },
    );
    await user.click(screen.getByRole('button', { name: 'Gợi ý concept' }));
    expect(await screen.findByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Quý tộc châu Âu' })).toBeVisible();
    expect(screen.getByText('Phù hợp với 100% thời lượng các điểm ghé.')).toBeVisible();
  });

  it('preserves the free choice and manual fallback when both remote sources fail', async () => {
    const { user } = setup(
      { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
      {
        repository: {
          library: vi.fn(async () => {
            throw Error('Unavailable');
          }),
          notices: vi.fn(async () => {
            throw Error('Unavailable');
          }),
        },
      },
    );
    await user.click(screen.getByRole('button', { name: 'Gợi ý concept' }));
    expect(await screen.findByText('Chưa tải được lưu ý theo điểm đến.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Áo dài' })).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa có gợi ý cho phạm vi này/)).toBeVisible();
  });
});

const referenceCatalog = [
  {
    id: 'linen_casual',
    name: 'Linen Casual',
    accepted_variants: ['Linen nhẹ'],
    reference_image: reference,
  },
  { id: 'minimal_casual', name: 'Minimalist Casual' },
  { id: 'smart_casual', name: 'Smart Casual' },
  { id: 'ngu_than_hue', name: 'Áo ngũ thân Huế', reference_image: reference },
];
const editorScope: Scope = {
  scope_type: 'DAY',
  plan_date: '2026-12-20',
  selection_mode: 'ALL',
  activity_ids: [],
};

describe('editor reference library when ranking is unavailable', () => {
  it('keeps every unapproved-image library entry searchable beyond the three-suggestion limit', async () => {
    const catalog = Array.from({ length: 76 }, (_, index) => ({
      id: `style-${index}`,
      name: `Phong cách ${index}`,
      reference_image: null,
      recognition: '',
      outfit_examples: [] as string[],
    })).concat([
      {
        id: 'balletcore',
        name: 'Balletcore',
        reference_image: null,
        recognition: 'Phom mềm và chi tiết lấy cảm hứng ballet.',
        outfit_examples: ['Áo cardigan với chân váy mềm.'],
      },
    ]);
    const { user, onPick } = setup(editorScope, {
      variant: 'editor',
      repository: {
        library: vi.fn(async () => ({
          outfits: [],
          catalog,
          assets: [],
          reason: 'NEED_CONTEXT',
        })),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Xem thư viện (77)' }));
    const dialog = screen.getByRole('dialog', { name: 'Thư viện kiểu trang phục' });
    expect(within(dialog).getAllByRole('button', { pressed: false })).toHaveLength(77);
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Tìm kiểu trang phục' }),
      'balletcore',
    );
    const style = within(dialog).getByRole('button', { name: 'Cảm hứng múa ba lê' });
    expect(within(style).getByText('Chưa có ảnh tham khảo')).toBeVisible();
    expect(
      within(dialog).queryByText('Phom mềm và chi tiết lấy cảm hứng ballet.'),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Áo cardigan với chân váy mềm/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('img')).not.toBeInTheDocument();
    await user.click(style);
    const preview = screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' });
    expect(within(preview).getByRole('heading', { name: 'Cảm hứng múa ba lê' })).toBeVisible();
    expect(onPick).not.toHaveBeenCalled();
    await user.click(within(preview).getByRole('button', { name: 'Dùng mẫu này' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith({
      outfit_id: 'balletcore',
      name: 'Balletcore',
    });
  });

  it('loads the manual library without presenting unranked references as contextual matches', async () => {
    const { onPick, repository } = setup(editorScope, {
      variant: 'editor',
      repository: {
        library: vi.fn(async () => ({
          outfits: [],
          catalog: referenceCatalog,
          assets: [],
          reason: 'NEED_CONTEXT',
        })),
      },
    });
    expect(await screen.findByRole('button', { name: 'Xem thư viện (4)' })).toBeVisible();
    expect(screen.queryByText('Tham khảo từ thư viện')).not.toBeInTheDocument();
    expect(screen.queryByText(/Lượt ghé còn thiếu thông tin/)).not.toBeInTheDocument();
    const strip = within(screen.getByRole('group', { name: 'Trang phục' }));
    expect(strip.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(
      ['Tự do', 'Tạo kiểu mới'],
    );
    expect(screen.queryByRole('button', { name: 'Áo ngũ thân Huế' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vải lanh thoải mái' })).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa có gợi ý cho phạm vi này/)).toBeVisible();
    expect(screen.queryByText(/Phù hợp tại:/)).not.toBeInTheDocument();
    expect(repository.library).toHaveBeenCalledWith(
      'trip',
      editorScope,
      expect.any(AbortSignal),
      7,
    );
    expect(onPick).not.toHaveBeenCalled();
  });

  it('preserves canonical identity and reference data when a manual library style is selected', async () => {
    const reviewedReference = {
      ...reference,
      review_status: 'pending_visual_approval',
      review_notes: 'Chất liệu chưa được xác minh.',
      license_url: 'https://example.test/license',
    };
    const { user, onPick } = setup(editorScope, {
      variant: 'editor',
      repository: {
        library: vi.fn(async () => ({
          outfits: [],
          catalog: referenceCatalog.map((outfit) =>
            outfit.id === 'linen_casual'
              ? { ...outfit, reference_image: reviewedReference }
              : outfit,
          ),
          assets: [],
          reason: 'NEED_CONTEXT',
        })),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Xem thư viện (4)' }));
    const dialog = screen.getByRole('dialog', { name: 'Thư viện kiểu trang phục' });
    const card = within(dialog).getByRole('button', { name: 'Vải lanh thoải mái' });
    expect(within(card).getByRole('img')).toHaveAttribute('src', reference.url);
    expect(screen.queryByRole('link', { name: reference.attribution })).not.toBeInTheDocument();
    expect(screen.queryByText('Ảnh tham khảo đang chờ duyệt')).not.toBeInTheDocument();
    expect(screen.queryByText(reviewedReference.review_notes)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Điều kiện sử dụng ảnh' })).not.toBeInTheDocument();
    await user.click(card);
    const preview = screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' });
    expect(within(preview).getByRole('img')).toHaveAttribute('src', reference.url);
    expect(onPick).not.toHaveBeenCalled();
    await user.click(within(preview).getByRole('button', { name: 'Dùng mẫu này' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith({
      outfit_id: 'linen_casual',
      name: 'Linen Casual',
      accepted_variants: ['Linen nhẹ'],
      reference_image: reviewedReference,
    });
  });

  it('opens the complete searchable library and selects an entry outside the preview', async () => {
    const libraryReference = {
      ...reference,
      attribution: 'Nguồn ảnh áo ngũ thân',
      review_status: 'pending_visual_approval',
      review_notes: 'Ảnh minh họa áo ngũ thân đang được kiểm tra.',
      license_url: 'https://example.test/ngu-than-license',
    };
    const { user, onPick } = setup(editorScope, {
      variant: 'editor',
      repository: {
        library: vi.fn(async () => ({
          outfits: [],
          catalog: referenceCatalog.map((outfit) =>
            outfit.id === 'ngu_than_hue'
              ? { ...outfit, reference_image: libraryReference }
              : outfit,
          ),
          assets: [],
          reason: 'NEED_CONTEXT',
        })),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Xem thư viện (4)' }));
    const dialog = screen.getByRole('dialog', { name: 'Thư viện kiểu trang phục' });
    expect(within(dialog).getAllByRole('button', { pressed: false })).toHaveLength(4);
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Tìm kiểu trang phục' }),
      'ngu than',
    );
    expect(
      within(dialog).queryByRole('button', { name: 'Vải lanh thoải mái' }),
    ).not.toBeInTheDocument();
    const card = within(dialog).getByRole('button', { name: 'Áo ngũ thân Huế' });
    expect(within(card).getByRole('img')).toBeVisible();
    expect(within(card).getByRole('img')).toHaveAttribute('src', libraryReference.url);
    expect(
      within(dialog).queryByRole('link', { name: libraryReference.attribution }),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Ảnh tham khảo đang chờ duyệt')).not.toBeInTheDocument();
    expect(within(dialog).queryByText(libraryReference.review_notes)).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('link', { name: 'Điều kiện sử dụng ảnh' }),
    ).not.toBeInTheDocument();
    await user.click(card);
    const preview = screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' });
    expect(within(preview).getByRole('heading', { name: 'Áo ngũ thân Huế' })).toBeVisible();
    expect(onPick).not.toHaveBeenCalled();
    await user.click(within(preview).getByRole('button', { name: 'Dùng mẫu này' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onPick).toHaveBeenCalledExactlyOnceWith({
      outfit_id: 'ngu_than_hue',
      name: 'Áo ngũ thân Huế',
      reference_image: libraryReference,
    });
  });

  it('loads contextual rankings after the stored Plan version changes without promoting manual choices', async () => {
    const library = vi.fn<NonNullable<DresscodeRepository['library']>>(
      async (_tripId, _scope, _signal, version) => ({
        outfits: version === 8 ? [{ id: 'boho_resort', name: 'Boho Resort' }] : [],
        catalog: referenceCatalog,
        assets: [],
        reason: version === 8 ? 'READY' : 'NEED_CONTEXT',
        missing_context:
          version === 8 ? [] : [{ activity_id: 'chosen', fields: ['planned_duration_hours'] }],
      }),
    );
    const { user, onPick, rerenderScope } = setup(editorScope, {
      variant: 'editor',
      activities: [{ id: 'chosen', title: 'Lượt ghé' }],
      repository: { library },
    });
    expect(await screen.findByRole('button', { name: 'Xem thư viện (4)' })).toBeVisible();
    expect(screen.queryByText(/Bổ sung thông tin/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Thời gian ghé/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cập nhật gợi ý' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vải lanh thoải mái' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xem thư viện (4)' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Thư viện kiểu trang phục' })).getByRole('button', {
        name: 'Vải lanh thoải mái',
      }),
    );
    await user.click(
      within(screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' })).getByRole('button', {
        name: 'Dùng mẫu này',
      }),
    );
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ outfit_id: 'linen_casual' }));
    rerenderScope(editorScope, 8);
    expect(await screen.findByRole('button', { name: 'Nghỉ dưỡng du mục' })).toBeVisible();
    expect(screen.queryByText('Gợi ý theo lịch trình')).not.toBeInTheDocument();
    expect(screen.queryByText('Tham khảo từ thư viện')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vải lanh thoải mái' })).not.toBeInTheDocument();
    expect(library).toHaveBeenLastCalledWith('trip', editorScope, expect.any(AbortSignal), 8);
    expect(library.mock.calls.every((call) => call.length === 4)).toBe(true);
  });

  it('prefers contextual rankings even when the catalogue starts with different entries', async () => {
    setup(editorScope, {
      variant: 'editor',
      repository: {
        library: vi.fn(async () => ({
          outfits: [{ id: 'boho_resort', name: 'Boho Resort' }],
          catalog: referenceCatalog,
          assets: [],
          reason: 'READY',
        })),
      },
    });
    expect(await screen.findByRole('button', { name: 'Nghỉ dưỡng du mục' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Vải lanh thoải mái' })).not.toBeInTheDocument();
    expect(screen.queryByText('Tham khảo từ thư viện')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xem thư viện (4)' })).toBeVisible();
  });

  it('does not fabricate entries when the library request fails', async () => {
    const { onPick } = setup(editorScope, {
      variant: 'editor',
      repository: {
        library: vi.fn(async () => {
          throw Error('Unavailable');
        }),
      },
    });
    expect(await screen.findByText('Chưa tải được kiểu trang phục.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Tự do' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Tạo kiểu mới' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Vải lanh thoải mái' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xem thư viện/ })).not.toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('keeps the empty-library state instead of inventing reference choices', async () => {
    setup(editorScope, { variant: 'editor' });
    expect(await screen.findByText(/Chưa có gợi ý cho phạm vi này/)).toBeVisible();
    expect(screen.queryByText('Tham khảo từ thư viện')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xem thư viện/ })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Trang phục' })).getAllByRole('button'),
    ).toHaveLength(2);
  });

  it('omits destination supplements even for missing API tags and keeps reference, free and custom choices usable', async () => {
    const { user, onPick, onCustom, repository } = setup(editorScope, {
      variant: 'editor',
      activities: [{ id: 'chosen', title: 'Lượt ghé' }],
      repository: {
        library: vi.fn(async () => ({
          outfits: [],
          catalog: referenceCatalog,
          assets: [],
          reason: 'NEED_CONTEXT',
          missing_context: [
            {
              activity_id: 'chosen',
              fields: ['place_type_tags', 'plan_date', 'planned_duration_hours', 'visit_time_band'],
            },
          ],
          place_type_labels_vi: { camp_site: 'camp_site' },
        })),
      },
    });
    expect(await screen.findByRole('button', { name: 'Xem thư viện (4)' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Vải lanh thoải mái' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Bổ sung thông tin/)).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Loại địa điểm/)).not.toBeInTheDocument();
    expect(screen.queryByText('camp_site')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tự do' }));
    expect(onPick).toHaveBeenCalledWith({ mode: 'FREE' });
    await user.click(screen.getByRole('button', { name: 'Tạo kiểu mới' }));
    expect(onCustom).toHaveBeenCalledOnce();
    expect(repository.library).toHaveBeenCalledWith(
      'trip',
      editorScope,
      expect.any(AbortSignal),
      7,
    );
    expect(repository.execute).not.toHaveBeenCalled();
  });

  it('does not request or display stale catalogue data for an incomplete scope', () => {
    const { repository } = setup(
      {
        scope_type: 'ACTIVITY',
        target_id: '',
        selection_mode: 'ALL',
        activity_ids: [],
      },
      {
        variant: 'editor',
        repository: {
          library: vi.fn(async () => ({
            outfits: [],
            catalog: referenceCatalog,
            assets: [],
          })),
        },
      },
    );
    expect(repository.library).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Vải lanh thoải mái' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xem thư viện/ })).not.toBeInTheDocument();
  });
});
