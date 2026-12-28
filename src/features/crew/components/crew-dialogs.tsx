import qrCode from 'qrcode-generator';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { formatVnd } from '@/lib/format';
import { tripKeys } from '@/features/trips/queries';
import { useTranslation } from 'react-i18next';
import { Check, Copy } from 'lucide-react';
import { Link2, Mail } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { toast } from '@/components/ui/toaster';
import { EMAIL_PATTERN } from '@/features/auth/auth-links';
import type { BrandIconName } from '@/components/brand/brand-icons';
import { cn } from '@/lib/utils';
import {
  GROUP_LINK_USES,
  type CreatedInvitation,
  type Invitation,
  type LinkUses,
} from '../crew-repository';
import { crewError, isPending } from '../crew-model';
import { useCreateInvitation, useInvitations } from '../queries';

export function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    // One shrinkable column: a long link is cut short instead of pushing the box wider.
    <div className="grid min-w-0 grid-cols-1 gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted p-1.5 pl-3">
        <span className="min-w-0 flex-1 truncate font-mono text-sm" title={value}>
          {value}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            void navigator.clipboard
              ?.writeText(value)
              .then(() => setCopied(true))
              .catch(() => setCopied(false))
          }
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? t('crew.invite.copied') : t('crew.invite.copy')}
        </Button>
      </div>
    </div>
  );
}

