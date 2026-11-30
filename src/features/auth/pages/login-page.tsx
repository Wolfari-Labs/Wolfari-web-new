import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { safeNext, useSession } from '../session';
import { AuthCard, EMAIL_PATTERN } from './auth-card';

export function LoginPage() {
  const { t } = useTranslation();
  const { login, status } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [pending, setPending] = useState(false);

  if (status === 'authenticated' && !pending) return <Navigate to={next} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: typeof errors = {};
    if (!EMAIL_PATTERN.test(email.trim())) found.email = t('validation.email');
    if (!password) found.password = t('validation.required', { field: t('auth.password') });
    setErrors(found);
    if (found.email || found.password) return;
    setPending(true);
    try {
      await login(email.trim(), password);
      navigate(next, { replace: true });
    } catch (error) {
      setPending(false);
      setErrors({
        form:
          isApiError(error) && error.status === 401
            ? t('auth.errors.invalidCredentials')
            : isApiError(error) && error.status === 429
              ? t('auth.errors.tooMany')
              : isApiError(error) && error.status === 400
                ? t('auth.errors.invalidInput')
                : t(errorMessageKey(error)),
      });
    }
  }

  return (
    <AuthCard
      title={t('auth.loginTitle')}
      subtitle={t('auth.loginSubtitle')}
      footer={
        <>
          {t('auth.noAccount')}{' '}
          <Link
            to="/register"
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('nav.register')}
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
        <Field label={t('auth.password')} error={errors.password}>
          {(control) => (
            <Input
              {...control}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" size="lg" loading={pending} className="mt-1 w-full">
          {t('auth.submitLogin')}
        </Button>
      </form>
    </AuthCard>
  );
}
