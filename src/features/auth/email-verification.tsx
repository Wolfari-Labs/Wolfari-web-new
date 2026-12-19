import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { FlaskConical, KeyRound, MailCheck, MailWarning, ShieldCheck, X } from 'lucide-react';
import { TriangleAlert } from '@/components/brand/icons';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import type { EmailConfirmation } from './auth-repository';
import { AuthHeading, FormAlert, TextAction } from './auth-fields';
import type { AuthMode } from './auth-links';
import { useSession } from './session';
import { invitationReturnPath } from '@/features/crew/invitation-link';

/** The Gateway sends five verification emails per hour; a pause between resends keeps clear of it. */
const RESEND_COOLDOWN_SECONDS = 60;
const CODE_PATTERN = /^\d{6}$/;
const HIDDEN_KEY = 'wolfari.verifyBanner.hidden';

/**
 * Sends a new verification email, then counts down before it can be sent again. With `email`
 * it uses the signed-out form (right after registration, before the first login).
 */
function useResendVerification(email?: string) {
  const { auth } = useRepositories();
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  const mutation = useMutation({
    mutationFn: () => auth.resendVerification(email),
    onSuccess: () => setCooldown(RESEND_COOLDOWN_SECONDS),
  });
  return { ...mutation, cooldown };
}

/** Confirms the email, then shows the signed-in profile as verified everywhere. */
function useConfirmEmail() {
  const { auth } = useRepositories();
  const { status, setProfile } = useSession();
  return useMutation({
    mutationFn: async (input: EmailConfirmation) => {
      await auth.confirmEmail(input);
      if (status !== 'authenticated') return;
      const fresh = await auth.restore().catch(() => null);
      if (fresh) setProfile(fresh);
    },
  });
}

function resendError(error: unknown) {
  return isApiError(error) && error.status === 429
    ? ('tripAccount.verify.tooMany' as const)
    : errorMessageKey(error);
}

function ResendButton({
  resend,
  className,
}: {
  resend: ReturnType<typeof useResendVerification>;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <Button
      size="sm"
      variant="outline"
      className={className}
      loading={resend.isPending}
      disabled={resend.cooldown > 0}
      onClick={() => resend.mutate()}
    >
      {resend.cooldown > 0
        ? t('tripAccount.verify.resendIn', { seconds: resend.cooldown })
        : t('tripAccount.verify.resend')}
    </Button>
  );
}

function ResendStatus({
  resend,
  email,
}: {
  resend: ReturnType<typeof useResendVerification>;
  email: string;
}) {
  const { t } = useTranslation();
  if (resend.isError)
    return (
      <p role="alert" className="text-sm font-medium text-danger">
        {t(resendError(resend.error))}
      </p>
    );
  if (resend.isSuccess)
    return (
      <p role="status" className="text-sm font-medium text-success">
        {t('tripAccount.verify.sent', { email })}
      </p>
    );
  return null;
}

function readHidden() {
  try {
    return sessionStorage.getItem(HIDDEN_KEY);
  } catch {
    return null;
  }
}

