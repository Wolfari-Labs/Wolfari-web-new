import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { requireVerifiedEmail } from '@/lib/config';
import { EmailVerificationPanel } from './email-verification';
import { useSession } from './session';

/** Keep the requested URL mounted while the person verifies. No business queries run yet. */
export function VerificationGate({ children }: { children: ReactNode }) {
  const { status, profile, setProfile, logout } = useSession();
  const { auth } = useRepositories();
  const { t } = useTranslation();
  const waiting = requireVerifiedEmail && status === 'authenticated' && !profile?.email_verified_at;

  useEffect(() => {
    if (!waiting) return;
    const controller = new AbortController();
    // A verification link may have been opened in another tab.
    const refresh = () => {
      void auth
        .restore(controller.signal)
        .then((fresh) => {
          if (!controller.signal.aborted && fresh?.email_verified_at && fresh.id === profile?.id)
            setProfile(fresh);
        })
        .catch(() => undefined);
    };
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
    };
  }, [auth, profile?.id, setProfile, waiting]);

  if (!waiting) return children;
  return (
    <div className="mx-auto grid min-h-[75dvh] max-w-2xl content-center gap-4 px-4 py-8">
      <EmailVerificationPanel />
      <div className="flex justify-end gap-3">
        <Button variant="outline" onClick={() => window.location.reload()}>
          {t('common.retry')}
        </Button>
        <Button variant="ghost" onClick={() => void logout().catch(() => undefined)}>
          {t('nav.logout')}
        </Button>
      </div>
    </div>
  );
}
