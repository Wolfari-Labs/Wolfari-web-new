import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiTripsRepository } from '@/features/trips/trips-repository';
import { createApiCrewRepository } from './crew-repository';

afterEach(() => vi.unstubAllGlobals());

describe('trip members over HTTP', () => {
  it.each([20, 1] as const)(
    'uses one quota for the share link and join code (%i)',
    async (maxUses) => {
      const response = {
        invitation: { max_uses: maxUses },
        share_link: 'https://example.test/invitations#code=K4PX-R2VD',
        one_time_link: 'https://example.test/invitations#token=legacy',
        join_code: 'K4PX-R2VD',
      };
      const http = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: response }));
      vi.stubGlobal('fetch', http);
      const result = await createApiCrewRepository().invite('trip', 7, { type: 'LINK', maxUses });
      expect(JSON.parse(String(http.mock.calls[0]![1]?.body))).toEqual({
        expected_membership_revision: 7,
        invitation_type: 'LINK',
        max_uses: maxUses,
      });
      expect(result.link).toBe(response.share_link);
      expect(result.joinCode).toBe(response.join_code);
    },
  );

  it('reads a ticket by ID and replaces it in one server command', async () => {
    const data = {
      invitation: { id: 'inv', trip_id: 'trip', invitation_type: 'LINK' },
      join_code: 'K4PX-R2VD',
      share_link: 'https://example.test/invitations#code=K4PX-R2VD',
    };
    const http = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ data }));
    vi.stubGlobal('fetch', http);
    const repo = createApiCrewRepository();
    expect((await repo.ticket('trip', 'inv')).joinCode).toBe(data.join_code);
    expect(String(http.mock.calls[0]![0])).toMatch(/\/trips\/trip\/invitations\/inv\/ticket$/);
    await repo.invite('trip', 7, { type: 'LINK', maxUses: 1, replaces: { id: 'inv', version: 2 } });
    expect(JSON.parse(String(http.mock.calls[1]![1]?.body))).toMatchObject({
      replaces_invitation_id: 'inv',
      expected_invitation_version: 2,
      max_uses: 1,
    });
    expect(http).toHaveBeenCalledTimes(2);
  });
  it('keeps email invitations independent of link quotas', async () => {
    const http = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ data: { invitation: {} } }));
    vi.stubGlobal('fetch', http);
    await createApiCrewRepository().invite('trip', 7, {
      type: 'EMAIL',
      email: ' me@example.test ',
    });
    expect(JSON.parse(String(http.mock.calls[0]![1]?.body))).toEqual({
      expected_membership_revision: 7,
      invitation_type: 'EMAIL',
      email: 'me@example.test',
    });
  });

  it('fetches the private image by trip and membership ID with cancellation', async () => {
    const http = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('photo', { headers: { 'Content-Type': 'image/webp' } }));
    vi.stubGlobal('fetch', http);
    const signal = new AbortController().signal;
    const image = await createApiTripsRepository().memberAvatar('trip-a', 'member-b', signal);
    expect(image?.type).toBe('image/webp');
    expect(String(http.mock.calls[0]![0])).toMatch(/\/trips\/trip-a\/members\/member-b\/avatar$/);
    expect(http.mock.calls[0]![1]?.signal).toBe(signal);
  });
});