/** A dismissible reminder at the top of the trips page while the account email is unverified. */
export function EmailVerificationBanner({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { profile } = useSession();
  const resend = useResendVerification();
  const [hidden, setHidden] = useState(readHidden);
  if (!profile || profile.email_verified_at || hidden === profile.id) return null;

  function hide() {
    if (!profile) return;
    setHidden(profile.id);
    try {
      sessionStorage.setItem(HIDDEN_KEY, profile.id);
    } catch {
      // Hidden until reload only.
    }
  }

  return (
    <section
      aria-labelledby="verify-email-banner"
      className={cn(
        'relative flex flex-wrap items-start gap-x-4 gap-y-3 rounded-2xl border border-warning/30 bg-warning-soft p-4 pr-12 sm:items-center',
        className,
      )}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-warning">
        <MailWarning className="size-5" aria-hidden="true" />
      </span>
      <div className="grid min-w-0 flex-1 basis-60 gap-0.5">
        <h2 id="verify-email-banner" className="text-sm font-bold text-ink">
          {t('tripAccount.verify.bannerTitle')}
        </h2>
        <p className="text-sm text-foreground/80">
          {t('tripAccount.verify.bannerBody', { email: profile.email })}
        </p>
        <ResendStatus resend={resend} email={profile.email} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link to="/app/settings#verify-email">{t('tripAccount.verify.enterCode')}</Link>
        </Button>
        <ResendButton resend={resend} className="bg-surface" />
      </div>
      <button
        type="button"
        onClick={hide}
        aria-label={t('tripAccount.verify.dismiss')}
        title={t('tripAccount.verify.dismiss')}
        className="absolute top-2 right-2 grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </section>
  );
}

/** Mock mode only: flip the demo account between verified and unverified. */
function DemoVerificationToggle({ verified }: { verified: boolean }) {
  const { t } = useTranslation();
  const { auth } = useRepositories();
  const { setProfile } = useSession();
  const demo = auth.demo;
  if (!__WOLFARI_DEMO__ || config.dataMode !== 'mock' || !demo) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-sun-soft px-4 py-2.5 text-sm text-sun-soft-foreground">
      <FlaskConical className="size-4 shrink-0" aria-hidden="true" />
      <span className="font-semibold">{t('common.mockBadge')}</span>
      {verified ? (
        <button
          type="button"
          onClick={() => {
            const next = demo.setEmailVerified(false);
            if (next) setProfile(next);
          }}
          className="inline-flex min-h-9 items-center font-bold underline underline-offset-4"
        >
          {t('tripAccount.verify.demoUnverify')}
        </button>
      ) : (
        <>
          <span>{t('tripAccount.verify.demoCode', { code: demo.verify.code })}</span>
          <Link
            to={`/verify-email?token=${demo.verify.token}`}
            className="inline-flex min-h-9 items-center font-bold underline underline-offset-4"
          >
            {t('tripAccount.verify.demoLink')}
          </Link>
        </>
      )}
    </p>
  );
}

/** Mock mode only, once verified: a way back to the unverified state to try the flow again. */
export function EmailVerificationDemo() {
  const { profile } = useSession();
  return profile?.email_verified_at ? <DemoVerificationToggle verified /> : null;
}

/**
 * Settings → Profile: type the 6-digit code from the verification email, or send a new email.
 * Renders nothing once verified.
 */
export function EmailVerificationPanel() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const resend = useResendVerification();
  const confirm = useConfirmEmail();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!profile || profile.email_verified_at) return null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!profile) return;
    if (!CODE_PATTERN.test(code)) return setError(t('tripAccount.verify.codeFormat'));
    setError(null);
    confirm.mutate(
      { email: profile.email, code },
      {
        onSuccess: () => {
          setCode('');
          toast({ title: t('tripAccount.verify.done'), tone: 'success' });
        },
        onError: (failure) =>
          setError(
            t(
              isApiError(failure) && failure.status === 400
                ? 'tripAccount.verify.badCode'
                : isApiError(failure) && failure.status === 429
                  ? 'tripAccount.verify.waitCode'
                  : errorMessageKey(failure),
            ),
          ),
      },
    );
  }

  return (
    <section
      id="verify-email"
      aria-labelledby="verify-email-title"
      className="scroll-mt-24 overflow-hidden rounded-[24px] border border-warning/30 bg-surface"
    >
      <header className="flex items-start gap-3 border-b border-warning/30 bg-warning-soft px-5 py-4 sm:px-6">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-surface text-warning">
          <MailWarning className="size-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="verify-email-title" className="text-base font-bold text-ink">
            {t('tripAccount.verify.panelTitle')}
          </h2>
          <p className="text-sm text-foreground/80">
            {t('tripAccount.verify.panelHint', { email: profile.email })}
          </p>
        </div>
      </header>
      <div className="grid gap-4 p-5 sm:p-6">
        <form noValidate onSubmit={submit} className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <Field
            label={t('tripAccount.verify.code')}
            error={error ?? undefined}
            className="w-full max-w-56"
          >
            {(control) => (
              <Input
                {...control}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                className="font-semibold tracking-[0.3em] tabular-nums"
              />
            )}
          </Field>
          <Button type="submit" loading={confirm.isPending} className="sm:mt-7">
            <KeyRound aria-hidden="true" />
            {t('tripAccount.verify.submit')}
          </Button>
        </form>
        <p className="text-sm text-muted-foreground">{t('tripAccount.verify.codeValidity')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <ResendButton resend={resend} />
          <ResendStatus resend={resend} email={profile.email} />
        </div>
        <DemoVerificationToggle verified={false} />
      </div>
    </section>
  );
}

