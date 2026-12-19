// Remove the authorization response before creating the router or restoring a session.
// Keep it only in this page's memory until the callback component consumes it.
let response: string | undefined;

export function captureGoogleReturn() {
  if (location.pathname !== '/auth/google/callback') return;
  response = location.search;
  history.replaceState(history.state, '', location.pathname);
}

export function takeGoogleReturn() {
  const search = response ?? location.search;
  response = undefined;
  return search;
}
