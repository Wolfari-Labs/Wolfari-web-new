/** Personal board preferences; the underlying Dresscode rules remain effective. */
export function hiddenDresscodesKey(tripId: string, userId: string): string {
  return `wolfari.dresscode.hidden.v1:${encodeURIComponent(userId)}:${encodeURIComponent(tripId)}`;
}

function isBoardKey(value: unknown): value is string {
  return typeof value === 'string' && /^(?:proposal|saved):.+$/.test(value);
}

export function readHiddenDresscodes(storageKey: string): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(saved) && saved.every(isBoardKey)) return new Set(saved);
  } catch {
    // A blocked or damaged preference does not hide any records.
  }
  return new Set();
}

export function saveHiddenDresscodes(storageKey: string, hiddenKeys: ReadonlySet<string>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify([...hiddenKeys].filter(isBoardKey).sort()));
  } catch {
    // The board keeps its current React state when browser storage is unavailable.
  }
}
