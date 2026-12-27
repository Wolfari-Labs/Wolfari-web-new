import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Ticket } from 'lucide-react';
import { celebrate } from '@/components/brand/confetti';
import { CalendarDays } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { CodeField, type CodeFault } from '@/components/ui/code-field';
import { LoadingState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { TextAction } from '@/features/auth/auth-fields';
import { authSearch } from '@/features/auth/auth-links';
import { useSession } from '@/features/auth/session';
import { VerificationGate } from '@/features/auth/verification-gate';
import { isApiError } from '@/lib/api/client';
import { INVITE_CODE, writeCode } from '@/lib/code-entry';
import { formatTripRange } from '@/lib/format';
import { crewError } from '../crew-model';
import type { InvitationKey } from '../crew-repository';
import { forgetInvitation, readInvitation, rememberInvitation } from '../invitation-link';
import { useAnswerInvitation, useInvitationPreview } from '../queries';
import styles from './invitation-page.module.css';

/** Time to see the stamp land before the trip opens. */
const STAMP_MS = 1400;

const codeOf = (key: InvitationKey | null) => (key && 'code' in key ? key.code : null);

/** No such invitation: a wrong code, or a link that was replaced. */
const isGone = (error: unknown) =>
  isApiError(error) && (error.status === 400 || error.status === 404);

function previewError(error: unknown, typed: boolean) {
  if (isApiError(error, 'RESOURCE_EXHAUSTED')) return 'invitation.codeWait' as const;
  if (isGone(error))
    return typed ? ('invitation.codeWrong' as const) : ('invitation.invalid' as const);
  return crewError(error);
}

export function InvitationPage() {
  const [initial] = useState(readInvitation);
  return (
    <VerificationGate>
      <InvitationContent initial={initial} />
    </VerificationGate>
  );
}

/**
 * A ticket: the code goes on the front, then it turns over to show the invitation. A link opens on
 * the back at once. Someone signed out can type the code first; it is kept while they log in.
 */
function InvitationContent({ initial }: { initial: InvitationKey | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { status } = useSession();
  const signedIn = status === 'authenticated';
  const [key, setKey] = useState(initial);
  const [code, setCode] = useState(() =>
    INVITE_CODE.clean(codeOf(initial) ?? '').slice(0, INVITE_CODE.length),
  );
  const [typo, setTypo] = useState<CodeFault | null>(null);
  /** The cells are turning. */
  const [looking, setLooking] = useState(false);
  /** Back to the front to type another code; the old invitation stays on the back meanwhile. */
  const [putAway, setPutAway] = useState(false);
  const [joinedTrip, setJoinedTrip] = useState<string | null>(null);
  const preview = useInvitationPreview(signedIn ? key : null);
  const answer = useAnswerInvitation();

  const waiting = key !== null && signedIn && preview.isPending;
  const failed = key !== null && signedIn && preview.isLoadingError && !looking && !putAway;
  const open = joinedTrip !== null || (key !== null && !looking && !putAway && !failed);
  const typed = codeOf(key) !== null;
  const fault = useMemo<CodeFault | null>(
    () => typo ?? (failed ? { text: t(previewError(preview.error, typed)) } : null),
    [failed, preview.error, t, typed, typo],
  );

  // An invitation that can no longer be answered is not worth opening again on the next visit.
  const over = preview.data ? preview.data.status !== 'PENDING' : isGone(preview.error);
  useEffect(() => {
    if (over) forgetInvitation();
  }, [over]);

  useEffect(() => {
    if (!joinedTrip) return;
    const timer = window.setTimeout(
      () => void navigate(tripPath(joinedTrip), { replace: true }),
      STAMP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [joinedTrip, navigate]);

  function edit(next: string) {
    setCode(next);
    setTypo(null);
    if (failed) setPutAway(true);
  }

  function look(event: FormEvent) {
    event.preventDefault();
    if (looking) return;
    const left = INVITE_CODE.length - code.length;
    if (left > 0)
      return setTypo({
        text: code ? t('invitation.codeShort', { count: left }) : t('invitation.codeEmpty'),
        at: code.length,
      });
    const next = { code: writeCode(code, INVITE_CODE) };
    if (signedIn) forgetInvitation();
    else rememberInvitation(next);
    if (codeOf(key) === next.code && preview.isError) void preview.refetch();
    setKey(next);
    setTypo(null);
    setPutAway(false);
    setLooking(true);
  }

  function startOver() {
    forgetInvitation();
    setCode('');
    setTypo(null);
    setPutAway(true);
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
            setJoinedTrip(tripId);
          } else {
            toast({ title: t('invitation.declined') });
            void navigate('/app', { replace: true });
          }
        },
        onError: (failure) => toast({ title: t(crewError(failure)), tone: 'error' }),
      },
    );
  }

  // A link was followed, or someone has just logged in: nothing was typed, so nothing turns.
  const arriving = status === 'loading' || (waiting && !looking && !putAway);

  return (
    <div className="grid min-h-[70dvh] place-content-center px-4 pt-10 pb-4">
      {arriving ? (
        <LoadingState label={key ? t('invitation.looking') : undefined} />
      ) : (
        <TurningTicket
          open={open}
          front={
            <Card
              top={
                <form noValidate onSubmit={look}>
                  <h1 className={styles.title}>
                    {t('invitation.enter.title')}
                    <span>{t('invitation.enter.accent')}</span>
                  </h1>
                  <div className={styles.entry}>
                    <CodeField
                      label={t('invitation.code')}
                      kind={INVITE_CODE}
                      value={code}
                      onChange={edit}
                      fault={fault}
                      hint={t('invitation.codeHint')}
                      ready={!open}
                      spin={looking ? { waiting, onEnd: () => setLooking(false) } : undefined}
                    />
                  </div>
                  <Button
                    type="submit"
                    aria-busy={looking || undefined}
                    className="mt-3 min-h-14 w-full text-base"
                  >
                    {t(looking ? 'invitation.looking' : 'invitation.open')}
                  </Button>
                </form>
              }
              stub={
                <p>
                  <b className="text-ink">{t('invitation.noCode')}</b> {t('invitation.noCodeHint')}
                </p>
              }
            />
          }
          back={
            key &&
            (signedIn ? (
              preview.data && (
                <InvitationCard
                  invitation={preview.data}
                  joinedTrip={joinedTrip}
                  busy={answer.isPending}
                  onRespond={respond}
                  onOther={startOver}
                />
              )
            ) : (
              <GuestCard code={codeOf(key)} onOther={startOver} />
            ))
          }
        />
      )}
    </div>
  );
}

