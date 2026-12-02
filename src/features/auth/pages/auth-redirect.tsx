import { Navigate, useSearchParams } from 'react-router';
import { authPath, type AuthMode } from '../auth-links';

/** Old `/login`, `/register` and `/forgot-password` links open the auth dialog over the landing page. */
export function AuthRedirect({ mode }: { mode: AuthMode }) {
  const [params] = useSearchParams();
  return <Navigate to={authPath(mode, params.get('next'))} replace />;
}

/**
 * The reset email links to `/reset-password?token=…`. The one-time token moves into history state
 * so it leaves the address bar (and later Referer headers) before the dialog asks for a password.
 */
export function ResetPasswordRedirect() {
  const [params] = useSearchParams();
  const token = params.get('token');
  return <Navigate to={authPath('reset')} state={token ? { resetToken: token } : null} replace />;
}
