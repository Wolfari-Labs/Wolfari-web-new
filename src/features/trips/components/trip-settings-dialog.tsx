import { lazy, Suspense, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Crown, FolderCog, Send, X, type LucideIcon } from 'lucide-react';
import {
  BellRing,
  FileDown,
  ImagePlus,
  Info,
  Link2,
  PencilLine,
  Settings,
  Share2,
  Users,
} from '@/components/brand/icons';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Glide } from '@/components/ui/glide';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/card';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { EMAIL_PATTERN } from '@/features/auth/auth-links';
import { useSession } from '@/features/auth/session';
import { CopyField } from '@/features/crew/components/crew-dialogs';
import { crewError } from '@/features/crew/crew-model';
import type { CreatedInvitation } from '@/features/crew/crew-repository';
import { useCrewWrite } from '@/features/crew/queries';
import { localDate } from '@/features/plan/itinerary-model';
import { RevisionReview } from '@/features/plan/components/revision-review';
import { isApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { useTripMembers, useTripSettings } from '../queries';
import { settingsSections, type TripSettingsSection } from '../trip-settings-sections';
import type { Trip, TripChange } from '../trips-repository';
import { useCoverPick } from '../use-cover-pick';
import { BudgetInput } from './budget-input';
import { PlanExport } from './plan-export';
import { Cover as CoverImage } from './trip-card';
import { TripManagement } from './trip-lifecycle';
import { TripReminders } from './trip-reminders';
import { leave, type Way } from './trip-settings-motion';
import motion from './trip-settings-motion.module.css';
import { TripOverlapNotice } from './trip-overlap-notice';

const ShareSettings = __WOLFARI_DEMO__
  ? lazy(async () => ({
      default: (await import('@/features/share/components/share-settings')).ShareSettings,
    }))
  : null;

const ICONS: Record<TripSettingsSection, LucideIcon> = {
  details: PencilLine,
  members: Users,
  export: FileDown,
  share: Share2,
  reminders: BellRing,
  manage: FolderCog,
};
const eyebrow = 'text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase';

/** A readable reason for a rejected trip change; moved dates get their own explanation. */
function settingsError(error: unknown) {
  if (
    isApiError(error, 'STATE_CONFLICT') &&
    (error.details as { reason?: string } | null)?.reason === 'TRIP_RANGE_CONFLICT'
  )
    return 'workspace.settings.rangeConflict' as const;
  if (isApiError(error, 'VERSION_CONFLICT')) return 'workspace.settings.conflict' as const;
  return errorMessageKey(error);
}

function SectionHeading({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mb-6">
      <h3 className="text-xl font-extrabold tracking-[-0.02em] text-ink">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

/** The cover on the left of the details: changes save at once, apart from the form. */
function CoverTile({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const { cover, pick } = useCoverPick(trip, setError);

  return (
    <div className="grid content-start gap-2">
      <span className="text-sm font-semibold">{t('workspace.settings.cover')}</span>
      <div className="group relative aspect-[4/3] overflow-hidden rounded-[22px] bg-surface-muted">
        <CoverImage trip={trip} large className="size-full object-cover" />
        {!trip.cover_image_available && (
          <span className="absolute top-3 left-3 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-white backdrop-blur-sm">
            {t('workspace.settings.coverDefault')}
          </span>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/50 to-transparent p-3 pt-10">
          <button
            type="button"
            disabled={cover.isPending}
            onClick={() => input.current?.click()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white/90 text-sm font-semibold whitespace-nowrap text-ink shadow-sm backdrop-blur-sm transition-colors hover:bg-white disabled:opacity-70"
          >
            <ImagePlus className="size-4" aria-hidden="true" />
            {cover.isPending
              ? t('common.loading')
              : trip.cover_image_available
                ? t('workspace.settings.coverChange')
                : t('workspace.settings.coverPick')}
          </button>
        </div>
        {trip.cover_image_available && (
          <button
            type="button"
            disabled={cover.isPending}
            aria-label={t('workspace.settings.coverRemove')}
            title={t('workspace.settings.coverRemove')}
            onClick={() =>
              cover.mutate(null, {
                onSuccess: () => toast({ title: t('workspace.settings.coverRemoved') }),
                onError: (failure) => setError(t(errorMessageKey(failure))),
              })
            }
            className="absolute top-3 right-3 grid size-9 place-items-center rounded-full bg-black/50 text-white backdrop-blur-sm hover:bg-black/70"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png"
        className="sr-only"
        tabIndex={-1}
        aria-label={t('workspace.settings.coverPick')}
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <p className="text-xs text-muted-foreground">{t('workspace.settings.coverHint')}</p>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function Details({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const { t } = useTranslation();
  const { update } = useTripSettings(trip.id);
  const firstDay = localDate(trip.start_at, trip.timezone);
  const lastDay = localDate(new Date(Date.parse(trip.end_at) - 1), trip.timezone);
  const [base, setBase] = useState(trip);
  const [name, setName] = useState(trip.name);
  const [description, setDescription] = useState(trip.description ?? '');
  const [start, setStart] = useState(firstDay);
  const [end, setEnd] = useState(lastDay);
  const [budget, setBudget] = useState(trip.budget_amount ?? '');
  const [error, setError] = useState<string | null>(null);

  const originalStart = localDate(base.start_at, base.timezone);
  const originalEnd = localDate(new Date(Date.parse(base.end_at) - 1), base.timezone);
  const stale =
    base.name !== trip.name ||
    base.description !== trip.description ||
    base.start_at !== trip.start_at ||
    base.end_at !== trip.end_at ||
    base.timezone !== trip.timezone ||
    base.budget_amount !== trip.budget_amount;
  const money = budget.replace(/\D/g, '').replace(/^0+/, '');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (stale || update.isPending) return;
    if (!name.trim()) return setError(t('validation.required', { field: t('trips.form.name') }));
    if (!start || !end || end < start) return setError(t('validation.endAfterStart'));
    const change: TripChange = {};
    if (name.trim() !== trip.name) change.name = name;
    if ((description.trim() || null) !== trip.description) change.description = description;
    if (start !== firstDay || end !== lastDay) {
      change.startDate = start;
      change.endDate = end;
    }
    if ((money || null) !== trip.budget_amount) change.budgetAmount = money || null;
    if (Object.keys(change).length === 0) return onDone();
    setError(null);
    update.mutate(
      { trip, change },
      {
        onSuccess: () => {
          toast({ title: t('workspace.settings.saved'), tone: 'success' });
          onDone();
        },
        onError: (failure) => setError(t(settingsError(failure))),
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <Body>
        <SectionHeading
          title={t('workspace.settings.detailsTitle')}
          hint={t('workspace.settings.detailsHint')}
        />
        {stale && (
          <RevisionReview
            key={`${trip.plan_version}:${trip.export_revision}`}
            fields={[
              {
                id: 'name',
                label: t('trips.form.name'),
                before: base.name,
                mine: name.trim(),
                latest: trip.name,
              },
              {
                id: 'description',
                label: t('trips.form.notes'),
                before: base.description ?? '',
                mine: description.trim(),
                latest: trip.description ?? '',
              },
              {
                id: 'budget',
                label: t('trips.form.budget'),
                before: base.budget_amount ?? '',
                mine: money,
                latest: trip.budget_amount ?? '',
              },
              {
                id: 'dates',
                label: t('planSafety.schedule'),
                before: [originalStart, originalEnd, base.timezone].join(' · '),
                mine: [start, end, base.timezone].join(' · '),
                latest: [firstDay, lastDay, trip.timezone].join(' · '),
              },
            ]}
            onApply={(keep) => {
              if (!keep('name')) setName(trip.name);
              if (!keep('description')) setDescription(trip.description ?? '');
              if (!keep('budget')) setBudget(trip.budget_amount ?? '');
              if (!keep('dates')) {
                setStart(firstDay);
                setEnd(lastDay);
              }
              setBase(trip);
              setError(null);
            }}
          />
        )}
        <fieldset
          disabled={stale || update.isPending}
          className="grid min-w-0 gap-6 md:grid-cols-[15rem_minmax(0,1fr)] md:gap-7"
        >
          <CoverTile trip={trip} />
          <div className="grid min-w-0 content-start gap-5">
            <Field label={t('trips.form.name')}>
              {(control) => (
                <Input
                  {...control}
                  value={name}
                  maxLength={200}
                  onChange={(event) => setName(event.target.value)}
                  className="h-12 text-base font-semibold"
                />
              )}
            </Field>
            <div className="grid gap-2">
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-start">
                <Field label={t('trips.form.startDate')}>
                  {(control) => (
                    <DatePicker
                      {...control}
                      label={t('trips.form.startDate')}
                      value={start}
                      rangeEnd={end}
                      onChange={(day) => {
                        setStart(day);
                        if (day && end && end < day) setEnd('');
                      }}
                    />
                  )}
                </Field>
                <ArrowRight
                  className="hidden size-5 text-muted-foreground sm:mt-10 sm:block"
                  aria-hidden="true"
                />
                <Field label={t('trips.form.endDate')}>
                  {(control) => (
                    <DatePicker
                      {...control}
                      label={t('trips.form.endDate')}
                      value={end}
                      min={start || undefined}
                      rangeStart={start}
                      onChange={setEnd}
                    />
                  )}
                </Field>
              </div>
              {(start !== firstDay || end !== lastDay) && (
                <TripOverlapNotice
                  startDate={start}
                  endDate={end}
                  excludeId={trip.id}
                  timeZone={trip.timezone}
                />
              )}
            </div>
            <Field label={t('trips.form.budget')}>
              {(control) => <BudgetInput {...control} value={budget} onChange={setBudget} />}
            </Field>
            <Field label={t('trips.form.notes')}>
              {(control) => (
                <Textarea
                  {...control}
                  rows={3}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              )}
            </Field>
            {error && (
              <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
          </div>
        </fieldset>
      </Body>
      <footer className="flex justify-end gap-2 border-t border-border bg-surface px-5 py-4 sm:px-7">
        <Button type="button" variant="outline" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={stale} loading={update.isPending}>
          {t('common.save')}
        </Button>
      </footer>
    </form>
  );
}

function Members({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const { profile } = useSession();
  const members = useTripMembers(trip.id);
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<CreatedInvitation | null>(null);
  const invite = useCrewWrite(
    trip.id,
    (repo, revision, input: { type: 'EMAIL'; email: string } | { type: 'LINK' }) =>
      repo.invite(trip.id, revision, input),
  );
  const canInvite = trip.permissions.can_invite && !trip.archived_at;
  const crew = [...(members.data ?? [])].sort((first, second) =>
    first.role === 'OWNER' ? -1 : second.role === 'OWNER' ? 1 : 0,
  );

  function sendEmail(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) return setError(t('validation.email'));
    setError(null);
    invite.mutate(
      { type: 'EMAIL', email },
      {
        onSuccess: () => {
          toast({ title: t('crew.invite.sent', { email: email.trim() }), tone: 'success' });
          setEmail('');
        },
        onError: (failure) => setError(t(crewError(failure))),
      },
    );
  }

  return (
    <Body>
      <SectionHeading
        title={t('workspace.settings.membersTitle')}
        hint={t('workspace.settings.membersHint')}
      />
      <div className="grid gap-6">
        {canInvite ? (
          <>
            <div className="grid gap-2">
              <p className={eyebrow}>{t('crew.invite.link')}</p>
              {link?.link ? (
                <div className="grid gap-2">
                  <CopyField label={t('workspace.settings.linkReady')} value={link.link} />
                  {link.joinCode && (
                    <CopyField label={t('crew.invite.code')} value={link.joinCode} />
                  )}
                  <p className="text-xs text-muted-foreground">{t('crew.invite.linkHint')}</p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border p-3 pl-4">
                  <Link2 className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                    {t('crew.invite.linkExplain')}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    loading={invite.isPending && invite.variables?.type === 'LINK'}
                    onClick={() =>
                      invite.mutate(
                        { type: 'LINK' },
                        {
                          onSuccess: (result) => setLink(result),
                          onError: (failure) => setError(t(crewError(failure))),
                        },
                      )
                    }
                  >
                    {t('crew.invite.makeLink')}
                  </Button>
                </div>
              )}
            </div>

            <form onSubmit={sendEmail} noValidate className="grid gap-2">
              <label htmlFor="trip-settings-invite" className={eyebrow}>
                {t('workspace.settings.inviteEmail')}
              </label>
              <div className="flex gap-2 rounded-2xl border border-border p-1.5 pl-2 focus-within:border-primary">
                <Input
                  id="trip-settings-invite"
                  type="email"
                  autoComplete="off"
                  placeholder="ban@example.com"
                  value={email}
                  aria-invalid={error ? true : undefined}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setError(null);
                  }}
                  className="min-w-0 flex-1 border-0 focus-visible:ring-0"
                />
                <Button
                  type="submit"
                  className="shrink-0"
                  disabled={!email.trim()}
                  loading={invite.isPending && invite.variables?.type === 'EMAIL'}
                >
                  <Send aria-hidden="true" />
                  {t('crew.invite.send')}
                </Button>
              </div>
              {error && (
                <p role="alert" className="text-sm font-medium text-danger">
                  {error}
                </p>
              )}
            </form>
          </>
        ) : (
          <p className="rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
            {t('workspace.settings.cannotInvite')}
          </p>
        )}

        <div className="grid gap-2">
          <p className={eyebrow}>{t('workspace.settings.membersCount', { count: crew.length })}</p>
          {members.isPending ? (
            <Skeleton className="h-32 rounded-2xl" />
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
              {crew.map((member) => {
                const self = member.user_id === profile?.id;
                const name =
                  member.display_name ?? `${t('fund.member')} ${member.user_id.slice(0, 4)}`;
                return (
                  <li key={member.id} className="flex items-center gap-3 px-4 py-3">
                    <Avatar name={name} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">
                        {name}
                        {self && (
                          <span className="ml-1.5 font-medium text-muted-foreground">
                            ({t('crew.badges.you')})
                          </span>
                        )}
                      </span>
                    </span>
                    {member.role === 'OWNER' && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                        <Crown className="size-3" aria-hidden="true" />
                        {t('crew.badges.owner')}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex gap-3 rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            {t('workspace.settings.manageHint')}{' '}
            <Link to={`/app/trips/${trip.id}/crew`} className="font-semibold text-primary">
              {t('workspace.settings.openCrew')}
            </Link>
          </p>
        </div>
      </div>
    </Body>
  );
}

/** The scrolling content of one section. */
function Body({ children }: { children: ReactNode }) {
  return (
    <div className={cn(motion.body, 'min-h-0 flex-1 overflow-y-auto p-5 sm:p-7')}>{children}</div>
  );
}

/**
 * Trip settings in a dialog: rarely used, so it opens over the page instead of taking a tab.
 * `section` (null when closed) picks the part shown; parts this person may not use fall back to
 * the first one they may.
 */
export function TripSettingsDialog({
  trip,
  section: requested,
  onSectionChange,
}: {
  trip: Trip;
  section: TripSettingsSection | null;
  onSectionChange: (section: TripSettingsSection | null) => void;
}) {
  const { t } = useTranslation();
  const sections = settingsSections(trip);
  const section = requested && sections.includes(requested) ? requested : sections[0];
  // How the shown section was reached; null right after opening, when the window itself moves.
  const [way, setWay] = useState<Way | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const close = () => {
    setWay(null);
    onSectionChange(null);
  };
  const choose = (item: TripSettingsSection) => {
    if (!section || item === section) return;
    const next = sections.indexOf(item) > sections.indexOf(section) ? 'on' : 'back';
    leave(stage.current, next);
    setWay(next);
    onSectionChange(item);
  };
  const label = (item: TripSettingsSection) =>
    item === 'manage'
      ? t('tripAccount.lifecycle.section')
      : item === 'export'
        ? t('tripAccount.pdf.section')
        : item === 'reminders'
          ? t('tripAccount.reminders.section')
          : item === 'share'
            ? t('share.section')
            : t(`workspace.settings.sections.${item}`);

  const nav = (
    <div
      role="tablist"
      aria-label={t('workspace.settings.title')}
      aria-orientation="vertical"
      className="relative isolate flex gap-1.5 overflow-x-auto border-b border-border p-3 sm:flex-col sm:overflow-visible sm:border-r sm:border-b-0 sm:bg-surface-muted/50 sm:p-4"
    >
      <Glide className="rounded-2xl bg-surface shadow-sm ring-1 ring-border" />
      {sections.map((item) => {
        const active = section === item;
        const Icon = ICONS[item];
        return (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => choose(item)}
            className={cn(
              'flex h-14 shrink-0 items-center gap-3 rounded-2xl px-2.5 pr-4 text-[15px] font-semibold text-muted-foreground transition-colors duration-200 hover:text-foreground',
              active && 'text-ink',
            )}
          >
            <span
              className={cn(
                'grid size-9 place-items-center rounded-xl border border-border bg-surface-muted transition-colors duration-200',
                active && 'border-ink bg-ink text-surface',
              )}
            >
              <Icon className="size-[18px]" aria-hidden="true" />
            </span>
            {label(item)}
          </button>
        );
      })}
    </div>
  );

  return (
    <Dialog
      open={requested !== null && section !== undefined}
      onOpenChange={(next) => !next && close()}
    >
      <DialogContent
        variant="panel"
        icon={Settings}
        title={t('workspace.settings.title')}
        description={trip.name}
        className="sm:h-[min(88dvh,46rem)] sm:w-[min(94vw,68rem)]"
      >
        <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] sm:grid-cols-[14rem_minmax(0,1fr)] sm:grid-rows-1">
          {nav}
          <div
            ref={stage}
            role="tabpanel"
            aria-label={label(section ?? 'export')}
            className={cn(motion.stage, 'relative flex min-h-0 min-w-0 flex-col overflow-hidden')}
          >
            <div
              key={section}
              data-part=""
              data-way={way ?? undefined}
              className={cn(motion.part, 'flex min-h-0 flex-1 flex-col')}
            >
              {section === 'details' ? (
                <Details trip={trip} onDone={close} />
              ) : section === 'members' ? (
                <Members trip={trip} />
              ) : section === 'export' ? (
                <Body>
                  <SectionHeading
                    title={t('tripAccount.pdf.title')}
                    hint={t('tripAccount.pdf.hint')}
                  />
                  <PlanExport trip={trip} />
                </Body>
              ) : ShareSettings && section === 'share' ? (
                <Body>
                  <SectionHeading title={t('share.title')} hint={t('share.hint')} />
                  <Suspense>
                    <ShareSettings trip={trip} />
                  </Suspense>
                </Body>
              ) : section === 'reminders' ? (
                <Body>
                  <SectionHeading
                    title={t('tripAccount.reminders.title')}
                    hint={t('tripAccount.reminders.hint')}
                  />
                  <TripReminders trip={trip} />
                </Body>
              ) : section === 'manage' ? (
                <Body>
                  <SectionHeading
                    title={t('tripAccount.lifecycle.title')}
                    hint={t('tripAccount.lifecycle.hint')}
                  />
                  <TripManagement trip={trip} onDone={close} />
                </Body>
              ) : null}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
