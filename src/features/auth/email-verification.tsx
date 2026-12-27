import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { Check, FlaskConical, MailCheck, MailWarning, ShieldCheck, X } from 'lucide-react';
import { TriangleAlert } from '@/components/brand/icons';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { CodeField, type CodeFault } from '@/components/ui/code-field';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { EMAIL_CODE } from '@/lib/code-entry';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import type { EmailConfirmation } from './auth-repository';
import { AuthHeading, FormAlert, TextAction } from './auth-fields';
import type { AuthMode } from './auth-links';
import { useSession } from './session';
import { invitationReturnPath } from '@/features/crew/invitation-link';

/** The Gateway sends five verification emails per hour; a pause between resends keeps clear of it. */
const RESEND_COOLDOWN_SECONDS = 60;
const HIDDEN_KEY = 'wolfari.verifyBanner.hidden';
/** Logging in closes the dialog at once; the cells need a moment to turn green first. */
const RUNWAY_MS = 500;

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
  onSent,
  className,
}: {
  resend: ReturnType<typeof useResendVerification>;
  /** The code typed so far belongs to the older email. */
  onSent?: () => void;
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
      onClick={() => resend.mutate(undefined, { onSuccess: onSent })}
    >
      {resend.cooldown > 0
        ? t('tripAccount.verify.resendIn', { seconds: resend.cooldown })
        : t('tripAccount.verify.resend')}
    </Button>
  );
}

