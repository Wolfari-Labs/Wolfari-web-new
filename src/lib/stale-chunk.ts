const key = 'wolfari.lastChunkReload';

/** Reload once after a release removed an old lazy chunk. Repeated failures use the route error UI. */
export function recoverStaleChunk(event: Event, reload = () => window.location.reload()) {
  if (!navigator.onLine) return;
  try {
    const now = Date.now();
    const lastReload = Number(sessionStorage.getItem(key));
    if (lastReload && now - lastReload < 60_000) return;
    sessionStorage.setItem(key, String(now));
  } catch {
    // Without a persistent guard, reloading a missing asset could loop forever.
    return;
  }
  event.preventDefault();
  reload();
}
