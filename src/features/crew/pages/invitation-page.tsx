import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MailOpen } from 'lucide-react';
import { CalendarDays, UserRound } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { authSearch } from '@/features/auth/auth-links';
import { useSession } from '@/features/auth/session';
import { formatTripRange } from '@/lib/format';
import { crewError } from '../crew-model';
import type { InvitationKey } from '../crew-repository';
import { useAnswerInvitation, useInvitationPreview } from '../queries';
import { celebrate } from '@/components/brand/confetti';

import { VerificationGate } from '@/features/auth/verification-gate';
import { readInvitation, forgetInvitation } from '../invitation-link';

export function InvitationPage() {
  const [initial] = useState(readInvitation);
  return (
    <VerificationGate>
      <InvitationContent initial={initial} />
    </VerificationGate>
  );
}

function InvitationContent({ initial }: { initial: InvitationKey | null }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { status } = useSession();
  const [code, setCode] = useState('');
  const [key, setKey] = useState(initial);
  const preview = useInvitationPreview(status === 'authenticated' ? key : null);
  const answer = useAnswerInvitation();

  function submitCode(event: FormEvent) {
    event.preventDefault();
    if (code.trim()) {
      forgetInvitation();
      setKey({ code: code.trim() });
    }
  }

  function respond(accept: boolean) {
    if (!key) return;
    answer.mutate(
      { key, accept },
      {
        onSuccess: (tripId) => {
          forgetInvitation();
          if (accept && tripId) {
            celebrate();
            toast({
              title: t('invitation.joined', { trip: preview.data?.trip_name }),
              tone: 'success',
            });
            navigate(`/app/trips/${tripId}`, { replace: true });
          } else {
            toast({ title: t('invitation.declined') });
            navigate('/app', { replace: true });
          }
        },
        onError: (failure) => toast({ title: t(crewError(failure)), tone: 'error' }),
      },
    );
  }

  let body;
  if (status === 'loading') body = <LoadingState />;
  else if (status !== 'authenticated')
    body = (
      <div className="grid justify-items-center gap-4 text-center">
        <p className="text-muted-foreground">{t('invitation.signIn')}</p>
        <Button asChild>
          <Link
            to={{
              pathname: '/invitations',
              search: authSearch('login', '/invitations'),
            }}
          >
            <UserRound aria-hidden="true" />
            {t('invitation.signInButton')}
          </Link>
        </Button>
      </div>
    );
  else if (!key || preview.isError)
    body = (
      <form onSubmit={submitCode} className="grid gap-4">
        {preview.isError && (
          <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
            {t(
              crewError(preview.error).startsWith('invitation.')
                ? crewError(preview.error)
                : 'invitation.invalid',
            )}
          </p>
        )}
        <Field label={t('invitation.code')} hint={t('invitation.codeHint')}>
          {(control) => (
            <Input
              {...control}
              value={code}
              autoComplete="off"
              autoCapitalize="characters"
              placeholder="ABCD-EFGH"
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              className="text-center font-mono text-lg tracking-[0.2em]"
            />
          )}
        </Field>
        <Button type="submit" disabled={!code.trim()}>
          {t('invitation.open')}
        </Button>
      </form>
    );
  else if (preview.isPending) body = <LoadingState />;
  else {
    const data = preview.data;
    const open = data.status === 'PENDING';
    body = (
      <div className="grid gap-5">
        <div className="rounded-2xl bg-surface-muted p-5 text-center">
          <p className="text-sm text-muted-foreground">
            {t('invitation.from', { name: data.inviter_display_name })}
          </p>
          <p className="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-ink">
            {data.trip_name}
          </p>
          {data.trip_start_at && data.trip_end_at && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <CalendarDays className="size-4" aria-hidden="true" />
              {formatTripRange(
                data.trip_start_at,
                data.trip_end_at,
                data.trip_timezone ?? 'Asia/Ho_Chi_Minh',
                i18n.language,
              )}
            </p>
          )}
        </div>
        {data.already_member && data.trip_id ? (
          <Button asChild>
            <Link to={`/app/trips/${encodeURIComponent(data.trip_id)}`} onClick={forgetInvitation}>
              {t('invitation.goToTrip')}
            </Link>
          </Button>
        ) : open ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" disabled={answer.isPending} onClick={() => respond(false)}>
              {t('invitation.decline')}
            </Button>
            <Button loading={answer.isPending} onClick={() => respond(true)}>
              {t('invitation.accept')}
            </Button>
          </div>
        ) : (
          <p role="status" className="text-center text-sm text-muted-foreground">
            {t(`invitation.closed.${data.status}`)}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto grid min-h-[70dvh] max-w-md place-content-center px-4 py-16">
      <section className="w-full rounded-[28px] border border-border bg-surface p-7 shadow-card">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
          <MailOpen className="size-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-center text-xl font-extrabold text-ink">
          {t('invitation.title')}
        </h1>
        <div className="mt-6">{body}</div>
      </section>
    </div>
  );
}
