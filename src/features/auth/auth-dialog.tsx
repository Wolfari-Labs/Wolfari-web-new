import { useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Plane, type LucideIcon } from 'lucide-react';
import { Mail, Route, UserRound, Wallet } from '@/components/brand/icons';
import { WolfMark } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { Photo, type ImageName } from '@/features/landing/media';
import { isApiError } from '@/lib/api/client';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import { useRepositories } from '@/app/repositories';
import { AuthField, AuthHeading, FormAlert, PasswordField, TextAction } from './auth-fields';
import { EMAIL_PATTERN, authMode, type AuthMode } from './auth-links';
import { RegistrationCodeStep, VerifyEmailContent } from './email-verification';
import { PasswordResetContent } from './password-reset';
import { safeNext, useSession } from './session';
import { beginGoogleOAuth, googleOAuthEnabled } from './google-oauth';

/**
 * Log in / sign up / password reset / email verification dialog over the current public page,
 * opened by `?auth=login|register|forgot|reset|verify`. A reset or verification link's token
 * travels in history state, never the URL.
 * Google uses the same destination as password login when configured.
 */
export function AuthDialog() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const resetToken = readResetToken(state);
  const verifyToken = readVerifyToken(state);
  const mode = authMode(params.get('auth'));
  const { profile } = useSession();
  const [email, setEmail] = useState(() => (mode === 'forgot' ? (profile?.email ?? '') : ''));
  const update = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    change(next);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const close = () =>
    update((next) => {
      next.delete('auth');
      next.delete('next');
    });
  const switchTo = (target: AuthMode) => update((next) => next.set('auth', target));
  return (
    <DialogPrimitive.Root open={mode !== null} onOpenChange={(open) => !open && close()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#0f3a45]/50 backdrop-blur-sm motion-safe:animate-fade-in" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[94dvh] overflow-y-auto rounded-t-[2rem] bg-surface shadow-pop outline-none motion-safe:animate-pop-in sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[min(calc(100vw-2rem),64rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[2rem] md:grid md:grid-cols-[0.9fr_1.1fr]"
        >
          {(mode === 'forgot' || mode === 'reset') && (
            <AuthPanel mode={mode}>
              <PasswordResetContent
                key={mode}
                mode={mode}
                token={resetToken}
                email={email}
                onEmailChange={setEmail}
                onSwitch={switchTo}
              />
            </AuthPanel>
          )}
          {mode === 'verify' && (
            <AuthPanel mode={mode}>
              <VerifyEmailContent token={verifyToken} onSwitch={switchTo} />
            </AuthPanel>
          )}
          {(mode === 'login' || mode === 'register') && (
            <AuthContent
              key={mode}
              mode={mode}
              next={safeNext(params.get('next'))}
              email={email}
              onEmailChange={setEmail}
              onSwitch={switchTo}
            />
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Destination photo on the left (larger screens), the step's content on the right. */
function AuthPanel({ mode, children }: { mode: AuthMode; children: ReactNode }) {
  return (
    <>
      <Showcase mode={mode} />
      <div className="relative px-5 pt-7 pb-6 sm:px-11 sm:pt-9 sm:pb-8">{children}</div>
    </>
  );
}

/** Token handed over by `/reset-password?token=…` (see ResetPasswordRedirect). */
function readResetToken(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('resetToken' in state)) return null;
  const { resetToken } = state;
  return typeof resetToken === 'string' && resetToken ? resetToken : null;
}

/** Token handed over by `/verify-email?token=…` (see VerifyEmailRedirect). */
function readVerifyToken(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('verifyToken' in state)) return null;
  const { verifyToken } = state;
  return typeof verifyToken === 'string' && verifyToken ? verifyToken : null;
}

type Errors = { fullName?: string; email?: string; password?: string; form?: string };

function AuthContent({
  mode,
  next,
  email,
  onEmailChange,
  onSwitch,
}: {
  mode: Extract<AuthMode, 'login' | 'register'>;
  next: string;
  email: string;
  onEmailChange: (value: string) => void;
  onSwitch: (mode: AuthMode) => void;
}) {
  const { t } = useTranslation();
  const { login, register, status } = useSession();
  const { state } = useLocation();
  const demoLogin = useRepositories().auth.demo?.login;
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>(() => {
    if (mode !== 'login') return {};
    switch (state?.googleError) {
      case 'link':
        return { form: t('auth.googleLinkRequired') };
      case 'cancelled':
        return { form: t('auth.googleCancelled') };
      case 'invalid':
        return { form: t('auth.googleInvalid') };
      case 'denied':
        return { form: t('auth.googleDenied') };
      case 'rate':
        return { form: t('auth.errors.tooMany') };
      case 'failed':
        return { form: t('auth.googleFailed') };
      default:
        return {};
    }
  });
  const [pending, setPending] = useState(false);
  // Registration (or logging in to an unverified account) continues with the emailed code.
  const [verifying, setVerifying] = useState(false);
  const isLogin = mode === 'login';

  if (status === 'authenticated' && !pending) return <Navigate to={next} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const found: Errors = {};
    if (!isLogin && !fullName.trim())
      found.fullName = t('validation.required', { field: t('auth.fullName') });
    if (!EMAIL_PATTERN.test(email.trim())) found.email = t('validation.email');
    if (isLogin && !password)
      found.password = t('validation.required', { field: t('auth.password') });
    if (!isLogin && password.length < 8)
      found.password = t('validation.minLength', { field: t('auth.password'), count: 8 });
    setErrors(found);
    if (Object.keys(found).length) return;
    setPending(true);
    try {
      if (isLogin) {
        await login(email.trim(), password);
        navigate(next, { replace: true });
        return;
      }
      await register({ fullName: fullName.trim(), email: email.trim(), password });
      setVerifying(true);
      setPending(false);
    } catch (error) {
      setPending(false);
      if (isLogin && isApiError(error, 'EMAIL_VERIFICATION_REQUIRED')) {
        setVerifying(true);
        return;
      }
      setErrors({
        form:
          isLogin && isApiError(error) && error.status === 401
            ? t('auth.errors.invalidCredentials')
            : isApiError(error) && error.status === 429
              ? t('auth.errors.tooMany')
              : isApiError(error) && error.status === 400
                ? t('auth.errors.invalidInput')
                : t(errorMessageKey(error)),
      });
    }
  }

  if (verifying)
    return (
      <AuthPanel mode={mode}>
        <RegistrationCodeStep email={email.trim()} password={password} onSwitch={onSwitch} />
      </AuthPanel>
    );

  return (
    <AuthPanel mode={mode}>
      <AuthHeading
        title={t(isLogin ? 'auth.loginTitle' : 'auth.registerTitle')}
        accent={t(isLogin ? 'auth.loginAccent' : 'auth.registerAccent')}
      />
      {googleOAuthEnabled() && !demoLogin && (
        <GoogleSignIn
          disabled={pending || status === 'loading'}
          onClick={async () => {
            setPending(true);
            try {
              await beginGoogleOAuth('login', next);
            } catch {
              setErrors({ form: t('auth.googleFailed') });
              setPending(false);
            }
          }}
        />
      )}
      <form
        noValidate
        onSubmit={submit}
        className={cn('grid gap-3', (!googleOAuthEnabled() || demoLogin) && 'mt-6')}
      >
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        {!isLogin && (
          <AuthField
            icon={UserRound}
            label={t('auth.fullName')}
            error={errors.fullName}
            autoComplete="name"
            maxLength={150}
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
        )}
        <AuthField
          icon={Mail}
          label={t('auth.email')}
          error={errors.email}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => onEmailChange(event.target.value)}
        />
        <PasswordField
          error={errors.password}
          hint={isLogin ? undefined : t('auth.passwordHint')}
          autoComplete={isLogin ? 'current-password' : 'new-password'}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {isLogin && (
          <TextAction
            onClick={() => onSwitch('forgot')}
            className="min-h-9 justify-self-end px-2 text-sm"
          >
            {t('auth.forgotLink')}
          </TextAction>
        )}
        <Button
          type="submit"
          size="lg"
          disabled={status === 'loading'}
          loading={pending}
          className="mt-2 min-h-14 w-full rounded-full text-base"
        >
          {t(isLogin ? 'auth.submitLogin' : 'auth.submitRegister')}
        </Button>
      </form>
      {!isLogin && (
        <p className="mt-3 text-center text-sm text-muted-foreground">{t('auth.free')}</p>
      )}
      {__WOLFARI_DEMO__ && isLogin && config.dataMode === 'mock' && demoLogin && (
        <p className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl bg-sun-soft px-4 py-2.5 text-center text-sm text-sun-soft-foreground">
          {t('auth.demoHint', demoLogin)}
          <button
            type="button"
            onClick={() => {
              onEmailChange(demoLogin.email);
              setPassword(demoLogin.password);
              setErrors({});
            }}
            className="inline-flex min-h-9 items-center font-bold underline underline-offset-4"
          >
            {t('auth.demoFill')}
          </button>
        </p>
      )}
      <p className="mt-5 text-center text-muted-foreground">
        {t(isLogin ? 'auth.noAccount' : 'auth.haveAccount')}{' '}
        <TextAction onClick={() => onSwitch(isLogin ? 'register' : 'login')}>
          {t(isLogin ? 'nav.register' : 'nav.login')}
        </TextAction>
      </p>
      <AppTeaser />
    </AuthPanel>
  );
}

