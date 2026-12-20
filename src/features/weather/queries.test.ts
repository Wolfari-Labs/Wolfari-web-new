import { expect, it, vi } from 'vitest';
import { withWeatherSlot } from './queries';

it('limits concurrent weather calls and releases cancelled queue entries', async () => {
  const owner = {};
  const release: (() => void)[] = [];
  const controllers = Array.from({ length: 6 }, () => new AbortController());
  const read = vi.fn(() => new Promise<void>((resolve) => release.push(resolve)));
  const requests = controllers.map(({ signal }) => withWeatherSlot(owner, signal, read));
  expect(read).toHaveBeenCalledTimes(3);
  const aborted = expect(requests[3]).rejects.toMatchObject({ name: 'AbortError' });
  controllers[3]!.abort();
  await aborted;
  release[0]!();
  await requests[0];
  expect(read).toHaveBeenCalledTimes(4);
  release[1]!();
  await requests[1];
  expect(read).toHaveBeenCalledTimes(5);
  release.forEach((done) => done());
  await Promise.allSettled(requests);
  expect(await withWeatherSlot(owner, new AbortController().signal, async () => true)).toBe(true);
});
