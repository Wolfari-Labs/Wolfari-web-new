import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  Camera,
  KeyRound,
  Laptop,
  Lock,
  MailWarning,
  Trash2,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { ErrorState, errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { authPath } from '@/features/auth/auth-links';
import { useSession } from '@/features/auth/session';
import { isApiError, session as tokens } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import type { NotificationGroup, NotificationPreference } from '../account-repository';
import { MyAvatar } from '../components/profile-avatar';
import { accountKeys, usePreferences, useSavePreferences, useSessions } from '../queries';

type Tab = 'profile' | 'notifications' | 'security';
const TABS: { id: Tab; icon: LucideIcon }[] = [
  { id: 'profile', icon: UserRound },
  { id: 'notifications', icon: Bell },
  { id: 'security', icon: Lock },
];
const GROUPS: NotificationGroup[] = [
  'INVITATION',
  'PLAN',
  'PACKING',
  'CONTRIBUTION',
  'CLOSURE',
  'PRICE',
];
const MAX_AVATAR = 10 * 1024 * 1024;

const card = 'rounded-[24px] border border-border bg-surface p-6';
const heading = 'text-lg font-extrabold text-ink';

function useProfileWrite() {
  const { account } = useRepositories();
  const { profile, setProfile } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: { fullName?: string; avatar?: File | null }) => {
      if (!profile) throw new Error('Not signed in');
      return change.avatar !== undefined
        ? account.setAvatar(profile, change.avatar)
        : account.updateProfile(profile, { fullName: change.fullName });
    },
    onSuccess: (next) => {
      setProfile(next);
      void queryClient.invalidateQueries({ queryKey: accountKeys.all });
    },
  });
}

function ProfileTab() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const write = useProfileWrite();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim())
      return setError(t('validation.required', { field: t('settings.profile.name') }));
    setError(null);
    write.mutate(
      { fullName: name },
      {
        onSuccess: () => toast({ title: t('settings.profile.saved'), tone: 'success' }),
        onError: (failure) =>
          setError(
            t(
              isApiError(failure, 'VERSION_CONFLICT')
                ? 'settings.conflict'
                : errorMessageKey(failure),
            ),
          ),
      },
    );
  }

  return (
    <section className={card} aria-labelledby="settings-profile">
      <h2 id="settings-profile" className={heading}>
        {t('settings.profile.title')}
      </h2>
      <form onSubmit={submit} className="mt-5 grid max-w-lg gap-4" noValidate>
        <Field label={t('settings.profile.name')} error={error ?? undefined}>
          {(control) => (
            <Input
              {...control}
              value={name}
              maxLength={150}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('settings.profile.email')} hint={t('settings.profile.emailHint')}>
          {(control) => <Input {...control} value={profile?.email ?? ''} readOnly disabled />}
        </Field>
        <Button
          type="submit"
          className="justify-self-start"
          loading={write.isPending}
          disabled={name.trim() === profile?.full_name}
        >
          {t('common.save')}
        </Button>
      </form>
    </section>
  );
}

function Toggle({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-40',
        checked ? 'bg-primary' : 'bg-surface-sunken',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform',
          checked && 'translate-x-4',
        )}
      />
    </button>
  );
}

