import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Crown,
  LogOut,
  MoreHorizontal,
  UserMinus,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Link2, Mail, PencilLine, Search, Wallet } from '@/components/brand/icons';
import { MemberAvatar } from '@/features/account/components/profile-avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Glide } from '@/components/ui/glide';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { retryAction, toast } from '@/components/ui/toaster';
import { useSession } from '@/features/auth/session';
import { useFund } from '@/features/fund/queries';
import { useTrip, useTripMembers } from '@/features/trips/queries';
import type { Membership, Trip } from '@/features/trips/trips-repository';
import { formatShortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { DepartureDialog, InviteDialog, TicketDialog } from '../components/crew-dialogs';
import { EditPolicyCard } from '../components/edit-policy';
import { RoleGuide, type CrewRole } from '../components/role-guide';
import {
  crewError,
  invitationTarget,
  isPending,
  matchesName,
  mayEditPlan,
  type EditRights,
} from '../crew-model';
import type { Invitation } from '../crew-repository';
import { useCrewWrite, useInvitations, usePolicy } from '../queries';

type Tab = 'members' | 'pending' | 'history';

function Badge({
  icon: Icon,
  tone,
  className,
  children,
}: {
  icon?: LucideIcon;
  tone: string;
  className?: string;
  children: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold whitespace-nowrap',
        tone,
        className,
      )}
    >
      {Icon && <Icon className="size-3.5" aria-hidden="true" />}
      {children}
    </span>
  );
}

const row = 'flex flex-wrap items-center gap-x-3.5 gap-y-2 px-3 py-3.5 sm:min-h-[4.75rem]';
const iconButton =
  'grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none';

