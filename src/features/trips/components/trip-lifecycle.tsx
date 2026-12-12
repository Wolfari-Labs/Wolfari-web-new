import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Crown, type LucideIcon } from 'lucide-react';
import { Trash2 } from '@/components/brand/icons';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import type { BrandIconName } from '@/components/brand/brand-icons';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { useSession } from '@/features/auth/session';
import { isApiError } from '@/lib/api/client';
import { formatShortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { foldText } from '../dashboard-model';
import { tripKeys, useTripLifecycle, useTripMembers } from '../queries';
import type { LifecycleAction, LifecycleChange, Trip } from '../trips-repository';

const MAX_REASON = 1000;
const ACTION_KEY = {
  ARCHIVE: 'archive',
  REOPEN: 'reopen',
  DELETE: 'delete',
  TRANSFER: 'transfer',
} as const satisfies Record<LifecycleAction, string>;

/** A readable reason for a refused lifecycle command; an unknown outcome says a retry is safe. */
function lifecycleError(error: unknown, action: LifecycleAction) {
  if (!isApiError(error)) return 'errors.generic' as const;
  if (error.code === 'FINANCE_OBLIGATION_BLOCKED')
    return action === 'TRANSFER'
      ? ('tripAccount.lifecycle.errors.fundBusy' as const)
      : ('tripAccount.lifecycle.errors.fundOpen' as const);
  if (error.code === 'VERSION_CONFLICT') return 'tripAccount.lifecycle.errors.conflict' as const;
  if (error.code === 'STATE_CONFLICT')
    return action === 'TRANSFER'
      ? ('tripAccount.lifecycle.errors.transferState' as const)
      : ('tripAccount.lifecycle.errors.state' as const);
  if (action === 'TRANSFER' && error.status === 400)
    return 'tripAccount.lifecycle.errors.transferTarget' as const;
  if (error.status === 0 || error.status >= 500)
    return 'tripAccount.lifecycle.errors.unknown' as const;
  return errorMessageKey(error);
}

/** Confirms a lifecycle command and asks for the reason the server keeps in the trip's log. */
function LifecycleDialog({
  open,
  onOpenChange,
  title,
  body,
  confirm,
  danger = false,
  icon,
  defaultReason,
  pending,
  error,
  ready = true,
  children,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
  icon: BrandIconName;
  defaultReason: string;
  pending: boolean;
  error: string | null;
  ready?: boolean;
  children?: ReactNode;
  onConfirm: (reason: string) => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) setReason('');
        onOpenChange(next);
      }}
    >
      <DialogContent
        title={title}
        description={body}
        badge={{ icon, tone: danger ? 'danger' : 'primary' }}
      >
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) onConfirm(reason.trim() || defaultReason);
          }}
        >
          {children}
          <Field
            label={t('tripAccount.lifecycle.reason')}
            hint={t('tripAccount.lifecycle.reasonHint')}
          >
            {(control) => (
              <Textarea
                {...control}
                rows={2}
                maxLength={MAX_REASON}
                value={reason}
                placeholder={defaultReason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </Field>
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <DialogActions>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant={danger ? 'danger' : 'primary'}
              loading={pending}
              disabled={!ready}
            >
              {confirm}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One lifecycle command behind a confirmation. Before asking, the trip is read again so the
 * command carries current revisions; a refusal is shown in the dialog and nothing changes.
 */
function useLifecycleCommand(trip: Trip, action: LifecycleAction, onDone: () => void) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const command = useTripLifecycle(trip.id);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    open,
    pending: command.isPending,
    error,
    setOpen(next: boolean) {
      setOpen(next);
      setError(null);
      if (next) void queryClient.invalidateQueries({ queryKey: tripKeys.detail(trip.id) });
    },
    run(change: LifecycleChange, done: string) {
      setError(null);
      command.mutate(change, {
        onSuccess: () => {
          setOpen(false);
          toast({ title: done, tone: 'success' });
          onDone();
          if (action === 'DELETE') navigate('/app', { replace: true });
        },
        onError: (failure) => setError(t(lifecycleError(failure, action))),
      });
    },
  };
}

function ActionCard({
  icon: Icon,
  title,
  body,
  note,
  danger = false,
  children,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  note?: string | null;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        'flex flex-wrap items-start gap-x-4 gap-y-3 rounded-2xl border p-4 sm:p-5',
        danger ? 'border-danger/30 bg-danger-soft/40' : 'border-border',
      )}
    >
      <span
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-xl border bg-surface',
          danger ? 'border-danger/30 text-danger' : 'border-border text-ink',
        )}
      >
        <Icon className="size-[18px]" aria-hidden="true" />
      </span>
      <div className="grid min-w-0 flex-1 basis-56 gap-1">
        <h4 className="text-[15px] font-bold text-ink">{title}</h4>
        <p className="text-sm text-muted-foreground">{body}</p>
        {note && <p className="text-sm font-medium text-warning">{note}</p>}
      </div>
      <div className="shrink-0 self-center">{children}</div>
    </section>
  );
}

