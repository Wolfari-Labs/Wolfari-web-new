import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CalendarDays, Check, Lock, MapPin, Palette, Plane, Plus, Shirt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ApiError, isApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { tripDates } from '@/features/plan/itinerary-model';
import { DressImage } from '@/features/plan/components/dress-image';
import type { Trip } from '@/features/trips/trips-repository';
import { useDresscodeCopy, type DresscodeCopy } from './dresscode-copy';
import { DresscodeEditor, selectClass, type Finish } from './dresscode-editor';
import { DresscodeCreateChoice } from './dresscode-create-choice';
import { DresscodeBoard } from './dresscode-board';
import { buildDresscodeBoardItems } from './dresscode-board-model';
import { DresscodeEmptyState } from './dresscode-empty-state';
import { DresscodeExploreStyles } from './dresscode-explore-styles';
import { DresscodeSuggestionFlow } from './dresscode-suggestion-flow';
import styles from './dresscode-surface.module.css';
import pollStyles from './dresscode-poll-dialog.module.css';
import cancelStyles from './dresscode-cancellation.module.css';
import { ConfirmedDresscodeDetail } from './confirmed-dresscode-detail';
import {
  canEndProposal,
  effectiveDecision,
  latestRound,
  isReplacement,
  missingAttributes,
  winningOptions,
  scopeVersion,
  scopeText,
  outfitDisplayName,
  validSelection,
  combinedOptions,
  hasCombinedOptions,
  matchedCombination,
} from './dresscode-model';
import { useDresscode, useDresscodeCommands } from './dresscode-queries';
import { ReferenceGallery } from './reference-media';
import { OutfitCard } from './outfit-card';
import { OutfitThumbnail } from './outfit-thumbnail';
import type { OutfitDiscoveryIntent } from './outfit-discovery-model';
import { PhotoProposalDialog } from './photo-proposal-dialog';
import { CombinationBallot } from './combination-ballot';
import { CombinationProposalDialog } from './combination-proposal-dialog';
import { dresscodeDomainError } from './dresscode-errors';
import { normalizeLegacyDresscodes, type LegacyDresscode } from './legacy-dresscodes';
import type {
  Attribute,
  Command,
  Decision,
  DraftInput,
  DresscodeRepository,
  Proposal,
  Rule,
  Scope,
  OutfitColor,
  OutfitSuggestion,
  Workflow,
} from './dresscode-types';

function cancellationText(proposal: Proposal | undefined, copy: DresscodeCopy) {
  const status = proposal?.status;
  const poll = status === 'VOTING' || status === 'CLOSED';
  const description =
    status === 'CONFIRMED'
      ? copy.cancelConfirmedDescription
      : status === 'CLOSED'
        ? copy.cancelClosedDescription
        : poll
          ? copy.cancelDescription
          : copy.cancelDraftDescription;
  const keepsCurrent =
    proposal &&
    isReplacement(proposal) &&
    (status === 'DRAFT' || status === 'VOTING' || status === 'CLOSED');
  return {
    title: poll ? copy.cancelQuestion : copy.cancelDresscodeQuestion,
    action: poll ? copy.cancelProposal : copy.cancelDresscode,
    description: keepsCurrent ? `${description} ${copy.cancelReplacementKept}` : description,
    keep: poll ? copy.keepProposal : copy.keepDresscode,
  };
}

function CancellationSummary({
  action,
  title,
  description,
}: {
  action: string;
  title: string;
  description: string;
}) {
  return (
    <>
      <p className={cancelStyles.label}>{action}:</p>
      <p className={cancelStyles.name}>{title}</p>
      <p className={cancelStyles.description} aria-hidden="true">
        {description}
      </p>
    </>
  );
}

export function RuleSummary({ rule }: { rule: Rule | null | undefined }) {
  const { copy } = useDresscodeCopy();
  if (!rule) return <span className="text-muted-foreground">{copy.noOfficial}</span>;
  if (rule.mode === 'FIXED')
    return (
      <span className="inline-flex items-center gap-2">
        <span
          aria-hidden="true"
          className="size-5 shrink-0 rounded-full border border-input"
          style={{ backgroundColor: rule.primary_color.hex }}
        />
        {rule.primary_color.name_vi || rule.primary_color.hex}
      </span>
    );
  if ('name' in rule)
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        {outfitDisplayName(rule.name)}
        <Badge tone={rule.mode === 'REQUIRED' ? 'warning' : 'neutral'}>
          {copy.modes[rule.mode]}
        </Badge>
      </span>
    );
  return <span>{copy.modes[rule.mode]}</span>;
}

function savedScopeText(dress: LegacyDresscode, state: Workflow, copy: DresscodeCopy) {
  if (dress.scope_type === 'ACTIVITY')
    return (
      state.activities.find((activity) => activity.id === dress.target_id)?.title ?? copy.activity
    );
  return [
    copy.scopes[dress.scope_type],
    dress.plan_date,
    dress.session ? copy.sessions[dress.session] : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function navigateOutfits(event: KeyboardEvent<HTMLDivElement>) {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement) || target.getAttribute('role') !== 'radio') return;
  const movement = ['ArrowRight', 'ArrowDown'].includes(event.key)
    ? 1
    : ['ArrowLeft', 'ArrowUp'].includes(event.key)
      ? -1
      : 0;
  if (!movement && event.key !== 'Home' && event.key !== 'End') return;
  const cards = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]'),
  ].filter((card) => !card.disabled);
  if (!cards.length) return;
  event.preventDefault();
  const index = cards.indexOf(target);
  const next =
    event.key === 'Home'
      ? cards[0]
      : event.key === 'End'
        ? cards.at(-1)
        : cards[(index + movement + cards.length) % cards.length];
  next?.focus();
  if (next?.getAttribute('aria-checked') !== 'true') next?.click();
}

