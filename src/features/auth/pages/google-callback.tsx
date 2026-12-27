import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { FormAlert, PasswordField } from '../auth-fields';
import { authPath } from '../auth-links';
import {
  consumeGoogleCallback,
  GoogleCallbackError,
  securityPath,
  type ReauthProof,
} from '../google-oauth';
import { FirstPasswordForm } from '../first-password-form';
import { pendingAppLink, takeGoogleReturn } from '../google-return';
import { useSession } from '../session';

type Callback = ReturnType<typeof consumeGoogleCallback>;
const profilePath = '/app/profile';

function loginFailure(error: unknown) {
  if (error instanceof GoogleCallbackError)
    return error.reason === 'cancelled' ? 'cancelled' : 'invalid';
  if (isApiError(error)) {
    const details = error.details;
    if (
      error.status === 409 &&
      details &&
      typeof details === 'object' &&
      'reason' in details &&
      details.reason === 'GOOGLE_LINK_REQUIRED'
    )
      return 'link';
    if (error.status === 429) return 'rate';
    if (error.status === 401 || error.status === 403) return 'denied';
  }
  return 'failed';
}

export function GoogleCallbackPage() {
  const appLink = pendingAppLink();
  return appLink ? <ReturnToApp href={appLink} /> : <WebCallback />;
}

/** Google sign-in started in the mobile app: this browser neither signs in nor uses the code. */
function ReturnToApp({ href }: { href: string }) {
  const { t } = useTranslation();
  return (
    <main className="grid min-h-dvh place-items-center bg-cream p-4">
      <section className="grid w-full max-w-md gap-5 rounded-[26px] border border-border bg-surface p-6 text-center shadow-card">
        <h1 className="text-2xl font-extrabold text-ink">{t('auth.googleAppTitle')}</h1>
        <p className="text-muted-foreground">{t('auth.googleAppHint')}</p>
        <Button asChild>
          <a href={href}>{t('auth.googleAppOpen')}</a>
        </Button>
      </section>
    </main>
  );
}

function WebCallback() {
  const { status, profile, loginGoogle, reauthenticate } = useSession();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const started = useRef(false);
  const [link, setLink] = useState<Callback | null>(null);
  const [setup, setSetup] = useState<{ userId: string; proof: ReauthProof } | null>(null);

  useEffect(() => {
    if (status === 'loading' || started.current) return;
    started.current = true;
    async function complete() {
      let callback: Callback | undefined;
      try {
        callback = consumeGoogleCallback(takeGoogleReturn());
        if (callback.flow === 'login') {
          await loginGoogle(callback.input);
        } else if (status !== 'authenticated' || !profile?.id || profile.id !== callback.userId) {
          const first = callback.flow === 'first-password';
          toast({
            title: t(first ? 'settings.security.verifyAgain' : 'auth.googleSession'),
            tone: 'warning',
          });
          await navigate(first ? securityPath : profilePath, { replace: true });
          return;
        } else if (callback.flow === 'link') {
          setLink(callback);
          return;
        } else if (callback.flow === 'first-password') {
          if (profile.has_password === true) {
            toast({ title: t('settings.security.alreadySet'), tone: 'warning' });
            await navigate(securityPath, { replace: true });
            return;
          }
          // Keep the proof on this page only. Neither browser history nor storage gets a copy.
          const proof = await reauthenticate(callback.input);
          setSetup({ userId: profile.id, proof });
          return;
        } else {
          await reauthenticate(callback.input);
        }
        await navigate(callback.returnTo, { replace: true });
      } catch (error) {
        const flow =
          callback?.flow ?? (error instanceof GoogleCallbackError ? error.flow : undefined);
        const reason = loginFailure(error);
        if (flow === 'link' || flow === 'reauth' || flow === 'first-password') {
          toast({
            title: t(
              reason === 'cancelled'
                ? 'auth.googleCancelled'
                : reason === 'rate'
                  ? 'auth.errors.tooMany'
                  : 'auth.googleInvalid',
            ),
            tone: 'warning',
          });
          await navigate(flow === 'first-password' ? securityPath : profilePath, { replace: true });
          return;
        }
        const next =
          reason === 'link'
            ? profilePath
            : (callback?.returnTo ??
              (error instanceof GoogleCallbackError ? error.returnTo : undefined));
        await navigate(authPath('login', next), { replace: true, state: { googleError: reason } });
      }
    }
    void complete();
  }, [status, profile?.id, profile?.has_password, loginGoogle, reauthenticate, navigate, t]);

  if (setup) return <FirstPasswordForm {...setup} />;
  if (!link) return <LoadingState className="min-h-[50dvh]" />;
  return <ConfirmLink callback={link} />;
}

function ConfirmLink({ callback }: { callback: Callback }) {
  const { t } = useTranslation();
  const { profile, reauthenticate, linkGoogle } = useSession();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const active = profile && profile.id === callback.userId;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!password || !active || pending) return;
    setPending(true);
    setError('');
    let sent = false;
    try {
      const proof = await reauthenticate({ password });
      setPassword('');
      sent = true;
      await linkGoogle(callback.input, proof);
      toast({ title: t('auth.googleLinked'), tone: 'success' });
      await navigate(callback.returnTo, { replace: true });
    } catch (failure) {
      if (!sent && isApiError(failure) && failure.status === 401) {
        setPassword('');
        setError(t('auth.googleWrongPassword'));
        setPending(false);
        return;
      }
      // Never replay a code once the link request may have reached Google.
      const title =
        isApiError(failure) && failure.status === 409
          ? t('auth.googleConflict')
          : isApiError(failure) && failure.status === 429
            ? t('auth.errors.tooMany')
            : t('auth.googleLinkFailed');
      toast({ title, tone: 'error' });
      await navigate(profilePath, { replace: true });
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-cream p-4">
      <section className="grid w-full max-w-md gap-5 rounded-[26px] border border-border bg-surface p-6 shadow-card">
        <h1 className="text-2xl font-extrabold text-ink">{t('auth.googleLink')}</h1>
        {active ? (
          <form className="grid gap-4" onSubmit={submit}>
            <p className="wrap-anywhere text-muted-foreground">
              {t('auth.googlePrompt', { email: profile.email })}
            </p>
            {error && <FormAlert>{error}</FormAlert>}
            <PasswordField
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <Button type="submit" loading={pending} disabled={!password}>
              {t('auth.googleConfirm')}
            </Button>
          </form>
        ) : (
          <FormAlert>{t('auth.googleSession')}</FormAlert>
        )}
        {!pending && (
          <Link className="text-center font-semibold text-primary" to={profilePath} replace>
            {t('common.cancel')}
          </Link>
        )}
      </section>
    </main>
  );
}