/**
 * Auth dialog step after registration, or after logging in to an unverified account: the account
 * opens only once the emailed 6-digit code is confirmed. It then signs in with the password typed
 * a moment ago, so the person lands in the app without logging in again.
 */
export function RegistrationCodeStep({
  email,
  password,
  onSwitch,
}: {
  email: string;
  password: string;
  onSwitch: (mode: AuthMode) => void;
}) {
  const { t } = useTranslation();
  const { auth } = useRepositories();
  const { login } = useSession();
  const resend = useResendVerification(email);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [verified, setVerified] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!verified && !CODE_PATTERN.test(code)) return setError(t('tripAccount.verify.codeFormat'));
    setError(null);
    setPending(true);
    try {
      if (!verified) {
        await auth.confirmEmail({ email, code });
        setVerified(true);
      }
      // The session turns authenticated and the dialog moves on to the requested page.
      await login(email, password);
    } catch (failure) {
      setPending(false);
      setError(
        t(
          !verified && isApiError(failure) && failure.status === 400
            ? 'tripAccount.verify.badCode'
            : isApiError(failure) && failure.status === 429
              ? 'tripAccount.verify.waitCode'
              : isApiError(failure) && failure.status === 401
                ? 'auth.verifyStep.loginFailed'
                : errorMessageKey(failure),
        ),
      );
    }
  }

  return (
    <>
      <AuthHeading title={t('auth.verifyStep.title')} accent={t('auth.verifyStep.accent')} />
      <div className="mt-6 flex items-start gap-3 rounded-2xl bg-primary-soft p-4 text-primary-soft-foreground">
        <MailCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p>{t(verified ? 'auth.verifyStep.verifiedBody' : 'auth.verifyStep.body', { email })}</p>
      </div>
      <form noValidate onSubmit={submit} className="mt-6 grid gap-3">
        {error && <FormAlert>{error}</FormAlert>}
        {!verified && (
          <Field label={t('tripAccount.verify.code')}>
            {(control) => (
              <Input
                {...control}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                className="h-12 text-center text-lg font-semibold tracking-[0.4em] tabular-nums"
              />
            )}
          </Field>
        )}
        <Button
          type="submit"
          size="lg"
          loading={pending}
          className="mt-2 min-h-14 w-full rounded-full text-base"
        >
          {t(verified ? 'auth.submitLogin' : 'auth.verifyStep.submit')}
        </Button>
      </form>
      {!verified && (
        <div className="mt-4 grid gap-2">
          <p className="text-sm text-muted-foreground">{t('tripAccount.verify.codeValidity')}</p>
          <div className="flex flex-wrap items-center gap-3">
            <ResendButton resend={resend} />
            <ResendStatus resend={resend} email={email} />
          </div>
        </div>
      )}
      <p className="mt-5 text-center text-muted-foreground">
        <TextAction onClick={() => onSwitch('login')}>{t('auth.verifyStep.back')}</TextAction>
      </p>
    </>
  );
}

type LinkStep = 'ready' | 'done' | 'already' | 'invalid';

