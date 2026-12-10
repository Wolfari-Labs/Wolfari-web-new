import { describe, expect, it, vi } from 'vitest';
import {
  hiddenDresscodesKey,
  readHiddenDresscodes,
  saveHiddenDresscodes,
} from './dresscode-visibility';

describe('personal Dresscode visibility', () => {
  it('persists only stable record keys deterministically and isolates accounts and trips', () => {
    const key = hiddenDresscodesKey('trip', 'member');
    const hidden = new Set(['saved:old', 'proposal:new', 'unrelated preference']);
    saveHiddenDresscodes(key, hidden);

    expect(localStorage.getItem(key)).toBe('["proposal:new","saved:old"]');
    expect(readHiddenDresscodes(key)).toEqual(new Set(['proposal:new', 'saved:old']));
    expect(readHiddenDresscodes(hiddenDresscodesKey('other-trip', 'member'))).toEqual(new Set());
    expect(readHiddenDresscodes(hiddenDresscodesKey('trip', 'other-member'))).toEqual(new Set());
    expect(hidden).toContain('unrelated preference');
    expect(hiddenDresscodesKey('b:c', 'a')).not.toBe(hiddenDresscodesKey('c', 'a:b'));
    expect(hiddenDresscodesKey('trip', 'member')).toBe(key);
  });

  it.each(['{', '{}', '["proposal:new",7]', '["saved:old","unknown"]'])(
    'does not hide records when stored preferences are invalid: %s',
    (saved) => {
      const key = hiddenDresscodesKey('trip', 'member');
      localStorage.setItem(key, saved);
      expect(readHiddenDresscodes(key)).toEqual(new Set());
    },
  );

  it('tolerates blocked reads and writes without caching a failed save', () => {
    const key = hiddenDresscodesKey('trip', 'member');
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage unavailable', 'SecurityError');
    });
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage unavailable', 'SecurityError');
    });
    try {
      expect(readHiddenDresscodes(key)).toEqual(new Set());
      expect(() => saveHiddenDresscodes(key, new Set(['proposal:new']))).not.toThrow();
    } finally {
      read.mockRestore();
      write.mockRestore();
    }
    expect(readHiddenDresscodes(key)).toEqual(new Set());
  });
});