function GoogleSignIn({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="mt-6 flex min-h-14 w-full items-center justify-center gap-3 rounded-full border-2 border-border bg-surface px-5 font-bold text-ink transition-colors hover:border-primary/40 hover:bg-cream"
      >
        <GoogleMark className="size-5" />
        {t('auth.google')}
      </button>
      <p className="my-5 flex items-center gap-4 text-sm text-muted-foreground">
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
        {t('auth.or')}
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
      </p>
    </>
  );
}

/** Google's "G". */
function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.1H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"
      />
    </svg>
  );
}

const SHOWCASE: Record<AuthMode, { image: ImageName; place: 'hoian' | 'halong' }> = {
  register: { image: 'hoian', place: 'hoian' },
  login: { image: 'halong', place: 'halong' },
  forgot: { image: 'halong', place: 'halong' },
  reset: { image: 'halong', place: 'halong' },
  verify: { image: 'hoian', place: 'hoian' },
};

/** Left half on larger screens: a destination photo in an organic frame with floating feature tiles. */
function Showcase({ mode }: { mode: AuthMode }) {
  const { t } = useTranslation();
  const { image, place } = SHOWCASE[mode];
  return (
    <div
      aria-hidden="true"
      className="hidden flex-col items-center justify-center gap-9 bg-cream px-10 py-12 md:flex"
    >
      <span className="inline-flex items-center gap-2.5 rounded-full border border-border bg-surface py-1.5 pr-5 pl-1.5 font-semibold text-ink shadow-card">
        <span className="inline-flex size-8 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
          <Route className="size-4" />
        </span>
        {t('auth.planIt')}
      </span>
      <div className="relative">
        <div
          className="aspect-[0.88] w-[17rem] overflow-hidden shadow-pop"
          style={{ borderRadius: '58% 42% 52% 48% / 50% 46% 54% 50%' }}
        >
          <Photo name={image} sizes="272px" eager className="size-full" />
        </div>
        <FloatingTile icon={Route} className="top-10 -left-9 -rotate-6" />
        <FloatingTile icon={Plane} className="-top-3 right-2 rotate-6" />
        <FloatingTile icon={Wallet} className="-right-8 bottom-10 rotate-3" />
      </div>
      <p className="flex items-center gap-3">
        <VietnamFlag className="size-9 rounded-full shadow-card ring-2 ring-surface" />
        <span className="text-xl font-extrabold text-ink">
          {t(`landing.destinations.items.${place}.name`)}
        </span>
        <span className="text-muted-foreground">{t('auth.country')}</span>
      </p>
    </div>
  );
}

function FloatingTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span
      className={cn(
        'absolute inline-flex size-16 items-center justify-center rounded-2xl bg-surface text-primary shadow-pop',
        className,
      )}
    >
      <Icon className="size-7" />
    </span>
  );
}

function AppTeaser() {
  const { t } = useTranslation();
  return (
    <div className="mt-5 flex items-center gap-4 rounded-3xl bg-primary-soft px-5 py-4">
      <WolfMark className="size-12 shrink-0 rounded-2xl" />
      <div className="min-w-0">
        <p className="font-extrabold text-ink">{t('auth.appTitle')}</p>
        <p className="font-serif text-lg leading-snug text-primary italic">{t('auth.appAccent')}</p>
      </div>
      <span className="ml-auto hidden shrink-0 gap-1.5 sm:flex">
        {['iOS', 'Android'].map((platform) => (
          <span
            key={platform}
            className="rounded-full bg-surface px-2.5 py-1 text-xs font-bold text-ink"
          >
            {platform}
          </span>
        ))}
      </span>
    </div>
  );
}

function VietnamFlag({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 30 30" className={className} aria-hidden="true">
      <circle cx="15" cy="15" r="15" fill="#da251d" />
      <path
        d="M15 7.5 16.91 13.37 23.08 13.37 18.09 17 20 22.88 15 19.25 10 22.88 11.91 17 6.92 13.37 13.09 13.37Z"
        fill="#ffcd00"
      />
    </svg>
  );
}
