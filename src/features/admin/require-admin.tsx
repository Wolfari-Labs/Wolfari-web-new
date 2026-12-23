import type { ReactNode } from 'react';
import { NotFoundPage } from '@/app/not-found-page';
import { useSession } from '@/features/auth/session';

/** Convenience only: the Gateway and Identity check the role again on every request. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { profile } = useSession();
  return profile?.system_role === 'ADMIN' ? children : <NotFoundPage />;
}
