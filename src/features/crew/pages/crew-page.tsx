import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  CircleCheck,
  CircleX,
  Crown,
  LogOut,
  ShieldCheck,
  UserMinus,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Clock3, Link2, Mail, PencilLine, Search, Users, Wallet } from '@/components/brand/icons';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { retryAction, toast } from '@/components/ui/toaster';
import { useSession } from '@/features/auth/session';
import { useFund } from '@/features/fund/queries';
import { useTrip, useTripMembers } from '@/features/trips/queries';
import type { Membership, Trip } from '@/features/trips/trips-repository';
import { formatShortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { DepartureDialog, InviteDialog } from '../components/crew-dialogs';
import { RoleGuide, type CrewRole } from '../components/role-guide';
import { crewError, invitationTarget, isPending, matchesName } from '../crew-model';
import type { EditPolicy, Invitation } from '../crew-repository';
import { useCrewWrite, useInvitations, usePolicy } from '../queries';

type Tab = 'all' | 'members' | 'pending';

function Badge({
  icon: Icon,
  tone,
  children,
}: {
  icon?: LucideIcon;
  tone: string;
  children: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-bold whitespace-nowrap',
        tone,
      )}
    >
      {Icon && <Icon className="size-3" aria-hidden="true" />}
      {children}
    </span>
  );
}

const iconButton =
  'grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-danger-soft hover:text-danger';

function MemberRow({
  trip,
  member,
  me,
  holderId,
  editors,
  isOwner,
}: {
  trip: Trip;
  member: Membership;
  me: string;
  holderId: string | null;
  editors: Set<string> | null;
  isOwner: boolean;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const self = member.user_id === me;
  const name = member.display_name ?? `${t('fund.member')} ${member.user_id.slice(0, 4)}`;
  const depart = useCrewWrite(
    trip.id,
    (repo, _revision, { revision, reason }: { revision: number; reason: string }) =>
      self
        ? repo.leave(trip.id, revision, reason)
        : repo.remove(trip.id, member.id, revision, reason),
    { leavesTrip: self },
  );
  const canRemove = !trip.archived_at && isOwner && !self && member.role !== 'OWNER';
  const canLeave = !trip.archived_at && self && member.role !== 'OWNER';

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[18px] border border-border bg-surface px-4 py-3.5">
      <span aria-hidden="true">
        <Avatar name={name} size="md" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[15px] font-bold text-ink">{name}</span>
          {self && <Badge tone="bg-info-soft text-info">{t('crew.badges.you')}</Badge>}
          {member.role === 'OWNER' && (
            <Badge icon={Crown} tone="bg-sun-soft text-sun-soft-foreground">
              {t('crew.badges.owner')}
            </Badge>
          )}
          {member.user_id === holderId && (
            <Badge icon={Wallet} tone="bg-success-soft text-success">
              {t('crew.badges.holder')}
            </Badge>
          )}
          {editors?.has(member.id) && member.role !== 'OWNER' && (
            <Badge icon={PencilLine} tone="bg-primary-soft text-primary-soft-foreground">
              {t('crew.badges.editor')}
            </Badge>
          )}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t('crew.joined', {
            date: formatShortDate(member.joined_at, trip.timezone, i18n.language),
          })}
        </p>
      </div>
      {canRemove && (
        <button
          type="button"
          className={iconButton}
          aria-label={t('crew.remove.label', { name })}
          title={t('crew.remove.label', { name })}
          onClick={() => setConfirming(true)}
        >
          <UserMinus className="size-4" aria-hidden="true" />
        </button>
      )}
      {canLeave && (
        <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
          <LogOut aria-hidden="true" />
          {t('crew.leave.button')}
        </Button>
      )}
      {confirming && (canRemove || canLeave) && (
        <DepartureDialog
          tripId={trip.id}
          memberId={member.id}
          userId={member.user_id}
          self={self}
          open={confirming}
          icon={self ? 'logout' : 'crew'}
          onOpenChange={(open) => {
            setConfirming(open);
            if (!open) setError(null);
          }}
          title={
            self ? t('crew.leave.title', { trip: trip.name }) : t('crew.remove.title', { name })
          }
          body={self ? t('crew.leave.body') : t('crew.remove.body', { name })}
          confirm={self ? t('crew.leave.confirm') : t('crew.remove.confirm')}
          defaultReason={self ? t('crew.leave.defaultReason') : t('crew.remove.defaultReason')}
          pending={depart.isPending}
          error={error}
          onConfirm={(reason, revision) =>
            depart.mutate(
              { reason, revision },
              {
                onSuccess: () => {
                  setConfirming(false);
                  toast({
                    title: self
                      ? t('crew.leave.done', { trip: trip.name })
                      : t('crew.remove.done', { name }),
                    tone: 'success',
                  });
                  if (self) navigate('/app', { replace: true });
                },
                onError: (failure) => setError(t(crewError(failure))),
              },
            )
          }
        />
      )}
    </li>
  );
}