export function ProposalDetail({
  proposal,
  state,
  busy,
  canDismiss = !busy,
  repository,
  now,
  onCommand,
  onEdit,
  onClose,
  onCloseAutoFocus,
}: {
  proposal: Proposal;
  state: Workflow;
  busy: boolean;
  canDismiss?: boolean;
  repository: DresscodeRepository;
  now: number;
  onCommand: (command: Command) => Promise<void>;
  onEdit: () => void;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { copy, language } = useDresscodeCopy();
  const [selection, setSelection] = useState<Partial<Record<Attribute, string>>>({});
  const [duration, setDuration] = useState(24);
  const [proposing, setProposing] = useState(false);
  const [confirmHintOpen, setConfirmHintOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const cancelTrigger = useRef<HTMLButtonElement>(null);
  const keepProposalButton = useRef<HTMLButtonElement>(null);
  const cancelRequest = useRef(false);
  const [expandedReferences, setExpandedReferences] = useState<Record<string, boolean>>({});
  const isCancelled = proposal.status === 'CANCELLED';
  const finalStatus = proposal.status === 'CONFIRMED' || isCancelled;
  const round = isCancelled ? proposal.rounds.at(-1) : latestRound(proposal);
  const questions = isCancelled ? (round?.questions ?? proposal.questions) : proposal.questions;
  const paired = hasCombinedOptions(questions);
  const isDraft = proposal.status === 'DRAFT';
  const replacement = isReplacement(proposal);
  const replacementVote = proposal.replacement_vote;
  const active = state.decisions.find(
    (decision) =>
      decision.active &&
      decision.proposal_id === proposal.id &&
      decision.scope_key === proposal.scope_key,
  );
  const historicalDecision = isCancelled
    ? state.decisions
        .filter(
          (decision) =>
            decision.proposal_id === proposal.id && decision.scope_key === proposal.scope_key,
        )
        .sort(
          (first, second) =>
            second.scope_version - first.scope_version || first.id.localeCompare(second.id),
        )[0]
    : undefined;
  const activePairs = active
    ? combinedOptions(proposal.questions).filter(
        (pair) =>
          JSON.stringify(pair.color.value) === JSON.stringify(active.values.COLOR) &&
          JSON.stringify(pair.garment.value) === JSON.stringify(active.values.GARMENT),
      )
    : [];
  const activePair = activePairs.length === 1 ? activePairs[0] : undefined;
  const base = effectiveDecision(state, proposal);
  const open = !finalStatus && round?.status === 'OPEN' && Date.parse(round.closes_at) > now;
  const canVote = Boolean(open && round?.eligible !== false && state.permissions.can_vote && !busy);
  const missing = missingAttributes(proposal, now);
  const selections = Object.fromEntries(
    proposal.required_attributes.map((attribute) => {
      const validLeaders = winningOptions(proposal, attribute, now);
      return [
        attribute,
        selection[attribute] ?? (validLeaders.length === 1 ? validLeaders[0] : ''),
      ];
    }),
  ) as Partial<Record<Attribute, string>>;
  const directProtected =
    Boolean(proposal.base_decision_id) ||
    Boolean(proposal.requires_revote_attributes?.length) ||
    proposal.required_attributes.some((attribute) => base?.origins[attribute] === 'POLL');
  const canConfirm =
    !finalStatus &&
    state.permissions.can_confirm &&
    !busy &&
    proposal.can_confirm !== false &&
    (isDraft
      ? !directProtected &&
        proposal.required_attributes.every((a) => Boolean(selection[a])) &&
        (!paired || Boolean(matchedCombination(proposal.questions, selection)))
      : Boolean(
          round &&
          canEndProposal(proposal, round, now) &&
          validSelection(proposal, selections, now),
        ));
  const confirmHint = (() => {
    if (canConfirm) return undefined;
    if (busy) return copy.confirmProcessing;
    if (
      proposal.can_confirm === false &&
      proposal.cannot_confirm_reason === 'BASE_DECISION_CHANGED'
    )
      return copy.confirmBaseChanged;
    if (isDraft) {
      if (proposal.base_decision_id) return copy.replacementRequiresPoll;
      if (directProtected) return copy.directRequiresPoll;
      if (
        !proposal.required_attributes.every((attribute) => Boolean(selection[attribute])) ||
        (paired && !matchedCombination(proposal.questions, selection))
      )
        return copy.confirmChooseDraft;
    } else {
      if (!round) return copy.confirmNoPoll;
      if (!canEndProposal(proposal, round, now))
        return replacement ? copy.replacementWaitingDeadline : copy.wait;
      if (proposal.cannot_confirm_reason === 'REPLACEMENT_FULL_BALLOT_REQUIRED')
        return copy.replacementFullBallot;
      if (proposal.cannot_confirm_reason === 'DRESSCODE_UNCHANGED')
        return copy.replacementUnchanged;
      if (replacementVote && !replacementVote.has_majority) return copy.replacementNoMajority;
      if (missing.length) return copy.confirmMissingResults;
      if (!validSelection(proposal, selections, now))
        return paired ? copy.confirmChoosePair : copy.selectWinner;
    }
    return copy.confirmUnavailable;
  })();
  const cancelText = cancellationText(proposal, copy);
  const contentLocked = Boolean(proposal.content_locked || proposal.rounds.length);
  const garmentQuestion = proposal.questions.find((question) => question.attribute === 'GARMENT');
  const canPropose =
    state.permissions.can_vote &&
    (!isDraft || state.permissions.can_edit) &&
    !finalStatus &&
    ((isDraft && !contentLocked) || Boolean(open && round?.attributes.includes('GARMENT'))) &&
    Boolean(garmentQuestion && garmentQuestion.options.length < 10);
  const showBallot = proposal.status !== 'CONFIRMED';
  const canReround =
    state.permissions.can_edit &&
    !busy &&
    Boolean(
      round &&
      (!replacement || canEndProposal(proposal, round, now)) &&
      (round.status === 'CLOSED' ||
        (round.status === 'OPEN' && Date.parse(round.closes_at) <= now)),
    );
  const answers = (round?.attributes ?? []).flatMap((attribute) => {
    const optionId = selection[attribute] ?? round?.my_answers[attribute];
    return optionId ? [{ attribute, option_id: optionId }] : [];
  });
  const completeBallot = Boolean(
    round?.attributes.length &&
    answers.length === round.attributes.length &&
    answers.every((answer) =>
      (round.questions ?? proposal.questions)
        .find((question) => question.attribute === answer.attribute)
        ?.options.some((option) => option.id === answer.option_id),
    ) &&
    (!paired ||
      Boolean(
        matchedCombination(
          round?.questions ?? proposal.questions,
          Object.fromEntries(answers.map((answer) => [answer.attribute, answer.option_id])),
        ),
      )),
  );
  const hasSavedVote = Boolean(
    round?.attributes.some((attribute) => Boolean(round.my_answers[attribute])),
  );
  const voteChanged = answers.some(
    (answer) => answer.option_id !== round?.my_answers[answer.attribute],
  );
  const canSubmitVote = canVote && completeBallot && voteChanged;
  const run = (command: Command) => {
    void onCommand(command).catch(() => undefined);
  };
  async function cancelProposal() {
    if (busy || cancelRequest.current || !state.permissions.can_edit || isCancelled) return;
    cancelRequest.current = true;
    setCancelSubmitting(true);
    setCancelError(null);
    try {
      await onCommand({ kind: 'cancel', proposal_id: proposal.id });
      setCancelOpen(false);
    } catch (error) {
      setCancelError(dresscodeDomainError(error, copy) ?? copy.error);
    } finally {
      cancelRequest.current = false;
      setCancelSubmitting(false);
    }
  }
  const pairedInteractive = isDraft
    ? state.permissions.can_confirm && !busy
    : canVote &&
      Boolean(round?.attributes.includes('COLOR') && round.attributes.includes('GARMENT')) &&
      !proposal.ready_results.COLOR &&
      !proposal.ready_results.GARMENT;
  const canSelectPairResult =
    !finalStatus &&
    Boolean(round && canEndProposal(proposal, round, now)) &&
    state.permissions.can_confirm &&
    !busy;
  const pairAnswers = Object.fromEntries(
    (['COLOR', 'GARMENT'] as const).map((attribute) => [
      attribute,
      isCancelled
        ? round?.my_answers[attribute]
        : (selection[attribute] ??
          (pairedInteractive ? round?.my_answers[attribute] : selections[attribute])),
    ]),
  );
  const selectedPair = matchedCombination(round?.questions ?? proposal.questions, pairAnswers);
  const pairLeaders = combinedOptions(round?.questions ?? proposal.questions)
    .filter(
      (pair) =>
        winningOptions(proposal, 'COLOR', now).includes(pair.color.id) &&
        winningOptions(proposal, 'GARMENT', now).includes(pair.garment.id),
    )
    .map((pair) => pair.id);
  const detailDecision = proposal.status === 'CONFIRMED' ? active : historicalDecision;
  const pairedPoll = showBallot && paired;
  const ScopeIcon =
    proposal.scope_type === 'TRIP'
      ? Plane
      : proposal.scope_type === 'ACTIVITY'
        ? MapPin
        : CalendarDays;
  const voteButton = open && (
    <Button
      size="sm"
      className="min-h-10 rounded-xl disabled:bg-border disabled:text-muted-foreground disabled:opacity-100"
      loading={busy}
      disabled={!canSubmitVote}
      onClick={() => {
        if (round && canSubmitVote) run({ kind: 'vote', poll_id: round.id, answers });
      }}
    >
      {hasSavedVote ? copy.changeVote : copy.vote}
    </Button>
  );
  const confirmButton = state.permissions.can_confirm && !finalStatus && (
    <Tooltip
      open={Boolean(confirmHint && confirmHintOpen)}
      onOpenChange={(value) => setConfirmHintOpen(Boolean(confirmHint) && value)}
    >
      <TooltipTrigger asChild>
        <span
          tabIndex={!canConfirm ? 0 : undefined}
          aria-label={
            !canConfirm ? (isDraft ? copy.saveConditions : copy.confirmConditions) : undefined
          }
          aria-disabled={!canConfirm || undefined}
          className={cn(
            'inline-flex rounded-xl focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none',
            !pairedPoll && 'w-full',
          )}
        >
          <Button
            size="sm"
            className={cn('min-h-10 rounded-xl', !pairedPoll && 'w-full')}
            loading={busy}
            disabled={!canConfirm}
            onClick={() =>
              run({
                kind: 'decide',
                proposal_id: proposal.id,
                direct: isDraft,
                selections: isDraft ? selection : selections,
                expected_scope_version: scopeVersion(state, proposal.scope_key),
              })
            }
          >
            {isDraft ? copy.saveNow : copy.confirm}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top">{confirmHint}</TooltipContent>
    </Tooltip>
  );
  const footerActions = (
    <>
      {state.permissions.can_edit && isDraft && !contentLocked && (
        <Button size="sm" className="rounded-xl" variant="outline" disabled={busy} onClick={onEdit}>
          {copy.edit}
        </Button>
      )}
      {active && state.permissions.can_edit && (
        <Button size="sm" className="rounded-xl" variant="outline" disabled={busy} onClick={onEdit}>
          {copy.change}
        </Button>
      )}
      {pairedPoll && confirmButton}
      {state.permissions.can_edit && !isCancelled && (
        <Button
          ref={cancelTrigger}
          size="sm"
          className="rounded-xl"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setCancelError(null);
            setCancelOpen(true);
          }}
        >
          {cancelText.action}
        </Button>
      )}
      <Button
        size="sm"
        className="rounded-xl text-primary"
        variant="ghost"
        disabled={!canDismiss}
        onClick={onClose}
      >
        {copy.close}
      </Button>
    </>
  );
  const cancelConfirmation = (
    <Dialog
      open={cancelOpen && state.permissions.can_edit && !isCancelled}
      onOpenChange={(value) => {
        if (!cancelRequest.current && canDismiss) setCancelOpen(value);
      }}
    >
      <DialogContent
        role="alertdialog"
        title={cancelText.title}
        description={<span className="sr-only">{cancelText.description}</span>}
        closeDisabled={cancelSubmitting || !canDismiss}
        className={cancelStyles.dialog}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          keepProposalButton.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (cancelTrigger.current?.isConnected) cancelTrigger.current.focus();
        }}
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          if (cancelRequest.current || !canDismiss) event.preventDefault();
        }}
      >
        <CancellationSummary
          action={cancelText.action}
          title={proposal.title}
          description={cancelText.description}
        />
        {cancelError && (
          <p role="alert" className="mt-3 text-sm text-warning">
            {cancelError}
          </p>
        )}
        <div className={cancelStyles.actions}>
          <Button
            ref={keepProposalButton}
            variant="outline"
            disabled={cancelSubmitting || !canDismiss}
            onClick={() => setCancelOpen(false)}
          >
            {cancelText.keep}
          </Button>
          <Button
            variant="danger"
            loading={cancelSubmitting}
            disabled={busy || !state.permissions.can_edit || isCancelled}
            onClick={() => void cancelProposal()}
          >
            {cancelText.action}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
  if (detailDecision)
    return (
      <ConfirmedDresscodeDetail
        proposal={proposal}
        decision={detailDecision}
        state={state}
        repository={repository}
        busy={busy}
        canDismiss={canDismiss}
        onCommand={onCommand}
        onEdit={onEdit}
        onCancel={
          !isCancelled
            ? (origin) => {
                cancelTrigger.current = origin;
                setCancelError(null);
                setCancelOpen(true);
              }
            : undefined
        }
        cancelConfirmation={cancelConfirmation}
        onClose={onClose}
        onCloseAutoFocus={onCloseAutoFocus}
      />
    );
  if (proposing && canPropose && paired)
    return (
      <CombinationProposalDialog
        proposal={proposal}
        state={state}
        repository={repository}
        busy={busy}
        canDismiss={canDismiss}
        onSend={onCommand}
        onClose={() => setProposing(false)}
      />
    );
  if (proposing && canPropose)
    return (
      <PhotoProposalDialog
        proposal={proposal}
        state={state}
        repository={repository}
        busy={busy}
        canDismiss={canDismiss}
        onSend={onCommand}
        onClose={() => setProposing(false)}
      />
    );
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && canDismiss) onClose();
      }}
    >
      <DialogContent
        title={proposal.title}
        description={scopeText(proposal, state, copy)}
        variant={pairedPoll ? 'cover' : 'default'}
        closeDisabled={!canDismiss}
        onCloseAutoFocus={onCloseAutoFocus}
        className={
          pairedPoll ? pollStyles.dialog : 'p-4 sm:w-[min(94vw,48rem)] sm:rounded-[20px] sm:p-5'
        }
      >
        {pairedPoll && (
          <div className={pollStyles.header}>
            <svg
              className={pollStyles.landscape}
              viewBox="0 0 260 88"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M10 79c20-7 36-32 58-33 13-1 20 6 33 2 15-4 22 7 37 0 17-8 29-24 43-20 14 4 27 23 38 20 16-5 30 21 41 27v13H10Z"
                fill="#c4e6d4"
                opacity=".72"
              />
              <path
                d="M52 81c19-7 33-16 48-15 17 1 29 9 44 1 19-10 26-30 44-22 16 7 20 16 33 14 14-2 25 10 39 17v12H52Z"
                fill="#a9d8bd"
                opacity=".4"
              />
              <path
                d="m3 57 14-11 10-3 10 12 12-5 11-12"
                stroke="#328960"
                strokeWidth=".8"
                strokeLinecap="round"
                strokeDasharray="2.5 3"
              />
              <path d="M67 35c0 4-5 9-5 9s-5-5-5-9a5 5 0 0 1 10 0Z" fill="#08784c" />
              <circle cx="62" cy="35" r="1.7" fill="white" />
              <path d="m79 29 3-3m-1 9 5-1m-5 6 3 1" stroke="#328960" />
            </svg>
            <span className={pollStyles.icon} aria-hidden="true">
              <Shirt strokeWidth={1.8} />
            </span>
            <div className={pollStyles.heading}>
              <h2 aria-hidden="true">{proposal.title}</h2>
              <span className={pollStyles.scope}>
                <ScopeIcon aria-hidden="true" />
                {scopeText(proposal, state, copy)}
              </span>
              {round && (
                <p className={pollStyles.deadline}>
                  <CalendarDays aria-hidden="true" />
                  <span>
                    {isCancelled
                      ? language === 'en'
                        ? 'Voting deadline: '
                        : 'Hạn bình chọn: '
                      : language === 'en'
                        ? 'Ends at '
                        : 'Kết thúc vào lúc '}
                    <time dateTime={round.closes_at}>
                      {new Intl.DateTimeFormat(language, {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      }).format(new Date(round.closes_at))}
                    </time>
                  </span>
                </p>
              )}
            </div>
          </div>
        )}
        <div className={pairedPoll ? pollStyles.scrollArea : undefined}>
          <div className="grid gap-4">
            {isCancelled && (
              <Badge tone="neutral" className="justify-self-start">
                {copy.cancelled}
              </Badge>
            )}
            {proposal.base_decision_id && !isCancelled && (
              <Badge tone="info" className="justify-self-start">
                {copy.replacement}
              </Badge>
            )}
            {replacement && !finalStatus && (
              <section className="grid gap-2 rounded-xl bg-info-soft p-3 text-sm">
                <p>{copy.replacementVoteRule}</p>
                {replacementVote && (
                  <p className="font-semibold">
                    {language === 'en'
                      ? `Needs at least ${replacementVote.required_votes}/${replacementVote.eligible_voter_count} members to approve the same option. Current strongest support: ${replacementVote.support_count}.`
                      : `Cần ít nhất ${replacementVote.required_votes}/${replacementVote.eligible_voter_count} thành viên chọn cùng một phương án. Số người cùng chọn nhiều nhất hiện tại: ${replacementVote.support_count}.`}
                  </p>
                )}
                {round && !canEndProposal(proposal, round, now) && (
                  <p>{copy.replacementWaitingDeadline}</p>
                )}
                {replacementVote?.deadline_reached && !replacementVote.has_majority && (
                  <p role="status">{copy.replacementNoMajority}</p>
                )}
                {proposal.cannot_confirm_reason === 'DRESSCODE_UNCHANGED' && (
                  <p role="status">{copy.replacementUnchanged}</p>
                )}
                {proposal.cannot_confirm_reason === 'REPLACEMENT_FULL_BALLOT_REQUIRED' && (
                  <p role="status">{copy.replacementFullBallot}</p>
                )}
              </section>
            )}
            {proposal.instruction && (
              <p className="text-sm whitespace-pre-wrap">{proposal.instruction}</p>
            )}
            {!active && base && !isCancelled && (
              <div className="grid gap-2 rounded-2xl border border-primary/20 bg-primary-soft/40 p-3 text-sm">
                <strong>{copy.effective}</strong>
                <RuleSummary rule={base.values.COLOR} />
                <RuleSummary rule={base.values.GARMENT} />
                <p>{copy.oldActive}</p>
              </div>
            )}
            {active && (
              <section className="grid gap-3">
                {paired ? (
                  <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-primary/25 bg-primary-soft/40 p-3">
                    <OutfitThumbnail
                      name={
                        active.values.GARMENT && 'name' in active.values.GARMENT
                          ? outfitDisplayName(active.values.GARMENT.name)
                          : copy.modes.FREE
                      }
                      repository={repository}
                      tripId={state.trip_id}
                      mediaId={activePair?.garment.media_ids?.[0]}
                      referenceImage={activePair?.garment.reference_image}
                      version={state.plan_version}
                      free={active.values.GARMENT?.mode === 'FREE'}
                      className="h-20 w-16 shrink-0 rounded-xl"
                    />
                    <div className="grid min-w-0 gap-1">
                      <strong className="text-xs text-primary">
                        {language === 'en' ? 'Selected Dresscode' : 'Phương án đã chốt'}
                      </strong>
                      {active.values.GARMENT?.mode === 'FREE' ? (
                        <span>
                          {language === 'en' ? 'Any clothing style' : 'Kiểu trang phục tự do'}
                        </span>
                      ) : (
                        <RuleSummary rule={active.values.GARMENT} />
                      )}
                      {active.values.COLOR?.mode === 'FREE' ? (
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="size-5 shrink-0 rounded-full border border-input"
                            style={{
                              background:
                                'conic-gradient(#ef8f8f, #ead878, #8ac5ae, #85a6dc, #bd98db, #ef8f8f)',
                            }}
                          />
                          {language === 'en' ? 'Any colour' : 'Màu tự do'}
                        </span>
                      ) : (
                        <RuleSummary rule={active.values.COLOR} />
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <strong className="mb-1 flex items-center gap-2 text-sm">
                        <Palette className="size-4" aria-hidden="true" />
                        {copy.color}
                      </strong>
                      <RuleSummary rule={active.values.COLOR} />
                    </div>
                    <div>
                      <strong className="mb-1 flex items-center gap-2 text-sm">
                        <Shirt className="size-4" aria-hidden="true" />
                        {copy.garment}
                      </strong>
                      <RuleSummary rule={active.values.GARMENT} />
                    </div>
                  </>
                )}
                {proposal.questions.flatMap((question) => {
                  const winner =
                    paired && activePair
                      ? question.attribute === 'COLOR'
                        ? activePair.color
                        : activePair.garment
                      : question.options.find(
                          (option) =>
                            JSON.stringify(option.value) ===
                            JSON.stringify(active.values[question.attribute]),
                        );
                  return winner
                    ? [
                        <div key={question.attribute} className="grid gap-2">
                          {winner.description && (
                            <p className="text-sm whitespace-pre-wrap">{winner.description}</p>
                          )}
                          {question.attribute === 'GARMENT' &&
                            !paired &&
                            winner.reference_image &&
                            !winner.media_ids?.length && (
                              <div className="grid max-w-64 gap-2">
                                <OutfitCard
                                  name={'name' in winner.value ? winner.value.name : winner.label}
                                  selected
                                  onSelect={() => undefined}
                                  repository={repository}
                                  tripId={state.trip_id}
                                  referenceImage={winner.reference_image}
                                  version={state.plan_version}
                                  disabled
                                  className="disabled:cursor-default disabled:opacity-100"
                                />
                                <p className="text-xs text-muted-foreground">
                                  {copy.outfitImageHint}
                                </p>
                              </div>
                            )}
                          <ReferenceGallery
                            repository={repository}
                            tripId={state.trip_id}
                            mediaIds={winner.media_ids ?? []}
                            version={state.plan_version}
                            owner={state.permissions.can_confirm}
                            disabled={busy}
                            onCommand={state.permissions.can_vote ? onCommand : undefined}
                          />
                        </div>,
                      ]
                    : [];
                })}
              </section>
            )}
            {round && showBallot && !pairedPoll && (
              <p className="text-xs text-muted-foreground">
                {isCancelled
                  ? language === 'en'
                    ? 'Voting deadline: '
                    : 'Hạn bình chọn: '
                  : language === 'en'
                    ? 'Ends at '
                    : 'Kết thúc vào lúc '}
                <time dateTime={round.closes_at}>
                  {new Intl.DateTimeFormat(language, {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  }).format(new Date(round.closes_at))}
                </time>
              </p>
            )}
            {open && round && canEndProposal(proposal, round, now) && (
              <p role="status" className="text-xs text-muted-foreground">
                {copy.stillOpen}
              </p>
            )}
            {showBallot && paired && (
              <>
                <CombinationBallot
                  proposal={proposal}
                  state={state}
                  repository={repository}
                  round={round}
                  selectedId={selectedPair?.id}
                  readOnly={isCancelled}
                  disabled={!pairedInteractive && !canSelectPairResult}
                  selectableIds={pairedInteractive ? undefined : pairLeaders}
                  showResults={Boolean(round)}
                  onSelect={(pair) =>
                    setSelection(
                      (isDraft || !open) && selectedPair?.id === pair.id
                        ? { COLOR: '', GARMENT: '' }
                        : { COLOR: pair.color.id, GARMENT: pair.garment.id },
                    )
                  }
                />
                {!finalStatus && !replacement && !isDraft && !open && !pairLeaders.length && (
                  <p className="text-xs text-muted-foreground">{copy.noVotes}</p>
                )}
                {!finalStatus && !open && pairLeaders.length > 1 && (
                  <p className="text-xs text-muted-foreground">{copy.selectWinner}</p>
                )}
              </>
            )}
            {showBallot &&
              !paired &&
              questions.map((question) => {
                const tally = round?.tally[question.attribute];
                const winnerIds = winningOptions(proposal, question.attribute, now);
                const isCurrentQuestion = Boolean(round?.attributes.includes(question.attribute));
                const ready = isCancelled ? undefined : proposal.ready_results[question.attribute];
                const counts = (ready ?? tally)?.counts;
                const options = [...question.options].sort(
                  (a, b) => (counts?.[b.id] ?? 0) - (counts?.[a.id] ?? 0),
                );
                const interactive = isDraft
                  ? state.permissions.can_confirm && !busy
                  : canVote && isCurrentQuestion && !ready;
                const myAnswer = round?.my_answers[question.attribute];
                const selected = isCancelled
                  ? myAnswer
                  : (selection[question.attribute] ??
                    (interactive ? myAnswer : selections[question.attribute]));
                const canSelectResult =
                  !finalStatus &&
                  Boolean(ready || (round && canEndProposal(proposal, round, now))) &&
                  state.permissions.can_confirm &&
                  !busy;
                const focusableOptions = options.filter(
                  (option) => interactive || (canSelectResult && winnerIds.includes(option.id)),
                );
                const focusOptionId = focusableOptions.some((option) => option.id === selected)
                  ? selected
                  : focusableOptions[0]?.id;
                return (
                  <fieldset
                    key={question.attribute}
                    role={question.attribute === 'GARMENT' ? 'radiogroup' : undefined}
                    aria-label={question.attribute === 'GARMENT' ? copy.garment : undefined}
                    className="grid gap-2"
                  >
                    <legend className="mb-2 text-sm font-bold">
                      {question.attribute === 'COLOR' ? copy.color : copy.garment}
                      {ready && (
                        <Badge tone="success" className="ml-2">
                          {copy.ready}
                        </Badge>
                      )}
                    </legend>
                    {question.attribute === 'GARMENT' && (
                      <p className="text-xs text-muted-foreground">{copy.outfitImageHint}</p>
                    )}
                    <div
                      className={
                        question.attribute === 'GARMENT'
                          ? 'grid grid-cols-2 items-start gap-3 sm:grid-cols-3'
                          : 'grid gap-2'
                      }
                      onKeyDown={question.attribute === 'GARMENT' ? navigateOutfits : undefined}
                    >
                      {options.map((option) => {
                        const canChooseWinner = canSelectResult && winnerIds.includes(option.id);
                        const count = counts?.[option.id] ?? 0;
                        if (question.attribute === 'GARMENT') {
                          const name =
                            'name' in option.value
                              ? outfitDisplayName(option.value.name)
                              : copy.modes[option.value.mode];
                          const variants =
                            'name' in option.value ? (option.value.accepted_variants ?? []) : [];
                          const detailId = `outfit-${proposal.id}-${option.id}`;
                          return (
                            <div key={option.id} className="grid min-w-0 gap-2">
                              <OutfitCard
                                name={name}
                                selected={selected === option.id}
                                onSelect={() =>
                                  setSelection({
                                    ...selection,
                                    [question.attribute]: selected === option.id ? '' : option.id,
                                  })
                                }
                                repository={repository}
                                tripId={state.trip_id}
                                mediaId={option.media_ids?.[0]}
                                referenceImage={option.reference_image}
                                version={state.plan_version}
                                free={option.value.mode === 'FREE'}
                                role="radio"
                                aria-checked={selected === option.id}
                                aria-label={[
                                  name,
                                  ...('name' in option.value
                                    ? [copy.modes[option.value.mode]]
                                    : []),
                                  ...variants,
                                ].join(' ')}
                                aria-describedby={detailId}
                                disabled={!interactive && !canChooseWinner}
                                tabIndex={focusOptionId === option.id ? 0 : -1}
                                className={cn(
                                  'w-full',
                                  isCancelled && 'disabled:cursor-default disabled:opacity-100',
                                )}
                              />
                              <div
                                id={detailId}
                                className="grid gap-1 px-1 text-xs text-muted-foreground"
                              >
                                {'name' in option.value && (
                                  <span>{copy.modes[option.value.mode]}</span>
                                )}
                                {option.description && (
                                  <p className="whitespace-pre-wrap">{option.description}</p>
                                )}
                                {variants.length > 0 && <p>{variants.join(' · ')}</p>}
                                <div className="flex flex-wrap items-center justify-between gap-1">
                                  {myAnswer === option.id && (
                                    <span className="inline-flex items-center gap-1 text-primary">
                                      <Check className="size-3" aria-hidden="true" />
                                      {copy.voted}
                                    </span>
                                  )}
                                  {round && (
                                    <span>
                                      {count} {copy.votes}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {Boolean(option.media_ids?.length) && (
                                <details
                                  className="min-w-0 text-xs text-muted-foreground"
                                  onToggle={(event) => {
                                    const expanded = event.currentTarget.open;
                                    setExpandedReferences((previous) => ({
                                      ...previous,
                                      [option.id]: expanded,
                                    }));
                                  }}
                                >
                                  <summary className="cursor-pointer px-1">
                                    {copy.images} · {option.media_ids?.length}
                                  </summary>
                                  {expandedReferences[option.id] && (
                                    <div className="mt-2">
                                      <ReferenceGallery
                                        repository={repository}
                                        tripId={state.trip_id}
                                        mediaIds={option.media_ids ?? []}
                                        version={state.plan_version}
                                        owner={!isCancelled && state.permissions.can_confirm}
                                        disabled={busy || isCancelled}
                                        onCommand={
                                          !isCancelled && state.permissions.can_vote
                                            ? onCommand
                                            : undefined
                                        }
                                      />
                                    </div>
                                  )}
                                </details>
                              )}
                            </div>
                          );
                        }
                        return (
                          <div key={option.id} className="grid gap-2">
                            <label
                              className={cn(
                                'flex min-h-12 items-start gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm transition-colors',
                                selected === option.id
                                  ? 'border-primary/40 bg-primary-soft/40'
                                  : 'hover:bg-surface-muted',
                              )}
                            >
                              <input
                                type="radio"
                                name={`ballot-${proposal.id}-${question.attribute}`}
                                value={option.id}
                                checked={selected === option.id}
                                disabled={!interactive && !canChooseWinner}
                                onChange={() =>
                                  setSelection({ ...selection, [question.attribute]: option.id })
                                }
                                className="mt-1"
                              />
                              <span className="grid min-w-0 flex-1 gap-1">
                                <RuleSummary rule={option.value} />
                                {option.description && (
                                  <span className="text-sm whitespace-pre-wrap text-muted-foreground">
                                    {option.description}
                                  </span>
                                )}
                                {(option.value.mode === 'REQUIRED' ||
                                  option.value.mode === 'RECOMMENDED') &&
                                  (option.value.accepted_variants?.length ?? 0) > 0 && (
                                    <span className="text-xs text-muted-foreground">
                                      {option.value.accepted_variants?.join(' · ')}
                                    </span>
                                  )}
                                {myAnswer === option.id && (
                                  <span className="inline-flex items-center gap-1 text-xs text-primary">
                                    <Check className="size-3" aria-hidden="true" />
                                    {copy.voted}
                                  </span>
                                )}
                              </span>
                              {round && (
                                <span className="shrink-0 text-xs text-muted-foreground">
                                  {count} {copy.votes}
                                </span>
                              )}
                            </label>
                            <ReferenceGallery
                              repository={repository}
                              tripId={state.trip_id}
                              mediaIds={option.media_ids ?? []}
                              version={state.plan_version}
                              owner={!isCancelled && state.permissions.can_confirm}
                              disabled={busy || isCancelled}
                              onCommand={
                                !isCancelled && state.permissions.can_vote ? onCommand : undefined
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                    {!finalStatus && !replacement && !isDraft && !open && !winnerIds.length && (
                      <p className="text-xs text-muted-foreground">{copy.noVotes}</p>
                    )}
                    {!finalStatus && !open && winnerIds.length > 1 && (
                      <p className="text-xs text-muted-foreground">{copy.selectWinner}</p>
                    )}
                  </fieldset>
                );
              })}
            {!paired && proposal.required_attributes.length === 2 && !finalStatus && (
              <p className="rounded-xl bg-info-soft p-3 text-sm">{copy.bothWait}</p>
            )}
            {canPropose && (
              <Button variant="outline" disabled={busy} onClick={() => setProposing(true)}>
                <Plus aria-hidden="true" />
                {paired
                  ? language === 'en'
                    ? 'Add a complete option'
                    : 'Thêm phương án hoàn chỉnh'
                  : copy.proposeOutfit}
              </Button>
            )}
            {open && canVote && !completeBallot && (
              <p className="text-xs text-muted-foreground">
                {paired
                  ? language === 'en'
                    ? 'Choose one complete option before voting.'
                    : 'Chọn một phương án hoàn chỉnh trước khi gửi phiếu.'
                  : copy.voteAll}
              </p>
            )}
            {!pairedPoll && voteButton}
            {open && !state.permissions.can_vote && (
              <p className="text-sm text-muted-foreground">{copy.notEligible}</p>
            )}
            {state.permissions.can_edit && !finalStatus && (isDraft || canReround) && (
              <div className="flex flex-wrap items-end gap-2">
                {replacement ? (
                  <p className="flex-1 text-xs text-muted-foreground">
                    {copy.replacementFixedDeadline}
                  </p>
                ) : (
                  <label className="grid flex-1 gap-1 text-xs font-semibold text-muted-foreground">
                    {copy.duration}
                    <select
                      className={selectClass}
                      value={duration}
                      disabled={busy}
                      onChange={(event) => setDuration(Number(event.target.value))}
                    >
                      <option value={1}>{copy.hour}</option>
                      <option value={24}>{copy.dayDuration}</option>
                      <option value={72}>{copy.threeDays}</option>
                    </select>
                  </label>
                )}
                <Button
                  size="sm"
                  className="min-h-10 rounded-xl"
                  variant="outline"
                  disabled={
                    busy || (isDraft && proposal.questions.some((q) => q.options.length < 2))
                  }
                  onClick={() =>
                    run({
                      kind: 'open',
                      proposal_id: proposal.id,
                      attributes:
                        isDraft || replacement
                          ? proposal.required_attributes
                          : missing.length
                            ? missing
                            : proposal.required_attributes,
                      closes_at: new Date(
                        Date.now() + (replacement ? 24 : duration) * 3_600_000,
                      ).toISOString(),
                    })
                  }
                >
                  {isDraft
                    ? copy.createPoll
                    : !replacement && missing.length
                      ? copy.reopen
                      : copy.revote}
                </Button>
              </div>
            )}
            {!pairedPoll && confirmButton}
            {!state.permissions.can_confirm && !finalStatus && (
              <p className="text-sm text-muted-foreground">{copy.ownerWait}</p>
            )}
            {!pairedPoll && (
              <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
                {footerActions}
              </div>
            )}
          </div>
        </div>
        {pairedPoll && (
          <div className={pollStyles.footer}>
            {footerActions}
            {voteButton}
          </div>
        )}
        {cancelConfirmation}
      </DialogContent>
    </Dialog>
  );
}

export function DresscodeWorkspace({
  repository,
  trip,
  fallback,
  initialDiscovery,
  renderLegacyCover,
}: {
  repository: DresscodeRepository;
  trip: Trip;
  fallback: ReactNode;
  initialDiscovery?: OutfitDiscoveryIntent;
  renderLegacyCover?: (dress: LegacyDresscode, version: number) => ReactNode;
}) {
  const { copy, language } = useDresscodeCopy();
  const query = useDresscode(repository, trip.id, trip.current_membership.user_id);
  const commands = useDresscodeCommands(repository, trip.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);
  const [actionReview, setActionReview] = useState<{
    proposalId: string;
    kind: 'cancel' | 'delete';
  } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const workspaceElement = useRef<HTMLDivElement>(null);
  const dialogOrigin = useRef<HTMLButtonElement | null>(null);
  const keepReviewButton = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<{
    initial?: Proposal;
    base?: Decision;
    finish?: 'direct' | 'poll';
    scope?: Scope;
    outfit?: OutfitSuggestion;
    color?: OutfitColor;
    title?: string;
    activityShortcut?: boolean;
    fromSuggestions?: boolean;
  } | null>(() =>
    initialDiscovery
      ? {
          finish: 'poll',
          scope: {
            scope_type: 'ACTIVITY',
            target_id: initialDiscovery.activity_id,
            selection_mode: 'ALL',
            activity_ids: [],
          },
          outfit: initialDiscovery.outfit,
        }
      : null,
  );
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const state = query.data;
  const choosingCreationMode = Boolean(editor && !editor.initial && !editor.base && !editor.finish);
  const locked = commands.isPending || commands.unknown || query.isError;
  if (!state && query.isPending)
    return (
      <div className="grid gap-3 p-6" role="status" aria-label={copy.title}>
        <Skeleton className="h-12" />
        <Skeleton className="h-40" />
      </div>
    );
  if (!state)
    return (
      <>
        <p role="status" className="mx-4 mt-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">
          {copy.unavailable}{' '}
          <Button size="sm" variant="ghost" onClick={() => void query.refetch()}>
            {copy.refresh}
          </Button>
        </p>
        {fallback}
      </>
    );
  const selected = state.proposals.find((p) => p.id === selectedId);
  const cancelling = actionReview?.kind === 'cancel';
  const reviewedProposal = state.proposals.find(
    (proposal) =>
      proposal.id === actionReview?.proposalId &&
      (cancelling ? proposal.status !== 'CANCELLED' : proposal.status === 'CANCELLED'),
  );
  const reviewCancelText = cancellationText(reviewedProposal, copy);
  const saved = normalizeLegacyDresscodes(state.legacy);
  const selectedSaved = saved.find((dress) => dress.id === selectedSavedId);
  const hasDresscodes = buildDresscodeBoardItems(state).length > 0;
  function startCreate(
    origin?: HTMLButtonElement,
    outfit?: OutfitSuggestion,
    color?: OutfitColor,
    title?: string,
  ) {
    if (locked || !state?.permissions.can_edit) return;
    dialogOrigin.current = origin ?? null;
    setSuggesting(false);
    setSelectedId(null);
    setSelectedSavedId(null);
    setEditor(outfit ? { outfit, color, title } : {});
  }
  function startEdit(initial: Proposal, origin?: HTMLButtonElement) {
    if (locked || !state?.permissions.can_edit) return;
    const proposingChange = initial.status === 'CONFIRMED' || Boolean(initial.base_decision_id);
    const base =
      initial.status === 'CONFIRMED'
        ? effectiveDecision(state, initial)
        : state.decisions.find((decision) => decision.id === initial.base_decision_id);
    if (initial.status === 'CONFIRMED' && base?.proposal_id !== initial.id) return;
    dialogOrigin.current = origin ?? dialogOrigin.current;
    setSuggesting(false);
    setSelectedId(null);
    setSelectedSavedId(null);
    setEditor({
      initial,
      ...(proposingChange ? { base, finish: 'poll' } : {}),
    });
  }
  function startSuggestions(origin: HTMLButtonElement) {
    if (locked || !state?.permissions.can_edit) return;
    dialogOrigin.current = origin;
    setSelectedId(null);
    setSelectedSavedId(null);
    setEditor(null);
    setSuggesting(true);
  }
  function closeCreation() {
    setEditor(null);
    setSuggesting(false);
  }
  function reviewProposalAction(
    proposal: Proposal,
    kind: 'cancel' | 'delete',
    origin?: HTMLButtonElement,
  ) {
    if (
      locked ||
      !state?.permissions.can_edit ||
      (kind === 'delete') !== (proposal.status === 'CANCELLED')
    )
      return;
    dialogOrigin.current = origin ?? null;
    setActionReview({ proposalId: proposal.id, kind });
  }
  function restoreDialogFocus(event: Event) {
    event.preventDefault();
    if (document.querySelector('[role="dialog"][data-state="open"]')) return;
    if (dialogOrigin.current?.isConnected) {
      dialogOrigin.current.focus();
      return;
    }
    // A deleted card no longer has an action button; return to the current view.
    const currentView = workspaceElement.current?.querySelector<HTMLButtonElement>(
      'button[aria-pressed="true"]',
    );
    (currentView ?? workspaceElement.current)?.focus();
  }
  async function run(command: Command) {
    if (!state || locked) return;
    if (
      command.kind === 'decide' &&
      command.direct &&
      state.proposals.find((proposal) => proposal.id === command.proposal_id)?.base_decision_id
    )
      throw new ApiError({ status: 409, code: 'DRESSCODE_CHANGE_REQUIRES_POLL' });
    await commands.execute(command, state.plan_version);
  }
  async function save(input: DraftInput, finish: Finish, duration: number) {
    if (!state || locked) return;
    const initial = editor?.initial;
    if (
      finish === 'direct' &&
      (editor?.base ||
        input.base_decision_id ||
        initial?.base_decision_id ||
        initial?.status === 'CONFIRMED')
    )
      throw new ApiError({ status: 409, code: 'DRESSCODE_CHANGE_REQUIRES_POLL' });
    const updating = initial?.status === 'DRAFT';
    const result = await commands.execute(
      {
        kind: 'save',
        ...(updating ? { proposalId: initial.id, expected_version: initial.version } : {}),
        input,
      },
      state.plan_version,
    );
    const proposalId = result.proposal_id ?? result.id;
    setEditor(null);
    setSuggesting(false);
    if (!proposalId) {
      await commands.refresh();
      return;
    }
    setSelectedId(proposalId);
    if (finish === 'poll')
      await commands.execute(
        {
          kind: 'open',
          proposal_id: proposalId,
          attributes: input.required_attributes,
          closes_at: new Date(Date.now() + duration * 3_600_000).toISOString(),
        },
        result.plan_version,
      );
    if (finish === 'direct') {
      // The server assigns option ids; re-read the saved draft before the second command.
      const saved = await repository.get(trip.id);
      const proposal = saved.proposals.find((p) => p.id === proposalId);
      if (!proposal) return;
      await commands.execute(
        {
          kind: 'decide',
          proposal_id: proposalId,
          direct: true,
          selections: Object.fromEntries(
            proposal.questions.map((q) => [q.attribute, q.options[0]?.id]),
          ),
          expected_scope_version: scopeVersion(saved, proposal.scope_key),
        },
        saved.plan_version,
      );
    }
  }
  const error = commands.error;
  const errorCopy = commands.unknown
    ? copy.unknown
    : (dresscodeDomainError(error, copy) ??
      (isApiError(error) && error.status === 409
        ? copy.conflict
        : isApiError(error) && error.status === 403
          ? copy.forbidden
          : copy.error));
  return (
    <div
      ref={workspaceElement}
      tabIndex={-1}
      aria-label={copy.title}
      className={cn('flex h-full min-h-0 flex-col', styles.workspace)}
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-4">
          {!state.permissions.can_confirm && (
            <p className="mx-4 mt-4 flex items-center gap-2 text-sm text-muted-foreground sm:mx-5">
              <Lock className="size-4" aria-hidden="true" />
              {copy.readOnly}
            </p>
          )}
          {(error || query.isError) && (
            <div
              role="alert"
              className="mx-4 mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning sm:mx-5"
            >
              <span className="flex-1">{query.isError ? copy.conflict : errorCopy}</span>
              <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
                {copy.refresh}
              </Button>
              {commands.unknown && (
                <Button
                  size="sm"
                  disabled={commands.isPending}
                  onClick={() => void commands.retry().catch(() => undefined)}
                >
                  {copy.retryCommand}
                </Button>
              )}
            </div>
          )}
          {!hasDresscodes ? (
            <DresscodeEmptyState
              state={state}
              repository={repository}
              busy={locked}
              onCreate={startCreate}
              onRecommend={startSuggestions}
            />
          ) : (
            <DresscodeBoard
              key={trip.id}
              state={state}
              repository={repository}
              trip={trip}
              busy={locked}
              now={now}
              onCreate={startCreate}
              footer={
                <DresscodeExploreStyles
                  state={state}
                  repository={repository}
                  busy={locked}
                  onCreate={startCreate}
                />
              }
              renderLegacyCover={
                renderLegacyCover
                  ? (dress) => renderLegacyCover(dress, state.plan_version)
                  : undefined
              }
              onOpen={(item, origin) => {
                dialogOrigin.current = origin ?? null;
                if (item.proposal) setSelectedId(item.proposal.id);
                else if (item.legacy) setSelectedSavedId(item.legacy.id);
              }}
              onProposeChange={(item, origin) => {
                if (item.status !== 'CONFIRMED' || !item.proposal || !item.decision?.active) return;
                startEdit(item.proposal, origin);
              }}
              onCreateActivity={(activity, origin) => {
                if (!state.permissions.can_edit || locked) return;
                dialogOrigin.current = origin ?? null;
                setSelectedId(null);
                setEditor({
                  scope: {
                    scope_type: 'ACTIVITY',
                    target_id: activity.id,
                    selection_mode: 'ALL',
                    activity_ids: [],
                  },
                  activityShortcut: true,
                });
              }}
              onCancel={(item, origin) => {
                if (item.proposal) reviewProposalAction(item.proposal, 'cancel', origin);
              }}
              onDelete={(item, origin) => {
                if (item.proposal) reviewProposalAction(item.proposal, 'delete', origin);
              }}
            />
          )}
          {reviewedProposal && actionReview && (
            <Dialog
              open
              onOpenChange={(open) => {
                if (!open && !commands.isPending) setActionReview(null);
              }}
            >
              <DialogContent
                role={cancelling ? 'alertdialog' : 'dialog'}
                title={cancelling ? reviewCancelText.title : copy.deleteDresscodeQuestion}
                description={
                  <span className="sr-only">
                    {cancelling ? reviewCancelText.description : copy.deleteCancelledQuestion}
                  </span>
                }
                className={cancelStyles.dialog}
                closeDisabled={commands.isPending}
                onOpenAutoFocus={(event) => {
                  if (cancelling) {
                    event.preventDefault();
                    keepReviewButton.current?.focus();
                  }
                }}
                onCloseAutoFocus={restoreDialogFocus}
                onInteractOutside={(event) => {
                  if (cancelling || commands.isPending) event.preventDefault();
                }}
                onEscapeKeyDown={(event) => {
                  if (commands.isPending) event.preventDefault();
                }}
              >
                <CancellationSummary
                  action={cancelling ? reviewCancelText.action : copy.deleteDresscode}
                  title={reviewedProposal.title}
                  description={
                    cancelling ? reviewCancelText.description : copy.deleteCancelledQuestion
                  }
                />
                {(error || query.isError) && (
                  <p role="alert" className="mt-3 text-sm text-warning">
                    {query.isError ? copy.conflict : errorCopy}
                  </p>
                )}
                <div className={cancelStyles.actions}>
                  <Button
                    ref={keepReviewButton}
                    variant="outline"
                    disabled={commands.isPending}
                    onClick={() => setActionReview(null)}
                  >
                    {cancelling ? reviewCancelText.keep : copy.close}
                  </Button>
                  <Button
                    variant="danger"
                    loading={commands.isPending}
                    disabled={locked || !state.permissions.can_edit}
                    onClick={() => {
                      void run({ kind: actionReview.kind, proposal_id: reviewedProposal.id })
                        .then(() => {
                          setActionReview(null);
                          if (selectedId === reviewedProposal.id) setSelectedId(null);
                        })
                        .catch(() => undefined);
                    }}
                  >
                    {cancelling ? reviewCancelText.action : copy.delete}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
          {selectedSaved && (
            <Dialog
              open
              onOpenChange={(open) => {
                if (!open) setSelectedSavedId(null);
              }}
            >
              <DialogContent
                title={selectedSaved.title}
                description={savedScopeText(selectedSaved, state, copy)}
                onCloseAutoFocus={restoreDialogFocus}
                className="p-4 sm:w-[min(94vw,48rem)] sm:rounded-[20px] sm:p-5"
              >
                <div className="grid gap-4 text-sm">
                  <Badge tone="success" className="justify-self-start">
                    {copy.active}
                  </Badge>
                  {selectedSaved.description && (
                    <p className="whitespace-pre-wrap">{selectedSaved.description}</p>
                  )}
                  {selectedSaved.public_description &&
                    selectedSaved.public_description !== selectedSaved.description && (
                      <p className="whitespace-pre-wrap">{selectedSaved.public_description}</p>
                    )}
                  {selectedSaved.reference_image_available && (
                    <DressImage
                      tripId={trip.id}
                      dressCode={{
                        id: selectedSaved.id,
                        label: selectedSaved.title,
                        plan_version: state.plan_version,
                        reference_image_available: true,
                      }}
                    />
                  )}
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Lock className="size-4 shrink-0" aria-hidden="true" />
                    {copy.savedReadOnly}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="justify-self-end rounded-xl"
                    onClick={() => setSelectedSavedId(null)}
                  >
                    {copy.close}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
          {selected && !editor && (
            <ProposalDetail
              key={`${selected.id}:${selected.status}:${latestRound(selected)?.id ?? 'draft'}`}
              proposal={selected}
              state={state}
              repository={repository}
              now={now}
              busy={locked}
              canDismiss={!commands.isPending}
              onCommand={run}
              onClose={() => setSelectedId(null)}
              onCloseAutoFocus={restoreDialogFocus}
              onEdit={() => startEdit(selected)}
            />
          )}
          {suggesting && state.permissions.can_edit && (
            <DresscodeSuggestionFlow
              state={state}
              trip={trip}
              repository={repository}
              open={!editor}
              disabled={locked}
              canDismiss={!commands.isPending}
              onChoose={({ scope, outfit, color }) => {
                if (locked) return;
                setEditor({ scope, outfit, color, fromSuggestions: true });
              }}
              onClose={() => setSuggesting(false)}
              onCloseAutoFocus={restoreDialogFocus}
            />
          )}
          {editor && choosingCreationMode && state.permissions.can_edit && (
            <DresscodeCreateChoice
              canConfirm={state.permissions.can_confirm}
              disabled={locked}
              canDismiss={!commands.isPending}
              onChoose={(finish) => {
                if (locked || (finish === 'direct' && !state.permissions.can_confirm)) return;
                setEditor((current) => ({ ...current, finish }));
              }}
              onBack={editor.fromSuggestions ? () => setEditor(null) : undefined}
              backLabel={language === 'en' ? 'Suggested styles' : 'Mẫu gợi ý'}
              onClose={closeCreation}
              onCloseAutoFocus={restoreDialogFocus}
            />
          )}
          {editor && !choosingCreationMode && state.permissions.can_edit && (
            <DresscodeEditor
              key={editor.initial?.id ?? 'new'}
              state={state}
              repository={repository}
              initial={editor.initial}
              initialFinish={editor.finish}
              initialScope={editor.scope}
              initialOutfit={editor.outfit}
              initialColor={editor.color}
              initialTitle={editor.title}
              initialLookMode={
                editor.fromSuggestions && editor.finish === 'poll' ? 'suggested' : undefined
              }
              activityShortcut={editor.activityShortcut}
              base={editor.base}
              busy={locked}
              canDismiss={!commands.isPending}
              dates={tripDates(trip)}
              onSave={save}
              onBack={
                editor.fromSuggestions || editor.activityShortcut
                  ? () =>
                      setEditor((current) => (current ? { ...current, finish: undefined } : null))
                  : undefined
              }
              backLabel={language === 'en' ? 'Choose how to add' : 'Chọn cách thêm'}
              onClose={closeCreation}
              onCloseAutoFocus={restoreDialogFocus}
            />
          )}
        </div>
      </div>
      {state.permissions.can_edit && (
        <Button
          className="fixed right-5 bottom-5 z-40 h-12 rounded-full px-5 text-xs shadow-pop min-[661px]:text-sm sm:right-8 sm:bottom-8"
          disabled={locked}
          onClick={(event) => startCreate(event.currentTarget)}
        >
          <Plus aria-hidden="true" strokeWidth={2.5} />
          {copy.add}
        </Button>
      )}
    </div>
  );
}
