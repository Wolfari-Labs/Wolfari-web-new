import { useState, type FormEvent, type ReactNode } from 'react';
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
import type { CreatedInvitation } from '../crew-repository';
import { crewError } from '../crew-model';
import { useCrewWrite } from '../queries';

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

export function InviteDialog({ tripId, trigger }: { tripId: string; trigger: ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'EMAIL' | 'LINK'>('EMAIL');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedInvitation | null>(null);
  const invite = useCrewWrite(
    tripId,
    (repo, revision, input: { type: 'EMAIL'; email: string } | { type: 'LINK' }) =>
      repo.invite(tripId, revision, input),
  );

  function reset() {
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
    invite.mutate(mode === 'EMAIL' ? { type: 'EMAIL', email } : { type: 'LINK' }, {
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
            {created.link && <CopyField label={t('crew.invite.link')} value={created.link} />}
            {created.joinCode && (
              <CopyField label={t('crew.invite.code')} value={created.joinCode} />
            )}
            <p className="text-sm text-muted-foreground">{t('crew.invite.linkHint')}</p>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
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
                    placeholder="ban@example.com"
                    onChange={(event) => setEmail(event.target.value)}
                  />
                )}
              </Field>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">{t('crew.invite.linkExplain')}</p>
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
                    {t(`crew.departure.blockers.${kind}`)} {count > 1 ? `(${count})` : ''}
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
