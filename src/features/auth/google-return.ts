// Remove the authorization response before creating the router or restoring a session.
// Keep it only in this page's memory until the callback component consumes it.
let response: string | undefined;
let appLink: string | undefined;

/**
 * Google only redirects to https pages, so the mobile app signs in through this same callback. It
 * marks its state with "app." and keeps the PKCE verifier, without which the code is useless.
 */
const appState = /^app\.[A-Za-z0-9_-]{43}$/;
/** Fixed: a link target taken from the URL would let anyone receive the code. */
const appReturn = 'wolfarimobile://auth/google';

/** The link that hands an app-started response back to the app; undefined for the web's own. */
export function googleAppLink(search: string): string | undefined {
  const params = new URLSearchParams(search);
  const state = params.get('state');
  if (!state || params.getAll('state').length !== 1 || !appState.test(state)) return undefined;
  const code = params.get('code');
  const result: Record<string, string> = params.has('error')
    ? { error: params.get('error') === 'access_denied' ? 'access_denied' : 'invalid' }
    : code && code.length <= 2048 && params.getAll('code').length === 1
      ? { code }
      : { error: 'invalid' };
  return `${appReturn}?${new URLSearchParams({ ...result, state }).toString()}`;
}

export function captureGoogleReturn() {
  if (location.pathname !== '/auth/google/callback') return;
  const search = location.search;
  history.replaceState(history.state, '', location.pathname);
  appLink = googleAppLink(search);
  if (!appLink) {
    response = search;
    return;
  }
  // Straight away: browsers allow opening an app only shortly after the tap at Google.
  // The callback page still offers a button for the ones that refuse.
  location.replace(appLink);
}

export function takeGoogleReturn() {
  const search = response ?? location.search;
  response = undefined;
  return search;
}

/** Set while this page only exists to send the person back to the mobile app. */
export function pendingAppLink() {
  return appLink;
}