const tripPath = (tripId: string) => `/app/trips/${encodeURIComponent(tripId)}`;

function InvitationCard({
  invitation,
  joinedTrip,
  busy,
  onRespond,
  onOther,
}: {
  invitation: NonNullable<ReturnType<typeof useInvitationPreview>['data']>;
  joinedTrip: string | null;
  busy: boolean;
  onRespond: (accept: boolean) => void;
  onOther: () => void;
}) {
  const { t, i18n } = useTranslation();
  const mine = joinedTrip ?? (invitation.already_member ? invitation.trip_id : null);
  return (
    <Card
      top={
        <div className="grid justify-items-center gap-1.5 text-center">
          <h1 className="sr-only">{t('invitation.title')}</h1>
          <span className="mb-2.5 grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
            <Ticket className="size-6" aria-hidden="true" />
          </span>
          <p className="text-muted-foreground">
            {t('invitation.from', { name: invitation.inviter_display_name })}
          </p>
          <h2 className={styles.trip}>{invitation.trip_name}</h2>
          {invitation.trip_start_at && invitation.trip_end_at && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <CalendarDays className="size-4" aria-hidden="true" />
              {formatTripRange(
                invitation.trip_start_at,
                invitation.trip_end_at,
                invitation.trip_timezone ?? 'Asia/Ho_Chi_Minh',
                i18n.language,
              )}
            </p>
          )}
          {joinedTrip && (
            <span className={styles.stamp} aria-hidden="true">
              {t('invitation.stamp')}
            </span>
          )}
        </div>
      }
      stub={
        mine ? (
          <>
            <p role="status" className="font-bold text-success">
              {joinedTrip
                ? t('invitation.joined', { trip: invitation.trip_name })
                : t('invitation.alreadyMember')}
            </p>
            <Button asChild className="mt-3 min-h-14 w-full text-base">
              <Link to={tripPath(mine)} replace onClick={forgetInvitation} data-first="">
                {t('invitation.goToTrip')}
              </Link>
            </Button>
          </>
        ) : invitation.status === 'PENDING' ? (
          <>
            <div className="grid grid-cols-[1fr_1.5fr] gap-2.5">
              <Button
                variant="outline"
                className="min-h-13 px-3"
                disabled={busy}
                onClick={() => onRespond(false)}
              >
                {t('invitation.decline')}
              </Button>
              <Button
                className="min-h-13 px-3"
                loading={busy}
                onClick={() => onRespond(true)}
                data-first=""
              >
                {t('invitation.accept')}
              </Button>
            </div>
            <OtherCode question={t('invitation.wrongTrip')} disabled={busy} onClick={onOther} />
          </>
        ) : (
          <>
            <p role="status" className="font-semibold text-ink">
              {t(`invitation.closed.${invitation.status}`)}
            </p>
            <Button className="mt-3 min-h-14 w-full text-base" onClick={onOther} data-first="">
              {t('invitation.otherCode')}
            </Button>
          </>
        )
      }
    />
  );
}