/** What went wrong with a code: something to fix in the cells, or a message for the whole form. */
function codeProblem(error: unknown) {
  if (isApiError(error) && error.status === 400)
    return { inCells: true, message: 'tripAccount.verify.badCode' as const };
  return {
    inCells: false,
    message:
      isApiError(error) && error.status === 429
        ? ('tripAccount.verify.waitCode' as const)
        : errorMessageKey(error),
  };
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

/** The code form for someone signed in, in account settings and at the door of the app. */
function VerificationForm({ email, wide = false }: { email: string; wide?: boolean }) {
  const { t } = useTranslation();
  const resend = useResendVerification();
  const confirm = useConfirmEmail();
  const [code, setCode] = useState('');
  const [fault, setFault] = useState<CodeFault | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function edit(next: string) {
    setCode(next);
    setFault(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (code.length < EMAIL_CODE.length)
      return setFault({ text: t('tripAccount.verify.codeFormat'), at: code.length });
    setFault(null);
    confirm.mutate(
      { email, code },
      {
        onSuccess: () => {
          edit('');
          toast({ title: t('tripAccount.verify.done'), tone: 'success' });
        },
        onError: (failure) => {
          const { inCells, message } = codeProblem(failure);
          if (inCells) setFault({ text: t(message) });
          else setProblem(t(message));
        },
      },
    );
  }

  return (
    <>
      <form noValidate onSubmit={submit} className={cn('grid gap-4', !wide && 'max-w-md')}>
        {problem && <FormAlert>{problem}</FormAlert>}
        <CodeField
          label={t('tripAccount.verify.code')}
          kind={EMAIL_CODE}
          value={code}
          onChange={edit}
          fault={fault}
        />
        <Button
          type="submit"
          loading={confirm.isPending}
          className={cn(wide ? 'min-h-14 w-full text-base' : 'justify-self-start')}
        >
          {t('tripAccount.verify.submit')}
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">{t('tripAccount.verify.codeValidity')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <ResendButton resend={resend} onSent={() => edit('')} />
        <ResendStatus resend={resend} email={email} />
      </div>
      <DemoVerificationToggle verified={false} />
    </>
  );
}

/**
 * Settings → Profile: type the 6-digit code from the verification email, or send a new email.
 * Renders nothing once verified.
 */
export function EmailVerificationPanel() {
  const { t } = useTranslation();
  const { profile } = useSession();
  if (!profile || profile.email_verified_at) return null;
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
        <VerificationForm email={profile.email} />
      </div>
    </section>
  );
}

/** The whole page while a signed-in account waits for its code (see VerificationGate). */
export function EmailVerificationCard({ footer }: { footer: ReactNode }) {
  const { t } = useTranslation();
  const { profile } = useSession();
  if (!profile) return null;
  return (
    <section
      aria-label={t('tripAccount.verify.panelTitle')}
      className="rounded-[1.75rem] border border-border bg-surface px-5 pt-8 pb-5 shadow-pop sm:rounded-[2rem] sm:px-10 sm:pt-10"
    >
      <span className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
        <MailCheck className="size-6" aria-hidden="true" />
      </span>
      <h1 className="text-center text-[clamp(1.9rem,3.6vw,2.6rem)] leading-[1.06] font-extrabold tracking-[-0.035em] text-ink">
        {t('auth.verifyStep.title')}
        <span className="mt-1 block font-serif text-[0.72em] font-normal tracking-[-0.01em] text-primary italic">
          {t('auth.verifyStep.gateAccent')}
        </span>
      </h1>
      <p className="mt-4 mb-6 text-center text-balance text-muted-foreground">
        {t('tripAccount.verify.panelHint', { email: profile.email })}
      </p>
      <div className="grid gap-4">
        <VerificationForm email={profile.email} wide />
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 border-t border-border pt-3">
        {footer}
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
  const [fault, setFault] = useState<CodeFault | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // "right": the code was accepted and the login is under way. "login": only that login failed.
  const [step, setStep] = useState<'code' | 'right' | 'login'>('code');

  function edit(next: string) {
    setCode(next);
    setFault(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    if (step === 'code' && code.length < EMAIL_CODE.length)
      return setFault({ text: t('tripAccount.verify.codeFormat'), at: code.length });
    setFault(null);
    setPending(true);
    if (step === 'code') {
      try {
        await auth.confirmEmail({ email, code });
      } catch (failure) {
        const { inCells, message } = codeProblem(failure);
        if (inCells) setFault({ text: t(message) });
        else setProblem(t(message));
        setPending(false);
        return;
      }
      setStep('right');
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
        await new Promise((resolve) => window.setTimeout(resolve, RUNWAY_MS));
    }
    try {
      // The session turns authenticated and the dialog moves on to the requested page.
      await login(email, password);
    } catch (failure) {
      setStep('login');
      setPending(false);
      setProblem(
        t(
          isApiError(failure) && failure.status === 401
            ? 'auth.verifyStep.loginFailed'
            : isApiError(failure) && failure.status === 429
              ? 'tripAccount.verify.waitCode'
              : errorMessageKey(failure),
        ),
      );
    }
  }

  const right = step === 'right';
  return (
    <>
      <AuthHeading title={t('auth.verifyStep.title')} accent={t('auth.verifyStep.accent')} />
      <div className="mt-6 flex items-start gap-3 rounded-2xl bg-primary-soft p-4 text-primary-soft-foreground">
        <MailCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p className="min-w-0 [overflow-wrap:anywhere]">
          {t(step === 'login' ? 'auth.verifyStep.verifiedBody' : 'auth.verifyStep.body', { email })}
        </p>
      </div>
      <form noValidate onSubmit={(event) => void submit(event)} className="mt-5 grid gap-4">
        {problem && <FormAlert>{problem}</FormAlert>}
        {step !== 'login' && (
          <CodeField
            label={t('tripAccount.verify.code')}
            kind={EMAIL_CODE}
            value={code}
            onChange={edit}
            fault={fault}
            done={right}
            ready
          />
        )}
        <Button
          type="submit"
          size="lg"
          loading={pending && !right}
          className="min-h-14 w-full rounded-full text-base"
        >
          {right && <Check strokeWidth={2.6} aria-hidden="true" />}
          {t(
            right
              ? 'auth.verifyStep.right'
              : step === 'login'
                ? 'auth.submitLogin'
                : 'auth.verifyStep.submit',
          )}
        </Button>
      </form>
      {step !== 'login' && (
        <div className="mt-4 grid gap-2">
          <p className="text-sm text-muted-foreground">{t('tripAccount.verify.codeValidity')}</p>
          <div className="flex flex-wrap items-center gap-3">
            <ResendButton resend={resend} onSent={() => edit('')} />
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
