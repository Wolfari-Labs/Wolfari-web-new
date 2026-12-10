import { afterEach, describe, expect, it, vi } from 'vitest';
import { commandRequest, createApiDresscodeRepository, readWorkflow } from './dresscode-repository';
import type { DraftInput, Scope } from './dresscode-types';

afterEach(() => vi.unstubAllGlobals());
const draft: DraftInput = {
  scope_type: 'TRIP',
  selection_mode: 'ALL',
  activity_ids: [],
  title: 'Áo dài',
  instruction: null,
  required_attributes: ['GARMENT'],
  questions: [
    {
      attribute: 'GARMENT',
      options: [
        {
          label: 'Áo dài',
          value: { mode: 'REQUIRED', name: 'Áo dài', accepted_variants: ['Cách tân'] },
        },
      ],
    },
  ],
};

describe('typed dress code transport', () => {
  it('preserves complete-pair IDs on save and adds two options in one versioned command', async () => {
    const color = {
      combination_id: '10000000-0000-4000-8000-000000000001',
      label: 'Tự do',
      value: { mode: 'FREE' as const },
    };
    const garment = {
      ...draft.questions[0]!.options[0]!,
      combination_id: color.combination_id,
    };
    const saved = commandRequest('trip/id', 7, {
      kind: 'save',
      input: {
        ...draft,
        required_attributes: ['COLOR', 'GARMENT'],
        questions: [
          { attribute: 'COLOR', options: [color] },
          { attribute: 'GARMENT', options: [garment] },
        ],
      },
    });
    expect(saved.body).toMatchObject({
      questions: [
        { options: [{ combination_id: color.combination_id }] },
        { options: [{ combination_id: color.combination_id }] },
      ],
    });
    const request = commandRequest('trip/id', 7, {
      kind: 'add-combination',
      proposal_id: 'proposal/id',
      color,
      garment,
    });
    expect(request).toEqual({
      path: '/trips/trip%2Fid/dresscode/proposals/proposal%2Fid/combinations',
      method: 'POST',
      body: {
        schema_version: 2,
        expected_plan_version: 7,
        color: { label: color.label, value: color.value },
        garment: { label: garment.label, value: garment.value },
      },
    });
  });

  it('negotiates schema 2, uses the shared envelope and refuses an old backend response', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { schema_version: 1 } }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetch);
    await expect(createApiDresscodeRepository().get('trip')).rejects.toMatchObject({
      code: 'DRESSCODE_V2_UNAVAILABLE',
    });
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/v1/trips/trip/dresscode?schema_version=2');
    expect(() => readWorkflow({ proposals: [] })).toThrow();
  });

  it('sends independently typed questions and versions, not a legacy instruction mutation', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { proposal_id: 'new', plan_version: 8 } }), {
        status: 200,
      }),
    );
    vi.stubGlobal('fetch', fetch);
    const result = await createApiDresscodeRepository().execute(
      'trip',
      7,
      { kind: 'save', input: draft },
      'same-command',
    );
    expect(result.proposal_id).toBe('new');
    const options = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(options.headers).get('Idempotency-Key')).toBe('same-command');
    expect(JSON.parse(options.body as string)).toEqual({
      schema_version: 2,
      expected_plan_version: 7,
      ...draft,
    });
  });

  it('deletes a typed proposal with version protection and an idempotency key', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ data: { proposal_id: 'proposal/id', deleted: true, plan_version: 8 } }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetch);

    await expect(
      createApiDresscodeRepository().execute(
        'trip/id',
        7,
        { kind: 'delete', proposal_id: 'proposal/id' },
        'same-delete',
      ),
    ).resolves.toMatchObject({ deleted: true, plan_version: 8 });

    expect(fetch.mock.calls[0]?.[0]).toBe(
      '/api/v1/trips/trip%2Fid/dresscode/proposals/proposal%2Fid',
    );
    const options = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(options.method).toBe('DELETE');
    expect(new Headers(options.headers).get('Idempotency-Key')).toBe('same-delete');
    expect(JSON.parse(options.body as string)).toEqual({
      schema_version: 2,
      expected_plan_version: 7,
    });
  });

  it.each([
    { scope_type: 'TRIP', expected: { scope_type: 'TRIP', activity_ids: 'chosen' } },
    {
      scope_type: 'DAY',
      expected: { scope_type: 'DAY', plan_date: '2026-12-20', activity_ids: 'chosen' },
    },
    {
      scope_type: 'SESSION',
      expected: {
        scope_type: 'SESSION',
        plan_date: '2026-12-20',
        session: 'MORNING',
        activity_ids: 'chosen',
      },
    },
    { scope_type: 'ACTIVITY', expected: { scope_type: 'ACTIVITY', target_id: 'activity' } },
  ] as const)(
    'requests the scoped $scope_type outfit library with the current version and abort signal',
    async ({ scope_type, expected }) => {
      const response = {
        schema_version: 2,
        plan_version: 7,
        outfits: [
          {
            id: 'ao-dai',
            name: 'Áo dài',
            reference_image: {
              url: 'https://images.example.test/outfit.jpg',
              source_url: 'https://example.test/source',
              attribution: 'Nguồn minh họa',
              usage_status: 'REFERENCE_ONLY',
            },
            matched_activity_ids: ['chosen'],
            reason: 'Phù hợp với hoạt động đã chọn.',
          },
        ],
        catalog: [],
        assets: [],
        reason: 'READY',
      };
      const fetch = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ data: response }), { status: 200 }));
      vi.stubGlobal('fetch', fetch);
      const controller = new AbortController();
      const result = await createApiDresscodeRepository().library!(
        'trip',
        {
          scope_type,
          plan_date: '2026-12-20',
          session: 'MORNING',
          target_id: 'activity',
          selection_mode: 'SELECTED',
          activity_ids: ['chosen'],
        },
        controller.signal,
        7,
      );
      const url = new URL(fetch.mock.calls[0]?.[0] as string, 'https://wolfari.example.test');
      expect(url.pathname).toBe('/api/v1/trips/trip/dresscode/outfit-library');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        schema_version: '2',
        expected_plan_version: '7',
        selection_mode: scope_type === 'ACTIVITY' ? 'ALL' : 'SELECTED',
        ...expected,
      });
      expect((fetch.mock.calls[0]?.[1] as RequestInit).signal).toBe(controller.signal);
      expect(result).toEqual(response);
    },
  );

  it.each([
    { data: { outfits: [], assets: [] }, code: 'DRESSCODE_V2_UNAVAILABLE' },
    {
      data: { schema_version: 2, plan_version: 8, outfits: [], catalog: [], assets: [] },
      code: 'VERSION_CONFLICT',
    },
  ])('refuses an unscoped legacy or stale outfit library ($code)', async ({ data, code }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ data }), { status: 200 })),
    );
    await expect(
      createApiDresscodeRepository().library!(
        'trip',
        { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] },
        undefined,
        7,
      ),
    ).rejects.toMatchObject({ code });
  });

  it('persists a catalog outfit ID and sends an explicit null when detaching it', () => {
    const selected = structuredClone(draft);
    selected.questions[0]!.options[0]!.outfit_id = 'ao-dai';
    expect(commandRequest('trip', 7, { kind: 'save', input: selected }).body).toMatchObject({
      questions: [{ options: [{ outfit_id: 'ao-dai' }] }],
    });
    expect(
      commandRequest('trip', 7, {
        kind: 'add-option',
        proposal_id: 'proposal',
        attribute: 'GARMENT',
        label: 'Áo dài',
        value: { mode: 'REQUIRED', name: 'Áo dài' },
        outfit_id: 'ao-dai',
        media_ids: [],
      }).body,
    ).toMatchObject({ outfit_id: 'ao-dai' });
    selected.questions[0]!.options[0]!.outfit_id = null;
    expect(commandRequest('trip', 7, { kind: 'save', input: selected }).body).toMatchObject({
      questions: [{ options: [{ outfit_id: null }] }],
    });
  });

  it('accepts v4 concept IDs while preserving historical catalog choices', () => {
    const selected = structuredClone(draft);
    selected.questions[0]!.options[0]!.outfit_id = 'ngu_than_hue';
    expect(commandRequest('trip', 7, { kind: 'save', input: selected }).body).toMatchObject({
      questions: [{ options: [{ outfit_id: 'ngu_than_hue' }] }],
    });
  });

  it.each(['clean_fit', 'ao_ngu_than', 'v13:normcore', 'v13:nautical_casual'])(
    'accepts the v13 catalog identity %s without replacing historical IDs',
    (id) => {
      const selected = structuredClone(draft);
      selected.questions[0]!.options[0]!.outfit_id = id;
      expect(commandRequest('trip', 7, { kind: 'save', input: selected }).body).toMatchObject({
        questions: [{ options: [{ outfit_id: id }] }],
      });
      expect(
        commandRequest('trip', 7, {
          kind: 'add-option',
          proposal_id: 'proposal',
          attribute: 'GARMENT',
          label: 'Phong cách',
          value: { mode: 'REQUIRED', name: 'Phong cách' },
          outfit_id: id,
          media_ids: [],
        }).body,
      ).toMatchObject({ outfit_id: id });
    },
  );

  it('previews missing facts via POST without an idempotency key or Plan mutation', async () => {
    const fetch = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              schema_version: 2,
              plan_version: 7,
              outfits: [],
              catalog: [],
              assets: [],
              missing_context: [],
              discovery_outfits: [],
              model_version: 'place-duration-v1.2',
            },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', fetch);
    await createApiDresscodeRepository().library!(
      'trip',
      {
        scope_type: 'ACTIVITY',
        target_id: 'chosen',
        selection_mode: 'ALL',
        activity_ids: [],
      },
      undefined,
      7,
      [
        {
          activity_id: 'chosen',
          plan_date: '2026-12-20',
          place_type_tags: ['heritage_site'],
          planned_duration_hours: 1,
        },
      ],
    );
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/v1/trips/trip/dresscode/outfit-library');
    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).has('Idempotency-Key')).toBe(false);
    expect(JSON.parse(init.body as string)).toEqual({
      schema_version: 2,
      scope_type: 'ACTIVITY',
      target_id: 'chosen',
      selection_mode: 'ALL',
      activity_ids: [],
      expected_plan_version: 7,
      per_visit_contexts: [
        {
          activity_id: 'chosen',
          plan_date: '2026-12-20',
          place_type_tags: ['heritage_site'],
          planned_duration_hours: 1,
        },
      ],
    });
  });

  it('rejects unknown outfit IDs before sending a mutation or preview', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const selected = structuredClone(draft);
    selected.questions[0]!.options[0]!.outfit_id = 'unknown-outfit';
    const error = { code: 'VALIDATION_FAILED', details: { reason: 'INVALID_OUTFIT_REFERENCE' } };
    expect(() => commandRequest('trip', 7, { kind: 'save', input: selected })).toThrow();
    await expect(createApiDresscodeRepository().preview('trip', selected, 7)).rejects.toMatchObject(
      error,
    );
    await expect(
      createApiDresscodeRepository().execute(
        'trip',
        7,
        {
          kind: 'add-option',
          proposal_id: 'proposal',
          attribute: 'GARMENT',
          label: 'Trang phục',
          value: { mode: 'REQUIRED', name: 'Trang phục' },
          outfit_id: 'unknown-outfit',
          media_ids: [],
        },
        'invalid-reference',
      ),
    ).rejects.toMatchObject(error);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('opens only the missing question and confirms both selections in one command', () => {
    const opened = commandRequest('trip', 2, {
      kind: 'open',
      proposal_id: 'p',
      attributes: ['GARMENT'],
      closes_at: '2026-12-10T00:00:00Z',
    });
    expect(opened.body).toMatchObject({ attributes: ['GARMENT'], schema_version: 2 });
    const confirmed = commandRequest('trip', 3, {
      kind: 'decide',
      proposal_id: 'p',
      direct: false,
      selections: { COLOR: 'purple', GARMENT: 'aodai' },
      expected_scope_version: 1,
    });
    expect(confirmed.path).toBe('/trips/trip/dresscode/decisions');
    expect(confirmed.body).toMatchObject({
      selections: { COLOR: 'purple', GARMENT: 'aodai' },
      expected_scope_version: 1,
    });
  });

  it('sends the current plan version in a schema-compatible preview request', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            affected_activity_ids: [],
            requires_revote_attributes: ['GARMENT'],
            warnings: [],
            plan_version: 7,
          },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetch);
    const result = await createApiDresscodeRepository().preview('trip', draft, 7);
    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({
      schema_version: 2,
      expected_plan_version: 7,
      ...draft,
    });
    expect(result.requires_revote_attributes).toEqual(['GARMENT']);
  });

  it('assigns exactly one manual session or clears the override using the typed PUT command', () => {
    expect(
      commandRequest('trip', 7, {
        kind: 'set-session',
        activity_id: 'activity',
        session: 'EVENING',
      }),
    ).toEqual({
      path: '/trips/trip/dresscode/activities/activity/session',
      method: 'PUT',
      body: { schema_version: 2, expected_plan_version: 7, session: 'EVENING' },
    });
    expect(
      commandRequest('trip', 8, { kind: 'set-session', activity_id: 'activity', session: null })
        .body,
    ).toEqual({
      schema_version: 2,
      expected_plan_version: 8,
      session: null,
    });
  });

  it.each([
    { scope_type: 'TRIP', expected: { scope_type: 'TRIP', activity_ids: ['chosen'] } },
    {
      scope_type: 'DAY',
      expected: { scope_type: 'DAY', plan_date: '2026-12-20', activity_ids: ['chosen'] },
    },
    {
      scope_type: 'SESSION',
      expected: {
        scope_type: 'SESSION',
        plan_date: '2026-12-20',
        session: 'MORNING',
        activity_ids: ['chosen'],
      },
    },
    { scope_type: 'ACTIVITY', expected: { scope_type: 'ACTIVITY', target_id: 'activity' } },
  ] as const)(
    'requests grounded notices only for the canonical $scope_type scope and selected subset',
    async ({ scope_type, expected }) => {
      const fetch = vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ data: { by_activity: [] } }), { status: 200 }),
        );
      vi.stubGlobal('fetch', fetch);
      const scope: Scope = {
        scope_type,
        plan_date: '2026-12-20',
        session: 'MORNING',
        target_id: 'activity',
        selection_mode: 'SELECTED',
        activity_ids: ['chosen'],
      };
      await createApiDresscodeRepository().notices!('trip', scope);
      const init = fetch.mock.calls[0]?.[1] as RequestInit;
      expect(JSON.parse(init.body as string)).toEqual(expected);
    },
  );

  it('omits stale selected IDs when requesting notices for every activity', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { by_activity: [] } }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetch);
    await createApiDresscodeRepository().notices!('trip', {
      scope_type: 'TRIP',
      selection_mode: 'ALL',
      activity_ids: ['stale'],
    });
    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ scope_type: 'TRIP' });
  });

  it('requests read-only typed colour choices for exactly the selected scope and normalizes plain swatches', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            schema_version: 2,
            status: 'READY',
            primary_color: {
              id: 'white',
              name_vi: ' Trắng ',
              hex: '#ffffff',
              image_url: 'ignored',
            },
            alternatives: [{ id: 'same-white', name_vi: 'Trắng khác', hex: '#FFFFFF' }],
            ranking: [
              { id: 'blue', name_vi: 'Xanh', hex: '#12a' },
              { id: 'invalid', name_vi: 'Hỏng', hex: 'url(x)' },
            ],
          },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetch);
    const result = await createApiDresscodeRepository().recommendations!('trip', {
      scope_type: 'DAY',
      plan_date: '2026-12-20',
      session: 'EVENING',
      target_id: 'stale',
      selection_mode: 'SELECTED',
      activity_ids: ['chosen'],
    });
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/v1/trips/trip/dresscode/recommendations');
    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).has('Idempotency-Key')).toBe(false);
    expect(JSON.parse(init.body as string)).toEqual({
      schema_version: 2,
      scope_type: 'DAY',
      plan_date: '2026-12-20',
      selection_mode: 'SELECTED',
      activity_ids: ['chosen'],
    });
    expect(result.colors).toEqual([
      {
        id: 'white',
        name_vi: 'Trắng',
        hex: '#FFFFFF',
        context_label: 'Gợi ý cho 2026-12-20',
        source: 'DSS',
      },
      {
        id: 'blue',
        name_vi: 'Xanh',
        hex: '#1122AA',
        context_label: 'Gợi ý cho 2026-12-20',
        source: 'DSS',
      },
    ]);
    expect(result.colors.every((color) => !('image_url' in color) && !('media_ids' in color))).toBe(
      true,
    );
  });

  it.each(['NEED_ACTIVITIES', 'REQUIRE_MANUAL_RESOLUTION'])(
    'does not invent colours when the typed recommendation status is %s',
    async (status) => {
      const fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              schema_version: 2,
              status,
              primary_color: { id: 'unused', name_vi: 'Trắng', hex: '#FFFFFF' },
            },
          }),
          { status: 200 },
        ),
      );
      vi.stubGlobal('fetch', fetch);
      const result = await createApiDresscodeRepository().recommendations!('trip', {
        scope_type: 'TRIP',
        plan_date: '2026-12-20',
        session: 'MORNING',
        selection_mode: 'ALL',
        activity_ids: ['stale'],
      });
      expect(result).toEqual({ colors: [], reason: status });
      const init = fetch.mock.calls[0]?.[1] as RequestInit;
      expect(JSON.parse(init.body as string)).toEqual({
        schema_version: 2,
        scope_type: 'TRIP',
        selection_mode: 'ALL',
        activity_ids: [],
      });
    },
  );

  it('omits a new option description when none was supplied', () => {
    expect(
      commandRequest('trip', 7, {
        kind: 'add-option',
        proposal_id: 'proposal',
        attribute: 'GARMENT',
        label: 'Áo dài',
        value: { mode: 'RECOMMENDED', name: 'Áo dài', accepted_variants: [] },
        media_ids: [],
      }).body,
    ).not.toHaveProperty('description');
  });

  it('keeps option descriptions, image moderation and upload transport separate from rule names', async () => {
    const command = commandRequest('trip', 3, {
      kind: 'add-option',
      proposal_id: 'proposal',
      attribute: 'GARMENT',
      label: 'Áo dài',
      value: { mode: 'RECOMMENDED', name: 'Áo dài', accepted_variants: [] },
      description: 'Có thể dùng áo dài cách tân.',
      media_ids: ['image'],
    });
    expect(command.body).toMatchObject({
      description: 'Có thể dùng áo dài cách tân.',
      value: { name: 'Áo dài' },
      media_ids: ['image'],
    });
    expect(
      commandRequest('trip', 3, { kind: 'media-hide', media_id: 'image', reason: 'Không phù hợp' }),
    ).toMatchObject({
      path: '/trips/trip/dresscode/media/image/hide',
      body: { schema_version: 2, expected_plan_version: 3, reason: 'Không phù hợp' },
    });
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: { image_id: 'image', media_id: 'image', mime_type: 'image/png', size_bytes: 4 },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetch);
    await createApiDresscodeRepository().uploadMedia!(
      'trip',
      new File(['test'], 'reference.png', { type: 'image/png' }),
    );
    const init = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(init.body).toBeInstanceOf(FormData);
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
  });
});
