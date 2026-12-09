import { afterEach, describe, expect, it, vi } from 'vitest';
import { commandRequest, createApiDresscodeRepository, readWorkflow } from './dresscode-repository';
import type { DraftInput } from './dresscode-types';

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
