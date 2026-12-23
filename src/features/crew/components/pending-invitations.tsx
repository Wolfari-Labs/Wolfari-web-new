import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MailPlus } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { retryAction, toast } from '@/components/ui/toaster';
import { formatTripRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { InvitationPreview } from '../crew-repository';
import { useAnswerInvitation, useMyInvitations } from '../queries';
import { celebrate } from '@/components/brand/confetti';

/** Fallback for invitations without a trip time zone. */
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * EMAIL invitations waiting for the signed-in user's verified email, answered in place. Shows
 * nothing while loading, on error or when there are none, so the dashboard stays quiet.
 */
export function PendingInvitations({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const mine = useMyInvitations();
  const answer = useAnswerInvitation();
  const [pending, setPending] = useState<{ id: string; accept: boolean } | null>(null);
  const items = mine.data ?? [];
  if (items.length === 0) return null;

  function respond(invite: InvitationPreview, accept: boolean) {
    setPending({ id: invite.id, accept });
    answer.mutate(
      { key: { invitationId: invite.id }, accept },
      {
        onSuccess: (tripId) => {
          toast({
            title: accept
              ? t('invitation.joined', { trip: invite.trip_name })
              : t('invitation.declined'),
            tone: 'success',
          });
          if (accept) celebrate();
          if (accept && tripId) void navigate(`/app/trips/${tripId}`);
        },
        onError: (error) =>
          toast({
            title: t(errorMessageKey(error)),
            tone: 'error',
            action: retryAction(() => respond(invite, accept)),
          }),
        onSettled: () => setPending(null),
      },
    );
  }

  return (
    <section
      aria-labelledby="pending-invitations"
      className={cn(
        'rounded-[22px] border border-primary/25 bg-primary-soft/60 p-4 sm:p-5',
        className,
      )}
    >
      <h2
        id="pending-invitations"
        className="flex items-center gap-2 text-base font-extrabold text-ink"
      >
        <MailPlus className="size-5 text-primary" aria-hidden="true" />
        {t('invitation.pending', { count: items.length })}
      </h2>
      <ul className="mt-3 grid gap-2">
        {items.map((invite) => {
          const busy = pending?.id === invite.id;
          const dates =
            invite.trip_start_at && invite.trip_end_at
              ? formatTripRange(
                  invite.trip_start_at,
                  invite.trip_end_at,
                  invite.trip_timezone ?? localZone(),
                  i18n.language,
                )
              : null;
          return (
            <li
              key={invite.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-surface p-3 sm:p-4"
            >
              <div className="min-w-0 flex-[1_1_15rem] [overflow-wrap:anywhere]">
                <p className="font-bold text-ink">{invite.trip_name}</p>
                <p className="text-sm text-muted-foreground">
                  {[t('invitation.from', { name: invite.inviter_display_name }), dates]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="ml-auto flex max-w-full flex-wrap justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending !== null}
                  loading={busy && !pending.accept}
                  onClick={() => respond(invite, false)}
                >
                  {t('invitation.decline')}
                </Button>
                <Button
                  size="sm"
                  disabled={pending !== null}
                  loading={busy && pending.accept}
                  onClick={() => respond(invite, true)}
                >
                  {t('invitation.accept')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
