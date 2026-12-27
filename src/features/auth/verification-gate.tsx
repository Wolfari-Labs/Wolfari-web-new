import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useRepositories } from '@/app/repositories';
import { requireVerifiedEmail } from '@/lib/config';
import { TextAction } from './auth-fields';
import { EmailVerificationCard } from './email-verification';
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
    <div className="mx-auto grid min-h-[75dvh] max-w-[35rem] content-center px-4 py-8">
      <EmailVerificationCard
        footer={
          <>
            <TextAction onClick={() => window.location.reload()}>{t('common.retry')}</TextAction>
            <TextAction onClick={() => void logout().catch(() => undefined)}>
              {t('nav.logout')}
            </TextAction>
          </>
        }
      />
    </div>
  );
}