function NotificationsTab() {
  const { t } = useTranslation();
  const saved = usePreferences();
  const save = useSavePreferences();
  const [draft, setDraft] = useState<NotificationPreference | null>(null);
  if (saved.isPending) return <Skeleton className="h-80 rounded-[24px]" />;
  if (saved.isError) return <ErrorState error={saved.error} onRetry={() => void saved.refetch()} />;
  const current = draft ?? saved.data;
  const changed = JSON.stringify(current) !== JSON.stringify(saved.data);
  const channel = (group: NotificationGroup, key: 'push' | 'email') =>
    current.group_overrides[group]?.[key] ?? true;
  const setChannel = (group: NotificationGroup, key: 'push' | 'email', value: boolean) =>
    setDraft({
      ...current,
      group_overrides: {
        ...current.group_overrides,
        [group]: { ...current.group_overrides[group], [key]: value },
      },
    });

  return (
    <section className={card} aria-labelledby="settings-notifications">
      <h2 id="settings-notifications" className={heading}>
        {t('settings.notifications.title')}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('settings.notifications.hint')}</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {(['email', 'push'] as const).map((key) => (
          <div key={key} className="flex items-center gap-3 rounded-2xl bg-surface-muted p-4">
            <span className="flex-1">
              <span className="block text-sm font-bold text-ink">
                {t(`settings.notifications.${key}`)}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t(`settings.notifications.${key}Hint`)}
              </span>
            </span>
            <Toggle
              checked={current[`${key}_enabled`]}
              label={t(`settings.notifications.${key}`)}
              onChange={(value) => setDraft({ ...current, [`${key}_enabled`]: value })}
            />
          </div>
        ))}
      </div>
      <table className="mt-6 w-full text-sm">
        <caption className="sr-only">{t('settings.notifications.byTopic')}</caption>
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="pb-2 font-semibold">
              {t('settings.notifications.byTopic')}
            </th>
            <th scope="col" className="w-20 pb-2 text-center font-semibold">
              {t('settings.notifications.email')}
            </th>
            <th scope="col" className="w-20 pb-2 text-center font-semibold">
              {t('settings.notifications.push')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-t border-border">
          {GROUPS.map((group) => (
            <tr key={group}>
              <th scope="row" className="py-3 text-left font-medium text-ink">
                {t(`settings.notifications.groups.${group}`)}
              </th>
              {(['email', 'push'] as const).map((key) => (
                <td key={key} className="py-3 text-center">
                  <span className="inline-flex">
                    <Toggle
                      checked={current[`${key}_enabled`] && channel(group, key)}
                      disabled={!current[`${key}_enabled`]}
                      label={`${t(`settings.notifications.groups.${group}`)} · ${t(`settings.notifications.${key}`)}`}
                      onChange={(value) => setChannel(group, key, value)}
                    />
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {changed && (
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDraft(null)}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() =>
              save.mutate(current, {
                onSuccess: () => {
                  setDraft(null);
                  toast({ title: t('settings.notifications.saved'), tone: 'success' });
                },
                onError: (failure) =>
                  toast({
                    title: t(
                      isApiError(failure, 'VERSION_CONFLICT')
                        ? 'settings.conflict'
                        : errorMessageKey(failure),
                    ),
                    tone: 'error',
                  }),
              })
            }
          >
            {t('common.save')}
          </Button>
        </div>
      )}
    </section>
  );
}

function SecurityTab() {
  const { t, i18n } = useTranslation();
  const { account } = useRepositories();
  const { logout } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sessions = useSessions();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const thisSession = tokens.get()?.sessionId ?? null;
  const signOutEverywhere = () =>
    void logout().then(() =>
      navigate(authPath('login', '/app/settings?tab=security'), { replace: true }),
    );

  const change = useMutation({
    mutationFn: () => account.changePassword(current, next),
    onSuccess: () => {
      toast({ title: t('settings.security.changed'), tone: 'success' });
      signOutEverywhere();
    },
    onError: (failure) =>
      setError(
        t(
          isApiError(failure, 'UNAUTHENTICATED')
            ? 'settings.security.wrongPassword'
            : errorMessageKey(failure),
        ),
      ),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => account.revokeSession(id),
    onSuccess: (_, id) => {
      if (id === thisSession) return signOutEverywhere();
      toast({ title: t('settings.security.revoked') });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: accountKeys.sessions }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!current)
      return setError(t('validation.required', { field: t('settings.security.current') }));
    if (next.length < 8)
      return setError(t('validation.minLength', { field: t('settings.security.new'), count: 8 }));
    if (next !== confirm) return setError(t('settings.security.mismatch'));
    setError(null);
    change.mutate();
  }

  const when = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'vi-VN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="grid gap-5">
      <section className={card} aria-labelledby="settings-password">
        <h2 id="settings-password" className={cn(heading, 'flex items-center gap-2')}>
          <KeyRound className="size-5 text-primary" aria-hidden="true" />
          {t('settings.security.password')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('settings.security.passwordHint')}</p>
        <form onSubmit={submit} className="mt-5 grid max-w-lg gap-4" noValidate>
          <Field label={t('settings.security.current')}>
            {(control) => (
              <Input
                {...control}
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('settings.security.new')} hint={t('settings.security.newHint')}>
            {(control) => (
              <Input
                {...control}
                type="password"
                autoComplete="new-password"
                maxLength={128}
                value={next}
                onChange={(event) => setNext(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('settings.security.confirm')}>
            {(control) => (
              <Input
                {...control}
                type="password"
                autoComplete="new-password"
                maxLength={128}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            )}
          </Field>
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" className="justify-self-start" loading={change.isPending}>
            {t('settings.security.change')}
          </Button>
        </form>
      </section>

      <section className={card} aria-labelledby="settings-sessions">
        <h2 id="settings-sessions" className={cn(heading, 'flex items-center gap-2')}>
          <Laptop className="size-5 text-primary" aria-hidden="true" />
          {t('settings.security.sessions')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('settings.security.sessionsHint')}</p>
        {sessions.isPending ? (
          <Skeleton className="mt-4 h-28 rounded-2xl" />
        ) : sessions.isError ? (
          <ErrorState
            className="mt-4"
            error={sessions.error}
            onRetry={() => void sessions.refetch()}
          />
        ) : (
          <ul className="mt-4 divide-y divide-border rounded-2xl border border-border">
            {sessions.data.map((item, index) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Laptop className="size-5 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">
                    {t('settings.security.sessionName', { number: index + 1 })}
                    {item.id === thisSession && (
                      <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-bold text-success">
                        {t('settings.security.thisDevice')}
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t('settings.security.sessionDates', {
                      since: when.format(new Date(item.created_at)),
                      last: when.format(new Date(item.last_used_at ?? item.created_at)),
                    })}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(item.id)}
                >
                  {t('settings.security.revoke')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const write = useProfileWrite();
  const input = useRef<HTMLInputElement>(null);
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.some((item) => item.id === params.get('tab'))
    ? (params.get('tab') as Tab)
    : 'profile';

  function pick(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type))
      return toast({ title: t('settings.avatar.type'), tone: 'error' });
    if (file.size > MAX_AVATAR) return toast({ title: t('settings.avatar.size'), tone: 'error' });
    write.mutate(
      { avatar: file },
      {
        onSuccess: () => toast({ title: t('settings.avatar.saved'), tone: 'success' }),
        onError: (failure) => toast({ title: t(errorMessageKey(failure)), tone: 'error' }),
      },
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6 px-4 py-8 sm:px-6">
      <header className="flex items-center gap-3">
        <Link
          to="/app/profile"
          aria-label={t('settings.back')}
          className="grid size-11 place-items-center rounded-full border border-border bg-surface hover:bg-surface-muted"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
        <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
          {t('settings.title')}
        </h1>
      </header>

      <section className="flex flex-wrap items-center gap-6 rounded-[28px] bg-linear-to-br from-primary-soft to-surface p-7">
        <div className="relative">
          <MyAvatar size="lg" className="size-24 text-3xl" />
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={write.isPending}
            aria-label={t('settings.avatar.change')}
            title={t('settings.avatar.change')}
            className="absolute -right-1 -bottom-1 grid size-9 place-items-center rounded-full bg-primary text-primary-foreground ring-4 ring-surface hover:bg-primary-hover"
          >
            <Camera className="size-4" aria-hidden="true" />
          </button>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png"
            className="sr-only"
            tabIndex={-1}
            aria-label={t('settings.avatar.change')}
            onChange={(event) => {
              pick(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-3xl font-extrabold tracking-[-0.03em] text-ink">
            {profile?.full_name}
          </p>
          <p className="truncate text-muted-foreground">{profile?.email}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {profile?.email_verified_at ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-sm font-semibold text-success">
                <BadgeCheck className="size-4" aria-hidden="true" />
                {t('profile.verified')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-sm font-semibold text-warning">
                <MailWarning className="size-4" aria-hidden="true" />
                {t('profile.unverified')}
              </span>
            )}
            {profile?.avatar && (
              <button
                type="button"
                disabled={write.isPending}
                onClick={() =>
                  write.mutate(
                    { avatar: null },
                    { onSuccess: () => toast({ title: t('settings.avatar.removed') }) },
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-sm font-semibold text-muted-foreground hover:text-danger"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {t('settings.avatar.remove')}
              </button>
            )}
          </div>
        </div>
      </section>

      <div
        role="tablist"
        aria-label={t('settings.title')}
        className="flex gap-1 self-start rounded-full border border-border bg-surface p-1"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() =>
              setParams(item.id === 'profile' ? {} : { tab: item.id }, { replace: true })
            }
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-foreground',
              tab === item.id &&
                'bg-primary-soft text-primary-soft-foreground hover:text-primary-soft-foreground',
            )}
          >
            <item.icon className="size-4" aria-hidden="true" />
            {t(`settings.tabs.${item.id}`)}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={t(`settings.tabs.${tab}`)}>
        {tab === 'profile' ? (
          <ProfileTab />
        ) : tab === 'notifications' ? (
          <NotificationsTab />
        ) : (
          <SecurityTab />
        )}
      </div>
    </div>
  );
}
