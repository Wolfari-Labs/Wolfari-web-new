import { lazy, Suspense, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  KeyRound,
  Languages,
  Laptop,
  LogOut,
  MailWarning,
  Palette,
  Smartphone,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import {
  BadgeCheck,
  Bell,
  Camera,
  Lock,
  Mail,
  Moon,
  Trash2,
  UserRound,
} from '@/components/brand/icons';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { ErrorState, errorMessageKey } from '@/components/ui/states';
import { retryAction, toast } from '@/components/ui/toaster';
import { sweepTheme, useTheme } from '@/components/layout/preferences';
import { authPath } from '@/features/auth/auth-links';
import { beginGoogleOAuth, googleOAuthEnabled, securityPath } from '@/features/auth/google-oauth';
import { EmailVerificationDemo, EmailVerificationPanel } from '@/features/auth/email-verification';
import { useSession } from '@/features/auth/session';
import { LANGUAGES, setLanguage, type Language } from '@/i18n';
import { isApiError, session as tokens } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import type { NotificationGroup, NotificationPreference } from '../account-repository';
import { MyAvatar } from '../components/profile-avatar';
import { accountKeys, usePreferences, useSavePreferences, useSessions } from '../queries';

const BrowserPushPanel = __WOLFARI_DEMO__
  ? lazy(async () => ({
      default: (await import('../components/browser-push-panel')).BrowserPushPanel,
    }))
  : null;

type Tab = 'profile' | 'security' | 'notifications' | 'appearance';
const SECTIONS: { id: 'account' | 'app'; tabs: { id: Tab; icon: LucideIcon }[] }[] = [
  {
    id: 'account',
    tabs: [
      { id: 'profile', icon: UserRound },
      { id: 'security', icon: Lock },
    ],
  },
  {
    id: 'app',
    tabs: [
      { id: 'notifications', icon: Bell },
      { id: 'appearance', icon: Palette },
    ],
  },
];
const TABS = SECTIONS.flatMap((section) => section.tabs);
const GROUPS: NotificationGroup[] = [
  'INVITATION',
  'PLAN',
  'PACKING',
  'CONTRIBUTION',
  'CLOSURE',
  'PRICE',
];
const MAX_AVATAR = 10 * 1024 * 1024;

/** A settings card with an icon header, in the style of a grouped preferences panel. */
function Panel({
  id,
  icon: Icon,
  title,
  hint,
  children,
  footer,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  hint?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="overflow-hidden rounded-[24px] border border-border bg-surface"
    >
      <header className="flex items-start gap-3 border-b border-border bg-surface-muted/60 px-5 py-4 sm:px-6">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-surface text-ink">
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id={id} className="text-base font-bold text-ink">
            {title}
          </h2>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
      </header>
      {children}
      {footer && (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6">
          {footer}
        </footer>
      )}
    </section>
  );
}

/** One line of a panel: what it is on the left, the control on the right. */
function Row({
  icon: Icon,
  label,
  hint,
  children,
}: {
  icon?: LucideIcon;
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 sm:px-6">
      {Icon && <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{label}</p>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** Pill options for a short choice, applied as soon as one is picked. */
function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: LucideIcon }[];
  onChange: (value: T, button: HTMLElement) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={(event) => onChange(option.value, event.currentTarget)}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors',
              checked
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-surface text-muted-foreground hover:text-foreground',
            )}
          >
            {option.icon && <option.icon className="size-4" aria-hidden="true" />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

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
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(profile?.full_name ?? '');
  const [error, setError] = useState<string | null>(null);

  function pick(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type))
      return toast({ title: t('settings.avatar.type'), tone: 'error' });
    if (file.size > MAX_AVATAR) return toast({ title: t('settings.avatar.size'), tone: 'error' });
    write.mutate(
      { avatar: file },
      {
        onSuccess: () => toast({ title: t('settings.avatar.saved'), tone: 'success' }),
        onError: (failure) =>
          toast({
            title: t(errorMessageKey(failure)),
            tone: 'error',
            action: retryAction(() => pick(file)),
          }),
      },
    );
  }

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
    <div className="grid gap-5">
      <EmailVerificationPanel />
      <form onSubmit={submit} noValidate>
        <Panel
          id="settings-profile"
          icon={UserRound}
          title={t('settings.profile.title')}
          hint={t('settings.profile.hint')}
          footer={
            <>
              <p className="text-sm text-muted-foreground">{t('settings.avatar.instant')}</p>
              <Button
                type="submit"
                loading={write.isPending}
                disabled={name.trim() === profile?.full_name}
              >
                {t('common.save')}
              </Button>
            </>
          }
        >
          <div className="grid gap-6 p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-5">
              <div className="relative">
                <MyAvatar size="lg" className="size-24 text-3xl ring-4 ring-primary-soft" />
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
                <p className="truncate text-xl font-extrabold tracking-[-0.02em] text-ink">
                  {profile?.full_name}
                </p>
                <p className="truncate text-sm text-muted-foreground">{profile?.email}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t('settings.avatar.hint')}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {profile?.email_verified_at ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-bold text-success">
                      <BadgeCheck className="size-3.5" aria-hidden="true" />
                      {t('profile.verified')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-bold text-warning">
                      <MailWarning className="size-3.5" aria-hidden="true" />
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
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold text-muted-foreground hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      {t('settings.avatar.remove')}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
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
              <Field
                label={
                  <span className="inline-flex items-center gap-2">
                    {t('settings.profile.email')}
                    <span className="rounded-full border border-border px-2 py-px text-[11px] font-medium text-muted-foreground">
                      {t('settings.profile.readOnly')}
                    </span>
                  </span>
                }
                hint={t('settings.profile.emailHint')}
              >
                {(control) => (
                  <Input
                    {...control}
                    value={profile?.email ?? ''}
                    readOnly
                    disabled
                    className="bg-surface-muted"
                  />
                )}
              </Field>
            </div>
          </div>
        </Panel>
      </form>
      <EmailVerificationDemo />
    </div>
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
        'relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40',
        checked ? 'bg-ink' : 'bg-surface-sunken',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition-transform duration-200 ease-[cubic-bezier(0.4,1.5,0.5,1)]',
          checked && 'translate-x-5',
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
  if (saved.isPending) return <Skeleton className="h-96 rounded-[24px]" />;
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
  const channels = [
    { key: 'email', icon: Mail },
    { key: 'push', icon: Smartphone },
  ] as const;

  return (
    <div className="grid gap-5">
      <Panel
        id="settings-notifications"
        icon={Bell}
        title={t('settings.notifications.title')}
        hint={t('settings.notifications.hint')}
      >
        <div className="divide-y divide-border">
          {channels.map(({ key, icon }) => (
            <Row
              key={key}
              icon={icon}
              label={t(`settings.notifications.${key}`)}
              hint={t(`settings.notifications.${key}Hint`)}
            >
              <Toggle
                checked={current[`${key}_enabled`]}
                label={t(`settings.notifications.${key}`)}
                onChange={(value) => setDraft({ ...current, [`${key}_enabled`]: value })}
              />
            </Row>
          ))}
        </div>
      </Panel>

      {BrowserPushPanel && (
        <Suspense>
          <BrowserPushPanel pushEnabled={saved.data.push_enabled} />
        </Suspense>
      )}

      <Panel
        id="settings-topics"
        icon={Check}
        title={t('settings.notifications.byTopic')}
        hint={t('settings.notifications.byTopicHint')}
        footer={
          changed ? (
            <>
              <p className="text-sm font-semibold text-warning">
                {t('settings.notifications.unsaved')}
              </p>
              <div className="flex gap-2">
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
            </>
          ) : undefined
        }
      >
        <div
          className="hidden justify-end gap-3 border-b border-border px-5 py-2 text-xs font-semibold text-muted-foreground sm:flex sm:px-6"
          aria-hidden="true"
        >
          {channels.map(({ key }) => (
            <span key={key} className="w-12 text-center">
              {t(`settings.notifications.${key}`)}
            </span>
          ))}
        </div>
        <div className="divide-y divide-border">
          {GROUPS.map((group) => (
            <Row
              key={group}
              label={t(`settings.notifications.groups.${group}`)}
              hint={t(`settings.notifications.groupHints.${group}`)}
            >
              <div className="flex gap-3">
                {channels.map(({ key }) => (
                  <span key={key} className="grid justify-items-center gap-1">
                    <Toggle
                      checked={current[`${key}_enabled`] && channel(group, key)}
                      disabled={!current[`${key}_enabled`]}
                      label={`${t(`settings.notifications.groups.${group}`)} · ${t(`settings.notifications.${key}`)}`}
                      onChange={(value) => setChannel(group, key, value)}
                    />
                    <span
                      aria-hidden="true"
                      className="text-xs font-semibold text-muted-foreground sm:hidden"
                    >
                      {key === 'push' ? 'Push' : t('settings.notifications.email')}
                    </span>
                  </span>
                ))}
              </div>
            </Row>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function AppearanceTab() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  return (
    <Panel
      id="settings-appearance"
      icon={Palette}
      title={t('settings.appearance.title')}
      hint={t('settings.appearance.hint')}
    >
      <div className="divide-y divide-border">
        <Row icon={theme === 'dark' ? Moon : Sun} label={t('settings.appearance.theme')}>
          <Choice
            label={t('settings.appearance.theme')}
            value={theme}
            onChange={(next, button) => next !== theme && sweepTheme(next, button)}
            options={[
              { value: 'light', label: t('settings.appearance.light'), icon: Sun },
              { value: 'dark', label: t('settings.appearance.dark'), icon: Moon },
            ]}
          />
        </Row>
        <Row icon={Languages} label={t('language.label')}>
          <Choice
            label={t('language.label')}
            value={(i18n.language === 'en' ? 'en' : 'vi') as Language}
            onChange={setLanguage}
            options={LANGUAGES.map((language) => ({
              value: language,
              label: t(`language.${language}`),
            }))}
          />
        </Row>
      </div>
    </Panel>
  );
}

function FirstPasswordOptions() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const [pending, setPending] = useState(false);
  const google = googleOAuthEnabled() && profile?.google_linked;

  async function verify() {
    if (!google || !profile || pending) return;
    setPending(true);
    try {
      await beginGoogleOAuth('first-password', securityPath, profile.id);
    } catch {
      setPending(false);
      toast({ title: t('auth.googleFailed'), tone: 'error' });
    }
  }

  return (
    <Panel
      id="settings-password"
      icon={KeyRound}
      title={t('settings.security.firstPassword')}
      hint={t('settings.security.firstHint')}
    >
      <div className="flex flex-wrap gap-3 p-5 sm:p-6">
        {google && (
          <Button loading={pending} onClick={() => void verify()}>
            {t('settings.security.verifyGoogle')}
          </Button>
        )}
        <Button asChild variant={google ? 'outline' : 'primary'}>
          <Link to={authPath('forgot', securityPath)}>{t('settings.security.verifyEmail')}</Link>
        </Button>
      </div>
    </Panel>
  );
}

function SecurityTab() {
  const { t, i18n } = useTranslation();
  const { account } = useRepositories();
  const { profile, logout, setProfile } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const sessions = useSessions();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const thisSession = tokens.get()?.sessionId ?? null;
  const signOutEverywhere = () =>
    void logout()
      .catch(() => undefined)
      .then(() => navigate(authPath('login', securityPath), { replace: true }));

  const change = useMutation({
    mutationFn: () => account.changePassword(current, next),
    onSuccess: () => {
      toast({ title: t('settings.security.changed'), tone: 'success' });
      signOutEverywhere();
    },
    onError: (failure) => {
      if (
        profile &&
        isApiError(failure) &&
        failure.status === 401 &&
        (failure.details as { reason?: string } | null)?.reason === 'PASSWORD_NOT_SET'
      ) {
        setCurrent('');
        setNext('');
        setConfirm('');
        setProfile({ ...profile, has_password: false });
        return;
      }
      setError(
        t(
          isApiError(failure) && failure.status === 401
            ? 'settings.security.wrongPassword'
            : errorMessageKey(failure),
        ),
      );
    },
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
    if ([...next].length < 8)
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
      {profile?.has_password === false ? (
        <FirstPasswordOptions />
      ) : (
        <form onSubmit={submit} noValidate>
          <Panel
            id="settings-password"
            icon={KeyRound}
            title={t('settings.security.password')}
            hint={t('settings.security.passwordHint')}
            footer={
              <Button type="submit" className="ml-auto" loading={change.isPending}>
                {t('settings.security.change')}
              </Button>
            }
          >
            <div className="grid items-start gap-4 p-5 sm:grid-cols-2 sm:p-6">
              <Field label={t('settings.security.current')} className="sm:col-span-2 sm:max-w-sm">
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
                <p
                  role="alert"
                  className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger sm:col-span-2"
                >
                  {error}
                </p>
              )}
            </div>
          </Panel>
        </form>
      )}

      <Panel
        id="settings-sessions"
        icon={Laptop}
        title={t('settings.security.sessions')}
        hint={t('settings.security.sessionsHint')}
      >
        {sessions.isPending ? (
          <Skeleton className="m-5 h-28 rounded-2xl" />
        ) : sessions.isError ? (
          <ErrorState
            className="m-5"
            error={sessions.error}
            onRetry={() => void sessions.refetch()}
          />
        ) : (
          <ul className="divide-y divide-border">
            {sessions.data.map((item, index) => (
              <li key={item.id}>
                <Row
                  icon={Laptop}
                  label={
                    <>
                      {t('settings.security.sessionName', { number: index + 1 })}
                      {item.id === thisSession && (
                        <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-bold text-success">
                          {t('settings.security.thisDevice')}
                        </span>
                      )}
                    </>
                  }
                  hint={t('settings.security.sessionDates', {
                    since: when.format(new Date(item.created_at)),
                    last: when.format(new Date(item.last_used_at ?? item.created_at)),
                  })}
                >
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(item.id)}
                  >
                    {t('settings.security.revoke')}
                  </Button>
                </Row>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { profile, logout } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tab: Tab = TABS.some((item) => item.id === params.get('tab'))
    ? (params.get('tab') as Tab)
    : 'profile';
  const href = (id: Tab) => (id === 'profile' ? '/app/settings' : `/app/settings?tab=${id}`);
  const linkClass = (active: boolean) =>
    cn(
      'inline-flex h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground',
      active && 'bg-surface text-ink shadow-sm ring-1 ring-border hover:bg-surface lg:bg-surface',
    );

  return (
    <div className="mx-auto grid w-full max-w-[1680px] gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <header className="flex items-center gap-4 rounded-[24px] bg-surface-muted px-5 py-4">
        <Link
          to="/app/profile"
          aria-label={t('settings.back')}
          className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-surface hover:bg-surface-muted"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-ink">
            {t('settings.title')}
          </h1>
          <p className="text-sm text-muted-foreground">{t('settings.subtitle')}</p>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] xl:gap-8">
        <aside className="lg:sticky lg:top-24 lg:rounded-[24px] lg:border lg:border-border lg:bg-surface-muted/60 lg:p-3">
          <nav aria-label={t('settings.title')}>
            <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
              {SECTIONS.map((section) => (
                <li key={section.id} className="contents lg:block">
                  <p className="hidden px-3 pt-3 pb-1.5 text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase lg:block">
                    {t(`settings.groups.${section.id}`)}
                  </p>
                  <ul className="contents lg:grid lg:gap-0.5">
                    {section.tabs.map((item) => (
                      <li key={item.id} className="shrink-0">
                        <Link
                          to={href(item.id)}
                          replace
                          aria-current={tab === item.id ? 'page' : undefined}
                          className={cn(linkClass(tab === item.id), 'w-full')}
                        >
                          <item.icon className="size-[18px]" aria-hidden="true" />
                          {t(`settings.tabs.${item.id}`)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-3 hidden border-t border-border pt-3 lg:block">
            <div className="flex items-center gap-3 px-2">
              <MyAvatar size="md" />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">{profile?.full_name}</p>
                <p className="truncate text-xs text-muted-foreground">{profile?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/', { replace: true }))}
              className="mt-2 inline-flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-danger hover:bg-danger-soft"
            >
              <LogOut className="size-[18px]" aria-hidden="true" />
              {t('nav.logout')}
            </button>
          </div>
        </aside>

        <div className="min-w-0">
          {tab === 'profile' ? (
            <ProfileTab />
          ) : tab === 'notifications' ? (
            <NotificationsTab />
          ) : tab === 'appearance' ? (
            <AppearanceTab />
          ) : (
            <SecurityTab />
          )}
        </div>
      </div>
    </div>
  );
}
