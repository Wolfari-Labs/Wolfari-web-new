import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MailCheck, ShieldCheck } from 'lucide-react';
import { Mail, TriangleAlert } from '@/components/brand/icons';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { CodeField, type CodeFault } from '@/components/ui/code-field';
import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { EMAIL_CODE } from '@/lib/code-entry';
import { config } from '@/lib/config';
import { AuthField, AuthHeading, FormAlert, PasswordField, TextAction } from './auth-fields';
import { EMAIL_PATTERN, type AuthMode } from './auth-links';
import { useSession } from './session';

/** The Gateway allows a few reset emails per hour; a pause between resends keeps clear of it. */
const RESEND_COOLDOWN_SECONDS = 60;

type Step = 'request' | 'code' | 'link' | 'invalid' | 'done';
type Errors = {
  email?: string;
  code?: CodeFault;
  password?: string;
  confirm?: string;
  form?: string;
};

/**
 * Forgot password (`?auth=forgot`): email → 6-digit code + new password → done.
 * Reset link (`/reset-password?token=…` → `?auth=reset`): new password → done, or a way to ask
 * for a new code when the link is missing, used or expired.
 */
export function PasswordResetContent({
  mode,
  token,
  email,
  onEmailChange,
  onSwitch,
}: {
  mode: Extract<AuthMode, 'forgot' | 'reset'>;
  token: string | null;
  email: string;
  onEmailChange: (value: string) => void;
  onSwitch: (mode: AuthMode) => void;
}) {
  const { t } = useTranslation();
  const { auth } = useRepositories();
  const { status, logout } = useSession();
  const [step, setStep] = useState<Step>(
    mode === 'forgot' ? 'request' : token ? 'link' : 'invalid',
  );
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const failure = (error: unknown) =>
    isApiError(error) && error.status === 429
      ? t('auth.errors.tooMany')
      : isApiError(error) && error.status === 400
        ? t('auth.errors.invalidInput')
        : t(errorMessageKey(error));

  async function sendCode(again: boolean) {
    setPending(true);
    try {
      await auth.requestPasswordReset(email.trim());
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setResent(again);
      setErrors({});
      // A new email makes the older code useless.
      setCode('');
      if (!again) setStep('code');
    } catch (error) {
      setErrors({ form: failure(error) });
    } finally {
      setPending(false);
    }
  }

  function request(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) return setErrors({ email: t('validation.email') });
    void sendCode(false);
  }

  async function reset(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {};
    if (step === 'code' && code.length < EMAIL_CODE.length)
      found.code = { text: t('auth.reset.errors.code'), at: code.length };
    if ([...password].length < 8)
      found.password = t('validation.minLength', { field: t('auth.password'), count: 8 });
    else if (confirm !== password) found.confirm = t('auth.reset.errors.mismatch');
    setErrors(found);
    if (Object.keys(found).length) return;
    setPending(true);
    try {
      await auth.resetPassword(
        step === 'link' && token
          ? { token, newPassword: password }
          : { email: email.trim(), code, newPassword: password },
      );
      // The reset revoked every session, including this browser's if it had one.
      if (status === 'authenticated') await logout().catch(() => undefined);
      setStep('done');
    } catch (error) {
      if (isApiError(error) && error.status === 400) {
        if (step === 'link') setStep('invalid');
        else setErrors({ code: { text: t('auth.reset.errors.badCode') } });
      } else setErrors({ form: failure(error) });
    } finally {
      setPending(false);
    }
  }

  const newPasswordFields = (
    <>
      <PasswordField
        label={t('auth.reset.newPassword')}
        error={errors.password}
        hint={t('auth.reset.passwordHint')}
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <PasswordField
        label={t('auth.reset.confirmPassword')}
        error={errors.confirm}
        autoComplete="new-password"
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
      />
    </>
  );

  const backToLogin = (
    <p className="mt-5 text-center text-muted-foreground">
      {t('auth.reset.remembered')}{' '}
      <TextAction onClick={() => onSwitch('login')}>{t('nav.login')}</TextAction>
    </p>
  );

  if (step === 'done')
    return (
      <>
        <AuthHeading title={t('auth.reset.doneTitle')} />
        <div className="mt-7 grid gap-5">
          <div className="flex items-start gap-3 rounded-2xl bg-primary-soft p-4 text-primary-soft-foreground">
            <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <p role="status">{t('auth.reset.doneBody')}</p>
          </div>
          <Button
            size="lg"
            className="min-h-14 rounded-full text-base"
            onClick={() => onSwitch('login')}
          >
            {t('auth.goToLogin')}
          </Button>
        </div>
      </>
    );

  if (step === 'invalid')
    return (
      <>
        <AuthHeading title={t('auth.reset.invalidTitle')} />
        <div className="mt-7 grid gap-5">
          <div className="flex items-start gap-3 rounded-2xl bg-danger-soft p-4 text-danger">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <p role="alert">{t('auth.reset.invalidBody')}</p>
          </div>
          <Button
            size="lg"
            className="min-h-14 rounded-full text-base"
            onClick={() => onSwitch('forgot')}
          >
            {t('auth.reset.requestNew')}
          </Button>
        </div>
        {backToLogin}
      </>
    );

  if (step === 'request')
    return (
      <>
        <AuthHeading title={t('auth.reset.requestTitle')} accent={t('auth.reset.requestAccent')} />
        <p className="mt-4 text-muted-foreground">{t('auth.reset.requestBody')}</p>
        <form noValidate onSubmit={request} className="mt-6 grid gap-3">
          {errors.form && <FormAlert>{errors.form}</FormAlert>}
          <AuthField
            icon={Mail}
            label={t('auth.email')}
            error={errors.email}
            type="email"
            autoComplete="email"
            disabled={pending}
            value={email}
            onChange={(event) => onEmailChange(event.target.value)}
          />
          <Button
            type="submit"
            size="lg"
            loading={pending}
            className="mt-2 min-h-14 w-full rounded-full text-base"
          >
            {t('auth.reset.send')}
          </Button>
        </form>
        {backToLogin}
      </>
    );

  return (
    <>
      <AuthHeading
        title={t(step === 'link' ? 'auth.reset.linkTitle' : 'auth.reset.codeTitle')}
        accent={t(step === 'link' ? 'auth.reset.linkAccent' : 'auth.reset.codeAccent')}
      />
      {step === 'code' && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl bg-primary-soft p-4 text-primary-soft-foreground">
          <MailCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <p role="status">
            {resent
              ? t('auth.reset.resent', { email: email.trim() })
              : t('auth.reset.sent', { email: email.trim() })}
          </p>
        </div>
      )}
      <form noValidate onSubmit={reset} className="mt-6 grid gap-3">
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        {step === 'code' && (
          <CodeField
            label={t('auth.reset.code')}
            kind={EMAIL_CODE}
            value={code}
            onChange={(next) => {
              setCode(next);
              setErrors((found) => ({ ...found, code: undefined }));
            }}
            fault={errors.code}
            ready
            className="mb-1"
          />
        )}
        {newPasswordFields}
        <Button
          type="submit"
          size="lg"
          loading={pending}
          className="mt-2 min-h-14 w-full rounded-full text-base"
        >
          {t('auth.reset.submit')}
        </Button>
      </form>
      {step === 'code' && (
        <>
          {__WOLFARI_DEMO__ && config.dataMode === 'mock' && auth.demo && (
            <p className="mt-3 rounded-2xl bg-sun-soft px-4 py-2.5 text-center text-sm text-sun-soft-foreground">
              {t('auth.reset.demoCode', { code: auth.demo.reset.code })}
            </p>
          )}
          <p className="mt-4 flex flex-wrap items-center justify-center gap-x-5 text-center">
            <TextAction disabled={pending || cooldown > 0} onClick={() => void sendCode(true)}>
              {cooldown > 0
                ? t('auth.reset.resendIn', { seconds: cooldown })
                : t('auth.reset.resend')}
            </TextAction>
            <TextAction
              disabled={pending}
              onClick={() => {
                setErrors({});
                setStep('request');
              }}
            >
              {t('auth.reset.changeEmail')}
            </TextAction>
          </p>
        </>
      )}
      {backToLogin}
    </>
  );
}
