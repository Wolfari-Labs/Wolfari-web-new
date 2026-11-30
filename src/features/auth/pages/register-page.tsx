import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { safeNext, useSession } from '../session';
import { AuthCard, EMAIL_PATTERN } from './auth-card';

type Errors = { fullName?: string; email?: string; password?: string; form?: string };

export function RegisterPage() {
  const { t } = useTranslation();
  const { register } = useSession();
  const [params] = useSearchParams();
  const next = params.get('next');
  const loginPath = next ? `/login?next=${encodeURIComponent(safeNext(next))}` : '/login';
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = {};
    if (!fullName.trim()) found.fullName = t('validation.required', { field: t('auth.fullName') });
    if (!EMAIL_PATTERN.test(email.trim())) found.email = t('validation.email');
    if (password.length < 8)
      found.password = t('validation.minLength', { field: t('auth.password'), count: 8 });
    setErrors(found);
    if (Object.keys(found).length) return;
    setPending(true);
    try {
      await register({ fullName: fullName.trim(), email: email.trim(), password });
      setDone(true);
    } catch (error) {
      setErrors({
        form:
          isApiError(error) && error.status === 429
            ? t('auth.errors.tooMany')
            : isApiError(error) && error.status === 400
              ? t('auth.errors.invalidInput')
              : t(errorMessageKey(error)),
      });
    } finally {
      setPending(false);
    }
  }

  if (done)
    return (
      <AuthCard title={t('auth.registeredTitle')}>
        <div className="grid gap-5">
          <div className="flex items-start gap-3 rounded-lg bg-primary-soft p-4 text-primary-soft-foreground">
            <MailCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <p role="status">{t('auth.registeredBody', { email: email.trim() })}</p>
          </div>
          <Button asChild size="lg">
            <Link to={loginPath}>{t('auth.goToLogin')}</Link>
          </Button>
        </div>
      </AuthCard>
    );

  return (
    <AuthCard
      title={t('auth.registerTitle')}
      subtitle={t('auth.registerSubtitle')}
      footer={
        <>
          {t('auth.haveAccount')}{' '}
          <Link
            to="/login"
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('nav.login')}
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={submit} className="grid gap-4">
        {errors.form && (
          <p
            role="alert"
            className="rounded-md bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger"
          >
            {errors.form}
          </p>
        )}
        <Field label={t('auth.fullName')} error={errors.fullName}>
          {(control) => (
            <Input
              {...control}
              autoComplete="name"
              maxLength={150}
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('auth.email')} error={errors.email}>
          {(control) => (
            <Input
              {...control}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('auth.password')} hint={t('auth.passwordHint')} error={errors.password}>
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="new-password"
              maxLength={128}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" size="lg" loading={pending} className="mt-1 w-full">
          {t('auth.submitRegister')}
        </Button>
      </form>
    </AuthCard>
  );
}
