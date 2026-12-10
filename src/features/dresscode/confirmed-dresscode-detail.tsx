import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, MapPin, Maximize2, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { buildDresscodeBoardItems } from './dresscode-board-model';
import { useDresscodeCopy } from './dresscode-copy';
import { outfitDisplayName, scopeText } from './dresscode-model';
import { outfitScopeReady } from './outfit-context-model';
import { OutfitThumbnail } from './outfit-thumbnail';
import { ReferenceGallery } from './reference-media';
import type {
  Command,
  Decision,
  DresscodeRepository,
  Proposal,
  Scope,
  Workflow,
} from './dresscode-types';
import styles from './confirmed-dresscode-detail.module.css';

/** Read-only presentation of the exact rules and reference selected by the group. */
export function ConfirmedDresscodeDetail({
  proposal,
  decision,
  state,
  repository,
  busy,
  canDismiss,
  onCommand,
  onEdit,
  onClose,
  onCloseAutoFocus,
}: {
  proposal: Proposal;
  decision: Decision;
  state: Workflow;
  repository: DresscodeRepository;
  busy: boolean;
  canDismiss: boolean;
  onCommand: (command: Command) => Promise<void>;
  onEdit: () => void;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const paletteHeading = useId();
  const noteHeading = useId();
  const noticesHeading = useId();
  const item = buildDresscodeBoardItems(state).find(
    (candidate) => candidate.proposal?.id === proposal.id,
  );
  const garment = decision.values.GARMENT;
  const color = decision.values.COLOR;
  const heroMediaId = item?.garment?.media_ids?.[0];
  const heroReferenceImage = item?.garment?.reference_image;
  const canViewImage =
    garment?.mode !== 'FREE' &&
    (heroMediaId
      ? Boolean(repository.media)
      : heroReferenceImage?.usage_status === 'REFERENCE_ONLY' && Boolean(heroReferenceImage.url));
  const title =
    garment && 'name' in garment
      ? outfitDisplayName(garment.name)
      : garment?.mode === 'FREE'
        ? copy.modes.FREE
        : proposal.title;
  const activities = state.activities.filter((activity) => {
    if (proposal.scope_type === 'ACTIVITY') return activity.id === proposal.target_id;
    if (proposal.scope_type !== 'TRIP' && activity.plan_date !== proposal.plan_date) return false;
    if (proposal.scope_type === 'SESSION' && activity.session !== proposal.session) return false;
    return proposal.selection_mode !== 'SELECTED' || proposal.activity_ids.includes(activity.id);
  });
  const scope: Scope = {
    scope_type: proposal.scope_type,
    target_id: proposal.target_id,
    plan_date: proposal.plan_date,
    session: proposal.session,
    selection_mode: proposal.selection_mode,
    activity_ids: proposal.activity_ids,
  };
  const notices = useQuery({
    queryKey: [
      'dresscode-detail-notices',
      state.trip_id,
      JSON.stringify(scope),
      state.plan_version,
    ],
    queryFn: ({ signal }) => {
      if (!repository.notices) throw new Error('Dresscode guidance unavailable');
      return repository.notices(state.trip_id, scope, signal);
    },
    enabled: Boolean(repository.notices) && outfitScopeReady(scope),
    retry: false,
  });
  const guidance = notices.data as
    | { by_activity?: { activity_id: string; all?: { title: string; message: string }[] }[] }
    | undefined;
  const coveredIds = new Set(activities.map((activity) => activity.id));
  const messages = [
    ...new Set(
      (guidance?.by_activity ?? [])
        .filter((activity) => coveredIds.has(activity.activity_id))
        .flatMap((activity) => (activity.all ?? []).map((notice) => notice.message.trim()))
        .filter(Boolean),
    ),
  ];
  const activity = proposal.scope_type === 'ACTIVITY' ? activities[0] : undefined;
  const date = activity?.plan_date ?? proposal.plan_date;
  const session = activity?.session ?? proposal.session;
  const formattedDate = date
    ? new Intl.DateTimeFormat(english ? 'en-GB' : 'vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${date}T00:00:00Z`))
    : null;
  const when =
    [session ? copy.sessions[session] : null, formattedDate].filter(Boolean).join(' · ') ||
    copy.scopes[proposal.scope_type];
  const where = activities.map((entry) => entry.title).join(' · ');
  const winners = proposal.questions.flatMap((question) => {
    if (question.attribute === 'GARMENT') return item?.garment ? [item.garment] : [];
    const matches = question.options.filter(
      (option) => JSON.stringify(option.value) === JSON.stringify(decision.values.COLOR),
    );
    return matches.length === 1 ? matches : [];
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && canDismiss) onClose();
      }}
    >
      <DialogContent
        title={proposal.title}
        description={scopeText(proposal, state, copy)}
        variant="cover"
        closeDisabled={!canDismiss}
        onCloseAutoFocus={onCloseAutoFocus}
        className={`${styles.dialog} sm:w-[min(94vw,48rem)]`}
      >
        <div className={styles.hero}>
          <OutfitThumbnail
            name={title}
            repository={repository}
            tripId={state.trip_id}
            mediaId={heroMediaId}
            referenceImage={heroReferenceImage}
            version={state.plan_version}
            free={garment?.mode === 'FREE'}
            decorative={false}
            className={styles.heroImage}
          />
          {canViewImage && (
            <Dialog>
              <DialogTrigger asChild>
                <button
                  type="button"
                  className={styles.zoomButton}
                  aria-label={english ? 'View original Dresscode image' : 'Xem ảnh gốc Dresscode'}
                  title={english ? 'View original image' : 'Xem ảnh gốc'}
                >
                  <Maximize2 aria-hidden="true" />
                </button>
              </DialogTrigger>
              <DialogContent
                title={english ? 'Original Dresscode image' : 'Ảnh gốc Dresscode'}
                variant="cover"
                className={styles.imageDialog}
              >
                <OutfitThumbnail
                  name={title}
                  repository={repository}
                  tripId={state.trip_id}
                  mediaId={heroMediaId}
                  referenceImage={heroReferenceImage}
                  version={state.plan_version}
                  decorative={false}
                  fit="contain"
                  original
                  className={styles.fullImage}
                />
              </DialogContent>
            </Dialog>
          )}
          <span className={styles.status}>{copy.confirmed}</span>
          <p className={styles.eyebrow}>{english ? 'Clothing style' : 'Phong cách trang phục'}</p>
          <h2 className={styles.title}>{title}</h2>
          <div className={styles.metadata}>
            <p>
              <CalendarDays aria-hidden="true" />
              {date ? <time dateTime={date}>{when}</time> : <span>{when}</span>}
            </p>
            {where && (
              <p>
                <MapPin aria-hidden="true" />
                <span>{where}</span>
              </p>
            )}
          </div>
        </div>
        <div className={styles.body}>
          {canViewImage && <p className="text-xs text-muted-foreground">{copy.outfitImageHint}</p>}
          {color && (
            <section aria-labelledby={paletteHeading}>
              <h3 id={paletteHeading} className={styles.heading}>
                {english ? 'Selected colour palette' : 'Bảng màu đã chọn'}
              </h3>
              {color.mode === 'FIXED' ? (
                <div className={styles.palette}>
                  <div
                    aria-hidden="true"
                    className={styles.swatch}
                    style={{ backgroundColor: color.primary_color.hex }}
                  />
                  <div className={styles.colorInfo}>
                    <span className={styles.colorName}>
                      {color.primary_color.name_vi || color.primary_color.hex}
                    </span>
                    <span className={styles.hex}>{color.primary_color.hex}</span>
                  </div>
                </div>
              ) : (
                <div className={styles.colorMode} data-mode={color.mode}>
                  <span aria-hidden="true" />
                  <span>{copy.modes[color.mode]}</span>
                </div>
              )}
            </section>
          )}
          {winners.some((option) => option.description) && (
            <div className={styles.descriptions}>
              {winners.map((option) =>
                option.description ? <p key={option.id}>{option.description}</p> : null,
              )}
            </div>
          )}
          {proposal.instruction && (
            <section className={styles.noteSection} aria-labelledby={noteHeading}>
              <div className={styles.note}>
                <h3 id={noteHeading} className={styles.heading}>
                  {english ? 'General note' : 'Ghi chú chung'}
                </h3>
                <p>{proposal.instruction}</p>
              </div>
            </section>
          )}
        </div>
        {messages.length > 0 && (
          <section className={styles.notices} aria-labelledby={noticesHeading}>
            <h3 id={noticesHeading} className={styles.heading}>
              <TriangleAlert aria-hidden="true" />
              {english ? 'Please note' : 'Lưu ý'}
            </h3>
            <ul>
              {messages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </section>
        )}
        {winners.some((winner) => winner.media_ids?.length) && (
          <div className={styles.extra}>
            {winners.map((winner) => (
              <ReferenceGallery
                key={winner.id}
                repository={repository}
                tripId={state.trip_id}
                mediaIds={winner.media_ids ?? []}
                version={state.plan_version}
                owner={state.permissions.can_confirm}
                disabled={busy}
                onCommand={state.permissions.can_vote ? onCommand : undefined}
              />
            ))}
          </div>
        )}
        <div className={styles.footer}>
          {state.permissions.can_edit && (
            <Button
              size="sm"
              variant="outline"
              className="rounded-xl"
              disabled={busy}
              onClick={onEdit}
            >
              {copy.change}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="rounded-xl"
            disabled={!canDismiss}
            onClick={onClose}
          >
            {copy.close}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
