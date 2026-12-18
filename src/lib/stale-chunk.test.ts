import { describe, expect, it, vi } from 'vitest';
import { recoverStaleChunk } from './stale-chunk';

describe('new release recovery', () => {
  it('reloads only once and lets the route error boundary handle another failure', () => {
    const first = new Event('vite:preloadError', { cancelable: true });
    const retry = new Event('vite:preloadError', { cancelable: true });
    const reload = vi.fn();
    recoverStaleChunk(first, reload);
    recoverStaleChunk(retry, reload);
    expect(first.defaultPrevented).toBe(true);
    expect(retry.defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not attempt a reload if the browser blocks storage', () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Blocked');
    });
    try {
      const reload = vi.fn();
      recoverStaleChunk(new Event('vite:preloadError'), reload);
      expect(reload).not.toHaveBeenCalled();
    } finally {
      blocked.mockRestore();
    }
  });
});
