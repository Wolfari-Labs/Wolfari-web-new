/**
 * Log in and sign up open as a dialog over the current public page, driven by the URL:
 * `?auth=login`, `?auth=register`, `?auth=forgot` (request a reset code), `?auth=reset` (set a
 * new password from an emailed link) or `?auth=verify` (confirm an email from its link), plus an
 * optional same-app `next` path to continue to.
 */
import { useLocation } from 'react-router';

export type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'verify';

const MODES: readonly string[] = [
  'login',
  'register',
  'forgot',
  'reset',
  'verify',
] satisfies AuthMode[];

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function authMode(value: string | null): AuthMode | null {
  return value !== null && MODES.includes(value) ? (value as AuthMode) : null;
}

/** Query string that opens the dialog on the current page. */
export function authSearch(mode: AuthMode, next?: string | null) {
  const params = new URLSearchParams({ auth: mode });
  if (next) params.set('next', next);
  return `?${params.toString()}`;
}

/** Full path that opens the dialog over the landing page (for redirects from outside it). */
export function authPath(mode: AuthMode, next?: string | null) {
  return `/${authSearch(mode, next)}`;
}

/** A trip opens only for its members: an account that may not be one starts at the trips page. */
export function withoutTrip(next: string): string {
  return /^\/app\/trips(?=[/?#]|$)/.test(next) ? '/app' : next;
}

/** Link target that opens the dialog over the public page the visitor is already on. */
export function useAuthLink() {
  const { pathname } = useLocation();
  const next =
    pathname === '/invitations' || pathname === '/invitations/local' ? '/invitations' : undefined;
  return (mode: AuthMode) => ({ pathname, search: authSearch(mode, next) });
}
