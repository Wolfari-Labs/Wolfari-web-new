/**
 * Log in and sign up open as a dialog over the current public page, driven by the URL:
 * `?auth=login` or `?auth=register`, plus an optional same-app `next` path to continue to.
 */
import { useLocation } from 'react-router';

export type AuthMode = 'login' | 'register';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function authMode(value: string | null): AuthMode | null {
  return value === 'login' || value === 'register' ? value : null;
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

/** Link target that opens the dialog over the public page the visitor is already on. */
export function useAuthLink() {
  const { pathname } = useLocation();
  return (mode: AuthMode) => ({ pathname, search: authSearch(mode) });
}
