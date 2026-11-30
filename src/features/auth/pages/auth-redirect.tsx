import { Navigate, useSearchParams } from 'react-router';
import { authPath, type AuthMode } from '../auth-links';

/** Old `/login` and `/register` links open the auth dialog over the landing page instead. */
export function AuthRedirect({ mode }: { mode: AuthMode }) {
  const [params] = useSearchParams();
  return <Navigate to={authPath(mode, params.get('next'))} replace />;
}