function ArchiveCard({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const { t } = useTranslation();
  const archived = Boolean(trip.archived_at);
  const action = archived ? 'REOPEN' : 'ARCHIVE';
  const key = ACTION_KEY[action];
  const command = useLifecycleCommand(trip, action, onDone);
  return (
    <ActionCard
      icon={archived ? ArchiveRestore : Archive}
      title={t(`tripAccount.lifecycle.${key}.title`)}
      body={t(`tripAccount.lifecycle.${key}.body`)}
    >
      <Button variant="outline" onClick={() => command.setOpen(true)}>
        {t(`tripAccount.lifecycle.${key}.action`)}
      </Button>
      <LifecycleDialog
        icon={archived ? 'sync' : 'trips'}
        open={command.open}
        onOpenChange={command.setOpen}
        title={t(`tripAccount.lifecycle.${key}.confirmTitle`, { name: trip.name })}
        body={t(`tripAccount.lifecycle.${key}.confirmBody`)}
        confirm={t(`tripAccount.lifecycle.${key}.confirm`)}
        defaultReason={t(`tripAccount.lifecycle.${key}.defaultReason`)}
        pending={command.pending}
        error={command.error}
        onConfirm={(reason) =>
          command.run({ action, reason }, t(`tripAccount.lifecycle.${key}.done`))
        }
      />
    </ActionCard>
  );
}

function TransferCard({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const { t } = useTranslation();
  const { profile } = useSession();
  const members = useTripMembers(trip.id);
  const command = useLifecycleCommand(trip, 'TRANSFER', onDone);
  const [target, setTarget] = useState<string | null>(null);
  const candidates = (members.data ?? []).filter(
    (member) =>
      !member.left_at && member.id !== trip.current_membership.id && member.user_id !== profile?.id,
  );
  const name = (member: (typeof candidates)[number]) =>
    member.display_name ?? `${t('fund.member')} ${member.user_id.slice(0, 4)}`;
  const chosen = candidates.find((member) => member.id === target);
  const blocked = trip.archived_at
    ? t('tripAccount.lifecycle.transfer.archived')
    : members.isSuccess && candidates.length === 0
      ? t('tripAccount.lifecycle.transfer.nobody')
      : null;

  return (
    <ActionCard
      icon={Crown}
      title={t('tripAccount.lifecycle.transfer.title')}
      body={t('tripAccount.lifecycle.transfer.body')}
      note={blocked}
    >
      <Button
        variant="outline"
        disabled={Boolean(blocked) || members.isPending}
        onClick={() => {
          setTarget(null);
          command.setOpen(true);
        }}
      >
        {t('tripAccount.lifecycle.transfer.action')}
      </Button>
      <LifecycleDialog
        icon="crew"
        open={command.open}
        onOpenChange={command.setOpen}
        title={t('tripAccount.lifecycle.transfer.confirmTitle', { name: trip.name })}
        body={t('tripAccount.lifecycle.transfer.confirmBody')}
        confirm={t('tripAccount.lifecycle.transfer.confirm')}
        defaultReason={t('tripAccount.lifecycle.transfer.defaultReason')}
        pending={command.pending}
        error={command.error}
        ready={Boolean(chosen)}
        onConfirm={(reason) =>
          chosen &&
          command.run(
            { action: 'TRANSFER', reason, newOwnerMemberId: chosen.id },
            t('tripAccount.lifecycle.transfer.done', { name: name(chosen) }),
          )
        }
      >
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-semibold">
            {t('tripAccount.lifecycle.transfer.pick')}
          </legend>
          {members.isPending ? (
            <Skeleton className="h-24 rounded-2xl" />
          ) : (
            <div className="grid max-h-60 gap-1.5 overflow-y-auto">
              {candidates.map((member) => (
                <label
                  key={member.id}
                  className={cn(
                    'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/25',
                    target === member.id
                      ? 'border-primary bg-primary-soft'
                      : 'border-border hover:bg-surface-muted',
                  )}
                >
                  <input
                    type="radio"
                    name="new-owner"
                    value={member.id}
                    checked={target === member.id}
                    onChange={() => setTarget(member.id)}
                    className="size-4 accent-primary"
                  />
                  <span aria-hidden="true">
                    <Avatar name={name(member)} size="sm" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                    {name(member)}
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      </LifecycleDialog>
    </ActionCard>
  );
}

function DeleteCard({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const { t } = useTranslation();
  const command = useLifecycleCommand(trip, 'DELETE', onDone);
  const [typed, setTyped] = useState('');
  // Accents and capitals do not matter: the check is against slips, not a password.
  const matches = foldText(typed) === foldText(trip.name);
  return (
    <ActionCard
      danger
      icon={Trash2}
      title={t('tripAccount.lifecycle.delete.title')}
      body={t('tripAccount.lifecycle.delete.body')}
    >
      <Button
        variant="danger"
        onClick={() => {
          setTyped('');
          command.setOpen(true);
        }}
      >
        {t('tripAccount.lifecycle.delete.action')}
      </Button>
      <LifecycleDialog
        icon="trash"
        open={command.open}
        onOpenChange={command.setOpen}
        title={t('tripAccount.lifecycle.delete.confirmTitle', { name: trip.name })}
        body={t('tripAccount.lifecycle.delete.confirmBody')}
        confirm={t('tripAccount.lifecycle.delete.confirm')}
        danger
        defaultReason={t('tripAccount.lifecycle.delete.defaultReason')}
        pending={command.pending}
        error={command.error}
        ready={matches}
        onConfirm={(reason) =>
          command.run(
            { action: 'DELETE', reason },
            t('tripAccount.lifecycle.delete.done', { name: trip.name }),
          )
        }
      >
        <Field
          label={t('tripAccount.lifecycle.delete.typeName', { name: trip.name })}
          hint={t('tripAccount.lifecycle.delete.typeHint')}
        >
          {(control) => (
            <Input
              {...control}
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          )}
        </Field>
      </LifecycleDialog>
    </ActionCard>
  );
}

/** Settings → Manage: archive or reopen, hand the trip to another member, or delete it. */
export function TripManagement({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-3">
      <ArchiveCard trip={trip} onDone={onDone} />
      <TransferCard trip={trip} onDone={onDone} />
      <DeleteCard trip={trip} onDone={onDone} />
      <p className="text-sm text-muted-foreground">{t('tripAccount.lifecycle.fundNote')}</p>
    </div>
  );
}

/** Shown above every section of an archived trip: it can be read, not changed. */
export function ArchivedTripNotice({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const command = useLifecycleCommand(trip, 'REOPEN', () => undefined);
  if (!trip.archived_at) return null;
  const owner = trip.current_membership.role === 'OWNER';
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-surface-muted px-4 py-3 sm:px-6">
      <Archive className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-60 text-sm text-foreground">
        <span className="font-semibold">
          {t('tripAccount.lifecycle.notice.title', {
            date: formatShortDate(trip.archived_at, trip.timezone, i18n.language),
          })}
        </span>{' '}
        {t(owner ? 'tripAccount.lifecycle.notice.owner' : 'tripAccount.lifecycle.notice.member')}
      </p>
      {owner && (
        <>
          <Button size="sm" variant="outline" onClick={() => command.setOpen(true)}>
            <ArchiveRestore aria-hidden="true" />
            {t('tripAccount.lifecycle.reopen.action')}
          </Button>
          <LifecycleDialog
            icon="sync"
            open={command.open}
            onOpenChange={command.setOpen}
            title={t('tripAccount.lifecycle.reopen.confirmTitle', { name: trip.name })}
            body={t('tripAccount.lifecycle.reopen.confirmBody')}
            confirm={t('tripAccount.lifecycle.reopen.confirm')}
            defaultReason={t('tripAccount.lifecycle.reopen.defaultReason')}
            pending={command.pending}
            error={command.error}
            onConfirm={(reason) =>
              command.run({ action: 'REOPEN', reason }, t('tripAccount.lifecycle.reopen.done'))
            }
          />
        </>
      )}
    </div>
  );
}
