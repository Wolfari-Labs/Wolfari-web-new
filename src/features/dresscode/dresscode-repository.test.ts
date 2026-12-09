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