function GuestCard({ code, onOther }: { code: string | null; onOther: () => void }) {
  const { t } = useTranslation();
  const signIn = (mode: 'login' | 'register') => ({
    pathname: '/invitations',
    search: authSearch(mode, '/invitations'),
  });
  return (
    <Card
      top={
        <div className="text-center">
          <h1 className={styles.title}>
            {t('invitation.guest.title')}
            <span>{t('invitation.guest.accent')}</span>
          </h1>
          {code && <p className={styles.chip}>{code}</p>}
          <p className="text-balance text-muted-foreground">
            {t(code ? 'invitation.guest.kept' : 'invitation.guest.keptLink')}
          </p>
        </div>
      }
      stub={
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <Button asChild variant="outline" className="min-h-13 px-3">
              <Link to={signIn('register')} preventScrollReset>
                {t('invitation.guest.register')}
              </Link>
            </Button>
            <Button asChild className="min-h-13 px-3">
              <Link to={signIn('login')} preventScrollReset data-first="">
                {t('nav.login')}
              </Link>
            </Button>
          </div>
          <OtherCode question={t('invitation.guest.wrongCode')} onClick={onOther} />
        </>
      }
    />
  );
}

function OtherCode({
  question,
  ...button
}: {
  question: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <p className="mt-2 text-[15px]">
      {question} <TextAction {...button}>{t('invitation.otherCode')}</TextAction>
    </p>
  );
}

/** Two sides in one place. Only the side facing the reader can be used. */
function TurningTicket({
  open,
  front,
  back,
}: {
  open: boolean;
  front: ReactNode;
  back: ReactNode;
}) {
  const ticket = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  // The keyboard follows the ticket: to the main button on the back, or to the code on the front.
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    ticket.current
      ?.querySelector<HTMLElement>(
        open ? '[data-side=back] [data-first]' : '[data-side=front] input',
      )
      ?.focus({ preventScroll: true });
  }, [open]);
  return (
    <div className={styles.view}>
      <div ref={ticket} className={styles.ticket} data-open={open || undefined}>
        <div className={styles.side} data-side="front" inert={open}>
          {front}
        </div>
        <div className={styles.side} data-side="back" inert={!open}>
          {back}
        </div>
      </div>
    </div>
  );
}

/** One side of the ticket: the main part, a line to tear along, and the stub. */
function Card({ top, stub }: { top: ReactNode; stub: ReactNode }) {
  return (
    <section className={styles.card}>
      <div className={styles.top}>{top}</div>
      <div className={styles.cut} aria-hidden="true" />
      <div className={styles.stub}>{stub}</div>
    </section>
  );
}