function InvitationRow({ trip, invitation }: { trip: Trip; invitation: Invitation }) {
  const { t, i18n } = useTranslation();
  const act = useCrewWrite(trip.id, (repo, _revision, action: 'revoke' | 'resend') =>
    action === 'revoke' ? repo.revoke(trip.id, invitation) : repo.resend(trip.id, invitation),
  );
  const Icon = invitation.invitation_type === 'EMAIL' ? Mail : Link2;
  const target = invitationTarget(invitation) ?? t('crew.pending.link');
  const run = (action: 'revoke' | 'resend') =>
    act.mutate(action, {
      onSuccess: () => toast({ title: t(`crew.pending.${action}Done`), tone: 'success' }),
      onError: (failure) =>
        toast({
          title: t(crewError(failure)),
          tone: 'error',
          action: retryAction(() => run(action)),
        }),
    });

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[18px] border border-dashed border-border bg-surface/60 px-4 py-3.5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sun-soft text-sun-soft-foreground">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[15px] font-bold text-ink">{target}</span>
          <Badge icon={Clock3} tone="bg-sun-soft text-sun-soft-foreground">
            {t('crew.pending.badge')}
          </Badge>
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t('crew.pending.expires', {
            date: formatShortDate(invitation.expires_at, trip.timezone, i18n.language),
          })}
          {invitation.invitation_type === 'LINK' &&
            ` · ${t('crew.pending.uses', { used: invitation.use_count, max: invitation.max_uses })}`}
        </p>
      </div>
      {invitation.invitation_type === 'EMAIL' && (
        <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => run('resend')}>
          {t('crew.pending.resend')}
        </Button>
      )}
      <button
        type="button"
        className={iconButton}
        disabled={act.isPending}
        aria-label={t('crew.pending.revoke', { target })}
        title={t('crew.pending.revoke', { target })}
        onClick={() => run('revoke')}
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </li>
  );
}

const POLICIES: EditPolicy[] = ['ALL_MEMBERS', 'SELECTED_MEMBERS', 'OWNER_ONLY'];