/**
 * Auth dialog step for the emailed link (`?auth=verify`): one click confirms, like the backend's
 * own link page, so mail scanners that open links cannot use the token up.
 */
export function VerifyEmailContent({
  token,
  onSwitch,
}: {
  token: string | null;
  onSwitch: (mode: AuthMode) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { status, profile } = useSession();
  const confirm = useConfirmEmail();
  const resend = useResendVerification();
  const [step, setStep] = useState<LinkStep>(token ? 'ready' : 'invalid');
  const [error, setError] = useState<string | null>(null);
  const signedIn = status === 'authenticated';

  function submit() {
    if (!token) return;
    setError(null);
    confirm.mutate(
      { token },
      {
        onSuccess: () => setStep('done'),
        onError: (failure) => {
          if (isApiError(failure) && failure.status === 400)
            setStep(profile?.email_verified_at ? 'already' : 'invalid');
          else
            setError(
              t(
                isApiError(failure) && failure.status === 429
                  ? 'tripAccount.verify.waitCode'
                  : errorMessageKey(failure),
              ),
            );
        },
      },
    );
  }

  const next = signedIn ? (
    <Button
      size="lg"
      className="min-h-14 rounded-full text-base"
      onClick={() => navigate(invitationReturnPath() ?? '/app', { replace: true })}
    >
      {t(invitationReturnPath() ? 'invitation.open' : 'tripAccount.verify.toTrips')}
    </Button>
  ) : (
    <Button size="lg" className="min-h-14 rounded-full text-base" onClick={() => onSwitch('login')}>
      {t('tripAccount.verify.logIn')}
    </Button>
  );

  if (step === 'done' || step === 'already')
    return (
      <>
        <AuthHeading title={t('tripAccount.verify.doneTitle')} />
        <div className="mt-7 grid gap-5">
          <div className="flex items-start gap-3 rounded-2xl bg-success-soft p-4 text-success">
            <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <p role="status">
              {t(
                step === 'done' ? 'tripAccount.verify.doneBody' : 'tripAccount.verify.alreadyBody',
              )}
            </p>
          </div>
          {next}
        </div>
      </>
    );

  if (step === 'invalid')
    return (
      <>
        <AuthHeading title={t('tripAccount.verify.invalidTitle')} />
        <div className="mt-7 grid gap-5">
          <div className="flex items-start gap-3 rounded-2xl bg-danger-soft p-4 text-danger">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <p role="alert">
              {t('tripAccount.verify.invalidBody')}{' '}
              {t(
                signedIn
                  ? 'tripAccount.verify.invalidSignedIn'
                  : 'tripAccount.verify.invalidSignedOut',
              )}
            </p>
          </div>
          {signedIn ? (
            <div className="grid gap-3">
              <Button
                size="lg"
                className="min-h-14 rounded-full text-base"
                loading={resend.isPending}
                disabled={resend.cooldown > 0}
                onClick={() => resend.mutate()}
              >
                {resend.cooldown > 0
                  ? t('tripAccount.verify.resendIn', { seconds: resend.cooldown })
                  : t('tripAccount.verify.resend')}
              </Button>
              {profile && <ResendStatus resend={resend} email={profile.email} />}
            </div>
          ) : (
            next
          )}
        </div>
      </>
    );

  return (
    <>
      <AuthHeading
        title={t('tripAccount.verify.linkTitle')}
        accent={t('tripAccount.verify.linkAccent')}
      />
      <div className="mt-6 flex items-start gap-3 rounded-2xl bg-primary-soft p-4 text-primary-soft-foreground">
        <MailCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p>{t('tripAccount.verify.linkBody')}</p>
      </div>
      <div className="mt-6 grid gap-3">
        {error && <FormAlert>{error}</FormAlert>}
        <Button
          size="lg"
          loading={confirm.isPending}
          className="min-h-14 w-full rounded-full text-base"
          onClick={submit}
        >
          {t('tripAccount.verify.confirm')}
        </Button>
      </div>
    </>
  );
}