export function LinkAudience({
  value,
  onChange,
  disabled,
}: {
  value: LinkUses;
  onChange: (value: LinkUses) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-2">
      <legend className="mb-2 text-sm font-semibold text-ink">{t('crew.invite.audience')}</legend>
      <div className="flex flex-wrap gap-2">
        {([GROUP_LINK_USES, 1] as const).map((uses) => (
          <label
            key={uses}
            className={cn(
              'flex min-h-10 flex-auto cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold',
              value === uses
                ? 'border-primary bg-primary-soft text-primary-soft-foreground'
                : 'border-border',
            )}
          >
            <input
              type="radio"
              name="link-audience"
              className="size-4 accent-primary"
              checked={value === uses}
              onChange={() => onChange(uses)}
            />
            {uses === 1 ? t('crew.invite.single') : t('crew.invite.group', { count: uses })}
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {value === 1
          ? t('crew.invite.singleExplain')
          : t('crew.invite.groupExplain', { count: value })}
      </p>
    </fieldset>
  );
}

function InviteQr({ link }: { link: string }) {
  const { t } = useTranslation();
  const matrix = useMemo(() => {
    const qr = qrCode(0, 'M');
    qr.addData(link);
    qr.make();
    const size = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { path, size: size + 8 };
  }, [link]);
  return (
    <svg
      role="img"
      aria-label={t('crew.invite.qr')}
      viewBox={`0 0 ${matrix.size} ${matrix.size}`}
      shapeRendering="crispEdges"
      className="mx-auto size-44 rounded-xl bg-white"
    >
      <path d={matrix.path} fill="#0b1f33" />
    </svg>
  );
}

/** Lists contain hints only. Mount the private read only while a particular ticket is open. */
export function ViewInviteTicket({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const { data } = useInvitations(tripId, true);
  const [selected, setSelected] = useState<Invitation | null>(null);
  const links =
    data?.filter(
      (entry) => entry.invitation_type === 'LINK' && isPending(entry) && entry.can_view_ticket,
    ) ?? [];
  if (!links.length && !selected) return null;
  return (
    <>
      {links.length > 0 && (
        <div className="grid max-h-36 gap-2 overflow-y-auto">
          {links.map((entry) => (
            <Button
              key={entry.id}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelected(entry)}
            >
              {t('crew.invite.view')}
              {links.length > 1 &&
                ` ••••-${entry.code_hint} · ${entry.use_count}/${entry.max_uses}`}
            </Button>
          ))}
        </div>
      )}
      {selected && <TicketDialog key={selected.id} invitation={selected} onChange={setSelected} />}
    </>
  );
}

export function TicketDialog({
  invitation,
  onChange,
}: {
  invitation: Invitation;
  onChange: (value: Invitation | null) => void;
}) {
  const { t } = useTranslation();
  const { crew } = useRepositories();
  const { id, trip_id: tripId } = invitation;
  const legacy = !invitation.can_view_ticket;
  const [confirm, setConfirm] = useState(legacy);
  const replace = useCreateInvitation(tripId);
  const ticket = useQuery({
    queryKey: ['invitation-ticket', tripId, id],
    queryFn: ({ signal }) => crew.ticket(tripId, id, signal),
    enabled: !legacy,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const current = ticket.data?.invitation ?? invitation;
  const available = legacy || (!ticket.isError && ticket.data && isPending(current));
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !replace.isPending) onChange(null);
      }}
    >
      <DialogContent
        closeDisabled={replace.isPending}
        badge={{ icon: 'invitation' }}
        title={t('crew.invite.ticket')}
      >
        {ticket.isFetching ? (
          <p role="status">{t('common.loading')}</p>
        ) : !available ? (
          <p role="alert">{t('crew.invite.unavailable')}</p>
        ) : confirm ? (
          <div className="grid gap-4">
            {legacy && <p>{t('crew.invite.legacy')}</p>}
            <p>{t('crew.invite.replaceHint')}</p>
            {replace.error && <p role="alert">{t(crewError(replace.error))}</p>}
            <DialogActions>
              <Button
                type="button"
                variant="outline"
                disabled={replace.isPending}
                onClick={() => (legacy ? onChange(null) : setConfirm(false))}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                loading={replace.isPending}
                onClick={() =>
                  replace.mutate(
                    {
                      type: 'LINK',
                      maxUses: current.max_uses === 1 ? 1 : GROUP_LINK_USES,
                      replaces: { id, version: current.version },
                    },
                    { onSuccess: (created) => onChange(created.invitation) },
                  )
                }
              >
                {t('crew.invite.confirmReplace')}
              </Button>
            </DialogActions>
          </div>
        ) : (
          ticket.data && (
            <div className="grid gap-4">
              <CreatedLink result={ticket.data} />
              <Button type="button" variant="outline" onClick={() => setConfirm(true)}>
                {t('crew.invite.replace')}
              </Button>
            </div>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

export function CreatedLink({ result }: { result: CreatedInvitation }) {
  const { t } = useTranslation();
  const max = result.invitation.max_uses;
  return (
    <div className="grid min-w-0 gap-3">
      <p className="font-semibold text-primary" role="status">
        {max > 1 ? t('crew.invite.group', { count: max }) : t('crew.invite.single')}
      </p>
      {result.link && result.joinCode && <InviteQr link={result.link} />}
      {result.link && <CopyField label={t('crew.invite.link')} value={result.link} />}
      {result.joinCode && <CopyField label={t('crew.invite.code')} value={result.joinCode} />}
      <p className="text-sm text-muted-foreground">
        {t('crew.pending.expires', {
          date: new Date(result.invitation.expires_at).toLocaleDateString(),
        })}
        {max > 1 && ` · ${t('crew.pending.uses', { used: result.invitation.use_count, max })}`}
      </p>
    </div>
  );
}

export function InviteDialog({ tripId, trigger }: { tripId: string; trigger: ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'EMAIL' | 'LINK'>('EMAIL');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [maxUses, setMaxUses] = useState<LinkUses>(GROUP_LINK_USES);
  const [created, setCreated] = useState<CreatedInvitation | null>(null);
  const invite = useCreateInvitation(tripId);

  function reset() {
    setMaxUses(GROUP_LINK_USES);
    setEmail('');
    setError(null);
    setCreated(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === 'EMAIL' && !EMAIL_PATTERN.test(email.trim())) {
      setError(t('validation.email'));
      return;
    }
    invite.mutate(mode === 'EMAIL' ? { type: 'EMAIL', email } : { type: 'LINK', maxUses }, {
      onSuccess: (result) => {
        if (mode === 'EMAIL') {
          toast({ title: t('crew.invite.sent', { email: email.trim() }), tone: 'success' });
          reset();
          setOpen(false);
        } else setCreated(result);
      },
      onError: (failure) => setError(t(crewError(failure))),
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        badge={{ icon: 'invitation' }}
        title={t('crew.invite.title')}
        description={t('crew.invite.description')}
      >
        <div
          role="tablist"
          aria-label={t('crew.invite.how')}
          className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-surface-muted p-1"
        >
          {(['EMAIL', 'LINK'] as const).map((value) => {
            const Icon = value === 'EMAIL' ? Mail : Link2;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                disabled={invite.isPending}
                onClick={() => {
                  setMode(value);
                  setError(null);
                  setCreated(null);
                }}
                className={cn(
                  'inline-flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-muted-foreground',
                  mode === value && 'bg-surface text-ink shadow-sm',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {t(`crew.invite.${value === 'EMAIL' ? 'byEmail' : 'byLink'}`)}
              </button>
            );
          })}
        </div>
        {created ? (
          <div className="grid gap-4">
            <CreatedLink result={created} />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                reset();
                setOpen(false);
              }}
            >
              {t('common.close')}
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4" noValidate>
            {mode === 'EMAIL' ? (
              <Field label={t('crew.invite.email')} error={error ?? undefined}>
                {(control) => (
                  <Input
                    {...control}
                    type="email"
                    autoComplete="off"
                    value={email}
                    placeholder="email@example.com"
                    onChange={(event) => setEmail(event.target.value)}
                  />
                )}
              </Field>
            ) : (
              <>
                <LinkAudience value={maxUses} onChange={setMaxUses} disabled={invite.isPending} />
                <ViewInviteTicket tripId={tripId} />
                {error && (
                  <p
                    role="alert"
                    className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger"
                  >
                    {error}
                  </p>
                )}
              </>
            )}
            <Button type="submit" loading={invite.isPending}>
              {mode === 'EMAIL' ? t('crew.invite.send') : t('crew.invite.makeLink')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Confirms leaving or removing someone, with the reason the server keeps in its record. */
export function DepartureDialog({
  tripId,
  memberId,
  userId,
  self,
  open,
  onOpenChange,
  title,
  body,
  confirm,
  defaultReason,
  pending,
  error,
  icon = 'logout',
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: string;
  confirm: string;
  defaultReason: string;
  pending: boolean;
  error: string | null;
  icon?: BrandIconName;
  tripId: string;
  memberId: string;
  userId: string;
  self: boolean;
  onConfirm: (reason: string, revision: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const { crew } = useRepositories();
  const preview = useQuery({
    queryKey: [...tripKeys.detail(tripId), 'departure', memberId, self],
    queryFn: async ({ signal }) => {
      const data = await crew.previewDeparture(tripId, self ? null : memberId, signal);
      if (data.member_id !== memberId || data.user_id !== userId)
        throw new Error('Departure target changed');
      return data;
    },
    enabled: open,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const impact = preview.data;
  const ready =
    !pending &&
    !preview.isFetching &&
    !preview.isError &&
    impact?.can_leave &&
    impact.blockers.length === 0;
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setReason('');
        onOpenChange(next);
      }}
    >
      <DialogContent title={title} description={body} badge={{ icon, tone: 'danger' }}>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready && impact)
              onConfirm(reason.trim() || defaultReason, impact.membership_revision);
          }}
        >
          {preview.isFetching ? (
            <p role="status">{t('common.loading')}</p>
          ) : preview.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">
              {t('crew.departure.failed')}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void preview.refetch()}
              >
                {t('common.retry')}
              </Button>
            </div>
          ) : (
            impact && (
              <div className="grid gap-2 rounded-xl bg-surface-muted p-3 text-sm">
                {impact.blockers.map(({ kind, count }) => (
                  <p role="alert" className="text-danger" key={kind}>
                    {t(
                      // A newer server may name a reason this version has no words for.
                      i18n.exists(`crew.departure.blockers.${kind}`)
                        ? `crew.departure.blockers.${kind}`
                        : 'crew.departure.blockers.other',
                    )}{' '}
                    {count > 1 ? `(${count})` : ''}
                  </p>
                ))}
                {impact.packing_items.count > 0 && (
                  <p>
                    {t('crew.departure.packing', { count: impact.packing_items.count })}{' '}
                    {impact.packing_items.titles.join(', ')}
                  </p>
                )}
                {impact.waived_contributions && impact.waived_contributions.count > 0 && (
                  <p>
                    {t('crew.departure.waived', {
                      count: impact.waived_contributions.count,
                      amount: formatVnd(impact.waived_contributions.amount, i18n.language),
                    })}
                  </p>
                )}
                {ready && !impact.packing_items.count && !impact.waived_contributions?.count && (
                  <p>{t('crew.departure.ready')}</p>
                )}
              </div>
            )
          )}
          <Field label={t('crew.reason')} hint={t('crew.reasonHint')}>
            {(control) => (
              <Textarea
                {...control}
                rows={2}
                maxLength={500}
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
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="danger" loading={pending} disabled={!ready}>
              {confirm}
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
