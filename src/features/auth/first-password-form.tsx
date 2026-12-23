import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { FormAlert, PasswordField } from './auth-fields';
import { authPath } from './auth-links';
import { securityPath, type ReauthProof } from './google-oauth';
import { useSession } from './session';

/** The login and the proof must still belong to the account that started the redirect. */
export function FirstPasswordForm({ userId, proof }: { userId: string; proof: ReauthProof }) {
  const { t } = useTranslation();
  const { auth } = useRepositories();
  const { profile, setProfile, logout } = useSession();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const active = profile?.id === userId;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!active || !profile || pending) return;
    if ([...password].length < 8) return setError(t('auth.reset.passwordHint'));
    if (password !== confirm) return setError(t('settings.security.mismatch'));
    if (!(Date.parse(proof.expires_at) > Date.now())) {
      toast({ title: t('settings.security.verifyAgain'), tone: 'warning' });
      await navigate(securityPath, { replace: true });
      return;
    }
    setPending(true);
    setError('');
    try {
      await auth.setFirstPassword(proof, password);
    } catch (failure) {
      if (
        isApiError(failure) &&
        failure.status === 409 &&
        (failure.details as { reason?: string } | null)?.reason === 'PASSWORD_ALREADY_SET'
      ) {
        setProfile({ ...profile, has_password: true });
        toast({ title: t('settings.security.alreadySet'), tone: 'warning' });
      } else if (isApiError(failure) && failure.status === 401) {
        toast({ title: t('settings.security.verifyAgain'), tone: 'warning' });
      } else {
        setError(
          t(
            isApiError(failure) && failure.status === 429
              ? 'auth.errors.tooMany'
              : errorMessageKey(failure),
          ),
        );
        setPending(false);
        return;
      }
      await navigate(securityPath, { replace: true });
      return;
    }
    // Identity already revoked every login, even when cleanup of the local cookie fails.
    await logout().catch(() => undefined);
    toast({ title: t('settings.security.created'), tone: 'success' });
    await navigate(authPath('login', securityPath), { replace: true });
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-cream p-4">
      <section className="grid w-full max-w-md gap-5 rounded-[26px] border border-border bg-surface p-6 shadow-card">
        <h1 className="text-2xl font-extrabold text-ink">{t('settings.security.firstPassword')}</h1>
        {active ? (
          <form className="grid gap-4" onSubmit={submit} noValidate>
            <p className="wrap-anywhere text-muted-foreground">
              {t('settings.security.firstPrompt', { email: profile.email })}
            </p>
            {error && <FormAlert>{error}</FormAlert>}
            <PasswordField
              label={t('settings.security.new')}
              hint={t('auth.reset.passwordHint')}
              autoComplete="new-password"
              required
              disabled={pending}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <PasswordField
              label={t('settings.security.confirm')}
              autoComplete="new-password"
              required
              disabled={pending}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
            <Button type="submit" loading={pending}>
              {t('settings.security.firstPassword')}
            </Button>
          </form>
        ) : (
          <FormAlert>{t('settings.security.verifyAgain')}</FormAlert>
        )}
        {!pending && (
          <Link className="text-center font-semibold text-primary" to={securityPath} replace>
            {t('common.cancel')}
          </Link>
        )}
      </section>
    </main>
  );
}
