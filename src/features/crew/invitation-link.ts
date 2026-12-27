import type { InvitationKey } from './crew-repository';

const stashKey = 'wolfari.invitation';
const path = '/invitations';

export function forgetInvitation() {
  try {
    sessionStorage.removeItem(stashKey);
  } catch {
    // Users with storage blocked can still enter a code.
  }
}

/** Keep an invitation through signing in, which can leave this page. */
export function rememberInvitation(key: InvitationKey) {
  try {
    sessionStorage.setItem(stashKey, new URLSearchParams({ ...key }).toString());
  } catch {
    // Without storage the invitation lasts until the page is left.
  }
}

export function invitationReturnPath() {
  try {
    return sessionStorage.getItem(stashKey) ? path : null;
  } catch {
    return null;
  }
}

export function readInvitation(): InvitationKey | null {
  const { hash, pathname, search } = window.location;
  const fragment = new URLSearchParams(hash.slice(1));
  const fromLink = fragment.has('token') || fragment.has('code');
  const params = new URLSearchParams(search);
  // Only fragment credentials are accepted. Neither login redirects nor app links carry them.
  const queryCredential = params.has('token') || params.has('code');
  if (fromLink || queryCredential) {
    forgetInvitation();
    params.delete('token');
    params.delete('code');
    window.history.replaceState(
      window.history.state,
      '',
      pathname + (params.size ? '?' + params : ''),
    );
  }
  try {
    if (fromLink) {
      if (fragment.getAll('token').length + fragment.getAll('code').length !== 1) return null;
      const key = parse(fragment);
      if (!key) return null;
      rememberInvitation(key);
    } else {
      if (queryCredential) return null;
      const saved = sessionStorage.getItem(stashKey);
      if (!saved) return null;
      return parse(new URLSearchParams(saved));
    }
  } catch {
    // The current link still works without sessionStorage.
  }
  return parse(fragment);
}

function parse(fragment: URLSearchParams): InvitationKey | null {
  const token = fragment.get('token')?.trim();
  const code = fragment.get('code')?.trim();
  return token ? { token } : code ? { code } : null;
}