function PolicyCard({ trip, members }: { trip: Trip; members: Membership[] }) {
  const { t } = useTranslation();
  const policy = usePolicy(trip.id, true);
  const [draft, setDraft] = useState<{ policy: EditPolicy; editors: string[] } | null>(null);
  const save = useCrewWrite(
    trip.id,
    (repo, revision, input: { policy: EditPolicy; editors: string[] }) =>
      repo.setPolicy(trip.id, revision, input.policy, input.editors),
  );
  if (policy.isPending) return <Skeleton className="h-48 rounded-[22px]" />;
  if (policy.isError) return null;
  const current = draft ?? { policy: policy.data.policy, editors: policy.data.editor_member_ids };
  const changed =
    current.policy !== policy.data.policy ||
    (current.policy === 'SELECTED_MEMBERS' &&
      [...current.editors].sort().join() !== [...policy.data.editor_member_ids].sort().join());
  const others = members.filter((member) => member.role !== 'OWNER');

  return (
    <section className="rounded-[22px] border border-border bg-surface p-5">
      <h2 className="flex items-center gap-2 text-[15px] font-bold text-ink">
        <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
        {t('crew.policy.title')}
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">{t('crew.policy.hint')}</p>
      <fieldset className="mt-4 grid gap-2">
        <legend className="sr-only">{t('crew.policy.title')}</legend>
        {POLICIES.map((value) => (
          <div
            key={value}
            className="relative flex items-start gap-3 rounded-2xl border border-border p-3 has-checked:border-primary has-checked:bg-primary-soft/40"
          >
            <input
              id={`edit-policy-${value}`}
              type="radio"
              name="edit-policy"
              value={value}
              checked={current.policy === value}
              aria-describedby={`edit-policy-${value}-hint`}
              onChange={() => setDraft({ ...current, policy: value })}
              className="mt-0.5 size-4 accent-primary"
            />
            <div>
              {/* The label stretches over the whole card so any of it picks the option. */}
              <label
                htmlFor={`edit-policy-${value}`}
                className="block cursor-pointer text-sm font-semibold text-ink after:absolute after:inset-0"
              >
                {t(`crew.policy.${value}.label`)}
              </label>
              <p id={`edit-policy-${value}-hint`} className="text-xs text-muted-foreground">
                {t(`crew.policy.${value}.hint`)}
              </p>
            </div>
          </div>
        ))}
      </fieldset>
      {current.policy === 'SELECTED_MEMBERS' && (
        <fieldset className="mt-3 grid gap-1 rounded-2xl bg-surface-muted p-2">
          <legend className="px-1 pb-1 text-xs font-semibold text-muted-foreground">
            {t('crew.policy.pick')}
          </legend>
          {others.length === 0 && (
            <p className="px-2 py-1 text-xs text-muted-foreground">{t('crew.policy.nobody')}</p>
          )}
          {others.map((member) => (
            <label
              key={member.id}
              className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-surface"
            >
              <input
                type="checkbox"
                checked={current.editors.includes(member.id)}
                onChange={(event) =>
                  setDraft({
                    ...current,
                    editors: event.target.checked
                      ? [...current.editors, member.id]
                      : current.editors.filter((id) => id !== member.id),
                  })
                }
                className="size-4 accent-primary"
              />
              {member.display_name ?? member.user_id.slice(0, 8)}
            </label>
          ))}
        </fieldset>
      )}
      {changed && (
        <div className="mt-4 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            loading={save.isPending}
            onClick={() =>
              save.mutate(current, {
                onSuccess: () => {
                  setDraft(null);
                  toast({ title: t('crew.policy.saved'), tone: 'success' });
                },
                onError: (failure) => toast({ title: t(crewError(failure)), tone: 'error' }),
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

export function CrewPage() {
  const { t, i18n } = useTranslation();
  const { tripId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const { profile } = useSession();
  const trip = useTrip(tripId);
  const members = useTripMembers(tripId);
  const isOwner = trip.data?.current_membership.role === 'OWNER';
  const canInvite = Boolean(trip.data?.permissions.can_invite) && !trip.data?.archived_at;
  const invitations = useInvitations(tripId, canInvite || isOwner);
  const policy = usePolicy(tripId, isOwner);
  const fund = useFund(tripId);

  if (trip.isPending || members.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-3 p-6">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-20 rounded-[18px]" />
        ))}
      </div>
    );
  if (trip.isError || members.isError)
    return (
      <div className="p-6">
        <ErrorState
          error={trip.error ?? members.error}
          onRetry={() => void (trip.isError ? trip.refetch() : members.refetch())}
        />
      </div>
    );

  const me = profile?.id ?? trip.data.current_membership.user_id;
  const crew = [...members.data].sort((first, second) =>
    first.role === 'OWNER' ? -1 : second.role === 'OWNER' ? 1 : 0,
  );
  const allInvitations = invitations.data ?? [];
  const pending = allInvitations.filter(isPending);
  const declined = allInvitations.filter((item) => item.status === 'DECLINED');
  const history = allInvitations.filter((item) => !isPending(item)).slice(0, 6);
  const seesInvitations = invitations.isSuccess;
  const tab: Tab =
    params.get('tab') === 'members' || (params.get('tab') === 'pending' && seesInvitations)
      ? (params.get('tab') as Tab)
      : 'all';
  const editors =
    policy.data?.policy === 'SELECTED_MEMBERS' ? new Set(policy.data.editor_member_ids) : null;
  const shownMembers =
    tab === 'pending'
      ? []
      : crew.filter((member) => matchesName(member.display_name ?? '', search));
  const shownInvitations =
    tab === 'members'
      ? []
      : pending.filter((item) => matchesName(invitationTarget(item) ?? '', search));

  // Editing a plan and inviting a new member are independent permissions.
  const myRoles: CrewRole[] = [
    ...(isOwner ? (['owner'] as const) : []),
    ...(fund.data?.holder_user_id === me ? (['holder'] as const) : []),
    ...(!isOwner && trip.data.permissions.can_edit_plan ? (['editor'] as const) : []),
    'member',
  ];
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'all', label: t('crew.tabs.all'), count: crew.length + pending.length },
    { id: 'members', label: t('crew.tabs.members'), count: crew.length },
    ...(seesInvitations
      ? [{ id: 'pending' as const, label: t('crew.tabs.pending'), count: pending.length }]
      : []),
  ];
  const stats: { icon: LucideIcon; label: string; value: number; tone: string }[] = [
    {
      icon: CircleCheck,
      label: t('crew.stats.members'),
      value: crew.length,
      tone: 'bg-success-soft text-success',
    },
    ...(seesInvitations
      ? [
          {
            icon: Clock3,
            label: t('crew.stats.pending'),
            value: pending.length,
            tone: 'bg-sun-soft text-sun-soft-foreground',
          },
          {
            icon: CircleX,
            label: t('crew.stats.declined'),
            value: declined.length,
            tone: 'bg-danger-soft text-danger',
          },
        ]
      : []),
  ];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1500px] gap-6 p-4 sm:p-6 lg:p-8">
        <header className="flex items-center gap-4">
          <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
            <Users className="size-6" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[30px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
              {t('crew.title')}
            </h2>
            <p className="text-[15px] text-muted-foreground">{t('crew.subtitle')}</p>
          </div>
        </header>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
          <div className="grid min-w-0 gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div
                role="tablist"
                aria-label={t('crew.tabs.label')}
                className="flex gap-1 rounded-full border border-border bg-surface p-1"
              >
                {tabs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    onClick={() =>
                      setParams(item.id === 'all' ? {} : { tab: item.id }, { replace: true })
                    }
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-foreground',
                      tab === item.id &&
                        'bg-primary-soft text-primary-soft-foreground hover:text-primary-soft-foreground',
                    )}
                  >
                    {item.label}
                    <span className="text-xs tabular-nums opacity-75">({item.count})</span>
                  </button>
                ))}
              </div>
              <div className="relative min-w-48 flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label={t('crew.search')}
                  placeholder={t('crew.search')}
                  className="h-11 w-full rounded-full border border-border bg-surface pr-4 pl-10 text-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
              </div>
              {canInvite && (
                <InviteDialog
                  tripId={tripId}
                  trigger={
                    <Button>
                      <UserPlus aria-hidden="true" />
                      {t('crew.invite.open')}
                    </Button>
                  }
                />
              )}
            </div>

            {shownMembers.length === 0 && shownInvitations.length === 0 ? (
              <EmptyState
                role="status"
                scene={search.trim() ? 'search' : 'invite'}
                title={
                  search.trim()
                    ? t('crew.noMatch', { query: search.trim() })
                    : t('crew.pending.none')
                }
              />
            ) : (
              <ul aria-label={t('crew.listLabel')} className="grid gap-2.5">
                {shownMembers.map((member) => (
                  <MemberRow
                    key={member.id}
                    trip={trip.data}
                    member={member}
                    me={me}
                    holderId={fund.data?.holder_user_id ?? null}
                    editors={editors}
                    isOwner={isOwner}
                  />
                ))}
                {shownInvitations.map((invitation) => (
                  <InvitationRow key={invitation.id} trip={trip.data} invitation={invitation} />
                ))}
              </ul>
            )}
          </div>

          <aside className="grid content-start gap-5" aria-label={t('crew.summary')}>
            <dl className={cn('grid gap-3', stats.length === 3 ? 'grid-cols-3' : 'grid-cols-1')}>
              {stats.map((stat) => (
                <div
                  key={stat.label}
                  className="grid justify-items-center gap-1 rounded-[20px] border border-border bg-surface px-2 py-4 text-center"
                >
                  <dt className="order-3 text-xs text-muted-foreground">{stat.label}</dt>
                  <dd className="order-2 text-[28px] leading-none font-extrabold text-ink tabular-nums">
                    {stat.value}
                  </dd>
                  <span
                    className={cn('order-1 grid size-8 place-items-center rounded-xl', stat.tone)}
                  >
                    <stat.icon className="size-4" aria-hidden="true" />
                  </span>
                </div>
              ))}
            </dl>

            {seesInvitations && (
              <section className="rounded-[22px] border border-border bg-surface p-5">
                <h2 className="text-[15px] font-bold text-ink">{t('crew.history.title')}</h2>
                {history.length === 0 ? (
                  <div className="py-6 text-center">
                    <p className="text-sm font-semibold text-ink">{t('crew.history.emptyTitle')}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t('crew.history.emptyBody')}
                    </p>
                  </div>
                ) : (
                  <ul className="mt-3 grid gap-2.5">
                    {history.map((item) => (
                      <li key={item.id} className="flex items-center gap-3 text-sm">
                        <span className="min-w-0 flex-1 truncate text-ink">
                          {invitationTarget(item) ?? t('crew.pending.link')}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatShortDate(
                            item.resolved_at ?? item.expires_at,
                            trip.data.timezone,
                            i18n.language,
                          )}
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[11px] font-bold',
                            item.status === 'ACCEPTED'
                              ? 'bg-success-soft text-success'
                              : item.status === 'DECLINED'
                                ? 'bg-danger-soft text-danger'
                                : 'bg-surface-muted text-muted-foreground',
                          )}
                        >
                          {t(
                            `crew.history.status.${isPending(item) ? 'PENDING' : item.status === 'PENDING' ? 'EXPIRED' : item.status}`,
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {isOwner && !trip.data.archived_at && <PolicyCard trip={trip.data} members={crew} />}

            <RoleGuide mine={myRoles} />
          </aside>
        </div>
      </div>
    </div>
  );
}