function MemberRow({
  trip,
  member,
  me,
  holderId,
  canEdit,
  isOwner,
}: {
  trip: Trip;
  member: Membership;
  me: string;
  holderId: string | null;
  /** Only the Owner is told; false for everyone else. */
  canEdit: boolean;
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
    <li className={row}>
      <span aria-hidden="true">
        <MemberAvatar member={member} name={name} size="md" />
      </span>
      <div className="min-w-0 flex-[1_1_8rem]">
        <p className="flex items-baseline gap-1.5 text-[15px] text-ink">
          <span className="truncate font-semibold">{name}</span>
          {self && <span className="text-muted-foreground">({t('crew.badges.you')})</span>}
        </p>
        <p className="text-[13px] text-muted-foreground">
          {t('crew.joined', {
            date: formatShortDate(member.joined_at, trip.timezone, i18n.language),
          })}
        </p>
      </div>
      <p className="flex flex-wrap gap-1.5 empty:hidden max-sm:order-last max-sm:basis-full max-sm:pl-[3.375rem] sm:justify-end">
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
        {canEdit && (
          <Badge
            icon={PencilLine}
            tone="bg-surface-muted text-muted-foreground"
            className="animate-pop-in motion-reduce:animate-none"
          >
            {t('crew.badges.editor')}
          </Badge>
        )}
      </p>
      {canRemove ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(iconButton, 'data-[state=open]:bg-surface-muted')}
            aria-label={t('crew.options', { name })}
          >
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="origin-top-right animate-pop-in rounded-[20px] motion-reduce:animate-none">
            <DropdownMenuItem
              onSelect={() => setConfirming(true)}
              className="rounded-[14px] text-danger [&_svg]:text-danger"
            >
              <UserMinus aria-hidden="true" />
              {t('crew.remove.label', { name })}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        isOwner && !trip.archived_at && <span className="w-10 max-sm:hidden" />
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

function InvitationRow({
  trip,
  invitation,
  onView,
}: {
  trip: Trip;
  invitation: Invitation;
  onView: (entry: Invitation) => void;
}) {
  const { t, i18n } = useTranslation();
  const act = useCrewWrite(trip.id, (repo, _revision, action: 'revoke' | 'resend') =>
    action === 'revoke' ? repo.revoke(trip.id, invitation) : repo.resend(trip.id, invitation),
  );
  const Icon = invitation.invitation_type === 'EMAIL' ? Mail : Link2;
  const target = invitationTarget(invitation) ?? t('crew.pending.link');
  const run = (action: 'revoke' | 'resend') =>
    act.mutate(action, {
      onSuccess: () => {
        toast({ title: t(`crew.pending.${action}Done`), tone: 'success' });
      },
      onError: (failure) =>
        toast({
          title: t(crewError(failure)),
          tone: 'error',
          action: retryAction(() => run(action)),
        }),
    });

  return (
    <li className={row}>
      <span className="grid size-10 shrink-0 place-items-center rounded-full border border-dashed border-input">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-ink">{target}</p>
        <p className="text-[13px] text-muted-foreground">
          {t('crew.pending.expires', {
            date: formatShortDate(invitation.expires_at, trip.timezone, i18n.language),
          })}
          {invitation.invitation_type === 'LINK' &&
            ` · ${t('crew.pending.uses', { used: invitation.use_count, max: invitation.max_uses })}`}
        </p>
      </div>
      {invitation.invitation_type === 'LINK' &&
        trip.permissions.can_invite &&
        !trip.archived_at && (
          <Button type="button" variant="outline" size="sm" onClick={() => onView(invitation)}>
            {t(invitation.can_view_ticket ? 'crew.invite.view' : 'crew.invite.replace')}
          </Button>
        )}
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

/** An invitation that was answered, taken back or ran out. */
function PastInvitationRow({
  trip,
  invitation,
  again,
}: {
  trip: Trip;
  invitation: Invitation;
  /** The same person may be invited once more. */
  again: boolean;
}) {
  const { t, i18n } = useTranslation();
  const status = invitation.status === 'PENDING' ? 'EXPIRED' : invitation.status;
  const target = invitationTarget(invitation) ?? t('crew.pending.link');
  const email = invitation.email;
  const invite = useCrewWrite(trip.id, (repo, revision, address: string) =>
    repo.invite(trip.id, revision, { type: 'EMAIL', email: address }),
  );
  const Icon = invitation.invitation_type === 'EMAIL' ? Mail : Link2;
  return (
    <li className={row}>
      <span className="grid size-10 shrink-0 place-items-center rounded-full border border-dashed border-input">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-[1_1_8rem]">
        <p className="truncate text-[15px] font-semibold text-ink">{target}</p>
        <p className="text-[13px] text-muted-foreground">
          {formatShortDate(
            invitation.resolved_at ?? invitation.expires_at,
            trip.timezone,
            i18n.language,
          )}
        </p>
      </div>
      <Badge
        tone={
          status === 'ACCEPTED'
            ? 'bg-success-soft text-success'
            : status === 'DECLINED'
              ? 'bg-danger-soft text-danger'
              : 'bg-surface-muted text-muted-foreground'
        }
      >
        {t(`crew.history.status.${status}`)}
      </Badge>
      {again && email && status !== 'ACCEPTED' && (
        <Button
          size="sm"
          variant="outline"
          loading={invite.isPending}
          aria-label={t('crew.history.againLabel', { target })}
          onClick={() =>
            invite.mutate(email, {
              onSuccess: () => toast({ title: t('crew.invite.sent', { email }), tone: 'success' }),
              onError: (failure) => toast({ title: t(crewError(failure)), tone: 'error' }),
            })
          }
        >
          {t('crew.history.again')}
        </Button>
      )}
    </li>
  );
}

export function CrewPage() {
  const { t } = useTranslation();
  const { tripId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<EditRights | null>(null);
  const [ticket, setTicket] = useState<Invitation | null>(null);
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
  const history = allInvitations.filter((item) => !isPending(item));
  const seesInvitations = invitations.isSuccess;
  const asked = params.get('tab');
  const tab: Tab =
    seesInvitations && (asked === 'pending' || asked === 'history') ? asked : 'members';
  const saved: EditRights | null = policy.data
    ? { policy: policy.data.policy, editors: policy.data.editor_member_ids }
    : null;
  const rights = draft ?? saved;
  const shownMembers = crew.filter((member) => matchesName(member.display_name ?? '', search));
  const matching = (list: Invitation[]) =>
    list.filter((item) => matchesName(invitationTarget(item) ?? '', search));
  const shownPending = matching(pending);
  const shownHistory = matching(history);
  const waiting = new Set(pending.map((item) => item.email));
  const shown = { members: shownMembers, pending: shownPending, history: shownHistory }[tab];

  // Editing a plan and inviting a new member are independent permissions.
  const myRoles: CrewRole[] = [
    ...(isOwner ? (['owner'] as const) : []),
    ...(fund.data?.holder_user_id === me ? (['holder'] as const) : []),
    ...(!isOwner && trip.data.permissions.can_edit_plan ? (['editor'] as const) : []),
    'member',
  ];
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'members', label: t('crew.tabs.members'), count: crew.length },
    ...(seesInvitations
      ? [
          { id: 'pending' as const, label: t('crew.tabs.pending'), count: pending.length },
          { id: 'history' as const, label: t('crew.tabs.history'), count: history.length },
        ]
      : []),
  ];

  return (
    <div className="h-full overflow-y-auto">
      {canInvite && ticket?.trip_id === tripId && (
        <TicketDialog key={ticket.id} invitation={ticket} onChange={setTicket} />
      )}
      <div className="mx-auto grid max-w-[1160px] grid-cols-1 gap-5 p-4 pb-10 sm:p-7 sm:pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[28px] leading-tight font-extrabold tracking-[-0.02em] text-ink">
            {t('crew.title')}
          </h2>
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={t('crew.tabs.label')}
            className="relative isolate flex max-w-full rounded-full bg-surface-muted p-1"
          >
            <Glide className="rounded-full bg-surface shadow-sm dark:bg-primary-soft" />
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() =>
                  setParams(item.id === 'members' ? {} : { tab: item.id }, { replace: true })
                }
                className={cn(
                  'min-h-9 rounded-full px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none sm:px-4 sm:text-[15px]',
                  tab === item.id && 'text-primary hover:text-primary',
                )}
              >
                {item.label} <span className="tabular-nums">{item.count}</span>
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label={t('crew.search')}
              placeholder={t('crew.search')}
              className="h-11 w-full rounded-full border border-border bg-surface pr-4 pl-11 text-[15px] placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            {shown.length === 0 ? (
              <EmptyState
                role="status"
                scene={search.trim() ? 'search' : 'invite'}
                title={
                  search.trim()
                    ? t('crew.noMatch', { query: search.trim() })
                    : t(tab === 'history' ? 'crew.history.none' : 'crew.pending.none')
                }
              />
            ) : (
              <ul
                key={tab}
                aria-label={t('crew.listLabel')}
                className="trail divide-y divide-border rounded-[24px] border border-border bg-surface px-2.5 py-1.5"
              >
                {tab === 'members' &&
                  shownMembers.map((member) => (
                    <MemberRow
                      key={member.id}
                      trip={trip.data}
                      member={member}
                      me={me}
                      holderId={fund.data?.holder_user_id ?? null}
                      canEdit={rights !== null && mayEditPlan(rights, member)}
                      isOwner={isOwner}
                    />
                  ))}
                {tab === 'pending' &&
                  shownPending.map((invitation) => (
                    <InvitationRow
                      key={invitation.id}
                      trip={trip.data}
                      invitation={invitation}
                      onView={setTicket}
                    />
                  ))}
                {tab === 'history' &&
                  shownHistory.map((invitation) => (
                    <PastInvitationRow
                      key={invitation.id}
                      trip={trip.data}
                      invitation={invitation}
                      again={canInvite && !waiting.has(invitation.email)}
                    />
                  ))}
              </ul>
            )}
          </div>

          <aside
            className="grid min-w-0 grid-cols-1 content-start gap-5"
            aria-label={t('crew.summary')}
          >
            {isOwner &&
              !trip.data.archived_at &&
              (saved ? (
                <EditPolicyCard
                  tripId={tripId}
                  members={crew}
                  saved={saved}
                  draft={draft}
                  onDraft={setDraft}
                />
              ) : (
                policy.isPending && <Skeleton className="h-52 rounded-[24px]" />
              ))}
            <RoleGuide mine={myRoles} />
          </aside>
        </div>
      </div>
    </div>
  );
}
